"""Proposition de grille pour une prise : tonalité, mesures, accords, sections. JSON sur les flux standard.

Trois lectures du même son : le tempo suivi (tempo.py), les accords entendus (chords.py), et
Librosa, qui place les temps, donne la tonalité et un second avis sur chaque accord. Quand la prise a
été séparée en pistes (separate.py), accords et basse se lisent sans la voix ni la batterie, et les temps
sans la voix quand il y a une batterie. Rien ici n'est sûr : tout est une proposition, que les musiciens corrigent.
"""
import os

# Avant tout import de Librosa : son code compilé se garde à côté de lui, prêt dès l'installation.
os.environ.setdefault('NUMBA_NUM_THREADS', '1')

import itertools
import json
import sys
from collections import Counter

import librosa
import numpy as np
from scipy.ndimage import gaussian_filter1d, maximum_filter1d

import chords
import sections
import tempo
from analyze import STEP, detect, pcm

RATE, HOP = 22050, 1024
FPS = RATE / HOP
BINS = 7 * 36
# Au-delà, le calcul prendrait trop de mémoire : une prise est un morceau, pas une répétition.
MAX_S = 20 * 60
BLOCK, MARGIN = 1024, 64
TIGHTNESS = 100
# Contrôlés sur 40 prises : le changement d'accord, puis la basse, désignent le premier temps.
WEIGHTS = np.array([1., .5])
# Rester dans le compte, ou recaler le premier temps en route : une mesure plus courte est rare.
SLIP = 12
# Sauf une demi-mesure qui revient à chaque tour de la boucle, sur le même accord : contrôlé sur 36
# prises, seul le morceau qui en a vraiment une est touché.
HALF, RECURS = 3, 3
# Le motif reconnu, chacun de ses retours coûte moins.
KNOWN = 1
# Sous le niveau de la prise de plus que cela (dB), la piste « batterie » ne porte que des restes : 2 à 10
# avec un batteur, plus de 25 sans, sur 24 prises.
NO_DRUMS = 18
# Un accord plus court, hors de toute mesure, n'est qu'un bruit.
MIN_FREE_S = .8

# Profils de Krumhansl et Kessler.
MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]


def norm(x):
    return x / (x.sum(axis=0) + 1e-8)


def spectrum(y):
    """Transformée à Q constant, sa part tenue (sans les percussions). Par blocs, pour la mémoire."""
    middle = len(y) // 2
    tuning = librosa.estimate_tuning(y=y[max(0, middle - 60 * RATE):middle + 60 * RATE], sr=RATE,
                                     n_fft=8192, resolution=.01)
    frames = 1 + len(y) // HOP
    parts = []
    for a in range(0, frames, BLOCK):
        low, high = max(0, a - MARGIN), min(frames, a + BLOCK + MARGIN)
        c = abs(librosa.cqt(y=y[low * HOP:high * HOP], sr=RATE, hop_length=HOP, fmin=librosa.note_to_hz('C1'),
                            n_bins=BINS, bins_per_octave=36, tuning=3 * tuning))
        held, _ = librosa.decompose.hpss(c, kernel_size=(11, 19), margin=(1.5, 1.))
        parts.append(held[:, a - low:min(a + BLOCK, frames) - low].astype('f'))
    return np.concatenate(parts, axis=1)


