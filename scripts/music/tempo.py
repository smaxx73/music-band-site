"""Tempo d'une prise. Entrée et sortie JSON sur les flux standard."""
import json
import sys

import numpy as np
from numpy.lib.stride_tricks import sliding_window_view
from scipy.fft import rfft
from scipy.ndimage import gaussian_filter1d, uniform_filter1d

from analyze import pcm

RATE = 11025
SIZE = 512
HOP = 128
FPS = RATE / HOP
WINDOW_S = 12
OCTAVE = 72
GRID = 44 * 2 ** (np.arange(round(2.85 * OCTAVE)) / OCTAVE)


class TooShort(ValueError):
    """Le fichier se lit, il n'y a rien à y mesurer."""


def bands():
    """Filtres triangulaires, régulièrement espacés à l'oreille (échelle mel)."""
    mel = np.linspace(2595 * np.log10(1 + 40 / 700), 2595 * np.log10(1 + 5400 / 700), 38)
    edges = 700 * (10 ** (mel / 2595) - 1)
    freq = np.arange(SIZE // 2 + 1) * RATE / SIZE
    up = (freq[:, None] - edges[:-2]) / np.maximum(np.diff(edges)[:-1], RATE / SIZE)
    down = (edges[2:] - freq[:, None]) / np.maximum(np.diff(edges)[1:], RATE / SIZE)
    return np.clip(np.minimum(up, down), 0, 1).astype('f')


def onsets(path):
    """Attaques : ce qui monte d'une image à l'autre, bande par bande, au fil de l'eau."""
    bank, taper = bands(), np.hanning(SIZE).astype('f')
    tail, last, parts = np.empty(0, 'f'), None, []
    for block in pcm(path, RATE, RATE * 20):
        x = np.concatenate((tail, block))
        if len(x) < SIZE:
            tail = x
            continue
        frames = sliding_window_view(x, SIZE)[::HOP]
        tail = x[len(frames) * HOP:]
        spectrum = abs(rfft(frames * taper)) @ bank
        logs = np.log1p(200 * spectrum)
        before = np.vstack((logs[:1] if last is None else last, logs[:-1]))
        last = logs[-1:]
        parts.append(np.maximum(logs - before, 0).mean(1))
    if not parts:
        raise TooShort('Audio trop court')
    flux = np.concatenate(parts)
    flux = np.maximum(flux - uniform_filter1d(flux, round(FPS * .4)), 0)
    flux /= np.sqrt(uniform_filter1d(flux ** 2, round(FPS * 6))) + 1e-4
    return np.minimum(gaussian_filter1d(flux, 1), 6)


def tempogram(flux):
    """Force de chaque tempo, chaque seconde : autocorrélation × Fourier.

    La première répond aussi aux fractions du tempo, la seconde à ses multiples : le produit
    ne garde que ce que les deux voient.
    """
    n = round(WINDOW_S * FPS)
    x = np.pad(flux, n // 2)
    centers = np.arange(0, len(flux), FPS).astype(int)
    taper = np.hanning(n)
    t = np.arange(n) / FPS
    wave = np.exp(-2j * np.pi * np.outer(t, GRID / 60))
    lags = 60 * FPS / GRID
    norm = np.correlate(taper, taper, 'full')[n - 1:]
    rows = []
    for c in centers:
        w = x[c:c + n]
        w = (w - w.mean()) * taper
        energy = (w ** 2).sum()
        if energy < 1e-6:
            rows.append(np.zeros(len(GRID)))
            continue
        spectrum = rfft(w, 2 * n)
        acf = np.fft.irfft(abs(spectrum) ** 2)[:n] / energy
        acf = acf / (norm / norm[0] + .05)
        comb = sum(np.interp(lags * k, np.arange(n), acf) for k in (1, 2, 3, 4)) / 4
        fourier = abs(w @ wave) / np.sqrt(energy * n / 2)
        rows.append(np.maximum(comb, 0) * fourier)
    return np.array(rows)


def fold(strength):
    """Une octave de tempo : 59, 118 et 236 BPM sont la même pulsation, comptée autrement.

    Sans cela, un couplet joué plus aéré passerait pour un tempo moitié moindre.
    """
    rows = np.zeros((len(strength), OCTAVE))
    for a in range(0, len(GRID), OCTAVE):
        part = strength[:, a:a + OCTAVE]
        rows[:, :part.shape[1]] += part
    return rows


def track(folded):
    """Tempo suivi seconde par seconde : glisser coûte peu, sauter coûte cher une fois."""
    top = folded.max(1, keepdims=True)
    weight = folded / np.maximum(top, .25 * np.percentile(top, 80) + 1e-9)
    gap = abs(np.arange(OCTAVE)[:, None] - np.arange(OCTAVE))
    cost = np.minimum(.25 * np.minimum(gap, OCTAVE - gap), 2.5)
    best, back = weight[0], []
    for row in weight[1:]:
        total = best[:, None] - cost
        source = total.argmax(0)
        back.append(source)
        best = total[source, np.arange(OCTAVE)] + row
    path = [int(best.argmax())]
    for source in back[::-1]:
        path.append(int(source[path[-1]]))
    return np.array(path[::-1])


def refine(folded, path):
    """Entre deux cases de la grille, par la parabole qui passe par les trois voisines."""
    i = np.arange(len(path))
    a, b, c = (folded[i, (path + d) % OCTAVE] for d in (-1, 0, 1))
    curve = a - 2 * b + c
    shift = np.where(curve < -1e-9, .5 * (a - c) / np.where(curve < -1e-9, curve, 1), 0)
    return path + np.clip(shift, -.5, .5)


# Réglés sur les prises réelles du groupe. Un groupe sans clic flotte de quelques pour cent
# d'un couplet à l'autre : en deçà de `DISTINCT`, c'est le même tempo.
DISTINCT = np.log2(1.08)
STEP = np.log2(1.06)
GLIDE = np.log2(1.2)
MIN_SECTION_S = 12
MIN_STRENGTH = .035
# Mêmes battements groupés par trois ou par deux (222 : 74 ou 111) : un rapport 3/2, à
# l'octave près. Ce n'est pas un changement de tempo, à condition que les deux pulsations
# s'entendent ensemble : sur nos prises, l'autre garde alors plus de 40 % de la force de la
# première, contre moins de 15 % quand le groupe change vraiment de tempo (97 puis 131).
TERNARY = np.log2(1.5)
SHARED = .4
LEVELS = (1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1, 4 / 3, 3 / 2, 2, 3, 4)
SLOWEST, FASTEST = 55, 180


def signed(a, b):
    """De b vers a, en octaves, à l'octave près : entre -0,5 et 0,5."""
    return (a - b + .5) % 1 - .5


def steps(line):
    """Couper là où le tempo change franchement sans que le suivi ait sauté.

    Dix secondes de part et d'autre : une accélération progressive n'a pas de marche.
    """
    cuts, side = [0], 10
    if len(line) > 2 * MIN_SECTION_S:
        jump = np.array([abs(np.median(line[i:i + side]) - np.median(line[i - side:i]))
                         for i in range(MIN_SECTION_S, len(line) - MIN_SECTION_S)])
        while len(jump) and jump.max() >= STEP:
            i = int(jump.argmax())
            cuts.append(i + MIN_SECTION_S)
            jump[max(0, i - MIN_SECTION_S):i + MIN_SECTION_S] = 0
    return sorted(cuts) + [len(line)]


def sections(folded):
    """Passages au tempo suivi sans rupture et assez marqué pour être cru."""
    path = track(folded)
    fine = refine(folded, path) / OCTAVE
    force = folded[np.arange(len(path)), path]
    rows = []
    for part in np.split(np.arange(len(path)), np.flatnonzero(
            abs(signed(fine[1:], fine[:-1])) > 3.5 / OCTAVE) + 1):
        line = np.unwrap(fine[part], period=1)
        cuts = steps(line)
        for a, b in zip(cuts, cuts[1:]):
            if b - a >= MIN_SECTION_S:
                low, high = np.percentile(line[a:b], [5, 95])
                rows.append(dict(a=int(part[a]), b=int(part[a]) + b - a, pitch=float(np.median(line[a:b])),
                                 line=line[a:b], force=float(force[part[a:b]].mean()), glide=high - low,
                                 profile=folded[part[a:b]].mean(0)))
    strongest = max((r['force'] for r in rows), default=0)
    return [r for r in rows if r['force'] >= max(MIN_STRENGTH, .3 * strongest)]


def heard(row, pitch):
    """Force d'une autre pulsation dans ce passage, rapportée à la sienne."""
    def at(p):
        i = round(p * OCTAVE)
        return max(row['profile'][(i + d) % OCTAVE] for d in range(-2, 3))
    return at(pitch) / (at(row['pitch']) + 1e-9)


def distance(row, other):
    """Écart de tempo entre deux passages, et ce qu'il faut ajouter au second pour les comparer."""
    gap = signed(other['pitch'], row['pitch'])
    if max(heard(row, other['pitch']), heard(other, row['pitch'])) >= SHARED:
        shift = min((0, TERNARY, -TERNARY), key=lambda s: abs(signed(gap + s, 0)))
    else:
        shift = 0
    return abs(signed(gap + shift, 0)), shift


def gather(rows, count=None):
    """Regrouper les passages de même tempo, les deux plus proches d'abord.

    Un groupe est jugé sur son plus long passage ; les autres s'y ramènent, ternaire compris.
    """
    groups = [dict(base=r, rows=[r], line=r['line']) for r in rows]
    while len(groups) > 1:
        gap, i, j = min((distance(g['base'], h['base'])[0], i, i + 1 + k)
                        for i, g in enumerate(groups) for k, h in enumerate(groups[i + 1:]))
        # La fiche annonce le nombre de tempi : on s'y tient, tant que l'écart s'entend.
        limit = 0 if not count else np.inf if len(groups) > count else DISTINCT / 2
        if gap >= (limit if count else DISTINCT):
            break
        first, second = sorted((groups[i], groups[j]), key=lambda g: -len(g['base']['line']))
        base = first['base']
        _, shift = distance(base, second['base'])
        # Même octave que la base, pour que la moyenne ait un sens.
        turn = signed(second['base']['pitch'] + shift, base['pitch']) + base['pitch'] - second['base']['pitch']
        groups[i] = dict(base=base, rows=first['rows'] + second['rows'],
                         line=np.concatenate((first['line'], second['line'] + turn)))
        groups.pop(j)
    for g in groups:
        g['pitch'] = float(np.median(g['line']))
    return groups


def bpm_of(pitch):
    return 2 * GRID[0] * 2 ** (pitch % 1)


def level_scores(strength, group, center=105):
    """À combien compter la pulsation : la force de chaque niveau, au tempo réellement joué.

    Double et moitié, toujours. Par trois, seulement si cette battue s'entend aussi : sans
    quoi une prise jouée à 133 se lirait 100 pour ressembler à la fiche. Une battue se tient
    plutôt autour de 105 : à force voisine, c'est elle qu'on compte.
    """
    totals, axis = {}, np.arange(len(GRID)) / OCTAVE
    for level in LEVELS:
        bpm = bpm_of(group['pitch']) * level
        if not SLOWEST <= bpm <= FASTEST:
            continue
        total = 0
        for r in group['rows']:
            drift = signed(r['line'], group['pitch'])
            drift = np.where(abs(drift) < .1, drift, 0)
            x = np.log2(bpm / GRID[0]) + drift
            total += sum(np.interp(v, axis, strength[t]) for v, t in zip(x, range(r['a'], r['b'])))
        totals[bpm] = max(total, 0), np.log2(level) % 1 == 0
    needed = SHARED * max(total for total, double in totals.values() if double)
    return {bpm: float(np.sqrt(total) * np.exp(-.5 * (np.log2(bpm / center) / .65) ** 2))
            for bpm, (total, double) in totals.items() if double or total >= needed}


def read(path, sheet):
    """Ce qu'une prise dit d'elle-même, avant de choisir à combien compter sa pulsation."""
    strength = tempogram(onsets(path))
    rows = sections(fold(strength))
    played = sum(r['b'] - r['a'] for r in rows)
    # Trop peu de passages à la pulsation nette : piano et voix libres, discussion, accordage.
    if played < max(MIN_SECTION_S, .4 * len(strength)):
        return None
    groups = gather(rows, sheet.get('count') if sheet.get('kind') == 'multiple' else None)
    # Un tempo de passage ne compte qu'à partir d'un douzième de ce qui est joué.
    groups = [g for g in groups if len(g['line']) >= played / 12]
    groups.sort(key=lambda g: -len(g['line']))
    gliding = sum(len(r['line']) for r in rows if r['glide'] > GLIDE) > played / 2
    return dict(strength=strength, groups=groups, gliding=gliding, scores=level_scores(strength, groups[0]))


def near(a, b):
    return abs(np.log2(a / b)) < np.log2(1.2)


def agreed(reads, known):
    """Le tempo que les prises d'un morceau désignent ensemble.

    Une même pulsation se lit 84 sur une prise et 168 sur l'autre : sans fiche pour trancher,
    c'est la majorité qui décide, prises déjà analysées comprises.
    """
    votes = [{k: v / max(r['scores'].values()) for k, v in r['scores'].items()} for r in reads if r['scores']]
    votes += [{bpm: 1.} for bpm in known]
    options = [bpm for vote in votes for bpm in vote]
    if not options:
        return None
    return max(options, key=lambda o: sum(max((v for k, v in vote.items() if near(k, o)), default=0) for vote in votes))


def describe(found, target, sheet):
    if not found or not found['scores']:
        return dict(kind='unknown')
    kind = sheet.get('kind')
    main, *others = found['groups']
    scores = found['scores']
    if kind == 'multiple' and sheet.get('bpm'):
        # Avec plusieurs tempi, celui de la fiche est celui du départ.
        main, *others = sorted(found['groups'], key=lambda g: min(r['a'] for r in g['rows']))
        scores = level_scores(found['strength'], main)
    # Une fiche à 200 l'emporte sur les bornes d'une battue ordinaire.
    doubles = [bpm_of(main['pitch']) * 2. ** k for k in range(-2, 3)]
    close = [b for b in (*scores, *doubles) if target and near(b, target)]
    bpm = min(close, key=lambda b: abs(np.log2(b / target))) if close else max(scores, key=scores.get)
    tempi = [bpm]
    for g in others:
        # Les autres passages se comptent au plus près du principal.
        counted = level_scores(found['strength'], g, bpm)
        tempi.append(max(counted, key=counted.get))
    # Ce que la pulsation principale vaudrait, comptée autrement : au membre de trancher.
    also = sorted((b for b, v in scores.items() if b != bpm and v >= .4 * max(scores.values())),
                  key=lambda b: -scores[b])[:2]

    if kind == 'variable' or not kind and found['gliding']:
        line = np.concatenate([g['line'] - g['pitch'] + np.log2(t) for g, t in zip([main, *others], tempi)])
        low, high = 2 ** np.percentile(line, [5, 95])
        return dict(kind='variable', bpm=round(bpm, 1), low=round(float(low), 1), high=round(float(high), 1), also=[])
    # La fiche dit « un seul tempo » : les écarts d'un passage ne la contredisent pas.
    groups = [main] if kind == 'fixed' else [main, *others]
    low, high = bpm * 2 ** (np.percentile(main['line'], [10, 90]) - main['pitch'])
    result = dict(kind='multiple' if len(groups) > 1 else 'steady', bpm=round(bpm, 1),
                  low=round(float(low), 1), high=round(float(high), 1), also=[round(b, 1) for b in also])
    if len(groups) > 1:
        rows = sorted((r['a'], r['b'], i) for i, g in enumerate(groups) for r in g['rows'])
        parts = []
        for a, b, i in rows:
            if parts and parts[-1][2] == i:
                parts[-1][1] = b
            else:
                parts.append([a, b, i])
        # Dans l'ordre où on les joue.
        order = list(dict.fromkeys(i for *_, i in parts))
        result.update(tempi=[round(tempi[i], 1) for i in order],
                      sections=[dict(start_s=a, end_s=b, tempo=order.index(i)) for a, b, i in parts])
    return result


def analyze(job):
    """Un morceau : sa fiche, le tempo des prises déjà analysées, et celles qui attendent."""
    sheet = job.get('sheet') or {}
    found, unreadable = {}, set()
    for take in job['takes']:
        try:
            found[take['id']] = read(take['path'], sheet)
        except (OSError, ValueError) as error:
            print('Audio indisponible', take['id'], error, file=sys.stderr)
            found[take['id']] = None
            if not isinstance(error, TooShort):
                unreadable.add(take['id'])
    target = sheet.get('bpm') or agreed([r for r in found.values() if r], job.get('known', []))
    return [dict(id=key, **describe(value, target, sheet), **(dict(unreadable=True) if key in unreadable else {}))
            for key, value in found.items()]


if __name__ == '__main__':
    print(json.dumps(analyze(json.load(sys.stdin)), allow_nan=False))
