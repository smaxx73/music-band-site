"""Sépare une prise en quatre pistes : batterie, basse, reste du groupe, voix.

Entrée JSON : { path, out: { drums, bass, other, vocals }, threads }. Écrit sur la sortie standard
la part faite, une ligne par bloc, puis { absent: [...] }, les pistes qui ne portent rien. Avec
`separated`, les pistes existent déjà : seule cette dernière ligne est calculée. Le modèle est HTDemucs (Meta), exporté sans ses transformées de
Fourier, faites ici. Tout passe au fil de l'eau : la mémoire ne dépend pas de la durée.
"""
import json
from pathlib import Path
import subprocess
import sys

import numpy as np

MODEL = Path(__file__).resolve().parent / 'htdemucs.onnx'
# L'ordre des sorties du modèle.
STEMS = ('drums', 'bass', 'other', 'vocals')
# Imposés par le modèle : 7,8 s à 44,1 kHz, 336 images de 4096 valeurs.
RATE, SIZE = 44100, 343980
WINDOW, HOP, BINS, FRAMES = 4096, 1024, 2048, 336
EDGE = 1536
SCALE = 64  # racine de WINDOW : la normalisation attendue
STRIDE = SIZE * 3 // 4  # un quart de recouvrement, fondu
# Une piste existe si on l'entend au moins HEARD_S secondes, à moins de FAINT dB du niveau moyen de la
# prise. Sur 56 prises de quatre groupes : 0 à 4 secondes sans l'instrument, 30 et plus avec, et deux
# passages courts entre les deux.
FAINT, HEARD_S = 20, 10
HANN = (.5 - .5 * np.cos(2 * np.pi * np.arange(WINDOW) / WINDOW)).astype('f')
INDEX = np.arange(FRAMES)[:, None] * HOP + np.arange(WINDOW)
SPAN = FRAMES * HOP + WINDOW
# Ce que le navigateur sait découper sans index (src/lib/stems.ts) : à 48 kHz, 160 kbit/s et sans
# réservoir, chaque trame fait 480 octets et se décode seule.
ENCODE = ('-ar', '48000', '-c:a', 'libmp3lame', '-b:a', '160k', '-reservoir', '0', '-write_xing', '0',
          '-id3v2_version', '0', '-map_metadata', '-1', '-f', 'mp3')


def to_spectrum(x):
    """2 canaux de SIZE valeurs → 4 plans (gauche réel, gauche imaginaire, droite réel…)."""
    wide = np.pad(x, ((0, 0), (EDGE, SPAN - SIZE - EDGE)), mode='reflect')
    z = np.fft.rfft(wide[:, INDEX] * HANN, axis=-1)[..., :BINS].transpose(0, 2, 1) / SCALE
    return np.stack((z.real, z.imag), axis=1).reshape(4, BINS, FRAMES).astype('f')


def to_sound(planes):
    z = np.zeros((2, FRAMES, BINS + 1), 'F')
    z[..., :BINS] = (planes[::2] + 1j * planes[1::2]).transpose(0, 2, 1)
    # Les fenêtres au carré, au quart de leur longueur, s'additionnent à 1,5.
    frames = np.fft.irfft(z, WINDOW, axis=-1).astype('f') * HANN * (SCALE / 1.5)
    wide = np.zeros((2, SPAN), 'f')
    for i in range(FRAMES):
        wide[:, i * HOP:i * HOP + WINDOW] += frames[:, i]
    return wide[:, EDGE:EDGE + SIZE]


def decode(path):
    return subprocess.Popen(('ffmpeg', '-nostdin', '-v', 'error', '-i', path, '-vn', '-ac', '2', '-ar', str(RATE),
                             '-f', 'f32le', '-'), stdout=subprocess.PIPE)


def take(pipe, count):
    return np.frombuffer(pipe.read(count * 8), '<f4').reshape(-1, 2).T


def closed(process):
    if process.stdin:
        process.stdin.close()
    if process.stdout:
        process.stdout.close()
    if process.wait():
        raise RuntimeError('ffmpeg a échoué')


