"""Accords joués dans une prise. Entrée et sortie JSON sur les flux standard.

Un modèle de transcription (Basic Pitch) dit quelles notes sonnent ; le reste est de
l'arithmétique : à quel accord ces notes ressemblent, et quand il change.
"""
import json
from pathlib import Path
import sys

import numpy as np
from tflite_runtime.interpreter import Interpreter

from analyze import pcm

MODEL = Path(__file__).resolve().parent / 'basic_pitch.tflite'
RATE = 22050
# Imposés par le modèle : fenêtres de 2 s, une image toutes les 256 valeurs, note 0 = la0.
FRAME = 256
WINDOW = 2 * RATE - FRAME
EDGE = 15
HOP = WINDOW - 2 * EDGE * FRAME
PITCH_CLASS = (np.arange(88) + 9) % 12
BASS = np.arange(88) < 31  # jusqu'au ré#3

FPS = 10
# Réglés sur 28 prises de 7 morceaux dont le groupe a écrit la grille, vérifiés sur 16 autres.
# Le résultat bouge peu autour de ces valeurs.
BASS_WEIGHT = .3
CHANGE = 1.5
# Un silence ou une conversation ressemble à tout également, vers 0,5 ; la musique dépasse 0,65.
NOTHING = .6
MIN_S = .5
# Écart minimal entre les deux tierces pour trancher : en deçà, l'accord s'écrit « B5 ». Plus
# haut, un accord sur deux perdrait son majeur ou son mineur sans qu'on se trompe moins.
THIRD = .05
# De combien la quinte diminuée doit dépasser la quinte juste pour qu'un accord mineur s'écrive « B° ».
# Réglé sur 7 prises d'un morceau qui en a un et 38 prises de quatre morceaux qui n'en ont pas : à ,05,
# cinq fausses alertes sur ces 38, une seule ici. Au-delà, l'accord lui-même se perd.
FIFTH = .08

TRIADS = np.zeros((24, 12))
for root in range(12):
    TRIADS[root, [root, (root + 4) % 12, (root + 7) % 12]] = 1 / np.sqrt(3)
    TRIADS[root + 12, [root, (root + 3) % 12, (root + 7) % 12]] = 1 / np.sqrt(3)

SHARPS = 'C C# D D# E F F# G G# A A# B'.split()
FLATS = 'C Db D Eb E F Gb G Ab A Bb B'.split()
FLAT_KEYS = {1, 3, 5, 8, 10}  # réb, mib, fa, lab, sib majeur


def notes(path, model=MODEL, threads=1):
    """Force de chaque note, dix fois par seconde. Le fichier est lu au fil de l'eau."""
    net = Interpreter(model_path=str(model), num_threads=threads)
    net.allocate_tensors()
    source = net.get_input_details()[0]['index']
    target = next(o['index'] for o in net.get_output_details() if o['name'].endswith(':1'))
    total, count = np.zeros((0, 88)), np.zeros(0)
    # Le bord d'une fenêtre est peu fiable : il est lu par sa voisine.
    tail, start = np.zeros(EDGE * FRAME, 'f'), -EDGE * FRAME
    samples, ended = 0, False
    blocks = pcm(path, RATE, HOP)
    while not ended:
        while len(tail) < WINDOW and not ended:
            block = next(blocks, None)
            if block is None:
                ended = True
            else:
                samples += len(block)
                tail = np.concatenate((tail, block))
        while len(tail) >= WINDOW or (ended and len(tail) > EDGE * FRAME):
            x = np.pad(tail[:WINDOW], (0, max(0, WINDOW - len(tail)))).astype('f')
            net.set_tensor(source, x.reshape(1, WINDOW, 1))
            net.invoke()
            rows = net.get_tensor(target)[0][EDGE:-EDGE] ** 2
            # L'instant vient de la fenêtre, pas du nombre d'images : elles ne tombent pas
            # juste, et l'écart atteindrait une seconde au bout de trois minutes.
            at = (start + (np.arange(len(rows)) + EDGE) * FRAME) / RATE
            cell = np.maximum((at * FPS).astype(int), 0)
            if cell[-1] >= len(total):
                more = cell[-1] + 1 - len(total)
                total, count = np.pad(total, ((0, more), (0, 0))), np.pad(count, (0, more))
            np.add.at(total, cell, rows)
            np.add.at(count, cell, 1)
            tail, start = tail[HOP:], start + HOP
    if not samples:
        raise ValueError('Audio vide')
    n = max(1, int(np.ceil(samples / RATE * FPS)))
    return (total / np.maximum(count, 1)[:, None])[:n]


