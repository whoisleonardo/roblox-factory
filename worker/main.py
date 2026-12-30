import asyncio
import os
import random
import re
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import BackgroundTasks, FastAPI, HTTPException
from faster_whisper import WhisperModel
from pydantic import BaseModel
from pydub import AudioSegment
from pydub.silence import detect_leading_silence

from animador import animate, board, router as studio_router
from aparencia import split_text, summary
from documento import EXTENSIONS, MAX_BYTES, DocumentError, read_document
from legenda import time_words, write_ass
from partes import label, split_parts, teaser
from roteiro import MAX_PARTS, MAX_SECONDS, MIN_SECONDS, write_script

TTS_BASE_URL = os.getenv("TTS_BASE_URL", "http://kokoro-tts:8880/v1")
SHARED_DIR = Path(os.getenv("SHARED_DIR", "/shared"))
TELEGRAM_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
N8N_INBOUND_WEBHOOK = os.getenv("N8N_INBOUND_WEBHOOK", "http://n8n:5678/webhook/telegram-in")

MUSIC_DIR = SHARED_DIR / "assets" / "music"
OUTPUT_DIR = SHARED_DIR / "output"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

TOKEN_PLACEHOLDER = "COLE_SEU_TOKEN_DO_BOTFATHER_AQUI"
OLLAMA_URL = os.getenv("OLLAMA_URL") or "http://ollama:11434"
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL") or "gemma4:12b-it-qat"
VOICES = {
    "pt": os.getenv("TTS_VOICE_PT") or "pf_dora",
    "en": os.getenv("TTS_VOICE_EN") or "af_heart",
}
LANG_LABEL = {"pt": "Português", "en": "English"}
LANG_LINE = re.compile(
    r"^\s*(?:(?:idioma|l[ií]ngua|language)\s*:\s*)?(?:(pt(?:[-_ ]?br)?|portugu[eê]s|portuguese)|(en(?:[-_ ]?us)?|ingl[eê]s|english))\s*[.!]?\s*$", re.I)
FONTS_DIR = Path(__file__).parent / "fonts"
ALLOWED_USER_IDS = {
    int(x) for x in os.getenv("TELEGRAM_ALLOWED_USER_IDS", "").replace(" ", "").split(",") if x
}
OWNER_FILE = SHARED_DIR / "bot_owner.txt"
FPS = 30
HELP_TEXT = (
    "Bot pronto! Mande a história em mensagem ou em arquivo .pdf, .md ou .txt. "
    "O vídeo segue o seu texto e dura de 1 a 2 minutos. História maior sai em partes. "
    "Se mandar só uma ideia curta, eu invento o resto. "
    "Depois de receber, eu pergunto se o vídeo é em português ou inglês.\n\n"
    "Para escolher o visual dos personagens, comece assim:\n\n"
    "Personagens:\n"
    "- Nina: mulher de cabelo castanho com pontas prateadas, olhos verdes, jaqueta preta\n"
    "- Umbra: dragão preto de olhos dourados\n\n"
    "História:\n"
    "Era uma vez..."
)
TELEGRAM_LIMIT = 46_000_000     # bots enviam até 50 MB; a folga evita recusa
PAUSE_MS = 140
MAX_PENDING = 20
pending: dict[str, dict] = {}   # histórias esperando a escolha do idioma
render_lock = threading.Lock()  # um vídeo por vez; os outros esperam na fila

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


def send_text_file(chat_id: int, name: str, content: str, caption: str):
    if not telegram_configured():
        return
    try:
        httpx.post(
            f"https://api.telegram.org/bot{TELEGRAM_TOKEN}/sendDocument",
            data={"chat_id": str(chat_id), "caption": caption[:1000]},
            files={"document": (name, content.encode("utf-8"), "text/plain")},
            timeout=30,
        )
    except Exception as e:
        print(f"[aviso] Não consegui enviar {name}: {type(e).__name__}")


