"""Conversa com o Ollama: resposta com tamanho limitado, sem travar, e retomada de onde parou."""
import hashlib
import json
import re
import time
from pathlib import Path
from typing import Callable

import httpx

FIRST_TOKEN = 420       # segundos: carregar 7 GB do disco e ler o pedido pode demorar
STALL = 120             # segundos sem nenhuma palavra nova depois que começou
CALL_LIMIT = 900        # segundos no total por resposta; o que já foi escrito é aproveitado
KEEP_DAYS = 3


class ModelDown(RuntimeError):
    """O Ollama não responde. Não adianta seguir com o roteiro."""


class BadAnswer(RuntimeError):
    """O modelo respondeu, mas nada que dê para usar. Quem chamou decide se dá para continuar sem."""


def salvage(content: str) -> dict | None:
    """Resposta cortada no meio: aproveita os itens que ficaram completos ({"shots": [{...}, {...}, {..)."""
    for m in list(re.finditer(r"\}", content))[::-1][:40]:
        try:
            data = json.loads(content[:m.end()] + "]}")
        except json.JSONDecodeError:
            continue
        if isinstance(data, dict) and any(isinstance(v, list) and v for v in data.values()):
            return data
    return None


def looping(text: str) -> int | None:
    """O modelo entrou em repetição? Devolve onde ela começa."""
    m = re.search(r"(.{12,240}?)\1{3,}", text[-1400:], re.S) or re.search(r"(\b\w+\W+)\1{11,}", text[-1400:])
    return max(0, len(text) - 1400) + m.end(1) if m else None


def whole_sentences(text: str) -> str:
    """Texto interrompido: fica até a última frase completa."""
    ends = [m.end() for m in re.finditer(r"[.!?…][\"”’]?(?=\s|$)", text)]
    return text[:ends[-1]] if ends else ""


