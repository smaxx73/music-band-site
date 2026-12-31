"""Analyse locale d'un proxy. Entrée et sortie JSON sur les flux standard."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

import numpy as np
from numba import njit
from scipy.fft import rfft
from scipy.ndimage import gaussian_filter1d
from tflite_runtime.interpreter import Interpreter

HERE = Path(__file__).resolve().parent
FRAME = 15600
STEP = FRAME / 16000
# Même seuil que l'écran de découpe, qui écarte d'office les passages plus courts.
MIN_TAKE = 45
WINDOW = np.hanning(4096).astype('f')
pitch = 69 + 12 * np.log2(np.arange(35, 1100) * 8000 / 4096 / 440)
distance = abs((pitch[:, None] - np.arange(12) + 6) % 12 - 6)
BANK = np.exp(-.5 * (distance / .32) ** 2).astype('f')


# Retard du mp3 des pistes séparées, à 48 kHz : aucun en-tête ne le signale (separate.py, src/lib/stems.ts).
STEM_DELAY = 1105


def sound_of(path):
    """Le son d'un fichier, ou celui de plusieurs pistes séparées, additionnées."""
    if not isinstance(path, list):
        return ['-i', str(path), '-map', '0:a:0']
    inputs = [part for stem in path for part in ('-i', stem)]
    mix = f'amix=inputs={len(path)}:normalize=0,atrim=start_sample={STEM_DELAY},asetpts=PTS-STARTPTS'
    return [*inputs, '-filter_complex', mix]


def pcm(path, rate, size):
    cmd = ['ffmpeg', '-nostdin', '-v', 'error', '-threads', '1', *sound_of(path),
           '-ac', '1', '-ar', str(rate), '-f', 'f32le', '-']
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as proc:
        while block := proc.stdout.read(size * 4):
            yield np.frombuffer(block, '<f4')
        if proc.wait():
            raise ValueError('Décodage impossible')


def detect(path, classes=(132, 0)):
    """Scores YAMNet, seconde par seconde. Par défaut Music et Speech, de la version épinglée."""
    model = Interpreter(model_path=str(HERE / 'yamnet.tflite'), num_threads=1)
    model.allocate_tensors()
    source = model.get_input_details()[0]['index']
    target = model.get_output_details()[0]['index']
    scores, samples = [], 0
    for block in pcm(path, 16000, FRAME):
        samples += len(block)
        if len(block) < FRAME:
            block = np.pad(block, (0, FRAME - len(block)))
        model.set_tensor(source, block)
        model.invoke()
        scores.append(model.get_tensor(target)[0, list(classes)])
    if not samples:
        raise ValueError('Proxy vide')
    return np.array(scores), samples / 16000


def segments(scores, duration, trim):
    if len(scores) < 10:
        return []
    music, speech = (np.convolve(x, np.ones(9) / 9, 'same') for x in scores.T)
    active = ((music > .4) & (speech < .25)) | ((music > .16) & (speech < .065))
    hits = np.flatnonzero(active)
    if not len(hits):
        return []
    result = []
    for group in np.split(hits, np.where(np.diff(hits) > 8)[0] + 1):
        a = round(float(group[0]) * STEP, 2)
        b = round(min(duration, float(group[-1] + 1) * STEP), 2)
        if b - a < 10:
            continue
        limits = [a, *[x for x in trim if a < x < b], b]
        for start, end in zip(limits, limits[1:]):
            if end - start < 1:
                continue
            row = dict(start_s=start, end_s=end)
            if trim and (end <= trim[0] or start >= trim[1]):
                row['outside_trim'] = True
            result.append(row)
    return result


def split_blanks(rows, blanks):
    """Couper un passage musical sur les blancs que le lissage de YAMNet a enjambés."""
    result = []
    for row in rows:
        parts = [[row['start_s'], row['end_s']]]
        for a, b in blanks:
            if parts[-1][0] < a and b < row['end_s']:
                # Laisser une seconde de résonance et d'attaque, sans chevauchement.
                pad = min(1., (b - a) / 2)
                parts[-1][1] = round(a + pad, 2)
                parts.append([round(b - pad, 2), row['end_s']])
        # Un blanc ne sépare que deux passages assez longs pour être des prises : une intro
        # calme ou un accord final resterait sinon seul, et l'écran écarte moins de 45 s.
        while len(parts) > 1:
            i = min(range(len(parts)), key=lambda k: parts[k][1] - parts[k][0])
            if parts[i][1] - parts[i][0] >= MIN_TAKE:
                break
            before = parts[i][0] - parts[i-1][1] if i else np.inf
            after = parts[i+1][0] - parts[i][1] if i + 1 < len(parts) else np.inf
            j = i if before <= after else i + 1
            parts[j-1:j+1] = [[parts[j-1][0], parts[j][1]]]
        result += [dict(row, start_s=a, end_s=b) for a, b in parts]
    return result


