"""Desenha as cenas em 3D num Chromium sem janela e entrega um vídeo sem áudio."""
import base64
import functools
import http.server
import os
import queue
import subprocess
import threading
from pathlib import Path
from typing import Callable

from playwright.sync_api import sync_playwright

ANIMATOR_DIR = Path(__file__).parent / "animator"
WIDTH = int(os.getenv("ANIM_WIDTH") or 720)
HEIGHT = WIDTH * 16 // 9 // 2 * 2
WORKERS = int(os.getenv("ANIM_WORKERS") or 0) or max(1, min(4, (os.cpu_count() or 2) // 3))


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def _render_shot(page, shot: dict, frames: int, fps: int, out: Path):
    page.evaluate("s => loadShot(s)", shot)
    ff = subprocess.Popen([
        "ffmpeg", "-y", "-v", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", str(fps), "-i", "-",
        "-vf", "scale=1080:1920:flags=lanczos,setsar=1,format=yuv420p", "-r", str(fps),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", str(out),
    ], stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        for f in range(frames):
            ff.stdin.write(base64.b64decode(page.evaluate("t => renderFrame(t)", f / fps)))
    except BrokenPipeError:
        pass
    _, err = ff.communicate()
    if ff.returncode:
        raise RuntimeError(f"FFmpeg falhou na cena: {err.decode('utf-8', 'replace')[-300:]}")


def animate(shots: list[dict], frames: list[int], fps: int, folder: Path, progress: Callable[[int, int], None]) -> list[Path]:
    """shots[i] vira folder/cena_i.mp4 com exatamente frames[i] quadros."""
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(_Quiet, directory=str(ANIMATOR_DIR)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    jobs: queue.Queue = queue.Queue()
    outs = [folder / f"cena_{i:03d}.mp4" for i in range(len(shots))]
    for i in sorted(range(len(shots)), key=lambda i: -frames[i]):   # maiores primeiro equilibra a fila
        jobs.put(i)
    errors, done, lock = [], [0], threading.Lock()
    tries = [0] * len(shots)

    def session():
        """Um navegador desenhando cenas até a fila acabar. Devolve a cena que falhou, se houver."""
        i = None
        with sync_playwright() as p:
            browser = p.chromium.launch(
                executable_path=os.getenv("CHROME") or None,
                args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"])
            try:
                page = browser.new_page()
                page.goto(f"http://127.0.0.1:{server.server_port}/index.html")
                page.wait_for_function("window.engineReady", timeout=60000)
                page.evaluate("([w, h]) => setup(w, h)", [WIDTH, HEIGHT])
                while not errors:
                    try:
                        i = jobs.get_nowait()
                    except queue.Empty:
                        return
                    _render_shot(page, shots[i], frames[i], fps, outs[i])
                    with lock:
                        done[0] += frames[i]
                        progress(done[0], sum(frames))
                    i = None
            except Exception as e:
                if i is None or tries[i] >= 2:
                    raise
                tries[i] += 1
                print(f"[animador] Cena {i + 1} falhou ({str(e)[:120]}), tentando de novo")
                jobs.put(i)
                return i
            finally:
                try:
                    browser.close()
                except Exception:
                    pass

    def work():
        try:
            while session() is not None:
                pass
        except Exception as e:
            errors.append(e)

    threads = [threading.Thread(target=work) for _ in range(min(WORKERS, len(shots)))]
    [t.start() for t in threads]
    [t.join() for t in threads]
    server.shutdown()
    if errors:
        raise RuntimeError(f"Falha na animação: {errors[0]}")
    return outs
