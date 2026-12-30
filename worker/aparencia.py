"""Separa as descrições de personagem da história e as traduz para o que o motor 3D sabe desenhar."""
import re
import unicodedata

from documento import BULLET


def plain(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.lower())
    return "".join(c for c in text if not unicodedata.combining(c))


# ------------------------------------------------------------------ seções do texto
CAST_HEAD = re.compile(
    r"^(?:(?:descric\w+|aparencia|visual|ficha\w*|lista) d[eoa]s? personage\w+|(?:principais )?personage(?:m|ns)(?: principais)?|aparencias?(?: d\w+ personagens)?"
    r"|elenco|characters?|(?:main )?cast|character (?:descriptions?|appearances?|looks?|sheet)|appearances?)$")
STORY_HEAD = re.compile(
    r"^(?:(?:a )?(?:historia|sinopse|enredo|trama|narrativa|roteiro|resumo|texto)\b.*|(?:the )?(?:story|plot|synopsis|summary|script)\b.*"
    r"|(?:capitulo|chapter|parte|part|ato|act|prologo|prologue|introducao|epilogo|epilogue)\b.*)$")
ATTR = re.compile(
    r"^(?:cabelos?|olhos?|pele|roupas?|vestes?|vestimentas?|traje|altura|idade|genero|sexo|acessorios?|aparencia|visual|fisico|corpo|rosto|cor|estilo"
    r"|personalidade|papel|funcao|especie|raca|tipo|hair|eyes?|skin|clothes|clothing|outfit|height|age|gender|accessor(?:y|ies)|appearance|look|body|face|role|species|personality)$")


def heading(line: str) -> tuple[int, str] | None:
    """(nível, título) se a linha é um título; nível 9 = título sem marcação."""
    m = re.match(r"^(#{1,6})\s*(.+?)\s*#*$", line)
    if m:
        return len(m.group(1)), m.group(2).strip(" :*")
    s = line.strip()
    if len(s.split()) <= 7 and not re.search(r"[.!?,;]$", s) and not BULLET.match(line):
        key = plain(s.strip(" :*"))
        if CAST_HEAD.match(key) or (STORY_HEAD.match(key) and (s.endswith(":") or len(s.split()) <= 4 or re.match(r"^(cap|cha|par|ato|act)\w*\s+\w+", key))):
            return 9, s.strip(" :*")
    return None


def split_text(text: str) -> tuple[str, dict[str, str]]:
    """Devolve (história, {personagem: descrição}). A descrição não é narrada."""
    story, looks = [], {}
    level, current = None, None          # level != None: dentro da seção de personagens
    for line in text.split("\n"):
        if not line.strip():
            continue
        head = heading(line)
        if head:
            lv, title = head
            if CAST_HEAD.match(plain(title)):
                level, current = lv, None
                continue
            if level is not None:
                if STORY_HEAD.match(plain(title)) or lv <= level < 9:
                    level = None
                else:                    # "### Violet"
                    current = title
                    looks.setdefault(current, "")
            continue                     # título não é narrado
        if level is None:
            pair = _pair(line)
            if pair and describes(pair[1]) >= 2 and not ATTR.match(plain(pair[0])):
                looks[pair[0]] = (looks.get(pair[0], "") + " " + pair[1]).strip()
            else:
                story.append(BULLET.sub("", line).strip())
            continue
        pair = _pair(line)
        if pair and ATTR.match(plain(pair[0])):
            if current:
                looks[current] += f" {pair[0]} {pair[1]}."
        elif pair:
            current = pair[0]
            looks[current] = (looks.get(current, "") + " " + pair[1]).strip()
        elif level == 9 and len(line.split()) >= 35 and describes(line) < 2:
            level = None                 # sem título de história: um parágrafo longo encerra a lista
            story.append(line.strip())
        elif current:
            looks[current] += " " + BULLET.sub("", line).strip()
        elif len(line.split()) <= 4:
            current = BULLET.sub("", line).strip(" :*")
            looks.setdefault(current, "")
    # título do documento, solto antes da história
    while len(story) > 1 and len(story[0].split()) <= 10 and not re.search(r"[.!?…:;,”\"]$", story[0]):
        story.pop(0)
    return "\n".join(story), {k: v.strip() for k, v in looks.items() if v.strip()}


