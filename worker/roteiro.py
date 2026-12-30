"""Transforma o texto do usuário em roteiro de cenas, trecho por trecho, sem perder fatos nem nomes."""
import json
import math
import re
from difflib import SequenceMatcher
from typing import Callable

import httpx

from aparencia import plain, read_look, split_text

PLACES = ["castle", "hall", "library", "classroom", "arena", "forest", "mountain", "town", "room", "battlefield", "cave", "camp", "sky"]
TIMES = ["day", "sunset", "night", "storm"]
ACTIONS = ["talk", "walk", "run", "fight", "point", "argue", "cheer", "cry", "shock", "fall", "kneel", "read", "magic", "sneak", "hug", "fly"]
EMOTIONS = ["neutral", "happy", "sad", "angry", "scared", "shocked", "determined", "smirk", "suspicious"]
CAMERAS = ["medium", "closeup", "wide", "low", "orbit", "push"]
PROPS = ["none", "egg", "sword", "letter", "key", "potion", "flower", "phone", "map", "crystal", "ring", "box", "torch"]
EFFECTS = ["none", "lightning", "fire", "sparkles", "rain", "snow", "smoke", "dark", "magic", "hearts"]
COLORS = ["black", "white", "gray", "silver", "red", "blue", "navy", "green", "yellow", "orange", "purple", "pink", "brown", "gold", "teal"]
EYES = ["brown", "blue", "green", "gray", "gold", "black", "purple", "red"]
ACCESSORIES = ["glasses", "crown", "beard", "mustache", "scar", "cape", "hood", "hat", "eyepatch", "necklace", "headband", "freckles", "horns", "pointed_ears"]
HAIR = ["black", "brown", "blonde", "ginger", "gray", "silver", "white", "red", "blue", "pink", "purple"]

LANGS = {   # wps = palavras por segundo da narração, medido com a voz padrão
    "en": {"name": "English", "end": "Follow for more stories like this.", "wps": 3.6},
    "pt": {"name": "Brazilian Portuguese", "end": "Segue para mais histórias como essa.", "wps": 3.4},
}
MIN_SECONDS = 61            # o vídeo final nunca fica abaixo disso (ver encaixe de duração em main.py)
MAX_SECONDS = 298
PLAN_SECONDS = (85, 275)    # faixa que o roteiro mira, com folga dos dois lados
SHOT_WORDS = 11
IDEA_WORDS = 60             # abaixo disso é só uma ideia: o modelo escreve a história antes
FULL_WORDS = 230            # entre os dois, o texto é ampliado para passar de 1 minuto
MAX_STORY_WORDS = 40000


def _enum(values):
    return {"type": "string", "enum": values}


def _obj(props):
    return {"type": "object", "required": list(props), "properties": props}


CAST_SCHEMA = _obj({"cast": {"type": "array", "minItems": 1, "maxItems": 14, "items": _obj({
    "name": {"type": "string"},
    "kind": _enum(["human", "dragon", "monster", "animal"]),
    "gender": _enum(["female", "male"]),
    "age": _enum(["adult", "child"]),
    "role": _enum(["student", "warrior", "soldier", "leader", "royal", "mage", "civilian"]),
    "skin": _enum(["light", "tan", "brown", "dark", "pale"]),
    "hairColor": _enum(HAIR),
    "hairStyle": _enum(["short", "long", "spiky", "bun", "curly", "ponytail", "braid", "bald"]),
    "eyes": _enum(EYES),
    "height": _enum(["average", "short", "tall"]),
    "outfit": _enum(COLORS),
    "outfitStyle": _enum(["uniform", "armor", "dress", "robe", "jacket", "casual", "suit"]),
    "accessories": {"type": "array", "maxItems": 3, "items": _enum(ACCESSORIES)},
})}})


