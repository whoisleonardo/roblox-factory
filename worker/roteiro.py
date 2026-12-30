"""Conta a história em texto corrido, revisa e só então divide em cenas."""
import json
import math
import os
import re
from difflib import SequenceMatcher
from typing import Callable

import httpx

from aparencia import plain, read_look, split_text

PLACES = ["castle", "hall", "library", "classroom", "arena", "forest", "mountain", "town", "room", "battlefield", "cave", "camp", "bridge", "dungeon", "ruins", "beach", "sky"]
TIMES = ["day", "sunset", "night", "storm"]
ACTIONS = ["talk", "walk", "run", "fight", "point", "argue", "cheer", "cry", "shock", "fall", "kneel", "read", "magic", "sneak", "hug", "fly"]
EMOTIONS = ["neutral", "happy", "sad", "angry", "scared", "shocked", "determined", "smirk", "suspicious"]
CAMERAS = ["medium", "closeup", "wide", "low", "orbit", "push"]
PROPS = ["none", "egg", "sword", "letter", "key", "potion", "flower", "phone", "map", "crystal", "ring", "box", "torch"]
CROWDS = ["auto", "none", "students", "soldiers", "guards", "villagers", "nobles", "children", "monsters", "dragons", "animals"]
MOODS = ["auto", "watch", "cheer", "panic", "fight", "march"]
EFFECTS = ["none", "lightning", "fire", "sparkles", "rain", "snow", "smoke", "dark", "magic", "hearts"]
COLORS = ["black", "white", "gray", "silver", "red", "blue", "navy", "green", "yellow", "orange", "purple", "pink", "brown", "gold", "teal"]
EYES = ["brown", "blue", "green", "gray", "gold", "black", "purple", "red"]
ACCESSORIES = ["glasses", "crown", "beard", "mustache", "scar", "cape", "hood", "hat", "eyepatch", "necklace", "headband", "freckles", "horns", "pointed_ears"]
HAIR = ["black", "brown", "blonde", "ginger", "gray", "silver", "white", "red", "blue", "pink", "purple"]

LANGS = {   # wps = palavras por segundo da narração, medido com a voz padrão
    "en": {"name": "English", "end": "Follow for more stories like this.", "wps": 3.6},
    "pt": {"name": "Brazilian Portuguese", "end": "Segue para mais histórias como essa.", "wps": 3.4},
}
MIN_SECONDS = 61            # nenhum vídeo fica abaixo disso (ver encaixe de duração em main.py)
MAX_SECONDS = 118           # limite de cada vídeo: 2 minutos, com folga
MAX_PARTS = max(1, min(10, int(os.getenv("MAX_PARTS") or 3)))   # história maior sai em partes
PLAN_SECONDS = (85, 100 * MAX_PARTS)    # faixa que o roteiro mira, somando as partes
IDEA_WORDS = 60             # abaixo disso é só uma ideia: o modelo escreve a história antes
FULL_WORDS = 230            # entre os dois, o texto é ampliado para passar de 1 minuto
MAX_STORY_WORDS = 40000


def _enum(values):
    return {"type": "string", "enum": values}


def _obj(props):
    return {"type": "object", "required": list(props), "properties": props}


