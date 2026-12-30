"""Divide uma história longa em vídeos de até 2 minutos, de preferência cortando em um gancho."""
import math

NUMBERS = {
    "pt": ["", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez"],
    "en": ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"],
}


def teaser(lang: str, nxt: int) -> str:
    """Fala que encerra uma parte e chama a próxima."""
    n = NUMBERS[lang][nxt] if nxt < len(NUMBERS[lang]) else str(nxt)
    return f"Continua na parte {n}." if lang == "pt" else f"To be continued in part {n}."


def label(lang: str, i: int, total: int) -> str:
    return f"PARTE {i} DE {total}" if lang == "pt" else f"PART {i} OF {total}"


def split_parts(lengths: list[float], hooks: list[bool], limit: float, outro: float, shortest: float) -> list[tuple[int, int]]:
    """lengths em segundos, por fala. hooks marca fim de seção, onde a história para em um gancho.

    Devolve faixas [início, fim) com o menor número de partes que respeita o limite, equilibradas entre si.
    """
    total, size = sum(lengths), len(lengths)
    room = limit - outro
    if total + outro <= limit:
        return [(0, size)]
    acc = [0.0]
    for x in lengths:
        acc.append(acc[-1] + x)
    for n in range(math.ceil(total / room), size + 1):
        ideal = total / n
        # best[k][j]: menor custo para cobrir as falas até j com k partes
        best = [[(math.inf, 0)] * (size + 1) for _ in range(n + 1)]
        best[0][0] = (0.0, 0)
        for k in range(1, n + 1):
            for j in range(k, size + 1):
                for i in range(j - 1, k - 2, -1):
                    span = acc[j] - acc[i]
                    if span > room:
                        break
                    if best[k - 1][i][0] == math.inf:
                        continue
                    cost = best[k - 1][i][0] + ((span - ideal) / ideal) ** 2
                    cost += max(0.0, shortest - outro - span) / 10          # evita parte com menos de 1 minuto
                    cost += 0 if hooks[j - 1] or j == size else .12         # prefere parar em um gancho
                    if cost < best[k][j][0]:
                        best[k][j] = (cost, i)
        if best[n][size][0] < math.inf:
            cuts, j = [], size
            for k in range(n, 0, -1):
                i = best[k][j][1]
                cuts.append((i, j))
                j = i
            return cuts[::-1]
    return [(i, i + 1) for i in range(size)]
