import asyncio
import os
import random
import shutil
import subprocess
import tempfile
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import List, Optional

import httpx
from fastapi import BackgroundTasks, FastAPI
from faster_whisper import WhisperModel
from pydantic import BaseModel
from pydub import AudioSegment
from pydub.silence import detect_leading_silence

TTS_BASE_URL = os.getenv("TTS_BASE_URL", "http://kokoro-tts:8880/v1")
SHARED_DIR = Path(os.getenv("SHARED_DIR", "/shared"))
TELEGRAM_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
N8N_INBOUND_WEBHOOK = os.getenv("N8N_INBOUND_WEBHOOK", "http://n8n:5678/webhook/telegram-in")

CLIPS_DIR = SHARED_DIR / "assets" / "clips"
MUSIC_DIR = SHARED_DIR / "assets" / "music"
OUTPUT_DIR = SHARED_DIR / "output"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

TOKEN_PLACEHOLDER = "COLE_SEU_TOKEN_DO_BOTFATHER_AQUI"
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL") or "qwen2.5:7b"
ALLOWED_USER_IDS = {
    int(x) for x in os.getenv("TELEGRAM_ALLOWED_USER_IDS", "").replace(" ", "").split(",") if x
}
OWNER_FILE = SHARED_DIR / "bot_owner.txt"
VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm"}
FPS = 30
HELP_TEXT = "Bot pronto! Me mande a ideia de uma história e eu devolvo o vídeo."

whisper_model = WhisperModel("base", device="cpu", compute_type="int8")


def allowed_users() -> set[int]:
    """Quem pode usar o bot: a lista do .env ou, se vazia, quem enviou o primeiro /start."""
    if ALLOWED_USER_IDS:
        return ALLOWED_USER_IDS
    if OWNER_FILE.exists():
        return {int(OWNER_FILE.read_text().strip())}
    return set()


def telegram_configured() -> bool:
    return bool(TELEGRAM_TOKEN) and TELEGRAM_TOKEN != TOKEN_PLACEHOLDER


def notify(chat_id: int, text: str):
    """Manda um aviso de texto para o usuário no Telegram."""
    print(f"[aviso] {text}")
    if not telegram_configured():
        return
    try:
        httpx.post(
            f"https://api.telegram.org/bot{TELEGRAM_TOKEN}/sendMessage",
            json={"chat_id": chat_id, "text": text[:4000]},
            timeout=15,
        )
    except Exception as e:
        print(f"[aviso] Não consegui avisar no Telegram: {type(e).__name__}")


async def handle_message(client: httpx.AsyncClient, msg: dict):
    text = (msg.get("text") or "").strip()
    chat_id = msg.get("chat", {}).get("id")
    user_id = msg.get("from", {}).get("id")
    if not (text and chat_id and user_id):
        return

    is_command = text.startswith("/")
    users = allowed_users()
    if not users and text.split()[0] == "/start":
        OWNER_FILE.write_text(str(user_id))
        users = {user_id}
        print(f"[poller] Usuário {user_id} agora é o dono do bot.")
    if user_id not in users:
        print(f"[poller] Mensagem ignorada: usuário {user_id} sem permissão.")
        if not users:
            await asyncio.to_thread(notify, chat_id, "Envie /start primeiro para ativar o bot.")
        return
    if is_command:
        await asyncio.to_thread(notify, chat_id, HELP_TEXT)
        return

    print(f"[poller] Mensagem recebida de {chat_id}: {text[:60]}")
    try:
        resp = await client.post(
            N8N_INBOUND_WEBHOOK,
            json={"chat_id": chat_id, "text": text, "model": OLLAMA_MODEL},
            timeout=10,
        )
    except Exception as e:
        await asyncio.to_thread(
            notify, chat_id, f"Não consegui falar com o n8n ({type(e).__name__}). Ele está rodando?"
        )
        return
    if resp.status_code == 404:
        reply = "O workflow não está publicado no n8n. Abra o n8n e clique em Publish."
    elif resp.is_error:
        reply = f"O n8n respondeu com erro {resp.status_code}. Veja: docker logs n8n"
    else:
        reply = "Ideia recebida! Escrevendo o roteiro e montando o vídeo..."
    await asyncio.to_thread(notify, chat_id, reply)


