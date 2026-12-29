"""Proposition de sections pour une grille : où elles commencent, lesquelles se ressemblent, et un nom.

Quatre indices, lus mesure par mesure : le chant paraît ou se tait, la boucle d'accords se rompt, un
passage revient ailleurs, le son change. L'entrée de la voix ouvre le premier passage chanté. Les noms
suivent l'ordre et les retours, jamais les paroles : ce sont des propositions, qu'un musicien confirme
une à une.
"""
import numpy as np
from scipy.ndimage import gaussian_filter1d

# Chant, chœur, psalmodie, rap, musique vocale, a cappella, dans la version épinglée de YAMNet.
VOICE = [24, 25, 27, 31, 32, 249, 250]
# On compare quatre mesures à quatre mesures.
W = 4
MIN_BARS = 12
# Réglés sur la prise relue par le groupe et sur sept prises de trois morceaux à la structure connue ;
# les valeurs voisines donnent à peu près le même résultat.
SUNG, LOUDER, COLOUR, BREAK, RETURN = 1., .2, .5, 2.6, 1.
COST = 1.7
ALIKE = .55
# Sur 32 morceaux du catalogue, les passages chantés montent tous au-dessus de 0,008, sauf un. Plus bas,
# rien ne dit qu'on chante.
HEARD = np.log10(.005)
# Le chant qui entre après un silence ouvre un passage. Silences en secondes : un souffle entre deux
# phrases, et une vraie absence.
BREATH, LONG = 1.5, 3.
FIRST, EARLY = 3., .75
# Un passage chanté plus long que ça en cache plusieurs : on le coupe là où le chant reprend son souffle.
STRETCH, PHRASE = 20, 2.4


def pool(x, bars, fps, parts=1):
    """Moyenne de chaque mesure, coupée en `parts` morceaux mis bout à bout."""
    rows = []
    for a, b in bars:
        edges = np.linspace(a, b, parts + 1) * fps
        rows.append(np.concatenate([x[:, min(int(p), x.shape[1] - 1):max(int(p) + 1, int(q))].mean(1)
                                    for p, q in zip(edges, edges[1:])]))
    return np.array(rows)


