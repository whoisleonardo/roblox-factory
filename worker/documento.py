"""Lê a história de um arquivo .pdf, .md ou .txt e devolve texto limpo, um parágrafo por linha."""
import io
import logging
import re
from collections import Counter

from pypdf import PdfReader

logging.getLogger("pypdf").setLevel(logging.CRITICAL)

EXTENSIONS = (".pdf", ".md", ".markdown", ".txt")
MAX_BYTES = 20 * 1024 * 1024   # limite de download da API de bots do Telegram
BULLET = re.compile(r"^\s*(?:[-*+•●▪◦–—]|\d{1,2}[.)])\s+")
# "Nome: descrição" ou "- Nome: descrição" abre linha nova mesmo no meio de um parágrafo quebrado
KEYED = re.compile(r"^\s*(?:[-*+•●▪◦–—]\s*)?\**[A-ZÀ-Ý][^:.!?\n]{0,48}\**\s*:")


class DocumentError(Exception):
    """Mensagem pronta para mostrar ao usuário."""


def read_document(name: str, data: bytes) -> str:
    low = name.lower()
    if low.endswith(".pdf"):
        text = _pdf(data)
    elif low.endswith(EXTENSIONS):
        text = _markdown(_decode(data))
    else:
        raise DocumentError("Só consigo ler .pdf, .md e .txt.")
    if len(re.findall(r"\w+", text)) < 5:
        raise DocumentError(
            "Não achei texto nesse arquivo. Se for um PDF escaneado (foto da página), mande como texto, .md ou .txt.")
    return text


def _decode(data: bytes) -> str:
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return data.decode("utf-16", "replace")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", "replace")


def _pdf(data: bytes) -> str:
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            raise DocumentError("Esse PDF tem senha. Mande uma versão sem senha.")
        pages = [[ln.strip() for ln in (p.extract_text() or "").splitlines()] for p in reader.pages]
    except DocumentError:
        raise
    except Exception as e:
        raise DocumentError(f"Não consegui abrir esse PDF ({type(e).__name__}).")
    # cabeçalho e rodapé: a mesma linha em várias páginas
    edges = Counter(ln for p in pages for ln in {*[x for x in p if x][:2], *[x for x in p if x][-2:]})
    repeated = {ln for ln, n in edges.items() if n >= 2 and n >= len(pages) * .5 and len(ln) < 90 and not ln.endswith((".", "!", "?"))}
    lines = [ln for p in pages for ln in p
             if ln not in repeated and not re.fullmatch(r"(?:p[áa]g(?:ina)?\.?\s*)?\d{1,4}(?:\s*(?:/|de|of)\s*\d{1,4})?", ln, re.I)]
    return _reflow(lines)


def _reflow(lines: list[str]) -> str:
    """Junta as linhas que o PDF quebrou no meio da frase."""
    width = max((len(ln) for ln in lines), default=0)
    out: list[str] = []
    fresh, last_line = True, ""
    for ln in lines:
        if not ln:
            # o PDF às vezes põe linha vazia no meio da frase; só separa se a frase acabou
            fresh = not out or bool(re.search(r"[.!?…:”\"]$", out[-1])) or len(out[-1]) < width * .5
            continue
        starts = BULLET.match(ln) or KEYED.match(ln)
        wrapped = bool(out) and len(last_line) >= width * .6 and not re.search(r"[.!?…:]$", out[-1])
        small = bool(out) and ln[0].islower()
        if not fresh and not starts and out and (wrapped or small):
            glue = "" if re.search(r"[a-zà-ÿ]-$", out[-1]) and small else " "
            out[-1] = (out[-1][:-1] if glue == "" else out[-1]) + glue + ln
        else:
            out.append(ln)
        last_line, fresh = ln, False
    return "\n".join(out)


def _markdown(text: str) -> str:
    """Tira a marcação e mantém só '#' de título, que serve para achar as seções."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"\A---\n.*?\n---\n", "", text, flags=re.S)
    text = re.sub(r"```.*?```|<!--.*?-->", "", text, flags=re.S)
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"</?[a-zA-Z][^>]*>", "", text)
    lines = []
    for ln in text.split("\n"):
        if re.fullmatch(r"\s*(?:[-*_]\s*){3,}|\s*\|?[\s:|-]*-{3}[\s:|-]*", ln):
            lines.append("")
            continue
        if ln.strip().startswith("|"):                       # tabela: "| Violet | cabelo castanho |"
            cells = [c.strip() for c in ln.strip().strip("|").split("|")]
            ln = f"{cells[0]}: {', '.join(c for c in cells[1:] if c)}" if len(cells) > 1 else cells[0]
        ln = re.sub(r"^\s*>+\s?", "", ln)
        ln = re.sub(r"(\*\*|__)(.+?)\1", r"\2", ln)
        ln = re.sub(r"(?<!\w)[*_](\S(?:.*?\S)?)[*_](?!\w)", r"\1", ln)
        lines.append(ln.replace("`", "").rstrip())
    # em Markdown, uma linha simples continua o parágrafo; linha vazia separa
    out: list[str] = []
    fresh = True
    for ln in lines:
        s = ln.strip()
        if not s:
            fresh = True
        elif fresh or s.startswith("#") or BULLET.match(ln) or KEYED.match(s) or out[-1].startswith("#"):
            out.append(s)
            fresh = False
        else:
            out[-1] += " " + s
    return "\n".join(out)