def _pair(line: str) -> tuple[str, str] | None:
    s = BULLET.sub("", line).strip()
    m = re.match(r"^\**([A-ZÀ-Ýa-zà-ÿ][^:.!?;,]{0,48}?)\**\s*(?::|\s[-–—]\s)\s*\**\s*(.*)$", s)
    if not m or len(m.group(1).split()) > 6:
        return None
    name, desc = m.group(1).strip(" *"), m.group(2).strip()
    extra = re.match(r"^(.*?)\s*\((.+)\)$", name)
    if extra:
        name, desc = extra.group(1), f"{extra.group(2)}. {desc}"
    return (name, desc) if name else None


# ------------------------------------------------------------------ vocabulário (português e inglês, sem acento)
COLOR = {
    "black": "pret[oa]s?|negr[oa]s?|black|ebony", "_dark": "escur[oa]s?|dark", "white": "branc[oa]s?|white", "gray": "cinzas?|cinzent[oa]s?|grisalh[oa]s?|gr[ae]y(?:ing)?",
    "silver": "pratead[oa]s?|prata|silver(?:y)?|platinad[oa]s?|platinum", "red": "vermelh[oa]s?|red|escarlates?|scarlet|vinho|bordo|crimson|burgundy|carmesim",
    "blue": "azu(?:l|is)|blue", "navy": "azul[- ](?:marinho|escur[oa])|navy(?: blue)?|dark blue", "green": "verdes?|green|esmeralda|emerald",
    "yellow": "amarel[oa]s?|yellow", "orange": "laranjas?|alaranjad[oa]s?|orange", "purple": "rox[oa]s?|purple|violetas?|lilas(?:es)?|violet",
    "pink": "rosas?|pink|cor[- ]de[- ]rosa", "brown": "marro(?:m|ns)|castanh[oa]s?|brown|moren[oa]s?|hazel|avela|brunette",
    "gold": "dourad[oa]s?|gold(?:en)?|ouro|ambar|amber", "teal": "turquesa|teal|ciano|cyan|turquoise",
    "blonde": "loir[oa]s?|blonde?s?|louro?a?s?", "ginger": "ruiv[oa]s?|ginger|redhead(?:ed)?|auburn",
}
HAIR_STYLE = {
    "ponytail": "rabo de cavalo|ponytail", "braid": "trancas?|trancad[oa]s?|braid(?:s|ed)?", "bun": "coques?|bun", "bald": "carec[oa]|bald|sem cabelo|raspad[oa]|shaved",
    "curly": "cachead[oa]s?|cachos|crespos?|enrolad[oa]s?|afro|curly|curls|coily", "spiky": "espetad[oa]s?|arrepiad[oa]s?|bagunca?d[oa]s?|spiky|messy|tousled",
    "long": "compridos?|compridas?|long[oa]s?|long", "short": "curt[oa]s?|short|chanel|bob",
}
SKIN = {"dark": "negr[oa]|pret[oa]|escur[oa]|retint[oa]|black|dark", "brown": "marrom|parda|pardo|brown|morena escura", "tan": "moren[oa]|bronzead[oa]|tan(?:ned)?|olive|oliva|dourada",
        "pale": "palid[oa]|muito (?:branca|clara)|pale|porcelana|porcelain", "light": "clar[oa]|branc[oa]|light|fair|white"}
OUTFIT = {"armor": "armaduras?|armou?r(?:ed)?", "dress": "vestidos?|dress|gown|saias?|skirt", "robe": "tunicas?|mantos?|robes?|batas?|cloak", "suit": "ternos?|smoking|suit|tuxedo|paleto",
          "jacket": "jaquetas?|casacos?|sobretudo|jacket|coat|couro|leathers?", "uniform": "uniformes?|fardas?|uniform", "casual": "camisetas?|camisas?|moletom|calcas?|jeans|t-?shirt|shirt|hoodie|sweater|pants"}
EXTRA = {"glasses": "oculos|glasses|spectacles", "crown": "coroas?|tiaras?|crown|tiara", "beard": "barbas?|barbud[oa]|beard(?:ed)?", "mustache": "bigodes?|m(?:o)?ustache",
         "scar": "cicatriz(?:es)?|scar(?:s|red)?", "cape": "capas?|capes?|cloak", "hood": "capuz|encapuzad[oa]|hood(?:ed)?", "hat": "chapeus?|cartola|bone|hats?|cap",
         "eyepatch": "tapa[- ]olho|eye ?patch", "necklace": "colar(?:es)?|medalha\\w*|amuleto|necklace|pendant|amulet", "headband": "faixa na (?:cabeca|testa)|bandana|headband",
         "freckles": "sardas?|sardent[oa]|freckle[sd]?", "horns": "chifres?|cornos|horn(?:s|ed)?", "pointed_ears": "orelhas? pontud[oa]s?|elf\\w*|pointed ears|pointy ears"}