def chroma(path):
    # 8 fenêtres par seconde, avec recouvrement entre blocs de décodage.
    parts, tail = [], np.empty(0, 'f')
    for block in pcm(path, 8000, 160000):
        x = np.concatenate((tail, block))
        if len(x) < 4096:
            break
        frames = np.lib.stride_tricks.sliding_window_view(x, 4096)[::1000]
        tail = x[len(frames) * 1000:]
        spectrum = abs(rfft(frames * WINDOW))[:, 35:1100]
        peaks = (spectrum > np.roll(spectrum, 1, 1)) & (spectrum > np.roll(spectrum, -1, 1))
        parts.append(((spectrum ** .65) * peaks) @ BANK)
    if not parts:
        raise ValueError('Audio trop court')
    c = np.vstack(parts)
    return c[:len(c) // 4 * 4].reshape(-1, 4, 12).mean(1)


def features(c):
    c = gaussian_filter1d(c, .65, axis=0)
    c = c / (c.mean(1, keepdims=True) + 1e-5)
    c -= c.mean(0)
    c -= c.mean(1, keepdims=True)
    c /= np.linalg.norm(c, axis=1, keepdims=True) + 1e-5
    return np.hstack([np.roll(c, j, axis=0) for j in [-3, -1, 0, 1, 3]]) / np.float32(np.sqrt(5))


@njit(cache=True)
def align(x):
    # Alignement local, avec pénalité pour un changement de tempo.
    n, m = x.shape
    a = np.zeros((n + 1, m + 1), np.float32)
    best = 0.
    ii = jj = 0
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            v = x[i-1, j-1] - .31 + max(a[i-1, j-1], a[max(i-2, 0), j-1] - .13,
                                          a[i-1, max(j-2, 0)] - .13)
            if v > 0:
                a[i, j] = v
            if v > best:
                best, ii, jj = v, i, j
    i, j = ii, jj
    while a[i, j] > 0:
        left, right = a[max(i-2, 0), j-1], a[i-1, max(j-2, 0)]
        if a[i-1, j-1] >= max(left, right) - .13:
            i, j = i-1, j-1
        elif left > right:
            i, j = i-2, j-1
        else:
            i, j = i-1, j-2
    return best, i, ii, j, jj


def compare(query, reference):
    # Matrices bornées même si une répétition entière est classée comme prise.
    best = (0., 0, 0, 0, 0)
    for i in range(0, len(query), 900):
        for j in range(0, len(reference), 900):
            score, a, b, left, right = align(query[i:i+1200] @ reference[j:j+1200].T)
            best = max(best, (round(score, 2), i+a, i+b, j+left, j+right))
    return best


def suggestion(ranking):
    if not ranking:
        return None
    (score, a, b, *_), song = max((value, key) for key, value in ranking.items())
    second = max((v[0] for k, v in ranking.items() if k != song), default=0.)
    if score < 10 or score < 1.35 * second:
        return None
    return dict(song_id=song, strong=score >= 15 and score >= 1.6 * second and b-a >= 40)


def continues(first, second, length):
    """La seconde partie reprend-elle là où la première s'arrête, sur une même référence ?

    `length` : durée de la première, en demi-secondes. Ce que les alignements laissent de
    côté autour du blanc compte comme joué, sinon une fin floue passerait pour un saut.
    """
    best, gap = 0., None
    for (_, x, _), (_, y, _) in zip(first, second):
        score = min(x[0], y[0])
        if score >= 15 and score > best:
            best, gap = score, (y[3] - y[1]) - (x[4] + length - x[2])
    # Fenêtre étroite : repartir quelques secondes plus tôt est une reprise, pas une pause.
    return gap is not None and -8 <= gap <= 12


def rejoin(rows, passages, rankings, details):
    """Défaire une coupure de `split_blanks` quand le même morceau continue après le blanc.

    Les autres séparations (discussion, recadrage) ne sont jamais touchées.
    """
    starts = {row['start_s'] for row in passages}
    result = rows[:1]
    for i in range(1, len(rows)):
        before, row = rows[i-1], rows[i]
        a, b = suggestion(rankings[i-1]), suggestion(rankings[i])
        if (row['start_s'] not in starts and a and b and a['song_id'] == b['song_id'] and
                continues(details[i-1][a['song_id']], details[i][a['song_id']],
                          round(before['end_s'] * 2) - round(before['start_s'] * 2))):
            pauses = result[-1].get('rejoined', []) + [[before['end_s'], row['start_s']]]
            result[-1] = dict(result[-1], end_s=row['end_s'], rejoined=pauses)
        else:
            result.append(row)
    return result


def reference_features(ref, cache):
    path = Path(ref['path'])
    stat = path.stat()
    key = cache / f"{ref['id']}-{stat.st_mtime_ns}-{stat.st_size}.npy"
    if key.exists():
        return features(np.load(key, allow_pickle=False))
    c = chroma(path)
    with tempfile.NamedTemporaryFile(dir=cache, delete=False) as temp:
        np.save(temp, c)
    os.replace(temp.name, key)
    return features(c)


def expected(refs, official):
    """Privilégier les prises confirmées, sinon le haut de la distribution des durées."""
    known = [r for r in refs if r.get('duration_s') and r.get('manual') not in ('partial', 'passage')]
    trusted = [r['duration_s'] for r in known if r.get('manual') == 'complete' or r.get('quality') == 'Référence']
    lengths = [r['duration_s'] for r in known if 30 <= r['duration_s'] <= 1200]
    if trusted:
        return float(np.median(trusted))
    if len(lengths) >= 2:
        typical = float(np.percentile(lengths, 70))
        if not official or .75 <= typical / official <= 1.3:
            return typical
    return official or (lengths[0] if lengths else None)


def estimate(duration, refs, official, comparisons):
    target = expected(refs, official)
    result = dict(completeness='unknown')
    if not duration:
        return result
    usable = []
    for ref, match, count in comparisons:
        score, a, b, left, right = match
        if not count or count > 1200 or score < 15 or b-a < 40 or ref.get('manual') in ('partial', 'passage'):
            continue
        trusted = ref.get('manual') == 'complete' or ref.get('quality') == 'Référence'
        if not trusted and target and not .74 <= count / 2 / target <= 1.4:
            continue
        priority = 1.3 if trusted else 1.1 if ref.get('auto') == 'complete' else 1.
        usable.append((score * priority, match, count))
    ratio = duration / target if target else None
    if usable:
        _, (_, a, b, left, right), count = max(usable)
        coverage = (right-left) / count
        result.update(coverage_pct=round(100 * coverage), aligned=[a / 2, b / 2])
        edges = left <= .12 * count and right >= .88 * count
        plausible = (not official or .68 <= duration / official <= 1.55)
        if coverage >= .85 and edges and plausible and (not ratio or .7 <= ratio <= 1.55):
            result['completeness'] = 'complete'
        elif coverage <= .36 and ratio and ratio < .56:
            result['completeness'] = 'passage'
        elif coverage < .85 and ratio and ratio < .86:
            result['completeness'] = 'partial'
        elif coverage < .85 and (b-a) / 2 >= duration * .75 and count < 1200:
            result['completeness'] = 'partial'
    elif ratio and (official or len(refs) >= 2 or any(r.get('manual') == 'complete' for r in refs)):
        # Une durée seule peut signaler une prise courte, pas garantir une fin jouée.
        if ratio < .32:
            result['completeness'] = 'passage'
        elif ratio < .72:
            result['completeness'] = 'partial'
    return result


def refine(row, info, query):
    """Resserrer uniquement les deux extrémités d'un alignement quasi intégral."""
    if info.get('coverage_pct', 0) < 85 or row.get('outside_trim'):
        return
    a, b = info['aligned']
    start, end = row['start_s'], row['end_s']
    length = end - start
    if b-a < max(30, length * .6) or length > 600:
        return
    # Garder deux secondes de sécurité et chercher le creux d'énergie voisin.
    def quiet(t):
        center = round(2 * t)
        lo, hi = max(0, center-2), min(len(query), center+3)
        return (lo + int(np.argmin(query[lo:hi].sum(axis=1)))) / 2 if hi > lo else t
    new_start = max(start, quiet(start + a - 2)) if a >= 5 else start
    new_end = min(end, quiet(start + b + 2)) if length - b >= 5 else end
    if (new_start, new_end) != (start, end):
        row.update(original_start_s=start, original_end_s=end,
                   start_s=round(new_start, 2), end_s=round(new_end, 2))


def classify_catalog(job, cache):
    results = []
    for group in job['songs']:
        refs = group['takes']
        audio = {}
        for ref in refs:
            if ref.get('path'):
                try:
                    audio[ref['id']] = reference_features(ref, cache)
                except (OSError, ValueError, EOFError):
                    print('Audio indisponible', ref['id'], file=sys.stderr)
        for ref in refs:
            if not ref['pending']:
                continue
            others = [r for r in refs if r['id'] != ref['id'] and
                      (not ref.get('hash') or r.get('hash') != ref['hash'])]
            q = audio.get(ref['id'])
            comparisons = []
            if q is not None:
                for r in others:
                    x = audio.get(r['id'])
                    if x is not None:
                        comparisons.append((r, compare(q, x), len(x)))
            info = estimate(ref.get('duration_s'), others, group.get('official'), comparisons)
            if ref.get('path') and q is None:
                info['unreadable'] = True
            results.append(dict(id=ref['id'], **info))
    return results


def analyze(job):
    cache = Path(job['cache'])
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    if 'songs' in job:
        return classify_catalog(job, cache)
    if job.get('whole'):
        # Une seule empreinte et une seule décision, sans segmentation YAMNet.
        if not job['refs']:
            return dict(segments=[], duration_s=0, references=0)
        query = features(chroma(job['path']))
        duration = len(query) / 2
        rows = passages = [dict(start_s=0, end_s=duration)]
    else:
        scores, duration = detect(job['path'])
        passages = segments(scores, duration, job['trim'])
        rows = split_blanks(passages, job.get('blanks', []))
    result = dict(segments=rows, duration_s=round(duration, 2), references=0)
    if not rows or not job['refs']:
        return result
    if not job.get('whole'):
        raw = chroma(job['path'])
        query = features(raw)

    def rank_rows(rows):
        rankings = [{} for _ in rows]
        details = [{} for _ in rows]
        count = 0
        for ref in job['refs']:
            try:
                x = reference_features(ref, cache)
            except (OSError, ValueError, EOFError):
                continue
            count += 1
            song = ref['song_id']
            for row, rank, detail in zip(rows, rankings, details):
                q = query[round(row['start_s'] * 2):round(row['end_s'] * 2)]
                alignment = compare(q, x)
                detail.setdefault(song, []).append((ref, alignment, len(x)))
                rank[song] = max(rank.get(song, (0., 0, 0)), alignment)
        return rankings, details, count

    rankings, details, result['references'] = rank_rows(rows)
    joined = rejoin(rows, passages, rankings, details)
    if len(joined) < len(rows):
        # Titre et complétude d'un passage recollé se jugent sur le passage entier.
        known = {row['start_s']: found for row, *found in zip(rows, rankings, details)}
        fresh = [row for row in joined if 'rejoined' in row]
        known.update((row['start_s'], found) for row, *found in zip(fresh, *rank_rows(fresh)[:2]))
        rows = result['segments'] = joined
        rankings, details = zip(*(known[row['start_s']] for row in rows))
    for row, rank, detail in zip(rows, rankings, details):
        if match := suggestion(rank):
            row['match'] = match
            if match['strong']:
                choices = detail[match['song_id']]
                refs = [dict(r, duration_s=r.get('duration_s') or count / 2) for r, _, count in choices]
                def classify():
                    return estimate(row['end_s'] - row['start_s'], refs, refs[0].get('official'), choices)
                info = classify()
                if not job.get('whole'):
                    refine(row, info, raw)
                    info = classify()
                info.pop('aligned', None)
                match.update(info)
    return result


if __name__ == '__main__':
    print(json.dumps(analyze(json.load(sys.stdin)), allow_nan=False))