def colour(y):
    """Couleur du son et volume, image par image, pour les sections. Par blocs, pour la mémoire."""
    size, parts = 2048, []
    wide = np.pad(y, size // 2)
    for a in range(0, 1 + len(y) // HOP, BLOCK):
        power = abs(librosa.stft(wide[a * HOP:(a + BLOCK - 1) * HOP + size], n_fft=size, hop_length=HOP, center=False)) ** 2
        mel = librosa.power_to_db(librosa.feature.melspectrogram(S=power, sr=RATE, n_mels=64), top_db=None)
        parts.append(np.vstack((10 * np.log10(power.mean(0) + 1e-12), librosa.feature.mfcc(S=mel, n_mfcc=14)[1:])))
    both = np.concatenate(parts, axis=1)
    return both[1:], np.maximum(both[0], -120)


def pitches(held):
    """Force des douze notes, prise sur les seules crêtes, sans l'octave la plus grave."""
    crest = held * (maximum_filter1d(held, size=7, axis=0) == held)
    bins = np.add.reduceat(np.roll(crest, 1, axis=0), np.arange(0, len(crest), 3), axis=0)
    return norm(gaussian_filter1d(bins.reshape(7, 12, -1)[1:].sum(axis=0), 4, axis=1))


def key_of(held):
    chroma = librosa.feature.chroma_cqt(C=held, sr=RATE, bins_per_octave=36, hop_length=HOP, norm=None)
    mean = norm(chroma).mean(axis=1)
    if mean.std() < 1e-8:
        return None
    _, root, mode = max((np.corrcoef(mean, np.roll(profile, root))[0, 1], root, mode)
                        for profile, mode in ((MAJOR, ''), (MINOR, 'm')) for root in range(12))
    flat = (root + 3 * (mode == 'm')) % 12 in chords.FLAT_KEYS
    return (chords.FLATS if flat else chords.SHARPS)[root] + mode


def second_opinion(sound):
    """Les accords selon Librosa : 36 gabarits (majeur, mineur, quinte), lissés dans le temps."""
    labels, models = [], []
    for root, note in enumerate(chords.SHARPS):
        for suffix, third in (('m', 3), ('', 4), ('5', None)):
            shape = np.zeros(12)
            shape[0], shape[7] = 1, .8
            if third:
                shape[third] = .69
            labels.append(note + suffix)
            models.append(np.roll(shape, root) / np.linalg.norm(shape))
    scores = np.array(models) @ (sound / np.maximum(np.linalg.norm(sound, axis=0), 1e-8))
    scores[2::3] -= .028
    best, back = scores[:, 0], []
    for row in scores[:, 1:].T:
        top = best.argmax()
        back.append(np.where(best >= best[top] - 2.9, np.arange(len(best)), top))
        best = row + np.maximum(best, best[top] - 2.9)
    path = [best.argmax()]
    for source in reversed(back):
        path.append(source[path[-1]])
    result, i = [], 0
    for label, group in itertools.groupby(reversed(path)):
        result.append([round(i / FPS, 2), labels[label]])
        i += sum(1 for _ in group)
    return result


def pulse(path, bpm):
    """Passages au tempo suivi : [début, fin, tempo seconde par seconde], et les attaques."""
    flux = tempo.onsets(path)
    found = tempo.read(path, {})
    if not found or not found['scores']:
        return flux, []
    main, *others = found['groups']
    levels = [tempo.bpm_of(main['pitch']) * level for level in tempo.LEVELS]
    counted = min(levels, key=lambda b: abs(np.log2(b / bpm))) if bpm else max(found['scores'], key=found['scores'].get)
    rows = []
    for group in found['groups']:
        if group is main:
            level = counted
        else:
            scores = tempo.level_scores(found['strength'], group, counted)
            level = max(scores, key=scores.get)
        for row in group['rows']:
            drift = tempo.signed(row['line'], group['pitch'])
            rows.append([row['a'], row['b'], level * 2 ** np.where(abs(drift) < .1, drift, 0)])
    return flux, sorted(rows, key=lambda r: r[0])


def beats(flux, rows):
    """Les temps, passage par passage. Hors des passages au tempo net, aucun n'est inventé."""
    # Deux passages qui se touchent se suivent d'une traite, au tempo qui change en route.
    joined = []
    for a, b, line in rows:
        if joined and a - joined[-1][1] <= 2:
            joined[-1][2] = np.concatenate((joined[-1][2], np.full(a - joined[-1][1], line[0]), line))
            joined[-1][1] = b
        else:
            joined.append([a, b, line])
    result = []
    for a, b, line in joined:
        first, last = round(a * tempo.FPS), min(round(b * tempo.FPS), len(flux))
        curve = np.interp(np.arange(last - first) / tempo.FPS, np.arange(len(line)) + .5, line)
        _, at = librosa.beat.beat_track(onset_envelope=flux[first:last], sr=tempo.RATE, hop_length=tempo.HOP,
                                        bpm=curve, tightness=TIGHTNESS, trim=False, units='frames')
        if len(at) >= 8:
            result.append((at + first) / tempo.FPS)
    return result



def accents(at, events, held):
    """Ce qui désigne un premier temps : l'accord change, la basse bouge. Pas la frappe, plus forte
    sur la caisse claire que sur le premier temps."""
    gap = float(np.median(np.diff(at)))
    # Un changement d'accord entendu compte pour le temps le plus proche, un peu pour ses voisins.
    change = np.zeros(len(at))
    for start, _ in events[1:]:
        away = abs(at - start)
        if away.min() < gap:
            change += np.exp(-.5 * (away / (.35 * gap)) ** 2)
    low = held[:3 * 24]  # do1 à si2 : la basse
    frame = np.clip((at * FPS).astype(int), 0, held.shape[1] - 1)
    step = max(1, round(gap * FPS))
    turn = np.zeros(len(at))
    for i, f in enumerate(frame):
        before, after = low[:, max(0, f - step):f], low[:, f:f + step]
        if before.shape[1] and after.shape[1]:
            a, b = before.mean(1), after.mean(1)
            turn[i] = 1 - a @ b / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-6)
    scale = lambda x: (x - x.mean()) / (x.std() + 1e-6)
    return np.array([scale(change), scale(turn)])



def downbeats(score, count, short=None, cost=KNOWN):
    """La place de chaque temps dans sa mesure, premier temps = 0. `short` : les temps où une mesure
    peut s'ouvrir après une demi-mesure sans que cela coûte autant qu'un accident."""
    half = count // 2
    gain = np.zeros((len(score), count))
    gain[:, 0] = score
    best, back = gain[0].copy(), []
    for i, row in enumerate(gain[1:], 1):
        regular = np.roll(best, 1)
        source = np.roll(np.arange(count), 1)
        jump = best.max() - SLIP
        source = np.where(regular >= jump, source, best.argmax())
        moved = np.maximum(regular, jump)
        if short is not None and short[i] and best[half - 1] - cost > moved[0]:
            moved[0], source[0] = best[half - 1] - cost, half - 1
        back.append(source)
        best = moved + row
    place = [int(best.argmax())]
    for source in back[::-1]:
        place.append(int(source[place[-1]]))
    return np.array(place[::-1])


def halves(at, clues, count, events):
    """Les temps qui suivent une demi-mesure, quand elle revient : le même accord, entre les mêmes voisins.
    Une mesure courte isolée, elle, se confond avec un accord joué en avance. `None` : aucune."""
    if count < 4 or count % 2:
        return None
    half = count // 2
    ends = np.append(at[1:], 2 * at[-1] - at[-2])
    roots = [pitch_class(name) if name else None for name in (during(events, a, b) for a, b in zip(at, ends))]
    place = downbeats(WEIGHTS @ clues, count, np.ones(len(at), bool), HALF)
    around = {i: (roots[i - half - 1], roots[i - half], roots[i]) for i in range(half + 1, len(at))}
    seen = Counter(around[i] for i in around if place[i] == 0 and place[i - 1] == half - 1)
    short = np.zeros(len(at), bool)
    for i, (before, held, after) in around.items():
        short[i] = held != after and seen[before, held, after] >= RECURS
    return short if short.any() else None


def trusted(clues, count, short=None):
    """Les deux indices désignent le même temps, et la mesure ressort mieux que sa moitié."""
    first, second = (downbeats(clue, count, short)[0] for clue in clues)
    score = WEIGHTS @ clues

    def strength(n):
        if n == count and short is not None:
            opens = score[downbeats(score, count, short) == 0]
            return opens.mean() * np.sqrt(len(opens))
        return max(score[k::n].mean() for k in range(n)) * np.sqrt(len(score) / n)
    return bool(first == second and all(strength(count) > strength(n) for n in range(2, count) if count % n == 0))


def pitch_class(name):
    root = name.rstrip('m5°')
    return (chords.SHARPS if root in chords.SHARPS else chords.FLATS).index(root)


def during(events, a, b):
    """L'accord qui tient le plus longtemps entre deux instants."""
    held = {}
    for i, (start, name) in enumerate(events):
        end = events[i + 1][0] if i + 1 < len(events) else np.inf
        if end > a and start < b:
            held[name] = held.get(name, 0) + min(end, b) - max(start, a)
    return max(held, key=held.get) if held else None


def chord(name, other, names):
    """Un accord de la grille. `alt` : l'autre lecture possible, à vérifier. Librosa y entend une autre
    fondamentale ; un accord diminué, que ses gabarits ignorent, se confond avec le mineur."""
    result = dict(symbol=name or 'N')
    if name and name.endswith('°'):
        result['alt'] = name[:-1] + 'm'
    elif name and other and pitch_class(name) != pitch_class(other):
        result['alt'] = names[pitch_class(other)] + other[len(other.rstrip('m5')):]
    return result


def measured(at, place, sure, count, events, others, names, duration):
    """Les mesures d'un passage à la pulsation nette, un accord par temps au plus."""
    starts = np.flatnonzero(place == 0)
    if len(starts) < 2:
        return []
    usual = float(np.median(np.diff(at[starts])))
    # Une demi-mesure isolée reste douteuse ; celle qui revient fait partie du morceau.
    known = (count, count / 2) if (np.diff(starts) * 2 == count).sum() >= RECURS else (count,)
    bars = []
    for i, first in enumerate(starts):
        last = starts[i + 1] if i + 1 < len(starts) else None
        end = at[last] if last is not None else min(at[first] + usual, duration)
        times = [*at[first:last if last is not None else first + count], end]
        times = [t for t in times if t <= end]
        held = []
        for a, b in zip(times, times[1:]):
            if b > a:
                found = chord(during(events, a, b), during(others, a, b), names)
                if not held or found['symbol'] != held[-1]['symbol']:
                    held.append(dict(at=a, **found))
                elif 'alt' not in found:
                    held[-1].pop('alt', None)
        size = last - first if last is not None else count
        steady = sure and abs((end - at[first]) / size * count - usual) < .15 * usual and size in known
        bars.append(dict(start=at[first], end=end, timing='estimated' if steady else 'uncertain', chords=held,
                         **(dict(beats=int(size)) if size != count else {})))
    silent = [all(c['symbol'] == 'N' for c in bar['chords']) for bar in bars]
    if all(silent):
        return []
    return bars[silent.index(False):len(bars) - silent[::-1].index(False)]


def free(a, b, events, others, names):
    """Hors pulsation : une case par accord entendu, sans mesure. Un silence reste un trou."""
    bars = []
    for i, (start, name) in enumerate(events):
        low = max(start, a)
        high = min(events[i + 1][0] if i + 1 < len(events) else b, b)
        if name and high - low >= MIN_FREE_S:
            bars.append(dict(start=low, end=high, timing='free',
                             chords=[dict(at=low, **chord(name, during(others, low, high), names))]))
    return bars


def build(regions, places, sure, count, events, others, names, duration):
    grid, cursor = [], 0.
    for at, place, good in zip(regions, places, sure):
        bars = measured(at, place, good, count, events, others, names, duration)
        if bars:
            grid += free(cursor, bars[0]['start'], events, others, names) + bars
            cursor = bars[-1]['end']
    return grid + free(cursor, duration, events, others, names)


def to_ms(grid, duration):
    """Millisecondes entières, sans recouvrement : ce que garde la grille."""
    result, last = [], 0
    for bar in grid:
        start, end = max(last, round(bar['start'] * 1000)), min(round(bar['end'] * 1000), round(duration * 1000))
        if end <= start:
            continue
        held = []
        for c in bar['chords']:
            offset = max(0, round(c.pop('at') * 1000) - start)
            if offset < end - start and (not held or offset > held[-1]['offset_ms']):
                held.append(dict(offset_ms=offset, **c))
        result.append(dict(start_ms=start, end_ms=end, timing=bar['timing'], chords=held,
                           **({'beats': bar['beats']} if 'beats' in bar else {})))
        last = end
    return result


def whole(path):
    blocks, size = [], 0
    for block in pcm(path, RATE, RATE * 30):
        blocks.append(block)
        size += len(block)
        if size > MAX_S * RATE:
            raise ValueError('Prise trop longue')
    if size < RATE:
        raise ValueError('Prise trop courte')
    return np.concatenate(blocks)


def struck(flux, drums):
    """Sans batteur, la piste « batterie » ne garde que les attaques les plus sèches de la prise : elles
    aident un peu, comptées en plus."""
    flux = flux / (flux.std() + 1e-9)
    shared = min(len(flux), len(drums))
    flux[:shared] += drums[:shared] / (drums.std() + 1e-9)
    return flux


def drummer(path, power):
    """La seconde où la batterie entre pour de bon ; `None` : pas de batteur. `power` : celle de la prise."""
    seconds = [(abs(y).max(), (y ** 2).mean()) for y in pcm(path, RATE, RATE)]
    peaks, loud = np.array(seconds).T
    if 10 * np.log10((loud.mean() + 1e-12) / (power + 1e-12)) < -NO_DRUMS:
        return None
    playing = peaks > .25 * np.percentile(peaks, 75)
    # Six secondes de suite, à une près : ni un compte aux baguettes, ni un coup isolé.
    settled = np.flatnonzero(np.convolve(playing, np.ones(6), 'valid') >= 5)
    return int(settled[0]) if len(settled) else None


def counted_in(rows, entry):
    """Une intro sans batterie se compte parfois aux 3/4 ou aux 4/3 de son tempo. Celui auquel le batteur
    entre tranche."""
    after = next((row for row in rows if row[1] > entry + 8), None)
    if after is None:
        return rows
    first = max(0, entry - after[0])
    played = np.median(after[2][first:first + 20])
    result = []
    for a, b, line in rows:
        if a < after[0] and b <= max(entry, after[0]) + 2:
            ratio = played / np.median(line)
            line = line * next((f for f in (4 / 3, 3 / 4, 2 / 3, 3 / 2) if abs(ratio / f - 1) < .05), 1)
        result.append([a, b, line])
    return result


def analyze(job):
    y, stems = whole(job['path']), job.get('stems')
    duration, count = len(y) / RATE, job.get('count') or 4
    timbre, level = colour(y)
    band = rhythm = job['path']
    entry = None
    if stems:
        entry = drummer([stems['drums']], (y ** 2).mean())
        if entry is not None:
            # La voix brouille le tempo ; la batterie seule, elle, le perd dès qu'elle se tait ou se dédouble.
            rhythm = [stems['drums'], stems['bass'], stems['other']]
        # Sans la voix ni la batterie, les accords et la basse ressortent.
        band = [stems['bass'], stems['other']]
        size, y = len(y), whole(band)[:len(y)]
        y = np.pad(y, (0, size - len(y)))
    held = spectrum(y)
    del y
    key = key_of(held)
    # Déjà entendus sur la page de la prise : la grille part des mêmes accords, sans les recalculer.
    events = (not stems and job.get('heard')) or chords.read(chords.notes(band, threads=2))
    sound = pitches(held)
    others = second_opinion(sound)
    names = chords.FLATS if any('b' in (name or '') for _, name in events) else chords.SHARPS
    flux, rows = pulse(rhythm, job.get('bpm'))
    if stems and entry is None:
        flux = struck(flux, tempo.onsets([stems['drums']]))
    regions = beats(flux, counted_in(rows, entry) if entry else rows)
    clues = [accents(at, events, held) for at in regions]
    short = [halves(at, clue, count, events) for at, clue in zip(regions, clues)]
    places = [downbeats(WEIGHTS @ clue, count, some) for clue, some in zip(clues, short)]
    sure = [trusted(clue, count, some) for clue, some in zip(clues, short)]
    grid = build(regions, places, sure, count, events, others, names, duration)
    bars = to_ms(grid, duration)
    parts = sections.propose(bars, voice=detect(job['path'], sections.VOICE)[0].max(1), voice_step=STEP,
                             sound=sound, colour=timbre, level=level, fps=FPS)
    return dict(duration_ms=round(duration * 1000), key=key, bars=bars, parts=parts,
                events=dict(notes=events, librosa=others))


if __name__ == '__main__':
    json.dump(analyze(json.load(sys.stdin)), sys.stdout, allow_nan=False)
