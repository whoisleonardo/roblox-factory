"""Legenda palavra a palavra. O texto vem do roteiro; o Whisper só ajuda no tempo, então os nomes saem certos."""
import re
import unicodedata
from difflib import SequenceMatcher
from pathlib import Path

HEADER = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: TikTok,Montserrat ExtraBold,92,&H00FFFFFF,&H00FFFFFF,&H00140F12,&H90000000,0,0,0,0,100,100,0,0,1,9,4,5,40,40,40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
MAX_CHARS = 14


def norm(w: str) -> str:
    w = unicodedata.normalize("NFKD", w.lower())
    return "".join(c for c in w if c.isalnum())


def time_words(lines: list[str], windows: list[tuple[float, float]], heard: list[tuple[float, float, str]]):
    """Devolve [(cena, início, fim, palavra)] usando o texto do roteiro."""
    words = []
    for i, (line, (a, b)) in enumerate(zip(lines, windows)):
        toks = line.split()
        weight = [len(norm(t)) + 2 + (3 if t[-1] in ".,!?;:" else 0) for t in toks]
        pos, total = 0, sum(weight) or 1
        for t, w in zip(toks, weight):
            words.append([i, a + (b - a) * pos / total, 0, t])
            pos += w
    sm = SequenceMatcher(None, [norm(w[3]) for w in words], [norm(h[2]) for h in heard], autojunk=False)
    for m in sm.get_matching_blocks():
        for k in range(m.size):
            a, b = windows[words[m.a + k][0]]
            start = heard[m.b + k][0]
            if a - .1 <= start <= b:
                words[m.a + k][1] = max(a, start)
    for k in range(1, len(words)):
        words[k][1] = max(words[k][1], words[k - 1][1] + .05)
    for k, w in enumerate(words):
        nxt = words[k + 1][1] if k + 1 < len(words) and words[k + 1][0] == w[0] else windows[w[0]][1]
        w[2] = max(nxt, w[1] + .05)
    return words


def fmt(seconds: float) -> str:
    cs = round(seconds * 100)
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def write_ass(words, path: Path, tag: str = ""):
    groups, cur = [], []
    for w in words:
        size = sum(len(x[3]) + 1 for x in cur) + len(w[3])
        if cur and (cur[-1][0] != w[0] or len(cur) == 3 or size > MAX_CHARS or cur[-1][3][-1] in ".,!?;:"):
            groups.append(cur)
            cur = []
        cur.append(w)
    if cur:
        groups.append(cur)
    out = [HEADER]
    if tag:                              # "PARTE 1 DE 3", no alto, nos primeiros segundos
        out.append(f"Dialogue: 1,{fmt(0)},{fmt(3.5)},TikTok,,0,0,0,,{{\\pos(540,330)\\fs76\\c&H29D5FF&\\fad(150,350)}}{tag}\n")
    for g in groups:
        texts = [re.sub(r"[{}\\]", "", w[3]).strip('"“”‘’.,;:').upper() for w in g]
        width = len(" ".join(texts))
        fs = rf"\fs{int(92 * MAX_CHARS / width)}" if width > MAX_CHARS else ""
        for k, w in enumerate(g):
            pop = r"\fscx82\fscy82\t(0,90,\fscx106\fscy106)\t(90,150,\fscx100\fscy100)" if k == 0 else ""
            body = " ".join(rf"{{\c&H29D5FF&}}{t}{{\c&HFFFFFF&}}" if j == k else t for j, t in enumerate(texts))
            out.append(f"Dialogue: 0,{fmt(w[1])},{fmt(w[2])},TikTok,,0,0,0,,{{\\pos(540,1400){fs}{pop}}}{body}\n")
    path.write_text("".join(out), encoding="utf-8")