async def telegram_poller():
    """Escuta mensagens do Telegram sem precisar de HTTPS público e envia pro n8n."""
    if not telegram_configured():
        print("[poller] TELEGRAM_BOT_TOKEN não configurado no .env.")
        return

    offset = 0
    base_url = f"https://api.telegram.org/bot{TELEGRAM_TOKEN}"
    print("[poller] Iniciando escuta do bot no Telegram...")

    async with httpx.AsyncClient(timeout=40) as client:
        while True:
            try:
                resp = await client.get(
                    f"{base_url}/getUpdates",
                    params={"offset": offset, "timeout": 30},
                )
                data = resp.json()
            except Exception as e:
                print(f"[poller] Erro no polling: {type(e).__name__}")
                await asyncio.sleep(5)
                continue

            if not data.get("ok"):
                code = data.get("error_code")
                print(f"[poller] Telegram recusou: {code} {data.get('description')}")
                if code in (401, 404):
                    print("[poller] Confira o TELEGRAM_BOT_TOKEN no .env e rode: docker compose up -d")
                await asyncio.sleep(30)
                continue

            for update in data.get("result", []):
                offset = update["update_id"] + 1
                try:
                    await handle_message(client, update.get("message", {}))
                except Exception as e:
                    print(f"[poller] Erro ao tratar mensagem: {type(e).__name__}: {e}")


@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(telegram_poller())
    yield
    task.cancel()


app = FastAPI(lifespan=lifespan)


class Scene(BaseModel):
    narration: str
    tag: Optional[str] = None


class RenderRequest(BaseModel):
    chat_id: int
    music: str = "snowfall"
    scenes: List[Scene]
    callback_url: str


class NotifyRequest(BaseModel):
    chat_id: int
    text: str


def trim_silence(audio: AudioSegment, silence_thresh: float = -40.0) -> AudioSegment:
    start = detect_leading_silence(audio, silence_threshold=silence_thresh)
    end = detect_leading_silence(audio.reverse(), silence_threshold=silence_thresh)
    duration = len(audio)
    if start + end >= duration:
        return audio
    return audio[start : duration - end]


def list_clips(folder: Path) -> list[Path]:
    return [p for p in folder.rglob("*") if p.is_file() and p.suffix.lower() in VIDEO_EXTS]


def pick_clip(tag: Optional[str], used: dict[Path, int]) -> Path:
    """Sorteia um clipe da tag ou solto em clips/ (serve para qualquer cena), preferindo os menos usados."""
    folders = {d.name.lower(): d for d in CLIPS_DIR.iterdir() if d.is_dir()}
    tag_dir = folders.get((tag or "").lower().strip())
    candidates = [p for p in list_clips(CLIPS_DIR) if p.parent == CLIPS_DIR or tag_dir in p.parents]
    if not candidates:
        candidates = list_clips(CLIPS_DIR)
    if not candidates:
        raise RuntimeError("Nenhum clipe encontrado em shared/assets/clips")
    least = min(used.get(c, 0) for c in candidates)
    choice = random.choice([c for c in candidates if used.get(c, 0) == least])
    used[choice] = used.get(choice, 0) + 1
    return choice


def clip_duration(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True,
    ).stdout.strip()
    try:
        return float(out)
    except ValueError:
        return 0.0


def pick_music(name: str) -> Path | None:
    exact = MUSIC_DIR / f"{name}.mp3"
    if exact.exists():
        return exact
    all_music = list(MUSIC_DIR.glob("*.mp3"))
    return random.choice(all_music) if all_music else None


def fmt_ass_time(seconds: float) -> str:
    cs = round(seconds * 100)
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def build_ass_subtitles(audio_path: Path, ass_path: Path):
    segments, _ = whisper_model.transcribe(str(audio_path), word_timestamps=True)
    words = []
    for seg in segments:
        if seg.words:
            for w in seg.words:
                clean = w.word.strip()
                if clean:
                    words.append((w.start, w.end, clean.upper()))

    header = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: TikTok,DejaVu Sans,84,&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,6,2,2,60,60,520,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lines = [header]
    chunk_size = 3
    for i in range(0, len(words), chunk_size):
        chunk = words[i : i + chunk_size]
        for active_idx, (w_start, w_end, _) in enumerate(chunk):
            styled = []
            for idx, (_, _, text) in enumerate(chunk):
                if idx == active_idx:
                    styled.append(r"{\c&H00FFFF&}" + text + r"{\c&HFFFFFF&}")
                else:
                    styled.append(text)
            dialogue = " ".join(styled)
            lines.append(
                f"Dialogue: 0,{fmt_ass_time(w_start)},{fmt_ass_time(w_end)},TikTok,,0,0,0,,{dialogue}\n"
            )

    ass_path.write_text("".join(lines), encoding="utf-8")


def run_ffmpeg(cmd: list[str]):
    proc = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    if proc.returncode != 0:
        tail = proc.stderr.decode("utf-8", "replace").strip()[-600:]
        raise RuntimeError(f"FFmpeg falhou: {tail}")


