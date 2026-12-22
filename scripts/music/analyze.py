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
WINDOW = np.hanning(4096).astype('f')
pitch = 69 + 12 * np.log2(np.arange(35, 1100) * 8000 / 4096 / 440)
distance = abs((pitch[:, None] - np.arange(12) + 6) % 12 - 6)
BANK = np.exp(-.5 * (distance / .32) ** 2).astype('f')


def pcm(path, rate, size):
    cmd = ['ffmpeg', '-nostdin', '-v', 'error', '-threads', '1', '-i', path,
           '-map', '0:a:0', '-ac', '1', '-ar', str(rate), '-f', 'f32le', '-']
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as proc:
        while block := proc.stdout.read(size * 4):
            yield np.frombuffer(block, '<f4')
        if proc.wait():
            raise ValueError('Décodage impossible')


def detect(path):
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
        # Classes AudioSet Music et Speech de la version épinglée.
        scores.append(model.get_tensor(target)[0, [132, 0]])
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
    return best, i, ii


def compare(query, reference):
    # Matrices bornées même si une répétition entière est classée comme prise.
    best = (0., 0, 0)
    for i in range(0, len(query), 900):
        for j in range(0, len(reference), 900):
            score, a, b = align(query[i:i+1200] @ reference[j:j+1200].T)
            best = max(best, (round(score, 2), i+a, i+b))
    return best


def suggestion(ranking):
    if not ranking:
        return None
    (score, a, b), song = max((value, key) for key, value in ranking.items())
    second = max((v[0] for k, v in ranking.items() if k != song), default=0.)
    if score < 10 or score < 1.35 * second:
        return None
    return dict(song_id=song, strong=score >= 15 and score >= 1.6 * second and b-a >= 40)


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


def analyze(job):
    if job.get('whole'):
        # Une seule empreinte et une seule décision, sans segmentation YAMNet.
        if not job['refs']:
            return dict(segments=[], duration_s=0, references=0)
        query = features(chroma(job['path']))
        duration = len(query) / 2
        rows = [dict(start_s=0, end_s=duration)]
    else:
        scores, duration = detect(job['path'])
        rows = segments(scores, duration, job['trim'])
    result = dict(segments=rows, duration_s=round(duration, 2), references=0)
    if not rows or not job['refs']:
        return result
    cache = Path(job['cache'])
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    if not job.get('whole'):
        query = features(chroma(job['path']))
    rankings = [{} for _ in rows]
    for ref in job['refs']:
        try:
            x = reference_features(ref, cache)
        except (OSError, ValueError, EOFError):
            continue
        result['references'] += 1
        song = ref['song_id']
        for row, rank in zip(rows, rankings):
            q = query[round(row['start_s'] * 2):round(row['end_s'] * 2)]
            rank[song] = max(rank.get(song, (0., 0, 0)), compare(q, x))
    for row, rank in zip(rows, rankings):
        if match := suggestion(rank):
            row['match'] = match
    return result


if __name__ == '__main__':
    print(json.dumps(analyze(json.load(sys.stdin)), allow_nan=False))
