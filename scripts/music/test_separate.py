import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np

import separate


def halves(x, _):
    """Un faux modèle : chaque piste reçoit un quart du son, tout par la branche temporelle."""
    return np.zeros((4, 4, separate.BINS, separate.FRAMES), 'f'), np.repeat(x[None] / 4, 4, axis=0)


class Test(unittest.TestCase):
    def test_spectrum_round_trip(self):
        x = np.random.default_rng(0).normal(0, .2, (2, separate.SIZE)).astype('f')
        # Le modèle ignore la plus haute fréquence : elle est retirée avant de comparer.
        back = separate.to_sound(separate.to_spectrum(x))
        self.assertGreater(10 * np.log10((x ** 2).mean() / ((x - back) ** 2).mean()), 25)

    def test_spectral_branch_counts_too(self):
        def spectral(_, z):
            return np.repeat(z[None] / 4, 4, axis=0), np.zeros((4, 2, separate.SIZE), 'f')
        t = np.arange(separate.SIZE * 2) / separate.RATE
        x = np.stack((np.sin(2 * np.pi * 220 * t), np.sin(2 * np.pi * 330 * t))).astype('f') * .3
        out = np.concatenate(list(separate.blocks(Pipe(x), spectral, 0., 1.)), axis=2)
        # Le premier et le dernier dixième de seconde manquent de voisins, chez l'auteur du modèle aussi.
        self.assertLess(abs(out.sum(0) - x)[:, 4096:-4096].max(), .01)

    def test_blocks_rebuild_the_mix(self):
        for length in (5000, separate.SIZE, separate.SIZE + 1, separate.SIZE * 2 + 777):
            x = np.random.default_rng(1).normal(.01, .2, (2, length)).astype('f')
            out = np.concatenate(list(separate.blocks(Pipe(x), halves, .01, .2)), axis=2)
            self.assertEqual(out.shape, (4, 2, length))
            self.assertLess(abs(out.sum(0) - x).max(), 1e-4)

    def test_files_have_fixed_frames(self):
        with tempfile.TemporaryDirectory() as folder:
            source = str(Path(folder) / 'x.wav')
            subprocess.run(('ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'sine=440:duration=12', source), check=True)
            out = {stem: str(Path(folder) / stem) for stem in separate.STEMS}
            parts = []
            separate.separate(dict(path=source, out=out), halves, parts.append)
            self.assertAlmostEqual(parts[-1], 1)
            for path in out.values():
                data = Path(path).read_bytes()
                self.assertEqual(len(data) % 480, 0)
                self.assertTrue(all(data[i:i + 2] == b'\xff\xfb' for i in range(0, len(data), 480)))
                # Aucune trame n'emprunte à la précédente.
                self.assertTrue(all(data[i + 4] == 0 and data[i + 5] < 128 for i in range(0, len(data), 480)))
                self.assertLess(abs(len(data) / 480 * .024 - 12), .1)


class Pipe:
    def __init__(self, x):
        self.data, self.at = x.T.astype('<f4').tobytes(), 0

    def read(self, size):
        part = self.data[self.at:self.at + size]
        self.at += size
        return part


if __name__ == '__main__':
    unittest.main()