KIND = {"dragon": "drago(?:es)?|dragao|dragoa|dragon", "monster": "monstro|demonio|criatura|venin|fantasma|zumbi|vampir[oa]|esqueleto|monster|demon|creature|ghost|zombie|vampire",
        "animal": "lobo|cachorr[oa]|cao|gat[oa]|cavalo|raposa|urso|tigre|leao|coelho|wolf|dog|cat|horse|fox|bear|tiger|lion|rabbit"}
FEMALE = r"mulher|menina|garota|moca|senhora|ela|filha|irma|mae|rainha|princesa|avo|tia|feminin[oa]|bruxa|guerreira|professora|woman|girl|she|her|daughter|sister|mother|queen|princess|lady|female|witch"
MALE = r"homem|menino|garoto|rapaz|senhor|ele|filho|irmao|pai|rei|principe|tio|masculin[oa]|bruxo|guerreiro|professor|man|boy|he|his|son|brother|father|king|prince|male|wizard"
PERSON = r"mulher|homem|menin[oa]|garot[oa]|rapaz|moc[ao]|senhora?|jovem|crianca|woman|man|girl|boy|lady|guy|teenager|kid"
NOUN = {
    "tips": r"pontas|mechas|tips|ends|streaks|highlights", "hair": r"cabelos?|cabeleira|franja|" + HAIR_STYLE["ponytail"] + "|" + HAIR_STYLE["braid"] + "|" + HAIR_STYLE["bun"] + r"|hair(?:ed)?|bangs", "eyes": r"olhos?|iris|eye(?:s|d)?", "skin": r"pele|tez|skin(?:ned)?|complexion",
    "beard": EXTRA["beard"] + "|" + EXTRA["mustache"], "extra": "|".join(EXTRA[k] for k in ("glasses", "crown", "scar", "hood", "hat", "eyepatch", "necklace", "headband", "horns", "pointed_ears"))
    + r"|luvas?|botas?|cintos?|sapatos?|gloves?|boots?|belts?|shoes?|espadas?|swords?|asas?|wings?|labios?|lips?",
    "cape": EXTRA["cape"],
    "outfit": r"roupas?|vestes?|veste|vestimentas?|trajes?|vestindo|usa|usando|wears?|wearing|clothes|clothing|outfits?|dressed|" + "|".join(OUTFIT.values()),
    "body": r"corpo|escamas?|pelos?|pelagem|scales?|fur|body|" + "|".join(KIND.values()),
}
W = r"(?<![a-z0-9])(?:%s)(?![a-z0-9])"
ENGLISH = re.compile(W % r"hair(?:ed)?|eyes?|skin(?:ned)?|wears?|wearing|with|and|the|has|tall|dragon|outfit")


def _find(vocab: dict[str, str], text: str) -> list[tuple[int, int, str]]:
    """Ocorrências (início, fim, valor), a mais longa ganha quando duas se sobrepõem."""
    hits = [(m.start(), m.end(), k) for k, rx in vocab.items() for m in re.finditer(W % rx, text)]
    hits.sort(key=lambda h: (h[0] - h[1], h[0]))
    out = []
    for h in hits:
        if all(h[1] <= o[0] or h[0] >= o[1] for o in out):
            out.append(h)
    return sorted(out)


def describes(text: str) -> int:
    """Quantos sinais de descrição física o texto tem."""
    t = plain(text)
    n = sum(bool(re.search(W % NOUN[k], t)) for k in ("hair", "eyes", "skin", "beard", "outfit", "extra"))
    return n + bool(_find(COLOR, t)) + bool(re.search(W % KIND["dragon"], t)) + bool(re.search(W % r"alt[oa]|baix[oa]|baixinh[oa]|tall|short|magr[oa]|fort[eo]|moren[oa]|loir[oa]|ruiv[oa]", t))