async def download_document(client: httpx.AsyncClient, doc: dict) -> str:
    """Baixa o arquivo que o usuário mandou no Telegram e devolve o texto dele."""
    name = doc.get("file_name") or "arquivo"
    if not name.lower().endswith(EXTENSIONS):
        raise DocumentError("Só consigo ler .pdf, .md e .txt.")
    if (doc.get("file_size") or 0) > MAX_BYTES:
        raise DocumentError("Esse arquivo passa de 20 MB, o limite do Telegram para bots.")
    api = "https://api.telegram.org"
    info = (await client.get(f"{api}/bot{TELEGRAM_TOKEN}/getFile", params={"file_id": doc["file_id"]})).json()
    if not info.get("ok"):
        raise DocumentError("O Telegram não liberou esse arquivo. Tente mandar de novo.")
    resp = await client.get(f"{api}/file/bot{TELEGRAM_TOKEN}/{info['result']['file_path']}")
    if resp.is_error:
        raise DocumentError("Não consegui baixar o arquivo do Telegram. Tente mandar de novo.")
    return await asyncio.to_thread(read_document, name, resp.content)


async def telegram_call(client: httpx.AsyncClient, method: str, payload: dict):
    try:
        await client.post(f"https://api.telegram.org/bot{TELEGRAM_TOKEN}/{method}", json=payload, timeout=15)
    except Exception as e:
        print(f"[poller] {method} falhou: {type(e).__name__}")


def split_language(text: str) -> tuple[str | None, str]:
    """Lê o idioma se a primeira linha for só ele ("pt", "inglês", "Idioma: português")."""
    first, _, rest = text.partition("\n")
    m = LANG_LINE.match(first)
    return ("pt" if m.group(1) else "en", rest.strip()) if m else (None, text)


def language_buttons(key: str) -> dict:
    return {"inline_keyboard": [[{"text": label, "callback_data": f"lang:{lang}:{key}"} for lang, label in LANG_LABEL.items()]]}


async def start_video(client: httpx.AsyncClient, chat_id: int, text: str, lang: str) -> tuple[bool, str]:
    """Entrega a história ao n8n. Devolve (deu certo, mensagem para o usuário)."""
    try:
        resp = await client.post(
            N8N_INBOUND_WEBHOOK,
            json={"chat_id": chat_id, "text": text, "lang": lang, "model": OLLAMA_MODEL},
            timeout=10,
        )
    except Exception as e:
        return False, f"Não consegui falar com o n8n ({type(e).__name__}). Ele está rodando?"
    if resp.status_code == 404:
        return False, "O workflow não está publicado no n8n. Abra o n8n e clique em Publish."
    if resp.is_error:
        return False, f"O n8n respondeu com erro {resp.status_code}. Veja: docker logs n8n"
    return True, f"Vídeo em {'português' if lang == 'pt' else 'inglês'}. Escrevendo o roteiro..."


async def handle_language_choice(client: httpx.AsyncClient, query: dict):
    """O usuário tocou em um dos botões de idioma."""
    await telegram_call(client, "answerCallbackQuery", {"callback_query_id": query["id"]})
    message = query.get("message") or {}
    chat_id, message_id = message.get("chat", {}).get("id"), message.get("message_id")
    parts = (query.get("data") or "").split(":")
    if query.get("from", {}).get("id") not in allowed_users() or not chat_id or len(parts) != 3 or parts[1] not in LANG_LABEL:
        return
    edit = {"chat_id": chat_id, "message_id": message_id}
    story = pending.pop(parts[2], None)      # sai da lista já: toque duplo não gera dois vídeos
    if not story:
        await telegram_call(client, "editMessageText", {**edit, "text": "Esse pedido já foi usado ou expirou. Mande a história de novo."})
        return
    ok, reply = await start_video(client, chat_id, story["text"], parts[1])
    if ok:
        await telegram_call(client, "editMessageText", {**edit, "text": reply})
    else:                                    # guarda a história para tentar de novo pelo mesmo botão
        pending[parts[2]] = story
        await telegram_call(client, "editMessageText", {
            **edit, "text": f"{reply}\n\nDepois de resolver, toque no idioma para tentar de novo.", "reply_markup": language_buttons(parts[2])})