def fold(rows):
    """Les notes, à l'octave près."""
    result = np.zeros((len(rows), 12))
    np.add.at(result.T, PITCH_CLASS, rows.T)
    return result / (np.linalg.norm(result, axis=1, keepdims=True) + .05)


def likeness(rows):
    """Ressemblance à chacun des 24 accords, puis à l'absence d'accord."""
    match = fold(rows) @ TRIADS.T + BASS_WEIGHT * np.tile(fold(rows * BASS), 2)
    return np.c_[match, np.full(len(rows), NOTHING)]


def follow(match):
    """La suite la plus plausible : tenir ne coûte rien, changer coûte."""
    best, back = match[0].copy(), []
    for row in match[1:]:
        top = int(best.argmax())
        held = best >= best[top] - CHANGE
        back.append(np.where(held, np.arange(len(best)), top))
        best = np.maximum(best, best[top] - CHANGE) + row
    path = [int(best.argmax())]
    for source in back[::-1]:
        path.append(int(source[path[-1]]))
    return np.array(path[::-1])


def spans(path):
    """[début, fin, accord], sans les accrocs trop courts pour être un accord."""
    edges = np.r_[0, np.flatnonzero(np.diff(path)) + 1, len(path)]
    rows = [[int(a), int(b), int(path[a])] for a, b in zip(edges, edges[1:])]
    kept = []
    for a, b, chord in rows:
        if kept and (chord == kept[-1][2] or b - a < MIN_S * FPS):
            kept[-1][1] = b
        else:
            kept.append([a, b, chord])
    return kept


def spelling(rows):
    """Dièses ou bémols : ceux de la tonalité où les accords entendus tiennent le mieux."""
    weight = np.zeros(24)
    for a, b, chord in rows:
        if chord < 24:
            weight[chord] += b - a
    fit = [sum(weight[(key + step) % 12 + 12 * minor]
               for step, minor in ((0, 0), (5, 0), (7, 0), (2, 1), (4, 1), (9, 1))) for key in range(12)]
    return FLATS if int(np.argmax(fit)) in FLAT_KEYS else SHARPS


def quality(tones, root):
    """Majeur, mineur, diminué, ou quinte seule quand aucune des deux tierces ne ressort. La septième
    d'un accord diminué s'entend trop peu pour être écrite."""
    minor, major = tones[(root + 3) % 12], tones[(root + 4) % 12]
    if abs(major - minor) < THIRD:
        return '5'
    if major > minor:
        return ''
    return '°' if tones[(root + 6) % 12] - tones[(root + 7) % 12] > FIFTH else 'm'


def read(rows):
    found = spans(follow(likeness(rows)))
    names, tones, result = spelling(found), fold(rows), []
    for a, b, chord in found:
        name = None if chord == 24 else names[chord % 12] + quality(tones[a:b].mean(0), chord % 12)
        if not result or name != result[-1][1]:
            result.append([a / FPS, name])
    return result


def analyze(job):
    result = []
    for take in job['takes']:
        try:
            chords = read(notes(take['path']))
        except Exception as error:  # Fichier absent ou illisible : les autres prises se lisent quand même.
            print(f"prise {take['id']} : {error}", file=sys.stderr)
            result.append(dict(id=take['id'], chords=[], unreadable=True))
            continue
        result.append(dict(id=take['id'], chords=chords))
    return result


if __name__ == '__main__':
    json.dump(analyze(json.load(sys.stdin)), sys.stdout, allow_nan=False)