def read_look(desc: str) -> dict:
    """Campos que a descrição deixa explícitos. O que ela não diz fica de fora."""
    t = plain(desc)
    english = len(ENGLISH.findall(t)) >= 2
    look: dict = {}
    colors: dict[str, list[str]] = {}
    subject = None
    for clause in re.split(r"[,.;\n()]+", t):
        nouns = _find(NOUN, clause)
        marks = [("color", c) for c in _find(COLOR, clause)] + [("hair", s) for s in _find(HAIR_STYLE, clause)] + [("skin", s) for s in _find(SKIN, clause)]
        for sort, (a, b, value) in marks:
            before = [n for n in nouns if n[1] <= a]
            after = [n for n in nouns if n[0] >= b]
            inside = [n for n in nouns if n[0] <= a < n[1]]
            if english:                  # "long black hair"; mas "hair is black" / "dressed in black"
                linked = before and re.search(r"\b(?:is|are|in|all|was|of)\b", clause[before[-1][1]:a])
                pick = before[-1] if linked and before else after[0] if after else before[-1] if before else None
            else:                        # "cabelo preto"; "longos cabelos"
                pick = before[-1] if before else after[0] if after else None
            on = inside[-1][2] if inside else pick[2] if pick else subject
            if sort == "color" and (re.search(rf"\b(?:{PERSON}) $", clause[:a]) or re.match(rf" (?:{PERSON})\b", clause[b:])):
                on = "body"              # "mulher negra de cabelo preto"
            if sort == "color" and on == "outfit" and re.search(r"\b(?:detalhes?|bordad\w+|botoes|listras?|trim|accents?|details?|stripes?|buttons?)\b", clause):
                if re.search(r"\b(?:detalhes?|bordad\w+|botoes|listras?) (?:\w+ )?(?:em )?$", clause[:a]) or re.match(r" (?:trim|accents?|details?|stripes?|buttons?)", clause[b:]):
                    on = "trim"
            if sort == "color" and value == "_dark" and on not in ("hair", "eyes"):
                continue
            if sort == "color" and not nouns and re.search(r"\b(?:de|in|all) $", clause[:a]):
                on = "outfit"            # "sempre de preto"
            if sort == "color":
                colors.setdefault(on or "body", []).append(value)
            elif sort == "hair" and on in ("hair", None, "tips"):
                look.setdefault("_styles", []).append(value)
            elif sort == "skin" and on == "skin":
                look.setdefault("skin", value)
        if nouns:
            subject = nouns[-1][2]
    # tipo, gênero, idade e altura
    person = re.search(rf"\b(?:{PERSON})\b", t)
    creature = re.sub(HAIR_STYLE["ponytail"], "", t)   # "rabo de cavalo" não é um cavalo
    for kind in ("dragon", "animal", "monster"):
        m = re.search(W % KIND[kind], creature)
        if person and kind != "monster":
            continue
        # "cavaleira de dragão" e "dragon rider" continuam sendo gente
        if m and not re.search(r"(?:cavaleir|montador|domador|cacador|tatuagem|filh)\w* d[eoa]s? $", creature[:m.start()]) and not re.match(r"\s*(?:rider|tamer|hunter|slayer|tattoo)", creature[m.end():]):
            look["kind"] = kind
            break
    f, m = len(re.findall(W % FEMALE, t)), len(re.findall(W % MALE, t))
    if f != m:
        look["gender"] = "female" if f > m else "male"
    age = re.search(r"\b(\d{1,3})\s*(?:anos|years?|yo)\b", t)
    if age:
        look["age"] = "child" if int(age.group(1)) < 13 else "adult"
    elif re.search(W % r"criancas?|menin[oa]|bebe|filhote|child|kid|little (?:boy|girl)|baby|hatchling", t):
        look["age"] = "child"
    elif re.search(W % r"adult[oa]?|velh[oa]|idos[oa]|homem|mulher|man|woman|elderly|old", t):
        look["age"] = "adult"
    if re.search(W % r"muito alt[oa]|alt[oa]|altao|enorme|gigante|imenso|tall|huge|giant|enormous", t):
        look["height"] = "tall"
    elif re.search(W % r"baix[oa]|baixinh[oa]|pequen[oa]|miud[oa]|petite|small|tiny|short(?! (?:\w+ )?hair)", t):
        look["height"] = "short"
    if look.get("kind") == "dragon" and re.search(W % r"jovem|young|pequen[oa]|small", t):
        look["age"] = "child"
    # cores
    for k in ("hair", "eyes"):           # "escuro" só decide quando não há cor de verdade
        if k in colors:
            colors[k] = [c for c in colors[k] if c != "_dark"] or [{"hair": "black", "eyes": "brown"}[k]]
    hair_ok = {"black", "brown", "blonde", "ginger", "gray", "silver", "white", "red", "blue", "pink", "purple", "green", "gold", "orange", "teal", "navy"}
    if colors.get("hair"):
        look["hairColor"] = colors["hair"][0]
        if len(colors["hair"]) > 1 and re.search(r"\be\b|\band\b|mescla|mix", t):
            look.setdefault("hairTips", colors["hair"][1])
    elif {"blonde", "ginger"} & set(colors.get("body", [])):
        look["hairColor"] = next(c for c in colors["body"] if c in ("blonde", "ginger"))
    if colors.get("tips"):
        look["hairTips"] = colors["tips"][0]
    if colors.get("beard"):
        look.setdefault("hairColor", colors["beard"][0])
    if look.get("hairColor") not in hair_ok:
        look.pop("hairColor", None)
    if colors.get("eyes"):
        look["eyes"] = colors["eyes"][0]
    human = look.get("kind", "human") in ("human", "monster")
    if colors.get("trim"):
        look["trim"] = colors["trim"][0]
    if colors.get("cape"):
        look["capeColor"] = colors["cape"][0]
    if human and "skin" not in look:     # "homem negro", "garota morena"
        tone = next((c for c in colors.get("body", []) if c in ("black", "brown", "white")), None)
        if tone:
            look["skin"] = {"black": "dark", "brown": "tan", "white": "light"}[tone]
    wear = [c for c in colors.get("outfit", []) if c not in ("blonde", "ginger")]
    if human and wear:
        look["outfit"] = wear[0]
        if len(wear) > 1:
            look["outfit2"] = wear[1]
    elif not human and (colors.get("body") or colors.get("skin")):
        body = colors.get("body") or colors["skin"]
        look["outfit"] = body[0]
    # penteado: estilo marcante vence comprimento
    styles = look.pop("_styles", [])
    if styles:
        look["hairStyle"] = next((s for s in HAIR_STYLE if s in styles), styles[0])
        look["hairLong"] = "long" in styles
    if human:
        for name in ("armor", "dress", "robe", "suit", "uniform", "jacket", "casual"):
            if re.search(W % OUTFIT[name], t):
                look["outfitStyle"] = name
                break
        extras = [k for k, rx in EXTRA.items() if re.search(W % rx, t) and not re.search(rf"\b(?:sem|without|no|nao usa)\s+(?:{rx})", t)]
        if extras:
            look["accessories"] = extras
    return look