def process_video(req: RenderRequest):
    job_id = uuid.uuid4().hex[:10]
    tmp_dir = Path(tempfile.mkdtemp(prefix=f"roblox_{job_id}_"))
    output_file = OUTPUT_DIR / f"video_{job_id}.mp4"

    try:
        full_narration = AudioSegment.empty()
        clip_list_file = tmp_dir / "clips.txt"
        clip_entries = []
        used_clips: dict[Path, int] = {}
        frames_done = 0

        with httpx.Client(timeout=60) as client:
            for idx, scene in enumerate(req.scenes):
                if not scene.narration.strip():
                    continue

                # 1. Gera TTS no Kokoro
                tts_resp = client.post(
                    f"{TTS_BASE_URL}/audio/speech",
                    json={
                        "model": "kokoro",
                        "input": scene.narration,
                        "voice": "af_heart",
                        "response_format": "mp3",
                        "speed": 1.12,
                    },
                )
                tts_resp.raise_for_status()

                raw_mp3 = tmp_dir / f"scene_{idx}.mp3"
                raw_mp3.write_bytes(tts_resp.content)

                seg = trim_silence(AudioSegment.from_mp3(raw_mp3))
                pause = AudioSegment.silent(duration=120)
                seg_with_pause = seg + pause
                full_narration += seg_with_pause

                # 2. Corta (em ponto aleatório) e padroniza o clipe para 1080x1920 30fps.
                #    Conta em quadros acumulados para o vídeo não desalinhar da narração.
                frames_total = round(len(full_narration) / 1000.0 * FPS)
                frames = frames_total - frames_done
                frames_done = frames_total
                src_clip = pick_clip(scene.tag, used_clips)
                slack = clip_duration(src_clip) - frames / FPS - 0.5
                if slack > 0:
                    source = ["-ss", f"{random.uniform(0, slack):.3f}", "-i", str(src_clip)]
                else:
                    source = ["-stream_loop", "-1", "-i", str(src_clip)]
                cut_clip = tmp_dir / f"clip_{idx}.mp4"
                run_ffmpeg([
                    "ffmpeg", "-y", *source,
                    "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,fps=30,format=yuv420p",
                    "-frames:v", str(frames),
                    "-an",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                    str(cut_clip),
                ])
                clip_entries.append(f"file '{cut_clip}'\n")

        if not clip_entries:
            raise RuntimeError("Nenhuma cena válida foi gerada pela LLM.")

        # 3. Salva narração completa e gera legendas .ass
        narration_path = tmp_dir / "narration.mp3"
        full_narration.export(narration_path, format="mp3")

        ass_path = tmp_dir / "subs.ass"
        build_ass_subtitles(narration_path, ass_path)

        # 4. Concatena clipes
        clip_list_file.write_text("".join(clip_entries), encoding="utf-8")
        concat_video = tmp_dir / "concat.mp4"
        run_ffmpeg([
            "ffmpeg", "-y",
            "-f", "concat", "-safe", "0",
            "-i", str(clip_list_file),
            "-c", "copy",
            str(concat_video),
        ])

        # 5. Render final (vídeo + legenda + narração + música de fundo)
        music_path = pick_music(req.music)
        if music_path:
            run_ffmpeg([
                "ffmpeg", "-y",
                "-i", str(concat_video),
                "-i", str(narration_path),
                "-stream_loop", "-1", "-i", str(music_path),
                "-filter_complex",
                f"[0:v]ass={ass_path}[v];[2:a]volume=0.14[bgm];[1:a][bgm]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95:level=false[a]",
                "-map", "[v]", "-map", "[a]",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "24",
                "-c:a", "aac", "-b:a", "128k",
                "-movflags", "+faststart",
                str(output_file),
            ])
        else:
            run_ffmpeg([
                "ffmpeg", "-y",
                "-i", str(concat_video),
                "-i", str(narration_path),
                "-vf", f"ass={ass_path}",
                "-map", "0:v", "-map", "1:a",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "24",
                "-c:a", "aac", "-b:a", "128k",
                "-movflags", "+faststart",
                str(output_file),
            ])

        # 6. Avisa o n8n que o vídeo ficou pronto
        print(f"[worker] Vídeo pronto: {output_file.name}")
        try:
            httpx.post(
                req.callback_url,
                json={"chat_id": req.chat_id, "file_path": str(output_file)},
                timeout=30,
            ).raise_for_status()
        except Exception as e:
            print(f"[worker] Callback do n8n falhou: {e}")
            notify(
                req.chat_id,
                f"O vídeo ficou pronto, mas o n8n não respondeu. Pegue em shared/output/{output_file.name}",
            )
    except Exception as e:
        print(f"[worker] Erro no job {job_id}: {e}")
        notify(req.chat_id, f"Erro ao renderizar vídeo: {e}")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


@app.post("/render", status_code=202)
def render_video(req: RenderRequest, background_tasks: BackgroundTasks):
    background_tasks.add_task(process_video, req)
    return {"status": "accepted"}


@app.post("/notify")
def notify_user(req: NotifyRequest):
    """Usado pelo n8n para avisar no Telegram quando um passo do fluxo falha."""
    notify(req.chat_id, req.text)
    return {"status": "ok"}