class Model:
    def __init__(self, url: str, name: str, cache_dir: Path | None = None, job: str = "", log: Callable = print, warn: Callable = lambda m: None):
        self.url, self.name, self.log, self.warn = url, name, log, warn
        self.checked = False
        self.tokens = self.seconds = 0.0
        self.file, self.done = None, {}
        if cache_dir and job:
            cache_dir.mkdir(parents=True, exist_ok=True)
            for old in cache_dir.glob("roteiro_*.json"):
                if time.time() - old.stat().st_mtime > KEEP_DAYS * 86400:
                    old.unlink(missing_ok=True)
            self.file = cache_dir / f"roteiro_{hashlib.sha256(f'{name}|{job}'.encode()).hexdigest()[:16]}.json"
            try:
                self.done = json.loads(self.file.read_text("utf-8"))
                log(f"Retomando: {len(self.done)} respostas já estavam prontas.")
            except (OSError, ValueError):
                self.done = {}

    # ------------------------------------------------------------------ pedidos
    def ask(self, system: str, user: str, schema: dict | None, temperature: float, limit: int = 1600):
        """limit = máximo de tokens da resposta. Sem ele, um modelo em repetição escreve para sempre."""
        key = hashlib.sha256(json.dumps([system, user, schema, temperature]).encode()).hexdigest()[:24]
        if key in self.done:
            return self.done[key]
        error, silent = None, True
        for attempt in range(3):
            try:
                answer = self._answer(system, user, schema, temperature + attempt * .15, limit)
                self.done[key] = answer
                self._save()
                return answer
            except ValueError as e:
                error, silent = e, False
                self.log(f"Tentando de novo: {e}")
            except httpx.TransportError as e:
                error = e
                self.log(f"Tentando de novo: {type(e).__name__} {e}")
                if attempt == 0 and not isinstance(e, httpx.ConnectError):
                    self.warn("O modelo travou. Vou recarregar e tentar de novo.")
                self.unload()                    # recarregar o modelo destrava e reavalia a memória da placa
                time.sleep(3)
        if silent:
            if isinstance(error, httpx.ConnectError):
                raise ModelDown("O Ollama está desligado. Rode o iniciar.bat e mande a história de novo.")
            raise ModelDown("O Ollama parou de responder. Reinicie com \"docker restart ollama\" e mande o mesmo texto de novo: eu continuo de onde parei.")
        raise BadAnswer(f"O modelo falhou 3 vezes: {error}")

    def _answer(self, system, user, schema, temperature, limit):
        body = {
            "model": self.name, "stream": True, "think": False,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "options": {"num_ctx": 8192, "num_predict": limit, "temperature": temperature, "repeat_penalty": 1.08},
        }
        if schema:
            body["format"] = schema
        for _ in range(3):
            status, text, cut = self._stream(body, bool(schema))
            if status == 404:
                self._pull()
            elif status == 400 and "think" in text and "think" in body:
                body.pop("think")
            else:
                break
        if status != 200:
            raise ValueError(f"Ollama respondeu {status}: {text[:200]}")
        text = re.sub(r"<think>.*?(?:</think>|$)", "", text, flags=re.S).strip()
        if schema:
            try:
                return json.loads(text)
            except json.JSONDecodeError:
                data = salvage(text)
                if not data:
                    raise ValueError("o modelo devolveu uma resposta incompleta")
                self.log("Resposta cortada, aproveitei a parte completa.")
                return data
        text = whole_sentences(text) if cut else text
        if not text:
            raise ValueError("o modelo não escreveu nada")
        return text

    def _stream(self, body: dict, is_json: bool) -> tuple[int, str, bool]:
        """Lê a resposta palavra por palavra. Devolve (status, texto, foi interrompida)."""
        start, text, size, cut = time.monotonic(), "", 0, False
        # o limite de leitura vale entre um pedaço e outro, então não conta o tempo total
        with httpx.Client(timeout=httpx.Timeout(30, read=FIRST_TOKEN)) as client, client.stream("POST", f"{self.url}/api/chat", json=body) as resp:
            if resp.is_error:
                return resp.status_code, resp.read().decode("utf-8", "replace"), False
            last = time.monotonic()
            for line in resp.iter_lines():
                if not line.strip():
                    continue
                now, data = time.monotonic(), json.loads(line)
                if data.get("error"):
                    raise ValueError(f"Ollama: {str(data['error'])[:200]}")
                text += (data.get("message") or {}).get("content") or ""
                if data.get("done"):
                    cut = data.get("done_reason") == "length"
                    self.tokens += data.get("eval_count") or 0
                    self.seconds += (data.get("eval_duration") or 0) / 1e9
                    break
                if text and now - last > STALL or now - start > CALL_LIMIT:
                    self.log("Resposta lenta demais, sigo com o que já veio.")
                    cut = True
                    break
                last = now
                if len(text) - size > 160:
                    size = len(text)
                    if is_json and not text[-160:].strip():
                        cut = True               # só espaços em branco: travou dentro do JSON
                        break
                    at = None if is_json else looping(text)
                    if at is not None:
                        self.log("O modelo começou a se repetir, cortei.")
                        text, cut = text[:at], True
                        break
        if not self.checked:
            self.checked = True
            self._check_gpu()
        return 200, text, cut

    # ------------------------------------------------------------------ manutenção
    def _check_gpu(self):
        """Avisa quando o modelo não coube inteiro na placa: é a causa mais comum de lentidão."""
        try:
            running = httpx.get(f"{self.url}/api/ps", timeout=10).json().get("models", [])
            m = next(x for x in running if self.name in (x.get("name"), x.get("model"), str(x.get("name")).removesuffix(":latest")))
            total, on_gpu = m["size"], m.get("size_vram", 0)
        except (httpx.HTTPError, ValueError, KeyError, StopIteration, AttributeError):
            return
        share = on_gpu / total if total else 1
        self.log(f"Modelo na placa de vídeo: {share:.0%}")
        if share < .9:
            self.warn(f"Só {share:.0%} do modelo coube na placa de vídeo, então o roteiro vai demorar bem mais. "
                      "Feche jogos e programas que usam a placa. Se continuar, use OLLAMA_MODEL=gemma4:e4b-it-qat no .env, que é menor.")

    def _pull(self):
        self.log(f"Baixando o modelo {self.name}, só na primeira vez...")
        resp = httpx.post(f"{self.url}/api/pull", json={"model": self.name, "stream": False}, timeout=3600)
        if resp.is_error:
            raise ModelDown(f"Não consegui baixar o modelo {self.name}. Confira o OLLAMA_MODEL no .env. ({resp.text[:150]})")

    def unload(self):
        """Tira o modelo da placa de vídeo para sobrar memória para a animação."""
        try:
            httpx.post(f"{self.url}/api/generate", json={"model": self.name, "keep_alive": 0}, timeout=20)
        except httpx.HTTPError:
            pass

    def _save(self):
        if self.file:
            try:
                tmp = self.file.with_suffix(".tmp")
                tmp.write_text(json.dumps(self.done, ensure_ascii=False), "utf-8")
                tmp.replace(self.file)
            except OSError as e:
                self.log(f"Não consegui guardar o progresso: {e}")

    def finish(self):
        """Roteiro pronto. O progresso guardado só é apagado depois que os vídeos forem entregues."""
        if self.seconds:
            self.log(f"Velocidade do modelo: {self.tokens / self.seconds:.0f} tokens por segundo")
        self.unload()
