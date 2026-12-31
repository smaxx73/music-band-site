import unittest
from unittest.mock import patch
import numpy as np
import chords

A4 = 48  # indice du la 440 parmi les 88 notes


def frames(*parts):
    """Notes tenues, directement dans le format du modèle : (secondes, indices)."""
    rows = []
    for seconds, held in parts:
        row = np.full((round(seconds * chords.FPS), 88), .002)
        row[:, held] = .6
        rows.append(row)
    return np.vstack(rows)


def triad(root, minor=False):
    """Fondamentale à la basse, accord au milieu ; `root` en demi-tons au-dessus de la."""
    return [A4 - 24 + root, A4 + root, A4 + root + (3 if minor else 4), A4 + root + 7]


def played(*parts):
    """Son harmonique : (secondes, notes), attaques et harmoniques comprises."""
    out = []
    for seconds, held in parts:
        t = np.arange(round(seconds * chords.RATE)) / chords.RATE
        x = np.zeros(len(t))
        for note in held:
            f = 440 * 2 ** ((note - A4) / 12)
            x += sum(np.sin(2 * np.pi * f * k * t) / k ** 1.5 for k in range(1, 6))
        out.append(x * np.exp(-t * .5) * np.minimum(t / .005, 1) * .06)
    return np.concatenate(out).astype('f')


def heard(x):
    def pcm(path, rate, size):
        return (x[i:i + size] for i in range(0, len(x), size))
    with patch.object(chords, 'pcm', pcm):
        return chords.read(chords.notes('x'))


class ReadTest(unittest.TestCase):
    def names(self, *parts):
        return [name for _, name in chords.read(frames(*parts))]

    def test_every_triad(self):
        for root in range(12):
            for minor in (False, True):
                [[at, name]] = chords.read(frames((4, triad(root, minor))))
                self.assertEqual(at, 0)
                self.assertEqual(name.endswith('m'), minor)
                self.assertIn(name.rstrip('m'), (chords.SHARPS[(root + 9) % 12], chords.FLATS[(root + 9) % 12]))

    def test_changes_fall_where_they_are_played(self):
        found = chords.read(frames((2, triad(0)), (3, triad(9, True)), (2, triad(5))))
        self.assertEqual(found, [[0, 'A'], [2, 'F#m'], [5, 'D']])

    def test_a_bass_run_is_not_a_chord_change(self):
        walk = triad(0) + [A4 - 22]
        self.assertEqual(self.names((3, triad(0)), (.3, walk), (3, triad(0))), ['A'])

    def test_a_missing_third_is_said(self):
        bare = [A4 - 24, A4, A4 + 7]
        self.assertEqual(self.names((4, bare)), ['A5'])
        self.assertEqual(self.names((3, triad(5)), (4, bare), (3, triad(5))), ['D', 'A5', 'D'])

    def test_a_diminished_fifth_is_said(self):
        # si m, do dim7 (do à la basse), do# : l'enchaînement de D'Allemagne
        dim = [A4 - 21, A4 + 3, A4 + 6, A4 + 9]
        for held in (dim, dim + [A4 + 12]):
            self.assertEqual(self.names((3, triad(2, True)), (3, held), (3, triad(4)))[1], 'C°')

    def test_a_passing_flat_fifth_is_still_minor(self):
        self.assertEqual(self.names((2, triad(0, True)), (.5, triad(0, True) + [A4 + 6]), (2, triad(0, True))), ['Am'])

    def test_silence_has_no_chord(self):
        self.assertEqual(self.names((3, []), (4, triad(0)), (3, [])), [None, 'A', None])

    def test_sharps_or_flats_follow_the_key(self):
        # mi majeur : sol# mineur, jamais lab mineur
        self.assertIn('G#m', self.names((3, triad(7)), (3, triad(11, True)), (3, triad(0)), (3, triad(2))))
        # do mineur : mib et lab, jamais ré# ni sol#
        names = self.names((3, triad(3, True)), (3, triad(6)), (3, triad(11)), (3, triad(1)))
        self.assertEqual(names, ['Cm', 'Eb', 'Ab', 'Bb'])

    def test_an_unreadable_take_does_not_stop_the_others(self):
        def notes(path):
            if path == 'absent':
                raise ValueError('absent')
            return frames((4, triad(0)))
        with patch.object(chords, 'notes', notes):
            found = chords.analyze(dict(takes=[dict(id=1, path='absent'), dict(id=2, path='là')]))
        self.assertEqual(found, [dict(id=1, chords=[], unreadable=True), dict(id=2, chords=[[0, 'A']])])


@unittest.skipUnless(chords.MODEL.exists(), 'modèle absent : lancer install.sh')
class SoundTest(unittest.TestCase):
    def test_a_long_take_does_not_drift(self):
        loop = [(4, triad(0)), (4, triad(9, True)), (4, triad(5)), (4, triad(7))]
        found = heard(played(*loop * 6))
        self.assertEqual([name for _, name in found], ['A', 'F#m', 'D', 'E'] * 6)
        for i, (at, _) in enumerate(found):
            self.assertAlmostEqual(at, 4 * i, delta=.25)

    def test_silence_then_music(self):
        found = heard(np.concatenate((np.zeros(3 * chords.RATE, 'f'), played((5, triad(0))))))
        self.assertEqual([name for _, name in found], [None, 'A'])
        self.assertAlmostEqual(found[1][0], 3, delta=.25)

    def test_shorter_than_a_window(self):
        self.assertEqual([name for _, name in heard(played((1.2, triad(0))))], ['A'])


if __name__ == '__main__':
    unittest.main()