def loudness(path):
    """Moyenne et écart type du morceau entier : le modèle attend un son centré et réduit."""
    count = total = squares = 0
    source = decode(path)
    while (block := take(source.stdout, RATE * 10)).size:
        mono = block.mean(axis=0, dtype='d')
        count, total, squares = count + mono.size, total + mono.sum(), squares + (mono * mono).sum()
    closed(source)
    if not count:
        raise ValueError('Audio vide')
    mean = total / count
    return count, mean, np.sqrt(max(0., squares / count - mean * mean)) + 1e-8


def ramp(count):
    """Poids d'un bloc : il monte et descend, pour se fondre dans ses voisins."""
    at = np.arange(count)
    return np.minimum(np.minimum(at + 1, count - at), SIZE - STRIDE).astype('f')


def blocks(source, run, mean, deviation):
    """Les quatre pistes, morceau après morceau : [piste, canal, instant]."""
    heard = take(source, SIZE)
    mixed, weight = np.zeros((len(STEMS), 2, SIZE), 'f'), np.zeros(SIZE, 'f')
    while True:
        count = heard.shape[1]
        left = (SIZE - count) // 2
        x = np.zeros((2, SIZE), 'f')
        x[:, left:left + count] = (heard - mean) / deviation
        planes, waves = run(x, to_spectrum(x))
        shape = ramp(count)
        for i in range(len(STEMS)):
            sound = (waves[i] + to_sound(planes[i]))[:, left:left + count]
            mixed[i, :, :count] += (sound * deviation + mean / len(STEMS)) * shape
        weight[:count] += shape
        more = take(source, STRIDE) if count == SIZE else heard[:, :0]
        ready = STRIDE if more.size else count
        yield mixed[..., :ready] / weight[:ready]
        if not more.size:
            return
        mixed = np.concatenate((mixed[..., ready:], np.zeros_like(mixed[..., :ready])), axis=2)
        weight = np.concatenate((weight[ready:], np.zeros(ready, 'f')))
        heard = np.concatenate((heard[:, ready:], more), axis=1)


def network(threads):
    import onnxruntime
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = threads
    # Sans ces réserves, deux fois moins de mémoire au plus haut, pour la même durée.
    options.enable_cpu_mem_arena = options.enable_mem_pattern = False
    session = onnxruntime.InferenceSession(str(MODEL), options, providers=['CPUExecutionProvider'])

    def run(x, spectrum):
        planes, waves = session.run(('freq', 'time'), {'mix': x[None], 'mag': spectrum[None]})
        return planes[0], waves[0]
    return run


def separate(job, run, report=lambda part: None):
    count, mean, deviation = loudness(job['path'])
    source = decode(job['path'])
    writers = [subprocess.Popen(('ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '2',
                                 '-i', 'pipe:0', *ENCODE, job['out'][stem]), stdin=subprocess.PIPE) for stem in STEMS]
    done = 0
    for part in blocks(source.stdout, run, mean, deviation):
        for writer, sound in zip(writers, part):
            writer.stdin.write(np.clip(sound, -1, 1).T.astype('<f4').tobytes())
        done += part.shape[-1]
        report(done / count)
    for process in (source, *writers):
        closed(process)


def powers(path):
    """Puissance moyenne de chaque seconde."""
    source, result = decode(path), []
    while (block := take(source.stdout, RATE)).size:
        result.append(np.square(block, dtype='d').mean())
    closed(source)
    return np.array(result)


def absent(path, out):
    """Les pistes d'un instrument qui ne joue pas : le modèle en rend toujours quatre, et n'y met alors
    que des restes des autres."""
    whole = powers(path)
    floor = whole.mean() * 10 ** (-FAINT / 10)
    # Une prise très courte n'a pas dix secondes à offrir.
    enough = min(HEARD_S, len(whole) / 4)
    missing = [stem for stem in STEMS if (powers(out[stem]) > floor).sum() < enough]
    return missing if len(missing) < len(STEMS) else []


if __name__ == '__main__':
    request = json.load(sys.stdin)
    if not request.get('separated'):
        separate(request, network(request.get('threads') or 4), lambda part: print(f'{part:.3f}', flush=True))
    print(json.dumps(dict(absent=absent(request['path'], request['out']))), flush=True)