CAST_SCHEMA = _obj({"cast": {"type": "array", "minItems": 1, "maxItems": 14, "items": _obj({
    "name": {"type": "string"},
    "who": {"type": "string"},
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


def direction_schema(names: list[str], n: int) -> dict:
    return _obj({"shots": {"type": "array", "minItems": n, "maxItems": n, "items": _obj({
        "actors": {"type": "array", "maxItems": 3, "items": _enum(names)},
        "place": _enum(PLACES), "time": _enum(TIMES), "action": _enum(ACTIONS), "emotion": _enum(EMOTIONS),
        "camera": _enum(CAMERAS), "effect": _enum(EFFECTS), "prop": _enum(PROPS), "crowd": _enum(CROWDS), "mood": _enum(MOODS),
    })}})


FIX_SCHEMA = _obj({"fixes": {"type": "array", "maxItems": 5, "items": _obj({"wrong": {"type": "string"}, "right": {"type": "string"}})}})


def pull(url: str, model: str, log):
    log(f"Baixando o modelo {model}, só na primeira vez...")
    resp = httpx.post(f"{url}/api/pull", json={"model": model, "stream": False}, timeout=3600)
    if resp.is_error:
        raise RuntimeError(f"Não consegui baixar o modelo {model}. Confira o OLLAMA_MODEL no .env. ({resp.text[:150]})")


def unload(url: str, model: str):
    """Tira o modelo da placa de vídeo para sobrar memória para a animação."""
    try:
        httpx.post(f"{url}/api/generate", json={"model": model, "keep_alive": 0}, timeout=20)
    except httpx.HTTPError:
        pass


def ask(url: str, model: str, system: str, user: str, schema: dict | None, temperature: float, log=print) -> dict | str:
    body = {
        "model": model, "stream": False, "think": False,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "options": {"num_ctx": 8192, "temperature": temperature, "repeat_penalty": 1.08},
    }
    if schema:
        body["format"] = schema
    resp = httpx.post(f"{url}/api/chat", json=body, timeout=1200)
    if resp.status_code == 404:
        pull(url, model, log)
        resp = httpx.post(f"{url}/api/chat", json=body, timeout=1200)
    if resp.status_code == 400 and "think" in resp.text:
        body.pop("think")
        resp = httpx.post(f"{url}/api/chat", json=body, timeout=1200)
    if resp.is_error:
        raise RuntimeError(f"Ollama respondeu {resp.status_code}: {resp.text[:200]}")
    content = re.sub(r"<think>.*?</think>", "", resp.json()["message"]["content"], flags=re.S)
    if not schema:
        return content.strip()
    try:
        return json.loads(content)
    except json.JSONDecodeError:
        raise ValueError("o modelo devolveu uma resposta incompleta")


def stems(text: str) -> set[str]:
    return {w[:5] for w in re.findall(r"[a-z0-9]+", plain(text)) if len(w) > 3}


def split_sentences(text: str) -> list[tuple[str, bool]]:
    """Frases do texto; o bool marca fim de parágrafo."""
    out = []
    for par in re.split(r"\n+", text.strip()):
        parts = [p.strip() for p in re.split(r"(?<=[.!?…])\s+|(?<=[.!?…][\"”’])\s+(?=[A-ZÀ-Ý\"“])", par) if p.strip()]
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
        "You are the casting director of a clay-toy 3D animated short. List every character that appears in the text: "
        "people, dragons, creatures. Copy each name EXACTLY as written; for unnamed groups use a short label from the text. "
        "In 'who', state in under 15 words, in the language of the text, who the person is and how they relate to the others "
        "(whose mother, friend, enemy), only if the text says so. "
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
                old["who"] = max(old.get("who", ""), c.get("who", ""), key=len)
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
        if not c.get("described") and c["age"] == "child" and c["role"] not in ("civilian",):
            c["age"] = "adult"           # aluno e soldado são jovens, não crianças
        if c["kind"] in ("dragon", "animal"):
            c["accessories"] = []
    return cast


# ------------------------------------------------------------------ narrativa
STYLE = {
    "pt": """RUIM (lista de fatos, todo começo igual):
Lia acha uma carta. Lia mostra a carta ao irmão. Teo fica com medo. Lia percebe que o pai está vivo.
BOM (história):
Faltava uma hora para amanhecer quando Lia encontrou a carta, escondida atrás do espelho. A letra era do pai, morto havia três anos. Só que a data no alto da página era de ontem. Quando Teo leu aquilo, ficou branco e trancou a porta. "Ninguém pode saber", ele sussurrou. Mas alguém já sabia, porque do lado de fora a maçaneta começou a girar.""",
    "en": """BAD (a list of facts, every opening the same):
Lia finds a letter. Lia shows the letter to her brother. Teo is afraid. Lia realizes her father is alive.
GOOD (a story):
It was an hour before dawn when Lia found the letter, hidden behind the mirror. The handwriting belonged to her father, dead for three years. But the date at the top of the page was yesterday. When Teo read it, he went pale and locked the door. "Nobody can know," he whispered. Someone already did, though, because outside, the handle began to turn.""",
}
FILLER = {
    "pt": r"tensão (?:\w+ )?palpável|olhos brilha\w+|expressão séria|mal sabia|vínculo se aprofunda|segredos são revelados|observa com|percebe que|olha para|neste (?:capítulo|trecho|livro)|o texto|a história (?:mostra|conta|fala)|jornada|destino",
    "en": r"palpable|eyes (?:gleam|sparkl|shin)\w+|little did|bond deepens|secrets are revealed|looks at|realizes that|in this (?:chapter|passage|book)|the (?:text|story) (?:shows|tells)|journey|destiny",
}
PRONOUN = {"pt": {"female": "Ela", "male": "Ele"}, "en": {"female": "She", "male": "He"}}


def opener(sentence: str) -> str:
    m = re.match(r"[\W_]*([\wÀ-ÿ'-]+)", sentence)
    return plain(m.group(1)) if m else ""


def critique(text: str, keys: dict, lang: str) -> tuple[float, list[str]]:
    """Mede se o texto soa como história. Devolve (nota, reclamações para o modelo corrigir)."""
    sents = [s for s, _ in split_sentences(text)]
    if len(sents) < 3:
        return 0, ["It is too short."]
    names = {k for ks in keys.values() for k in ks}
    opens = [opener(s) for s in sents]
    by_name = sum(o in names for o in opens) / len(sents)
    twins = sum(a == b for a, b in zip(opens, opens[1:])) / len(sents)
    lens = [len(s.split()) for s in sents]
    avg = sum(lens) / len(lens)
    spread = max(lens) - min(lens)
    filler = re.findall(FILLER[lang], text, re.I)
    notes = []
    if by_name > .28:
        notes.append(f"{round(by_name * 100)}% of the sentences start with a character name. Start most of them with time, place, cause, an object, an action or a pronoun.")
    if twins > .1:
        notes.append("Consecutive sentences start with the same word.")
    if avg < 8:
        notes.append("It reads like a list of short facts. Connect them with cause and consequence: because, until, but, so, when.")
    if spread < 8:
        notes.append("All sentences have the same length. Mix long ones with a few very short ones.")
    if filler:
        notes.append(f"Remove these empty phrases and say what really happens: {', '.join(sorted(set(f.lower() for f in filler))[:6])}.")
    score = 1 - max(0, by_name - .2) * 1.6 - twins * 1.2 - max(0, 9 - avg) * .09 - (spread < 8) * .12 - min(.3, len(filler) * .05)
    return score, notes


def vary_openings(text: str, cast: list[dict], keys: dict, lang: str) -> str:
    """Rede de segurança: nome repetido no começo de frases seguidas vira pronome."""
    gender = {k: c["gender"] for c in cast for k in keys[c["name"]]}
    full = {k: c["name"] for c in cast for k in keys[c["name"]]}
    out, last = [], None
    for sent, end in split_sentences(text):
        who = opener(sent)
        if who in gender and who == last:
            pat = rf"^({re.escape(full[who])}|[\wÀ-ÿ'-]+)(?=\s)"
            sent = re.sub(pat, PRONOUN[lang][gender[who]], sent, count=1, flags=re.I)
            last = None                  # no máximo um pronome por nome, para não perder o fio
        else:
            last = who if who in gender else None
        out.append(sent + ("\n" if end else " "))
    return "".join(out).strip()


def storyteller(language: str, lang: str) -> str:
    return (
        f"You are a gifted storyteller narrating a viral vertical video in {language}. People keep watching because they need to know what happens next.\n"
        "Write spoken narration as ONE flowing story, in the past tense, never as a list of facts.\n"
        "- Chain events by cause and consequence. Every sentence must follow from the one before it.\n"
        "- Vary how sentences begin: time, place, an object, a reaction, 'but', 'because', 'when'. At most one in five may begin with a character name. "
        "After introducing someone, prefer pronouns.\n"
        "- Mix longer sentences with a few very short ones. Never more than 26 words.\n"
        "- Show concrete moments: what someone did, said, lost or risked. Use a short line of dialogue in quotes now and then.\n"
        "- The first time a character matters, say in a few words who they are to the others.\n"
        "- No headings, no lists, no comments about the text, no looks or clothes (the viewer sees them), no empty phrases.\n\n"
        f"{STYLE[lang]}")


def tidy(text: str) -> str:
    text = re.sub(r"^\s*(?:#+.*|\*\*.*\*\*|(?:narra\w+|narrator|narration)\s*:)\s*$", "", text, flags=re.M | re.I)
    text = re.sub(r"^\s*(?:narra\w+|narrator)\s*:\s*", "", text, flags=re.M | re.I)
    text = re.sub(r"[*_#`]+", "", text)
    text = re.sub(r"^\s*[-–—•]\s*", "", text, flags=re.M)
    return re.sub(r"\n{2,}", "\n", text).strip()


def polish(ask_, system: str, user: str, want: int, keys: dict, lang: str, temp: float, log) -> str:
    """Escreve, avalia e pede para reescrever até soar como história. Fica com a melhor versão."""
    best, best_score, notes, last = "", -9.0, [], ""
    for attempt in range(3):
        extra = ""
        if attempt:
            extra = f"\n\nYour previous version:\n{last}\n\nRewrite it completely, keeping the facts. Problems to fix:\n- " + "\n- ".join(notes)
        last = tidy(ask_(system, user + extra, None, temp))
        score, notes = critique(last, keys, lang)
        size = len(last.split())
        if size < want * .7:
            score -= (want * .7 - size) / want
            notes.append(f"It has only {size} words. Write about {want}, by telling the moments in more detail.")
        if size > want * 1.5:
            score -= .25
            notes.append(f"It has {size} words. Keep it near {want}.")
        if score > best_score:
            best, best_score = last, score
        if not notes or score > .93:
            break
    log(f"  nota {best_score:.2f}, {len(best.split())} palavras")
    return best


def check_facts(ask_, passage: str, text: str, who: str) -> str:
    """Compara a narração com o original e corrige o que o modelo inventou."""
    data = ask_(
        "You are a strict fact checker. Compare the NARRATION with the SOURCE. List only sentences of the narration that CONTRADICT the source: "
        "wrong family relation, wrong person doing something, wrong outcome. Ignore style, added feelings and omitted details. "
        "'wrong' is the exact sentence copied from the narration; 'right' is the same sentence corrected, in the same language and style. "
        "If nothing contradicts, return an empty list.",
        f"Who is who:\n{who}\n\nSOURCE:\n{passage}\n\nNARRATION:\n{text}", FIX_SCHEMA, 0)
    for f in data.get("fixes", []):
        wrong, right = str(f.get("wrong", "")).strip(), str(f.get("right", "")).strip()
        if wrong and right and wrong in text and .4 < len(right.split()) / len(wrong.split()) < 1.8:
            text = text.replace(wrong, right)
    return text


def write_narration(ask_, story: str, cast: list[dict], keys: dict, lang: str, grown: str | None, log) -> tuple[list[str], bool]:
    """História em seções de texto corrido. Devolve (seções, precisou condensar)."""
    language, wps = LANGS[lang]["name"], LANGS[lang]["wps"]
    low, high = (round(x * wps) for x in PLAN_SECONDS)
    words = len(story.split())
    system = storyteller(language, lang)
    who = "\n".join(f"- {c['name']}: {c.get('who') or c['kind']}" for c in cast)
    if grown:
        want = 400
        task = ("Turn this idea into one complete story, set in a place with one strange rule. Give every character a name, escalate, add a twist and a satisfying ending."
                if grown == "idea" else
                "Tell this story in a fuller version. Keep every fact, name, the order and the ending exactly. You may add what people feel, see and say, but no new plot events.")
        text = polish(ask_, system, f"{task}\nAbout {want} words.\n\n{story}", want, keys, lang, .8 if grown == "idea" else .6, log)
        return [text], False
    goal = min(high, max(low, words))
    dense = words > high * 1.3
    passages = split_passages(story, max(1, math.ceil(goal / 170)))
    total = sum(len(p.split()) for p in passages)
    log(f"{len(passages)} partes, cerca de {goal} palavras.")
    out: list[str] = []
    for i, passage in enumerate(passages):
        want = max(60, round(goal * len(passage.split()) / total))
        user = f"Who is who:\n{who}\n\n"
        if out:
            user += "The story so far ended like this (continue from here, do not repeat it):\n\"" + " ".join(" ".join(out).split()[-90:]) + "\"\n\n"
        user += (f"Now tell part {i + 1} of {len(passages)}, about {want} words, using ONLY what happens in this source text"
                 + (". It is longer than the space: choose the events that change the story and skip the rest" if dense else ", without leaving out any event, reason or name")
                 + f":\n\n{passage}\n\n")
        if i == 0:
            user += "Open with the most intriguing fact of this part, so nobody scrolls away. "
        user += "This is the ending: close the story and leave one strong last sentence." if i == len(passages) - 1 else "End this part on a tense or curious note that pulls into the next one."
        text = polish(ask_, system, user, want, keys, lang, .65, log)
        out.append(check_facts(ask_, passage, text, who))
        log(f"Parte {i + 1}/{len(passages)} escrita")
    return out, dense


# ------------------------------------------------------------------ da narrativa para as cenas
BREAK = re.compile(r"(?<=[,;:])\s+|\s+(?=(?:e|mas|porque|quando|enquanto|até|and|but|because|when|while|until)\s)")


def cut(sentence: str) -> list[str]:
    """Frase longa rende mais de uma imagem; a voz continua lendo a frase inteira."""
    n = len(sentence.split())
    parts = 1 if n <= 13 else 2 if n <= 26 else 3
    pieces = BREAK.split(sentence)
    if parts == 1 or len(pieces) == 1:
        return [sentence]
    out, cur, goal = [], "", n / parts
    for k, p in enumerate(pieces):
        cur = f"{cur} {p}".strip()
        rest = sum(len(x.split()) for x in pieces[k + 1:])
        if len(cur.split()) >= goal * .75 and rest >= 4 and len(out) < parts - 1:
            out.append(cur)
            cur = ""
    return out + [cur] if cur else out


def make_units(sections: list[str]) -> list[dict]:
    """Unidade = trecho que a voz lê de uma vez. Frase muito curta se junta à vizinha."""
    units: list[dict] = []
    for text in sections:
        sents = [s for s, _ in split_sentences(text)]
        i = 0
        while i < len(sents):
            cur = [sents[i]]
            while i + 1 < len(sents) and sum(len(s.split()) for s in cur) < 5:
                i += 1
                cur.append(sents[i])
            units.append({"text": " ".join(cur), "end": False})
            i += 1
        if units:
            units[-1]["end"] = True
    return units


def direct(ask_, lines: list[str], cast: list[dict], keys: dict, log) -> list[dict]:
    """Escolhe quem aparece, onde e fazendo o quê em cada trecho da narração."""
    names = [c["name"] for c in cast]
    by_name = {c["name"]: c for c in cast}
    who = "; ".join(f"{c['name']} ({c['kind']}, {c.get('who') or c['role']})" for c in cast)
    system = (
        "You are the director of an animated 3D short. For each numbered narration line choose one shot that SHOWS what the line says. Rules:\n"
        "- actors: who is on screen, most important first. Resolve pronouns from the previous lines.\n"
        "- place: where the story is at that moment. Stay in the same place until the story moves. 'bridge' is any narrow or high crossing, 'arena' is training or trials, "
        "'hall' is a throne or meeting room, 'dungeon' a prison, 'sky' only with someone flying on a dragon.\n"
        "- action: the physical action of the line, not 'talk' when something happens. 'fly' only on a dragon; 'magic' when someone uses a power.\n"
        "- crowd: the extras in the background that make sense there, and mood: what they are doing (watch, cheer, panic, fight, march, or auto for daily life). "
        "Use crowd 'none' only when the character is truly alone.\n"
        "- effect: 'none' for ordinary moments. prop: an object the first actor holds, only if the line mentions it.\n"
        "- Vary the cameras: 'wide' when arriving somewhere, 'closeup' for feelings, 'low' for power, 'orbit' and 'push' for tension.")
    shots: list[dict] = []
    for i in range(0, len(lines), 6):
        batch = lines[i:i + 6]
        user = f"Characters: {who}\n"
        if shots:
            p = shots[-1]
            user += "Previous lines: " + " ".join(lines[max(0, i - 4):i]) + f"\nLast shot: {p['place']}, {p['time']}, with {', '.join(a['name'] for a in p['actors'])}.\n"
        user += "\nLines:\n" + "\n".join(f"{k + 1}. {ln}" for k, ln in enumerate(batch))
        got = ask_(system, user, direction_schema(names, len(batch)), .3).get("shots", [])
        for k, line in enumerate(batch):
            d = dict(got[k]) if k < len(got) and isinstance(got[k], dict) else {}
            prev = shots[-1] if shots else None
            named = [n for n in names if mentions(keys[n], line)]
            order = list(dict.fromkeys(named + [n for n in d.get("actors", []) if n in by_name]))
            if not order:
                order = [a["name"] for a in prev["actors"][:1]] if prev else names[:1]
            dragons = [n for n in order if by_name[n]["kind"] == "dragon"][:2]
            others = [n for n in order if by_name[n]["kind"] != "dragon"][:2 if dragons else 3]
            pick = lambda key, allowed, default: d[key] if d.get(key) in allowed else default
            shot = {
                "narration": line, "actors": [by_name[n] for n in others + dragons],
                "place": pick("place", PLACES, prev["place"] if prev else "town"), "time": pick("time", TIMES, prev["time"] if prev else "day"),
                "action": pick("action", ACTIONS, "talk"), "emotion": pick("emotion", EMOTIONS, "neutral"), "camera": pick("camera", CAMERAS, "medium"),
                "effect": pick("effect", EFFECTS, "none"), "prop": pick("prop", PROPS, "none"),
                "crowd": pick("crowd", CROWDS, "auto"), "crowdMood": pick("mood", MOODS, "auto"),
            }
            if shot["action"] == "fly" and not dragons:
                shot["action"] = "run"
            if shot["place"] == "sky" and shot["action"] != "fly":
                shot["place"] = prev["place"] if prev and prev["place"] != "sky" else "mountain"
            if shot["action"] in ("hug", "argue") and len(others) < 2:
                shot["action"] = "talk"
            shots.append(shot)
        log(f"Cenas dirigidas: {len(shots)}/{len(lines)}")
    # variedade: nada de enquadramento repetido, e uma vista aberta sempre que o lugar muda
    for a, b in zip([None] + shots, shots):
        if a is None or a["place"] != b["place"]:
            b["camera"] = "wide" if b["camera"] in ("medium", "closeup") else b["camera"]
        elif a["camera"] == b["camera"]:
            b["camera"] = {"medium": "closeup", "closeup": "medium", "wide": "push", "low": "orbit", "orbit": "medium", "push": "closeup"}[b["camera"]]
    return shots


def write_script(text: str, model: str, url: str, lang: str = "en", log: Callable[[str], None] = print) -> dict:
    lang = lang if lang in LANGS else "en"

    def ask_(system, user, schema, temp):
        error = None
        for attempt in range(3):
            try:
                return ask(url, model, system, user, schema, temp + attempt * .15, log)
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
    grown = None if words >= FULL_WORDS else "expanded" if words >= IDEA_WORDS else "idea"
    dense = False
    if grown:                            # primeiro a história completa, depois o elenco dela
        who = "\n\nCharacters: " + "; ".join(f"{n} ({d[:160]})" for n, d in looks.items()) if looks else ""
        sections, _ = write_narration(ask_, story + who, [], {}, lang, grown, log)
        cast = make_cast(ask_, sections[0], looks)
        keys = name_keys([c["name"] for c in cast])
    else:
        cast = make_cast(ask_, story, looks)
        keys = name_keys([c["name"] for c in cast])
        log(f"Elenco: {', '.join(c['name'] for c in cast)}")
        sections, dense = write_narration(ask_, story, cast, keys, lang, None, log)
    source = story + "\n" + text + ("\n" + sections[0] if grown else "")
    sections = [vary_openings(fix_names(s, cast, source), cast, keys, lang) for s in sections if s.strip()]
    if not sections:
        raise RuntimeError("O modelo não escreveu a história. Tente de novo ou troque o OLLAMA_MODEL.")

    units = make_units(sections)
    units.append({"text": LANGS[lang]["end"], "end": True})
    lines, owner = [], []
    for i, u in enumerate(units):
        for part in cut(u["text"]):
            lines.append(part)
            owner.append(i)
    shots = direct(ask_, lines[:-1], cast, keys, log)
    last = dict(shots[-1], narration=lines[-1], action="talk", emotion="happy", camera="closeup", effect="none", prop="none")
    last["actors"] = [a for a in cast if a["kind"] == "human"][:1] or last["actors"]
    shots.append(last)
    for s, i in zip(shots, owner):
        s["unit"] = i
    unload(url, model)
    used = {a["name"] for s in shots for a in s["actors"]}
    return {"cast": [c for c in cast if c["name"] in used], "units": units, "shots": shots, "sections": sections, "grown": grown, "condensed": dense}