async def handle_message(client: httpx.AsyncClient, msg: dict):
    text = (msg.get("text") or "").strip()
    doc = msg.get("document")
    chat_id = msg.get("chat", {}).get("id")
    user_id = msg.get("from", {}).get("id")
    if not chat_id or not user_id:
        return
    if not text and not doc:
        if user_id in allowed_users():
            await asyncio.to_thread(notify, chat_id, "Mande a história em texto ou em arquivo .pdf, .md ou .txt.")
        return

    is_command = text.startswith("/")
    users = allowed_users()
    if not users and text.split()[:1] == ["/start"]:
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

    if doc:
        try:
            story = await download_document(client, doc)
        except DocumentError as e:
            await asyncio.to_thread(notify, chat_id, str(e))
            return
        lang, caption = split_language((msg.get("caption") or "").strip())
        if not lang:
            lang, story = split_language(story)
        # legenda do arquivo pode trazer a aparência dos personagens
        text = f"{caption}\nHistória:\n{story}" if caption and split_text(caption)[1] else story
    else:
        lang, text = split_language(text)
    words = len(text.split())
    if not words:
        await asyncio.to_thread(notify, chat_id, "Recebi só o idioma. Mande a história junto, na linha de baixo.")
        return
    print(f"[poller] História recebida de {chat_id}: {words} palavras, idioma {lang or 'a escolher'}")
    if lang:
        _, reply = await start_video(client, chat_id, text, lang)
        await asyncio.to_thread(notify, chat_id, reply)
        return
    key = uuid.uuid4().hex[:12]
    pending[key] = {"text": text}
    while len(pending) > MAX_PENDING:
        pending.pop(next(iter(pending)))
    await telegram_call(client, "sendMessage", {
        "chat_id": chat_id, "text": f"Recebi a história ({words} palavras). Em qual idioma faço o vídeo?", "reply_markup": language_buttons(key)})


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
                    if "callback_query" in update:
                        await handle_language_choice(client, update["callback_query"])
                    else:
                        await handle_message(client, update.get("message", {}))
                except Exception as e:
                    print(f"[poller] Erro ao tratar mensagem: {type(e).__name__}: {e}")


@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(telegram_poller())
    yield
    task.cancel()


app = FastAPI(lifespan=lifespan)
app.include_router(studio_router)


class RenderRequest(BaseModel):
    chat_id: int
    text: str
    lang: str = ""
    model: str = ""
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


def pick_music() -> Path | None:
    all_music = list(MUSIC_DIR.glob("*.mp3"))
    return random.choice(all_music) if all_music else None


def listen(audio_path: Path, lang: str) -> list[tuple[float, float, str]]:
    """Tempo de cada palavra ouvida pelo Whisper. Se falhar, a legenda usa o tempo estimado."""
    try:
        segments, _ = whisper_model.transcribe(str(audio_path), word_timestamps=True, language=lang)
        return [(w.start, w.end, w.word) for seg in segments for w in seg.words or []]
    except Exception as e:
        print(f"[worker] Whisper falhou, usando tempo estimado: {e}")
        return []


