import math
from pathlib import Path
import tempfile
import unittest
import wave

import numpy as np

import harmony

RATE = 22050
MODEL = (Path(__file__).resolve().parent / 'basic_pitch.tflite').exists()


def song(progression, bpm=120, count=4, lead=0., rounds=6):
    """Un accord par mesure, un clic par temps (la caisse claire, plus forte, sur le deuxième)."""
    beat = 60 / bpm
    total = lead + rounds * len(progression) * count * beat
    y = np.zeros(int(RATE * (total + 1)))
    rng = np.random.default_rng(1)
    for i in range(rounds * len(progression)):
        root, minor = progression[i % len(progression)]
        a = int(RATE * (lead + i * count * beat))
        t = np.arange(int(RATE * count * beat)) / RATE
        for note, force in ((root - 24, .5), (root, .3), (root + (3 if minor else 4), .3), (root + 7, .3)):
            for k in (1, 2, 3):
                y[a:a + len(t)] += force / k ** 2 * np.sin(2 * np.pi * k * 440 * 2 ** (note / 12) * t) * np.exp(-t * .8)
        for b in range(count):
            at = a + int(RATE * b * beat)
            y[at:at + 600] += rng.normal(0, .9 if b == 1 else .4, 600) * np.exp(-np.arange(600) / 120)
    return y / abs(y).max() * .8


def saved(folder, y):
    path = Path(folder) / 'x.wav'
    with wave.open(str(path), 'wb') as f:
        f.setnchannels(1), f.setsampwidth(2), f.setframerate(RATE)
        f.writeframes((y * 32000).astype('<i2').tobytes())
    return str(path)


# la mineur, fa, do, sol : demi-tons depuis la3 (220 Hz)
LOOP = [(-12, True), (-16, False), (-21, False), (-14, False)]
NAMES = ['Am', 'F', 'C', 'G']


def heard(lead, seconds, rounds=6):
    return [[0., None]] * (lead > 0) + [[lead + i * seconds, NAMES[i % 4]] for i in range(4 * rounds)]


class GridTest(unittest.TestCase):
    def test_places_bars_on_the_chord_not_on_the_snare(self):
        with tempfile.TemporaryDirectory() as folder:
            got = harmony.analyze(dict(path=saved(folder, song(LOOP, lead=1.)), bpm=120, heard=heard(1., 2.)))
        bars = [b for b in got['bars'] if b['timing'] != 'free']
        self.assertGreater(len(bars), 18)
        for bar in bars[1:-1]:
            self.assertLess(abs((bar['start_ms'] / 1000 - 1 + 1) % 2 - 1), .1, bar)
            self.assertEqual(len(bar['chords']), 1)
        self.assertEqual(bars[2]['timing'], 'estimated')
        self.assertIn(got['key'], ('Am', 'C'))

    def test_counts_three_when_asked(self):
        with tempfile.TemporaryDirectory() as folder:
            got = harmony.analyze(dict(path=saved(folder, song(LOOP, count=3, rounds=8)), bpm=120, count=3, heard=heard(0, 1.5, 8)))
        lengths = [b['end_ms'] - b['start_ms'] for b in got['bars'] if b['timing'] != 'free']
        self.assertLess(abs(float(np.median(lengths)) - 1500), 40)

    @unittest.skipUnless(MODEL, 'modèle absent')
    def test_hears_the_chords_itself(self):
        with tempfile.TemporaryDirectory() as folder:
            got = harmony.analyze(dict(path=saved(folder, song(LOOP)), bpm=120))
        roots = [b['chords'][0]['symbol'][0] for b in got['bars'] if b['timing'] != 'free']
        self.assertGreater(sum(a + b in 'AFCGAF' for a, b in zip(roots, roots[1:])), .8 * (len(roots) - 1))

    def test_refuses_what_is_too_short(self):
        with tempfile.TemporaryDirectory() as folder, self.assertRaises(ValueError):
            harmony.analyze(dict(path=saved(folder, np.zeros(1000)), heard=[]))


class PureTest(unittest.TestCase):
    def test_free_playing_has_no_meter_and_silence_no_bar(self):
        events = [[0, None], [3, 'Am'], [6, None], [9, 'F'], [9.3, 'G']]
        bars = harmony.build([], [], [], 4, events, [[0, 'A5']], harmony.chords.SHARPS, 12.)
        self.assertEqual([(b['start'], b['end'], b['timing']) for b in bars], [(3, 6, 'free'), (9.3, 12, 'free')])

    def test_disagreement_is_kept_as_an_alternative(self):
        names = harmony.chords.FLATS
        self.assertEqual(harmony.chord('Bb', 'D#m', names), dict(symbol='Bb', alt='Ebm'))
        self.assertEqual(harmony.chord('Bb', 'A#5', names), dict(symbol='Bb'))
        self.assertEqual(harmony.chord(None, 'C', names), dict(symbol='N'))

    def test_an_early_chord_does_not_move_the_bar(self):
        at = np.arange(0, 16, .5)
        events = [[0, 'Am'], [1.85, 'F'], [4, 'C'], [6, 'G'], [8, 'Am']]
        bars = harmony.measured(at, np.arange(32) % 4, True, 4, events, [], harmony.chords.SHARPS, 16.)
        self.assertEqual([b['start'] for b in bars], list(range(0, 16, 2)))
        self.assertEqual([[c['symbol'] for c in b['chords']] for b in bars[:4]], [['Am'], ['F'], ['C'], ['G']])

    def test_one_shift_is_followed_in_the_count(self):
        score = np.zeros(80)
        score[0:40:4] = 6
        score[42::4] = 6
        place = harmony.downbeats(score, 4)
        self.assertTrue((place[0:40:4] == 0).all() and (place[42::4] == 0).all())

    def test_milliseconds_never_overlap(self):
        grid = [dict(start=0., end=1.0006, timing='free', chords=[dict(at=0., symbol='A')]),
                dict(start=1.0004, end=2.5, timing='free', chords=[dict(at=1.0004, symbol='B'), dict(at=1.0005, symbol='C')])]
        rows = harmony.to_ms(grid, 2.)
        self.assertTrue(all(a['end_ms'] <= b['start_ms'] for a, b in zip(rows, rows[1:])))
        self.assertEqual(rows[-1]['end_ms'], 2000)
        self.assertEqual(len(rows[1]['chords']), 1)


if __name__ == '__main__':
    unittest.main()
