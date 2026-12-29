import unittest
from unittest.mock import patch
import numpy as np
import tempo


def clicks(duration, bpm, group=2):
    """Battements au tempo donné (nombre ou fonction du temps), croches plus faibles."""
    noise = np.random.default_rng(1)
    x = .01 * noise.standard_normal(duration * tempo.RATE).astype('f')
    size = round(.05 * tempo.RATE)
    shape = np.exp(-np.arange(size) / (.01 * tempo.RATE))
    t, k = .5, 0
    while t < duration - .2:
        i = round(t * tempo.RATE)
        x[i:i + size] += (1 if k % group == 0 else .4) * shape * noise.standard_normal(size)
        t += 60 / (bpm(t) if callable(bpm) else bpm) / group
        k += 1
    return x


def measure(*takes, sheet=None, known=()):
    def pcm(path, rate, size):
        return (path[i:i + size] for i in range(0, len(path), size))
    with patch.object(tempo, 'pcm', pcm):
        rows = tempo.analyze(dict(sheet=sheet or {}, known=known,
                                  takes=[dict(id=i, path=x) for i, x in enumerate(takes)]))
    return rows if len(takes) > 1 else rows[0]


class TempoTest(unittest.TestCase):
    def test_steady(self):
        for bpm in (92, 96.5, 120, 133.3):
            found = measure(clicks(60, bpm))
            self.assertEqual(found['kind'], 'steady')
            self.assertAlmostEqual(found['bpm'], bpm, delta=.3)

    def test_a_slow_drift_is_one_tempo(self):
        self.assertEqual(measure(clicks(150, lambda t: 100 + 5 * t / 150))['kind'], 'steady')

    def test_several(self):
        found = measure(clicks(160, lambda t: 100 if t < 80 else 120))
        self.assertEqual((found['kind'], found['tempi']), ('multiple', [100., 120.]))
        self.assertAlmostEqual(found['sections'][1]['start_s'], 80, delta=3)
        # Revenir au premier tempo n'en fait pas un troisième.
        found = measure(clicks(210, lambda t: 126 if 70 < t < 140 else 104))
        self.assertEqual([s['tempo'] for s in found['sections']], [0, 1, 0])

    def test_four_to_three_is_a_real_change(self):
        found = measure(clicks(160, lambda t: 96 if t < 80 else 128))
        self.assertEqual(found['kind'], 'multiple')

    def test_variable(self):
        found = measure(clicks(150, lambda t: 80 + 50 * t / 150))
        self.assertEqual(found['kind'], 'variable')
        self.assertLess(found['low'], 90)
        self.assertGreater(found['high'], 120)

    def test_sheet(self):
        # Le niveau de battement suit la fiche, jamais le tempo réellement joué.
        self.assertAlmostEqual(measure(clicks(60, 84), sheet=dict(kind='fixed', bpm=168))['bpm'], 168, delta=.5)
        self.assertAlmostEqual(measure(clicks(60, 100), sheet=dict(kind='fixed', bpm=200))['bpm'], 200, delta=.5)
        self.assertAlmostEqual(measure(clicks(60, 133), sheet=dict(kind='fixed', bpm=100))['bpm'], 133, delta=.5)
        two = clicks(160, lambda t: 100 if t < 80 else 120)
        self.assertEqual(measure(two, sheet=dict(kind='fixed', bpm=100))['kind'], 'steady')
        self.assertEqual(measure(two, sheet=dict(kind='variable'))['kind'], 'variable')
        three = clicks(180, lambda t: 90 if t < 60 else 110 if t < 120 else 120)
        self.assertEqual(len(measure(three, sheet=dict(kind='multiple', count=2))['tempi']), 2)

    def test_takes_agree(self):
        # Une prise lue 84 ou 168 suit celles qui sont déjà mesurées.
        self.assertAlmostEqual(measure(clicks(60, 84), known=[168.2, 167.5])['bpm'], 168, delta=.5)

    def test_nothing_to_measure(self):
        noise = .1 * np.random.default_rng(2).standard_normal(60 * tempo.RATE).astype('f')
        for x in (noise, np.zeros(60 * tempo.RATE, 'f'), clicks(8, 100), np.empty(0, 'f')):
            self.assertEqual(measure(x), dict(id=0, kind='unknown'))


if __name__ == '__main__':
    unittest.main()