def run_ffmpeg(cmd: list[str], timeout: float | None = None):
    try:
        proc = subprocess.run(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise RuntimeError("FFmpeg travou e foi interrompido")
    if proc.returncode != 0:
        tail = proc.stderr.decode("utf-8", "replace").strip()[-600:]
        raise RuntimeError(f"FFmpeg falhou: {tail}")


def speak(client: httpx.Client, text: str, lang: str, path: Path) -> AudioSegment:
    resp = client.post(
        f"{TTS_BASE_URL}/audio/speech",
        json={"model": "kokoro", "input": text, "voice": VOICES[lang], "response_format": "mp3", "speed": 1.12},
    )
    resp.raise_for_status()
    path.write_bytes(resp.content)
    return trim_silence(AudioSegment.from_mp3(path))


def change_tempo(seg: AudioSegment, factor: float, folder: Path) -> AudioSegment:
    """Muda a velocidade da fala sem mudar o tom."""
    src, dst = folder / "tempo_in.wav", folder / "tempo_out.wav"
    seg.export(src, format="wav")
    run_ffmpeg(["ffmpeg", "-y", "-i", str(src), "-af", f"atempo={factor:.4f}", str(dst)])
    return AudioSegment.from_wav(dst)


def fit_duration(segs: list[AudioSegment], ends: list[bool], folder: Path) -> tuple[list[AudioSegment], list[int], list[int]]:
    """Encaixa a narração inteira entre 1 minuto e o total das partes. Devolve falas, pausas (ms) e índices que ficam."""
    keep, pauses = list(range(len(segs))), [420 if e else PAUSE_MS for e in ends]
    total = lambda: sum(len(segs[i]) + pauses[i] for i in keep) / 1000
    most = MAX_SECONDS if MAX_PARTS == 1 else (MAX_SECONDS - 10) * MAX_PARTS   # 10 s: chamada da próxima parte e sobra do corte
    if MAX_SECONDS < total() <= MAX_SECONDS * 1.07:   # passou por pouco: melhor falar um tico mais rápido que dividir
        most = MAX_SECONDS
    if total() > most:
        factor = min(1.15, total() / most * 1.005)
        segs = [change_tempo(s, factor, folder) for s in segs]
        while total() > most and len(keep) > 3:       # raro: tira falas do miolo, espaçadas
            excess = max(1, round((total() - most) / (total() / len(keep))))
            step = (len(keep) - 2) / excess
            drop = {keep[1 + int(k * step + step / 2)] for k in range(excess)}
            keep = [i for i in keep if i not in drop]
    elif total() < MIN_SECONDS:
        extra = min(350, int((MIN_SECONDS - total()) * 1000 / len(segs)) + 1)
        pauses = [p + extra for p in pauses]
        if total() < MIN_SECONDS:
            speech = sum(len(x) for x in segs)
            factor = max(.87, speech / (MIN_SECONDS * 1000 - sum(pauses)) * .995)
            segs = [change_tempo(x, factor, folder) for x in segs]
    return segs, pauses, keep


def telegram_copy(master: Path, seconds: float, folder: Path) -> Path:
    """Versão que cabe no limite do Telegram. O original em Full HD continua em shared/output."""
    if master.stat().st_size <= TELEGRAM_LIMIT:
        return master
    out = master.with_name(master.stem + "_telegram.mp4")
    kbps = int(TELEGRAM_LIMIT * 8 / seconds / 1000 * .97) - 128   # continua em Full HD
    # passthrough e mesmo formato nas duas passadas: contagem de quadros igual, senão o x264 trava
    video = ["-i", str(master), "-fps_mode", "passthrough", "-c:v", "libx264", "-preset", "slow", "-tune", "animation", "-b:v", f"{kbps}k", "-passlogfile", str(folder / "x264")]
    audio = ["-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(out)]
    try:
        limit = 120 + seconds * 12
        run_ffmpeg(["ffmpeg", "-y", *video, "-pass", "1", "-an", "-f", "mp4", str(folder / "passada1.mp4")], limit)
        run_ffmpeg(["ffmpeg", "-y", *video, "-pass", "2", *audio], limit)
    except RuntimeError as e:            # uma passada só, com teto de taxa
        print(f"[worker] Compressão em duas passadas falhou, usando uma: {str(e)[-150:]}")
        run_ffmpeg(["ffmpeg", "-y", "-i", str(master), "-c:v", "libx264", "-preset", "medium", "-b:v", f"{int(kbps * .93)}k",
                    "-maxrate", f"{int(kbps * 1.4)}k", "-bufsize", f"{kbps * 3}k", *audio])
    return out


def process_video(req: RenderRequest):
    with render_lock:
        make_video(req)


def clock(seconds: float) -> str:
    return f"{int(seconds) // 60}min{int(seconds) % 60:02d}s"


def send_script(chat_id: int, script: dict, videos: list[dict], model: str):
    """Mostra o roteiro e o visual dos personagens antes da parte demorada."""
    seconds = sum(v["seconds"] for v in videos)
    scenes = sum(len(v["shots"]) for v in videos)
    if len(videos) == 1:
        msg = [f"Roteiro pronto: {scenes} cenas, {clock(seconds)} de vídeo. Começando a animação."]
    else:
        msg = [f"Roteiro pronto: {scenes} cenas em {len(videos)} partes ({', '.join(clock(v['seconds']) for v in videos)}). Mando cada parte assim que ficar pronta."]
    if script["grown"] == "idea":
        msg.append("Era uma ideia curta, então inventei a história.")
    elif script["grown"] == "expanded":
        msg.append("Seu texto era curto para 1 minuto, então ampliei com detalhes, sem mudar os acontecimentos.")
    if script["condensed"]:
        msg.append(f"O texto é longo para {MAX_PARTS} {'parte' if MAX_PARTS == 1 else 'partes'}, então fiquei com os acontecimentos principais. "
                   "Para caber mais, aumente o MAX_PARTS no .env.")
    if seconds < 60:
        msg.append("Atenção: mesmo ampliando, ficou com menos de 1 minuto. Mande mais detalhes da história para render mais.")
    if model.startswith("qwen2.5"):
        msg.append("Dica: seu .env ainda usa o qwen2.5, que escreve mal. Troque por OLLAMA_MODEL=gemma4:12b-it-qat.")
    if not board.studio_open():
        msg.append("O estúdio está fechado, então vou desenhar no processador, bem mais devagar e com menos efeitos. "
                   "Para usar a placa de vídeo, abra http://localhost:8000/estudio no Chrome do PC. Pode ser agora, eu troco na hora.")
    mark = lambda c: "" if c.get("described") else " (visual escolhido por mim)"
    msg.append("\nPersonagens:\n" + "\n".join(f"- {summary(c)}{mark(c)}" for c in script["cast"]))
    notify(chat_id, "\n".join(msg))
    text = "\n\n".join(
        (f"PARTE {k}\n\n" if len(videos) > 1 else "") + "".join(u["text"] + ("\n\n" if u["end"] else " ") for u in v["units"]).strip()
        for k, v in enumerate(videos, 1))
    send_text_file(chat_id, "roteiro.txt", text + "\n", "Roteiro completo")


def plan_videos(script: dict, lang: str, folder: Path) -> list[dict]:
    """Narra a história e a divide em vídeos de até 2 minutos, cada um com falas, cenas e tempos."""
    units = script["units"]
    with httpx.Client(timeout=120) as client:
        segs = [speak(client, u["text"], lang, folder / f"fala_{i}.mp3") for i, u in enumerate(units)]
        segs, pauses, keep = fit_duration(segs, [u["end"] for u in units], folder)
        items = [{"unit": units[i], "seg": segs[i], "pause": pauses[i], "shots": [x for x in script["shots"] if x["unit"] == i]} for i in keep]
        story, closing = items[:-1], items[-1]          # a última fala é o "segue para mais histórias"
        size = lambda x: (len(x["seg"]) + x["pause"]) / 1000
        cuts = split_parts([size(x) for x in story], [x["unit"]["end"] for x in story], MAX_SECONDS, max(3.2, size(closing)), MIN_SECONDS)
        videos = []
        for k, (a, b) in enumerate(cuts, 1):
            part = story[a:b]
            if k == len(cuts):
                part.append(closing)
            else:
                line = teaser(lang, k + 1)
                shot = {**part[-1]["shots"][-1], "narration": line, "camera": "closeup", "action": "talk", "prop": "none"}
                part.append({"unit": {"text": line, "end": True}, "seg": speak(client, line, lang, folder / f"chamada_{k}.mp3"), "pause": 420, "shots": [shot]})
            videos.append(part)
    return [time_video(part) for part in videos]


def time_video(items: list[dict]) -> dict:
    """Monta a narração de um vídeo e calcula o tempo de cada cena, em quadros acumulados para não desalinhar."""
    narration = AudioSegment.empty()
    shots, windows, frames, frames_done = [], [], [], 0
    for x in items:
        start, spoken = len(narration) / 1000.0, len(x["seg"]) / 1000.0
        narration += x["seg"] + AudioSegment.silent(duration=x["pause"])
        weights = [len(sh["narration"]) + 4 for sh in x["shots"]]
        for k, sh in enumerate(x["shots"]):
            a = start + spoken * sum(weights[:k]) / sum(weights)
            b = start + spoken * sum(weights[:k + 1]) / sum(weights)
            shots.append(sh)
            windows.append((a, b))
            total = round((b if k < len(weights) - 1 else len(narration) / 1000.0) * FPS)
            frames.append(total - frames_done)
            frames_done = total
    narration = narration.apply_gain(-17.5 - narration.dBFS)  # voz sempre no mesmo volume
    return {"units": [x["unit"] for x in items], "shots": shots, "windows": windows, "frames": frames, "narration": narration, "seconds": frames_done / FPS}


def produce_video(chat_id: int, video: dict, lang: str, name: str, place_seed: str, tag: str, folder: Path) -> Path:
    """Desenha um vídeo e grava em shared/output em Full HD."""
    folder.mkdir()
    output_file = OUTPUT_DIR / f"{name}.mp4"
    shots, frames = video["shots"], video["frames"]
    narration_path = folder / "narration.mp3"
    video["narration"].export(narration_path, format="mp3")

    # 1. Legenda com o texto do roteiro
    ass_path = folder / "subs.ass"
    write_ass(time_words([x["narration"] for x in shots], video["windows"], listen(narration_path, lang)), ass_path, tag)

    # 2. Animação 3D das cenas
    specs = [
        {**shot, "seed": f"{idx}-{shot['narration']}", "placeSeed": place_seed, "duration": frames[idx] / FPS}
        for idx, shot in enumerate(shots)
    ]
    print(f"[worker] {tag or 'Vídeo único'}: animando {len(specs)} cenas ({video['seconds']:.0f} s de vídeo)...")
    began, told = time.monotonic(), []

    def progress(done: int, total: int):
        print(f"[worker] Animação: {done * 100 // total}%")
        spent = time.monotonic() - began
        if not told and done / total >= .1:   # um aviso só por vídeo, quando já dá para estimar
            told.append(True)
            left = spent / done * (total - done)
            if left > 90:
                notify(chat_id, f"{'Animando' if not tag else 'Animando a ' + tag.lower()}. Faltam uns {round(left / 60) or 1} min.")

    # 3. Junta as cenas
    clips = animate(specs, frames, FPS, folder, progress)
    clip_list = folder / "clips.txt"
    clip_list.write_text("".join(f"file '{c}'\n" for c in clips), encoding="utf-8")
    concat_video = folder / "concat.mp4"
    run_ffmpeg(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(clip_list), "-c", "copy", str(concat_video)])

    # 4. Junta vídeo, legenda, narração e música:
    music_path = pick_music()
    subs = f"ass={ass_path}:fontsdir={FONTS_DIR}"
    if music_path:
        run_ffmpeg([
            "ffmpeg", "-y",
            "-i", str(concat_video),
            "-i", str(narration_path),
            "-stream_loop", "-1", "-i", str(music_path),
            "-filter_complex",
            f"[0:v]{subs}[v];[2:a]volume=0.14[bgm];[1:a][bgm]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95:level=false[a]",
            "-map", "[v]", "-map", "[a]",
            "-c:v", "libx264", "-preset", "medium", "-crf", "18",
            "-c:a", "aac", "-b:a", "192k",
            "-movflags", "+faststart",
            str(output_file),
        ])
    else:
        run_ffmpeg([
            "ffmpeg", "-y",
            "-i", str(concat_video),
            "-i", str(narration_path),
            "-vf", subs,
            "-map", "0:v", "-map", "1:a",
            "-c:v", "libx264", "-preset", "medium", "-crf", "18",
            "-c:a", "aac", "-b:a", "192k",
            "-movflags", "+faststart",
            str(output_file),
        ])

    return output_file


def deliver(req: RenderRequest, output_file: Path, seconds: float, tag: str, folder: Path):
    """Entrega o vídeo ao n8n, que envia no Telegram."""
    to_send = telegram_copy(output_file, seconds, folder)
    print(f"[worker] Vídeo pronto: {output_file.name} ({clock(seconds)})")
    lines = [f"{tag.capitalize()} pronta."] if tag else []
    if to_send != output_file:
        lines.append(f"O original, sem a compressão do Telegram, está em shared/output/{output_file.name}")
    if lines:
        notify(req.chat_id, " ".join(lines))
    try:
        httpx.post(
            req.callback_url,
            json={"chat_id": req.chat_id, "file_path": str(to_send)},
            timeout=30,
        ).raise_for_status()
    except Exception as e:
        print(f"[worker] Callback do n8n falhou: {e}")
        notify(req.chat_id, f"O vídeo ficou pronto, mas o n8n não respondeu. Pegue em shared/output/{output_file.name}")


def script_log(chat_id: int):
    """Registra cada etapa do roteiro e, se demorar, conta no Telegram em que pé está."""
    said = time.monotonic()

    def log(message: str):
        nonlocal said
        print(f"[roteiro] {message}", flush=True)
        if re.match(r"(Parte|Cenas dirigidas)", message) and time.monotonic() - said > 420:
            said = time.monotonic()
            notify(chat_id, f"Ainda no roteiro. {message}.")
    return log


def make_video(req: RenderRequest):
    job_id = uuid.uuid4().hex[:10]
    tmp_dir = Path(tempfile.mkdtemp(prefix=f"roblox_{job_id}_"))
    where = ""
    try:
        model = req.model or OLLAMA_MODEL
        script = write_script(req.text, model, OLLAMA_URL, req.lang, cache=SHARED_DIR / "cache",
                              log=script_log(req.chat_id), warn=lambda m: notify(req.chat_id, m))
        videos = plan_videos(script, req.lang, tmp_dir)
        send_script(req.chat_id, script, videos, model)
        for k, video in enumerate(videos, 1):
            many = len(videos) > 1
            where = f" (parte {k} de {len(videos)})" if many else ""
            folder = tmp_dir / f"parte_{k}"
            name = f"video_{job_id}" + (f"_parte{k}" if many else "")
            output_file = produce_video(req.chat_id, video, req.lang, name, job_id, label(req.lang, k, len(videos)) if many else "", folder)
            deliver(req, output_file, video["seconds"], f"parte {k} de {len(videos)}" if many else "", folder)
            shutil.rmtree(folder, ignore_errors=True)
        if script["progress"]:                       # mesmo texto de novo = história escrita do zero
            script["progress"].unlink(missing_ok=True)
    except Exception as e:
        print(f"[worker] Erro no job {job_id}{where}: {e}")
        notify(req.chat_id, f"Erro ao fazer o vídeo{where}: {e}")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


@app.post("/render", status_code=202)
def render_video(req: RenderRequest, background_tasks: BackgroundTasks):
    if req.lang not in LANG_LABEL:   # workflow antigo não repassa o idioma
        raise HTTPException(422, "O idioma não chegou. Importe de novo o n8n-workflow.json do projeto e clique em Publish.")
    background_tasks.add_task(process_video, req)
    return {"status": "accepted"}


@app.post("/notify")
def notify_user(req: NotifyRequest):
    """Usado pelo n8n para avisar no Telegram quando um passo do fluxo falha."""
    notify(req.chat_id, req.text)
    return {"status": "ok"}