def shots_schema(names, low, high):
    return _obj({"shots": {"type": "array", "minItems": low, "maxItems": high, "items": _obj({
        "narration": {"type": "string"},
        "actors": {"type": "array", "maxItems": 3, "items": _enum(names)},
        "place": _enum(PLACES), "time": _enum(TIMES), "action": _enum(ACTIONS),
        "emotion": _enum(EMOTIONS), "camera": _enum(CAMERAS), "effect": _enum(EFFECTS), "prop": _enum(PROPS),
    })}})


def ask(url: str, model: str, system: str, user: str, schema: dict | None, temperature: float) -> dict | str:
    body = {
        "model": model, "stream": False,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "options": {"num_ctx": 8192, "temperature": temperature},
    }
    if schema:
        body["format"] = schema
    resp = httpx.post(f"{url}/api/chat", json=body, timeout=900)
    if resp.is_error:
        raise RuntimeError(f"Ollama respondeu {resp.status_code}: {resp.text[:200]}")
    content = resp.json()["message"]["content"]
    if not schema:
        return content.strip()
    try:
        return json.loads(content)
    except json.JSONDecodeError:
        raise ValueError("o modelo devolveu um roteiro incompleto")


def stems(text: str) -> set[str]:
    return {w[:5] for w in re.findall(r"[a-z0-9]+", plain(text)) if len(w) > 3}


def split_sentences(text: str) -> list[tuple[str, bool]]:
    """Frases do texto; o bool marca fim de parágrafo."""
    out = []
    for par in re.split(r"\n+", text.strip()):
        parts = [p.strip() for p in re.split(r"(?<=[.!?…])\s+", par) if p.strip()]
        out += [(p, i == len(parts) - 1) for i, p in enumerate(parts)]
    return out


def drop_repeats(sentences):
    """Tira do fim de um texto curto as frases que só recapitulam o que já foi contado."""
    total = sum(len(s.split()) for s, _ in sentences)
    if total > 700:                      # em texto longo, vocabulário repetido não quer dizer frase repetida
        return sentences
    seen, out, pos = set(), [], 0
    for sent, end in sentences:
        st = stems(sent)
        tail = pos > total * .65
        pos += len(sent.split())
        if tail and (sent.endswith(":") or (len(st) >= 3 and len(st & seen) / len(st) >= .75)):
            continue
        seen |= st
        out.append((sent, end))
    return out


def split_passages(text: str, count: int) -> list[str]:
    """Divide a história em cerca de `count` trechos, sem cortar frases."""
    sentences = drop_repeats(split_sentences(text))
    total = sum(len(s.split()) for s, _ in sentences)
    target = max(34, total / count)
    out, cur = [], []
    for sent, end in sentences:
        cur.append(sent)
        words = sum(len(s.split()) for s in cur)
        if words >= target or (end and words >= target * .6):
            out.append(" ".join(cur))
            cur = []
    if cur:
        tail = " ".join(cur)
        if out and len(tail.split()) < 15:
            out[-1] += " " + tail
        else:
            out.append(tail)
    return out


def name_keys(names: list[str]) -> dict[str, list[str]]:
    """Partes que identificam cada nome. Sobrenome de família não conta: 'Vale' não pode chamar a mãe e a filha."""
    split = {n: [p for p in re.findall(r"[a-z0-9]+", plain(n)) if len(p) > 2 and p not in ("the", "das", "dos", "del")] or [plain(n)] for n in names}
    return {n: [p for p in ps if sum(p in q for q in split.values()) == 1] or [plain(n)] for n, ps in split.items()}


def mentions(keys: list[str], text: str) -> bool:
    hay = plain(text)
    return any(re.search(rf"(?<![a-z0-9]){re.escape(k)}(?![a-z0-9])", hay) for k in keys)


