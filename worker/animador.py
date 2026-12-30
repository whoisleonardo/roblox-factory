"""Desenha as cenas em 3D. Usa a placa de vídeo se o estúdio estiver aberto no navegador; senão, o processador."""
import asyncio
import base64
import os
import subprocess
import threading
import time
import uuid
from pathlib import Path
from typing import Callable

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import FileResponse
from playwright.sync_api import sync_playwright

ANIMATOR_DIR = Path(__file__).parent / "animator"
WIDTH = int(os.getenv("ANIM_WIDTH") or 1080)
HEIGHT = WIDTH * 16 // 9 // 2 * 2
WORKERS = int(os.getenv("ANIM_WORKERS") or 0) or max(1, min(4, (os.cpu_count() or 2) // 3))
PORT = int(os.getenv("PORT") or 8000)
SILENT_AFTER = 25      # segundos sem contato até considerar o estúdio fechado
STUCK_AFTER = 60       # segundos sem receber quadros até devolver a cena à fila

router = APIRouter(prefix="/estudio")


class Encoder:
    """FFmpeg que recebe os quadros de uma cena e grava o trecho de vídeo."""

    def __init__(self, fps: int, out: Path):
        self.proc = subprocess.Popen([
            "ffmpeg", "-y", "-v", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", str(fps), "-i", "-",
            "-vf", "scale=1080:1920:flags=lanczos,setsar=1,format=yuv420p", "-r", str(fps),
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "15", str(out),
        ], stdin=subprocess.PIPE, stderr=subprocess.PIPE)

    def write(self, data: bytes):
        try:
            self.proc.stdin.write(data)
        except BrokenPipeError:
            pass

    def close(self):
        _, err = self.proc.communicate()
        if self.proc.returncode:
            raise RuntimeError(f"FFmpeg falhou na cena: {err.decode('utf-8', 'replace')[-300:]}")

    def kill(self):
        self.proc.kill()
        self.proc.wait()


class Board:
    """Fila de cenas, compartilhada entre o estúdio no navegador e o processador."""

    def __init__(self):
        self.lock = threading.Lock()
        self.waiting: list[dict] = []
        self.taken: dict[str, dict] = {}
        self.seen, self.gpu = 0.0, ""
        self.error: Exception | None = None

    def studio_open(self) -> bool:
        return time.monotonic() - self.seen < SILENT_AFTER

    def take(self, who: str) -> dict | None:
        with self.lock:
            if not self.waiting or self.error:
                return None
            job = self.waiting.pop(0)
            job.update(token=uuid.uuid4().hex, who=who, beat=time.monotonic(), next=0, encoder=Encoder(job["fps"], job["out"]))
            self.taken[job["token"]] = job
            return job

    def give_back(self, job: dict, reason: str):
        with self.lock:
            if self.taken.pop(job["token"], None) is None:
                return
            job["encoder"].kill()
            job["tries"] += 1
            print(f"[animador] Cena {job['index'] + 1} voltou para a fila: {reason[:150]}")
            if job["tries"] >= 4:
                self.error = RuntimeError(f"A cena {job['index'] + 1} falhou 4 vezes: {reason[:200]}")
            else:
                self.waiting.insert(0, job)

    def finish(self, job: dict):
        job["encoder"].close()
        with self.lock:
            self.taken.pop(job["token"], None)
        job["done"](job)

    def rescue(self):
        for job in list(self.taken.values()):
            if job["who"] == "estudio" and time.monotonic() - job["beat"] > STUCK_AFTER:
                self.give_back(job, "o estúdio parou de responder")


board = Board()


# ------------------------------------------------------------------ estúdio: página aberta no navegador do PC
@router.get("")
def studio_page():
    return FileResponse(ANIMATOR_DIR / "estudio.html")


@router.get("/arquivos/{name:path}")
def studio_file(name: str):
    path = (ANIMATOR_DIR / name).resolve()
    if not path.is_relative_to(ANIMATOR_DIR.resolve()) or not path.is_file():
        raise HTTPException(404)
    kind = {".js": "text/javascript", ".html": "text/html"}.get(path.suffix)
    return FileResponse(path, media_type=kind, headers={"Cache-Control": "no-cache"})


@router.get("/api/proxima")
async def studio_next(gpu: str = ""):
    """Espera até 15 s por uma cena. A página chama isto em sequência, e é assim que sei que ela está aberta."""
    board.gpu = gpu[:120]
    for _ in range(30):
        board.seen = time.monotonic()
        job = await asyncio.to_thread(board.take, "estudio")
        if job:
            return {"token": job["token"], "cena": job["index"] + 1, "total": job["total"], "spec": job["spec"],
                    "frames": job["frames"], "fps": job["fps"], "width": 1080, "height": 1920}
        await asyncio.sleep(.5)
    return Response(status_code=204)


@router.post("/api/quadros/{token}")
async def studio_frames(token: str, start: int, count: int, request: Request):
    job = board.taken.get(token)
    if not job or job["next"] != start:
        raise HTTPException(409, "Essa cena já não é sua.")
    data = await request.body()
    board.seen = job["beat"] = time.monotonic()
    await asyncio.to_thread(job["encoder"].write, data)
    job["next"] += count
    if job["next"] >= job["frames"]:
        try:
            await asyncio.to_thread(board.finish, job)
        except RuntimeError as e:
            board.give_back(job, str(e))
    return {"ok": True}


# ------------------------------------------------------------------ processador: Chromium sem janela
def _cpu_worker(stop: threading.Event):
    while not stop.is_set() and not board.error:
        if board.studio_open() or not board.waiting:
            stop.wait(1)
            continue
        job = None
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(
                    executable_path=os.getenv("CHROME") or None,
                    args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"])
                page = browser.new_page()
                page.goto(f"http://127.0.0.1:{PORT}/estudio/arquivos/index.html")
                page.wait_for_function("window.engineReady", timeout=60000)
                page.evaluate("([w, h]) => setup(w, h, false)", [WIDTH, HEIGHT])
                while not stop.is_set() and not board.studio_open():
                    job = board.take("cpu")
                    if not job:
                        break
                    page.evaluate("s => loadShot(s)", job["spec"])
                    for f in range(job["frames"]):
                        job["encoder"].write(base64.b64decode(page.evaluate("t => renderFrame(t)", f / job["fps"])))
                    board.finish(job)
                    job = None
                browser.close()
        except Exception as e:
            if job:
                board.give_back(job, str(e))
            else:
                print(f"[animador] Navegador interno falhou: {str(e)[:200]}")
                stop.wait(5)


def animate(shots: list[dict], frames: list[int], fps: int, folder: Path, progress: Callable[[int, int], None]) -> list[Path]:
    """shots[i] vira folder/cena_i.mp4 com exatamente frames[i] quadros."""
    outs = [folder / f"cena_{i:03d}.mp4" for i in range(len(shots))]
    finished, count, lock, total = threading.Event(), [0, 0], threading.Lock(), sum(frames)

    def done(job):
        with lock:
            count[0] += 1
            count[1] += job["frames"]
            progress(count[1], total)
            if count[0] == len(shots):
                finished.set()

    board.error = None
    order = sorted(range(len(shots)), key=lambda i: -frames[i])     # maiores primeiro equilibra a fila
    with board.lock:
        board.waiting = [dict(index=i, total=len(shots), spec=shots[i], frames=frames[i], fps=fps, out=outs[i], tries=0, done=done) for i in order]
    stop = threading.Event()
    threads = [threading.Thread(target=_cpu_worker, args=(stop,), daemon=True) for _ in range(min(WORKERS, len(shots)))]
    [t.start() for t in threads]
    try:
        while not finished.wait(2):
            board.rescue()
            if board.error:
                raise board.error
    finally:
        stop.set()
        with board.lock:
            board.waiting = []
        [t.join(30) for t in threads]
    return outs