def split(values):
    """La limite entre les deux paquets que forment ces valeurs, et le milieu de chacun."""
    values = np.sort(values)
    edge = max(range(max(1, len(values) // 10), len(values) - len(values) // 10),
               key=lambda k: k * (len(values) - k) * (values[:k].mean() - values[k:].mean()) ** 2)
    return values[:edge].mean(), values[edge:].mean()


def entries(voice, step, times):
    """Où le chant reprend, mesure par mesure : la durée du silence qui précède, en secondes. Et la
    mesure où quelqu'un chante pour la première fois, si elle est nette."""
    result, first, heard = np.zeros(len(times)), None, np.log10(voice + 3e-4)
    low, high = split(heard)
    if high < HEARD:
        return result, first
    on = heard > (low + high) / 2
    # Une seconde isolée au milieu d'un silence n'est pas une entrée.
    for i in np.flatnonzero(on):
        if not on[max(0, i - 2):i].any() and not on[i + 1:i + 3].any():
            on[i] = False
    last = 0
    for i in np.flatnonzero(on):
        gap, last = (i - last) * step, i + 1
        if gap < BREATH or on[i:i + 4].mean() < .75:
            continue
        # Une levée part avant la barre, une attaque peut tarder : la barre la plus proche.
        at = (i + .3) * step
        bar = int(np.argmin(abs(times[:, 0] - at)))
        if abs(times[bar, 0] - at) <= times[bar, 1] - times[bar, 0]:
            first = bar if i * step == gap else first
            result[bar] = max(result[bar], gap)
    return result, first


def features(bars, voice, voice_step, sound, colour, level, fps):
    times = np.array([[bar['start_ms'], bar['end_ms']] for bar in bars]) / 1000
    # YAMNet n'entend presque jamais un chant pris dans un groupe comme un chant : seul l'écart
    # entre deux passages de la même prise parle, d'où l'échelle logarithmique.
    heard = gaussian_filter1d(np.log10(voice + 3e-4), 1.)
    sung = np.interp(times.mean(1), (np.arange(len(heard)) + .5) * voice_step, heard)
    notes = pool(sound, times, fps, 2)
    notes -= notes.mean(0)
    notes /= np.linalg.norm(notes, axis=1, keepdims=True) + 1e-9
    timbre = pool(colour, times, fps)
    timbre = (timbre - timbre.mean(0)) / (timbre.std(0) + 1e-6)
    entry, first = entries(voice, voice_step, times)
    return dict(sung=sung, entry=entry, first=first, notes=notes, timbre=timbre, level=pool(level[None], times, fps)[:, 0],
                free=np.array([bar['timing'] == 'free' for bar in bars]))


def boundaries(f):
    """Ce qui sépare chaque mesure de la précédente."""
    n, same = len(f['sung']), f['notes'] @ f['notes'].T
    beat = ~f['free']
    spread, swing = max(.2, f['sung'][beat].std()), max(2, f['level'][beat].std())
    voice = np.zeros(n)
    for i in range(1, n):
        voice[i] = min(abs(f['sung'][max(0, i - W):i].mean() - f['sung'][i:i + W].mean()) / spread, 2)
    entry, first = np.zeros(n), f['first']
    if first:
        # Le premier passage chanté s'ouvre quand la voix entre, ou une à deux mesures avant si les
        # accords le disent. Jamais juste après : ce serait couper la première phrase.
        voice[first + 1:first + W] = 0
        entry[max(0, first - 2):first] = EARLY * FIRST
        entry[first] = FIRST

    def match(i, j):
        """Quatre mesures depuis `i` et quatre depuis `j` : la même suite ?"""
        if min(i, j) < 0 or max(i, j) + W > n:
            return None
        return float(np.mean([same[i + k, j + k] for k in range(W)]))

    result = np.zeros(n)
    for i in range(1, n):
        if f['free'][i] and f['free'][i - 1]:
            continue
        before, after = slice(max(0, i - W), i), slice(i, i + W)
        louder = min(abs(f['level'][before].mean() - f['level'][after].mean()) / swing, 2)
        colour = min(np.sqrt(((f['timbre'][before].mean(0) - f['timbre'][after].mean(0)) ** 2).mean()), 2)
        # La boucle de 2, 4 ou 8 mesures qui tournait jusqu'ici continue-t-elle ?
        broken = 0.
        for loop in (2, 4, 8):
            turning = match(i - W, i - W - loop)
            if turning is not None and turning > .5:
                goes_on = [same[i + k, i - loop + k % loop] for k in range(W) if i + k < n]
                broken = max(broken, min(turning - np.mean(goes_on), 1))
        # Un passage déjà entendu, ou qui reviendra, commence ou finit ici.
        turns = []
        for j in range(W, n - W):
            here, ahead = match(i, j), match(i - W, j - W)
            if abs(i - j) >= 8 and here is not None and ahead is not None:
                gain = max(0, here) - max(0, ahead)
                turns += [gain, -.7 * gain]
        returns = np.mean(sorted(turns)[-2:]) if len(turns) > 1 else 0
        # Le chanteur part souvent une mesure avant, ou finit une mesure après.
        near = max(voice[i], .75 * voice[i - 1], .75 * voice[min(n - 1, i + 1)])
        result[i] = SUNG * near + LOUDER * louder + COLOUR * colour + max(BREAK * broken, RETURN * returns) + entry[i]
        if f['free'][i] != f['free'][i - 1]:
            result[i] += 2
    return result


def cut(score, free):
    """Le meilleur découpage : des limites marquées, et des longueurs de 8 ou 4 mesures si possible."""
    n = len(score)
    best, back, freed = np.full(n + 1, -np.inf), [0] * (n + 1), np.cumsum(np.r_[0, free])
    best[0] = 0
    for end in range(1, n + 1):
        for start in range(max(0, end - 64), end):
            size = end - start
            odd = 0.
            if (freed[end] - freed[start]) / size <= .5:
                odd = 0 if size % 8 == 0 else .2 if size % 4 == 0 else .5 if size % 2 == 0 else .65
                odd += 2.2 if size < 4 else .7 if size < 6 else .3 if size < 8 else 0
            total = best[start] + (score[end] if end < n else 0) - COST - odd - .06 * max(0, size - 32)
            if total > best[end]:
                best[end], back[end] = total, start
    spans, end = [], n
    while end:
        spans.append((back[end], end))
        end = back[end]
    return spans[::-1]


def phrases(spans, sung, score, f):
    """Coupe les longs passages chantés d'une traite, qu'une même boucle d'accords ne sépare pas."""
    result, breath = [], PHRASE * np.minimum(f['entry'] / LONG, 1)
    for (a, b), voiced in zip(spans, sung):
        if voiced and b - a > STRETCH:
            inside = score[a:b].copy()
            inside[W:-W] += breath[a + W:b - W]
            result += [(a + x, a + y) for x, y in cut(inside, f['free'][a:b])]
        else:
            result.append((a, b))
    return result


def likeness(notes, one, other):
    """Deux passages jouent-ils la même suite, au meilleur décalage ?"""
    a, b = sorted((notes[slice(*one)], notes[slice(*other)]), key=len)
    same, best = a @ b.T, -1.
    for shift in range(-(len(a) // 2), len(b) - len(a) // 2):
        pairs = [same[i, i + shift] for i in range(len(a)) if 0 <= i + shift < len(b)]
        if len(pairs) >= min(W, len(a)):
            best = max(best, float(np.mean(pairs)))
    return best


def voiced(f, spans):
    """Chanté ou non : la limite tombe entre les deux paquets de mesures que forme cette prise."""
    low, high = split(f['sung'][~f['free']])
    if high < HEARD:
        return [False] * len(spans)
    if high - low < .3:  # d'un bout à l'autre pareil : on chante tout du long
        return [True] * len(spans)
    return [bool(f['sung'][a:b].mean() > (low + high) / 2) for a, b in spans]


def group(f, spans, sung):
    """Rapproche les passages semblables. Un même enchaînement chanté ou non reste deux passages."""
    same = np.array([[likeness(f['notes'], a, b) for b in spans] for a in spans])
    sets = [[i] for i in range(len(spans))]
    while True:
        pairs = [(same[np.ix_(x, y)].mean(), i, j) for i, x in enumerate(sets) for j, y in enumerate(sets[:i])
                 if sung[x[0]] == sung[y[0]]]
        if not pairs or max(pairs)[0] <= ALIKE:
            break
        _, i, j = max(pairs)
        sets[j] += sets.pop(i)
    sets.sort(key=min)
    return [next(k for k, members in enumerate(sets) if i in members) for i in range(len(spans))]


def name(spans, sung, groups, free, level):
    """Des noms d'usage, d'après l'ordre et les retours."""
    voices = [i for i, yes in enumerate(sung) if yes and not free[i]]
    if not voices:
        return [None if not free[i] else 'Intro' if i == 0 else 'Fin' if i == len(spans) - 1 else 'Libre'
                for i in range(len(spans))]
    order = list(dict.fromkeys(groups[i] for i in voices))
    often = [g for g in order if sum(groups[i] == g for i in voices) > 1]
    loud = {g: np.mean([level[i] for i in voices if groups[i] == g]) for g in order}
    verse = chorus = None
    if len(often) > 1:
        # Le couplet ouvre ; le refrain est ce qui le suit le plus souvent, le plus fort à égalité.
        verse = often[0]
        follows = lambda g: sum(groups[a] == verse and groups[b] == g for a, b in zip(voices, voices[1:]))
        chorus = max(often[1:], key=lambda g: (follows(g), loud[g]))
    elif often:
        # Un seul passage chanté revient : le refrain, si autre chose l'a précédé.
        verse, chorus = (order[0], often[0]) if often[0] != order[0] else (often[0], None)
    else:
        verse = order[0]
    seen, result = False, []
    for i in range(len(spans)):
        if i in voices:
            seen = seen or groups[i] == chorus
            result.append('Couplet' if groups[i] == verse else 'Refrain' if groups[i] == chorus
                          else 'Pont' if seen else 'Couplet')
        elif i < voices[0]:
            result.append('Intro')
        elif i > voices[-1] and (i == len(spans) - 1 or all(free[i:])):
            result.append('Fin')
        else:
            result.append('Instrumental' if spans[i][1] - spans[i][0] > 8 else 'Interlude')
    return result


def propose(bars, **sounds):
    """`[{start_ms, label, group}]`, vide quand la prise ne s'y prête pas."""
    if sum(bar['timing'] != 'free' for bar in bars) < MIN_BARS:
        return []
    f = features(bars, **sounds)
    score = boundaries(f)
    spans = cut(score, f['free'])
    spans = phrases(spans, voiced(f, spans), score, f)
    sung = voiced(f, spans)
    groups = group(f, spans, sung)
    free = [bool(f['free'][a:b].mean() > .5) for a, b in spans]
    level = [float(f['level'][a:b].mean()) for a, b in spans]
    names = name(spans, sung, groups, free, level)
    letters, last = {}, 0
    result, singing = [], False
    for (start, _), label, key, chant in zip(spans, names, groups, sung):
        # Sans chant, rien ne dit lequel est le refrain : des lettres, comme sur une partition.
        label = label or 'Partie ' + letters.setdefault(key, chr(65 + min(len(letters), 25)))
        # Une seule mesure chantée n'est pas une section : elle ouvre la suivante.
        if result and singing and start - last == 1:
            result[-1].update(label=label, group=f'g{key + 1}')
            singing = chant
            continue
        # Deux bouts d'intro ou d'instrumental qui se suivent n'en font qu'un ; une bribe chantée
        # rejoint aussi le passage qu'elle prolonge.
        if result and result[-1]['label'] == label and (not chant or start - last < 4):
            continue
        last, singing = start, chant
        result.append(dict(start_ms=bars[start]['start_ms'], label=label, group=f'g{key + 1}'))
    return result