def fix_names(line: str, cast: list[dict], source: str) -> str:
    """Corrige grafia de nomes que o modelo errou (Zaden -> Xaden)."""
    parts = {p for c in cast for p in c["name"].split() if len(p) > 2}
    known = plain(source)

    def repl(m):
        w = m.group(0)
        if w in parts or re.search(rf"\b{re.escape(plain(w))}\b", known):
            return w
        best = max(parts, key=lambda p: SequenceMatcher(None, plain(p), plain(w)).ratio(), default=None)
        return best if best and SequenceMatcher(None, plain(best), plain(w)).ratio() >= .75 else w

    return re.sub(r"\b[A-ZÀ-Ý][\wÀ-ÿ]{3,}\b", repl, line)


def same_person(a: str, b: str) -> bool:
    pa, pb = set(plain(a).split()), set(plain(b).split())
    return pa <= pb or pb <= pa


DEFAULTS = {"kind": "human", "gender": "female", "age": "adult", "role": "civilian", "skin": "light", "hairColor": "brown",
            "hairStyle": "short", "outfit": "blue", "accessories": []}


def make_cast(ask_, story: str, looks: dict[str, str]) -> list[dict]:
    """Elenco: o modelo lista quem aparece; as descrições do usuário mandam no visual."""
    system = (
        "You are the casting director of a blocky 3D animated short. List every character that appears in the text: "
        "people, dragons, creatures. Copy each name EXACTLY as written; for unnamed groups use a short label from the text. "
        "Follow every physical detail given. When nothing is said, choose looks that fit the role and make each character easy to tell apart "
        "(different hair and outfit colors), with no accessories. For dragons and animals, outfit is the body color. Most important characters first.")
    words = story.split()
    parts = [" ".join(words[i:i + 2200]) for i in range(0, len(words), 2200)]
    given = "\n".join(f"{n}: {d}" for n, d in looks.items())
    found: list[dict] = []
    for part in parts:
        text = (f"Character descriptions:\n{given[:6000]}\n\n" if given else "") + f"Story:\n{part}"
        for c in ask_(system, text, CAST_SCHEMA, .2).get("cast", []):
            c["name"] = re.sub(r"\s+", " ", str(c.get("name", ""))).strip(" .:*")
            if not c["name"] or not mentions(name_keys([c["name"]])[c["name"]], story + "\n" + given):
                continue
            old = next((x for x in found if same_person(x["name"], c["name"])), None)
            if old:
                old["seen"] += 1
                if len(c["name"]) > len(old["name"]):
                    old["name"] = c["name"]
            else:
                found.append({**c, "seen": 1})
    cast = []
    for name, desc in looks.items():     # quem foi descrito entra sempre, com o nome que o usuário usou
        base = next((x for x in found if same_person(x["name"], name)), None)
        if base:
            found.remove(base)
        look = read_look(desc)
        c = {**DEFAULTS, **(base or {}), **look, "name": name, "described": True}
        if "accessories" not in look:
            c["accessories"] = []        # não inventa enfeite em quem o usuário descreveu
        cast.append(c)
    # sobra lugar para os outros, dos mais presentes para os menos
    story_plain = plain(story)
    found.sort(key=lambda c: -sum(story_plain.count(k) for k in name_keys([c["name"]])[c["name"]]))
    cast += [{**DEFAULTS, **c} for c in found[:max(0, 22 - len(cast))]]
    if not cast:
        raise RuntimeError("Não encontrei personagens no texto. Diga quem participa da história.")
    for c in cast:
        c.pop("seen", None)
        if c["kind"] in ("dragon", "animal"):
            c["accessories"] = []
    return cast


def longer_story(ask_, text: str, language: str, invented: bool, log) -> str:
    """Ideia curta vira história; texto curto é ampliado. Os dois precisam render mais de 1 minuto."""
    if invented:
        system = (
            f"You write absurd, dramatic viral short stories in {language}, set in a town with one strange rule. "
            "From the user's idea write ONE story of about 400 words, in short sentences, plain text without titles. "
            "Give every character a name. Start with the strange rule, escalate every sentence, add a twist and a satisfying ending.")
    else:
        system = (
            f"Rewrite the user's story in {language} as a fuller version of about 400 words, in short sentences, plain text without titles. "
            "Keep every fact, name and the order of events exactly. You may add what the characters feel, see and say, "
            "but no new plot events, no new characters and no different ending.")
    best = ""
    for attempt in range(3):
        extra = f"\n\nYour last version had only {len(best.split())} words. Write at least 380 words." if attempt else ""
        got = ask_(system, text + extra, None, .8 if invented else .5)
        if len(got.split()) > len(best.split()):
            best = got
        if len(best.split()) >= 320:
            break
    log(f"História com {len(best.split())} palavras.")
    return best