# ------------------------------------------------------------------ resumo em português para o usuário conferir
PT = {"black": "preto", "white": "branco", "gray": "cinza", "silver": "prateado", "red": "vermelho", "blue": "azul", "navy": "azul-marinho", "green": "verde", "yellow": "amarelo",
      "orange": "laranja", "purple": "roxo", "pink": "rosa", "brown": "castanho", "gold": "dourado", "teal": "turquesa", "blonde": "loiro", "ginger": "ruivo",
      "ponytail": "rabo de cavalo", "braid": "trança", "bun": "coque", "bald": "careca", "curly": "cacheado", "spiky": "espetado", "long": "longo", "short": "curto",
      "dark": "negra", "tan": "morena", "pale": "pálida", "light": "clara", "armor": "armadura", "dress": "vestido", "robe": "túnica", "suit": "terno", "jacket": "jaqueta",
      "uniform": "uniforme", "casual": "roupa casual", "glasses": "óculos", "crown": "coroa", "beard": "barba", "mustache": "bigode", "scar": "cicatriz", "cape": "capa", "hood": "capuz",
      "hat": "chapéu", "eyepatch": "tapa-olho", "necklace": "colar", "headband": "faixa na cabeça", "freckles": "sardas", "horns": "chifres", "pointed_ears": "orelhas pontudas"}


def summary(c: dict) -> str:
    p = lambda k: PT.get(c.get(k), c.get(k) or "")
    if c["kind"] in ("dragon", "animal"):
        out = [{"dragon": "dragão", "animal": "animal"}[c["kind"]], f"cor {p('outfit')}"]
        if c.get("eyes"):
            out.append(f"olhos: {p('eyes')}")
    else:
        hair = "careca" if c.get("hairStyle") == "bald" else f"cabelo {p('hairColor')} {p('hairStyle')}" + (f" com pontas em {p('hairTips')}" if c.get("hairTips") else "")
        out = [hair, f"pele {'marrom' if c.get('skin') == 'brown' else p('skin')}"] + ([f"olhos: {p('eyes')}"] if c.get("eyes") else [])
        out.append(f"{p('outfitStyle') or 'roupa'} em {p('outfit')}" + (f" e {p('outfit2')}" if c.get("outfit2") else "") + (f" com detalhes em {p('trim')}" if c.get("trim") else ""))
        out += [PT.get(a, a) + (f" em {p('capeColor')}" if a == "cape" and c.get("capeColor") else "") for a in c.get("accessories", [])]
    return f"{c['name']}: " + ", ".join(out)