def clean_shot(shot: dict, cast: list[dict], keys: dict, source: str) -> dict | None:
    line = re.sub(r"\s+", " ", str(shot.get("narration", ""))).strip().strip('"')
    if not line:
        return None
    shot["narration"] = line = fix_names(line, cast, source)
    by_name = {c["name"]: c for c in cast}
    named = [c["name"] for c in cast if mentions(keys[c["name"]], line)]
    # quem a narração cita aparece primeiro; no máximo 3 pessoas e 2 dragões
    order = list(dict.fromkeys(named + [n for n in shot.get("actors", []) if n in by_name]))
    dragons = [n for n in order if by_name[n]["kind"] == "dragon"][:2]
    others = [n for n in order if by_name[n]["kind"] != "dragon"][:2 if dragons else 3]
    shot["actors"] = [by_name[n] for n in others + dragons]
    if shot.get("action") == "fly" and not dragons:
        shot["action"] = "talk"
    if shot.get("action") == "hug" and len(others) < 2:
        shot["action"] = "talk"
    return shot


def write_script(text: str, model: str, url: str, lang: str = "en", log: Callable[[str], None] = print) -> dict:
    lang = lang if lang in LANGS else "en"
    language, wps = LANGS[lang]["name"], LANGS[lang]["wps"]

    def ask_(system, user, schema, temp):
        for attempt in range(3):
            try:
                return ask(url, model, system, user, schema, temp + attempt * .15)
            except (ValueError, httpx.TransportError) as e:   # JSON cortado ou conexão caiu
                log(f"Tentando de novo: {e}")
                error = e
        raise RuntimeError(f"O modelo falhou 3 vezes: {error}")

    story, looks = split_text(text)
    if looks:
        log(f"Aparência descrita para: {', '.join(looks)}")
    words = len(story.split())
    if words > MAX_STORY_WORDS:
        raise RuntimeError(f"O texto tem {words} palavras e o limite é {MAX_STORY_WORDS}. Mande em partes, um capítulo por vez, por exemplo.")
    if not words and not looks:
        raise RuntimeError("Não achei uma história no que você mandou.")
    grown = None
    if words < FULL_WORDS:
        grown = "idea" if words < IDEA_WORDS else "expanded"
        who = "\n\nCharacters: " + "; ".join(f"{n} ({d[:160]})" for n, d in looks.items()) if looks else ""
        story = longer_story(ask_, story + who, language, grown == "idea", log)
        words = len(story.split())

    cast = make_cast(ask_, story, looks)
    names = [c["name"] for c in cast]
    keys = name_keys(names)

    # quantas cenas a história pede, dentro da faixa de duração
    per_shot = SHOT_WORDS / wps + .15
    low, high = (round(x / per_shot) for x in PLAN_SECONDS)
    budget = min(high, max(low, round(words / SHOT_WORDS)))
    passages = split_passages(story, max(3, min(26, math.ceil(budget / 3.4))))
    total = sum(len(p.split()) for p in passages)
    dense = total / budget > 20          # muito texto para 5 minutos: precisa escolher
    log(f"{len(cast)} personagens, {len(passages)} trechos, cerca de {budget} cenas.")

    rule = (
        "1. The passage is longer than the space. Keep the events that move the story: who does what, why, and what changes because of it. "
        "Skip side details, keep the order, never invent events.\n" if dense else
        "1. Tell ONLY what the passage says, in the same order. Never invent events, and never skip a fact, name or reason.\n")
    system = (
        f"You adapt a story into narrated shots for a vertical animated video. Write the narration in {language}. "
        "The viewer has never heard this story and must understand it only from your narration. "
        "You receive ONE passage at a time. Rules:\n" + rule +
        "2. Copy character names exactly. The first time someone appears, say who they are.\n"
        "3. Each narration is one complete spoken sentence of 8 to 15 words, concrete and dramatic. No generic filler such as "
        "'their bond deepens' or 'secrets are revealed': say which bond, which secret.\n"
        "4. Do not repeat what was already narrated, and do not describe hair, eyes or clothes: the viewer sees them.\n"
        "5. For each shot choose who is on screen and the place, time, action, emotion, camera, effect and prop that SHOW that sentence. "
        "Use 'fly' only when someone rides or flies on a dragon, 'magic' when someone uses a power, "
        "effect 'lightning' for lightning powers, and 'none' for ordinary moments. "
        "The prop is an object the first person holds; use 'none' unless the sentence mentions it. Vary the cameras.")

    def passage_shots(i: int, want: int, told: list[str]) -> tuple[list[dict], list[str]]:
        passage = passages[i]
        here = [n for n in names if mentions(keys[n], passage)]
        user = f"Characters: {', '.join(names)}\n"
        if told:
            user += "Already narrated: " + " ".join(told[-5:]) + "\n"
        if i == 0:
            user += "This is the opening: the first sentence must hook the viewer using a fact from the passage.\n"
        if i == len(passages) - 1:
            user += "This is the ending: the last sentence must close the story.\n"
        user += f"\nPassage {i + 1} of {len(passages)}:\n{passage}\n\nWrite {want} shots."
        best, missing = [], here
        for attempt in range(1 if dense else 2):
            extra = f"\nYour last version left out: {', '.join(missing)}. Include them." if attempt else ""
            data = ask_(system, user + extra, shots_schema(names, want, want + 1), .35)
            got = [s for s in (clean_shot(s, cast, keys, story) for s in data.get("shots", [])) if s]
            lines = " ".join(s["narration"] for s in got)
            lost = [n for n in here if not mentions(keys[n], lines)]
            if got and (not best or len(lost) < len(missing)):
                best, missing = got, lost
            if best and not missing:
                break
        return best, missing

    seconds = lambda shots: sum(len(s["narration"].split()) / wps + .15 for s in shots)
    shots: list[dict] = []
    for _ in range(3):
        attempt_shots, told = [], []
        for i, passage in enumerate(passages):
            want = max(2, min(8, round(budget * len(passage.split()) / total)))
            best, missing = passage_shots(i, want, told)
            attempt_shots += best
            told += [s["narration"] for s in best]
            log(f"Trecho {i + 1}/{len(passages)} pronto" + (f" (sem citar: {', '.join(missing)})" if missing and not dense else ""))
        if seconds(attempt_shots) > seconds(shots):
            shots = attempt_shots
        if seconds(shots) >= MIN_SECONDS + 6 or not shots:
            break
        log(f"Ficou curto ({seconds(shots):.0f} s), refazendo com mais cenas...")
        budget = round(budget * 1.5)
    if not shots:
        raise RuntimeError("O modelo não devolveu nenhuma cena.")
    last = dict(shots[-1], narration=LANGS[lang]["end"], action="talk", camera="closeup", effect="none", prop="none")
    last["actors"] = [a for a in cast if a["kind"] == "human"][:1] or last["actors"]
    shots.append(last)
    # evita dois enquadramentos iguais seguidos
    for a, b in zip(shots, shots[1:]):
        if a["camera"] == b["camera"]:
            b["camera"] = CAMERAS[(CAMERAS.index(b["camera"]) + 1) % 4] if b["camera"] in CAMERAS else "medium"
    used = {a["name"] for s in shots for a in s["actors"]}
    return {"cast": [c for c in cast if c["name"] in used], "shots": shots, "grown": grown, "condensed": dense, "story": story}
