import unittest

import numpy as np

import sections

FPS = 20.
# Une suite d'accords par passage, la note forte de chaque mesure.
CHORDS = dict(V=[0, 5, 7, 5], C=[9, 2, 4, 11], P=[1, 3, 6, 10], I=[0, 0, 7, 7])


def song(plan, bar=2.):
    """`plan` : (lettre, mesures, chanté, volume). Rend des mesures et des sons fabriqués."""
    rng = np.random.default_rng(0)
    bars, sound, colour, level, voice = [], [], [], [], []
    for letter, count, sung, loud in plan:
        for i in range(count):
            start = len(bars) * bar * 1000
            bars.append(dict(start_ms=int(start), end_ms=int(start + bar * 1000), timing='free' if letter == '~' else 'estimated'))
            notes = np.full(12, .05)
            notes[CHORDS.get(letter, CHORDS['I'])[i % 4]] = 1
            size = int(bar * FPS)
            sound.append(np.tile(notes[:, None], size) + rng.random((12, size)) * .05)
            colour.append(rng.normal(loud / 10, .3, (13, size)))
            level.append(rng.normal(loud, .5, size))
            voice.append(np.full(2, .02 if sung else .0005) * rng.uniform(.7, 1.3, 2))
    return bars, dict(voice=np.concatenate(voice), voice_step=bar / 2, sound=np.concatenate(sound, 1),
                      colour=np.concatenate(colour, 1), level=np.concatenate(level), fps=FPS)


def read(plan):
    bars, sounds = song(plan)
    return [(p['start_ms'] // 2000, p['label'], p['group']) for p in sections.propose(bars, **sounds)]


class Sections(unittest.TestCase):
    def test_finds_verse_chorus_and_bridge(self):
        got = read([('I', 4, 0, -10), ('V', 8, 1, 0), ('C', 8, 1, 4), ('I', 8, 0, 0), ('V', 8, 1, 0), ('C', 8, 1, 4),
                    ('P', 8, 1, 0), ('C', 8, 1, 4), ('I', 8, 0, -6)])
        self.assertEqual([(at, label) for at, label, _ in got],
                         [(0, 'Intro'), (4, 'Couplet'), (12, 'Refrain'), (20, 'Interlude'), (28, 'Couplet'), (36, 'Refrain'),
                          (44, 'Pont'), (52, 'Refrain'), (60, 'Fin')])
        by = {}
        for _, label, key in got:
            by.setdefault(label, set()).add(key)
        self.assertEqual((len(by['Couplet']), len(by['Refrain'])), (1, 1))

    def test_says_nothing_of_free_playing_or_of_a_fragment(self):
        self.assertEqual(read([('~', 30, 1, 0)]), [])
        self.assertEqual(read([('V', 8, 1, 0)]), [])

    def test_names_no_verse_when_nobody_sings(self):
        got = read([('V', 16, 0, 0), ('C', 16, 0, 4), ('V', 16, 0, 0)])
        self.assertEqual([label for _, label, _ in got], ['Partie A', 'Partie B', 'Partie A'])

    def test_first_verse_opens_when_the_voice_enters(self):
        # La boucle d'accords change deux mesures après l'entrée du chant : elle ne décide pas.
        got = read([('I', 5, 0, 0), ('V', 7, 1, 0), ('V', 8, 1, 0), ('C', 8, 1, 4), ('V', 8, 1, 0), ('C', 8, 1, 4)])
        self.assertEqual([(at, label) for at, label, _ in got[:2]], [(0, 'Intro'), (5, 'Couplet')])

    def test_breaths_cut_a_song_on_a_single_loop(self):
        plan = [('I', 4, 0, 0)] + [('V', 6, 1, 0), ('V', 2, 0, 0)] * 5
        bars, sounds = song(plan)
        starts = [p['start_ms'] // 2000 for p in sections.propose(bars, **sounds)]
        self.assertTrue({4, 12, 20, 28, 36} <= set(starts), starts)

    def test_a_song_sung_from_the_first_bar_has_no_intro(self):
        got = read([('V', 8, 1, 0), ('C', 8, 1, 4), ('V', 8, 1, 0), ('C', 8, 1, 4)])
        self.assertEqual(got[0][:2], (0, 'Couplet'))

    def test_starts_are_bars_in_order(self):
        bars, sounds = song([('~', 6, 0, -8), ('V', 16, 1, 0), ('C', 16, 1, 3), ('~', 5, 0, -8)])
        starts = [p['start_ms'] for p in sections.propose(bars, **sounds)]
        self.assertEqual(starts, sorted(set(starts)))
        self.assertTrue(set(starts) <= {bar['start_ms'] for bar in bars})


if __name__ == '__main__':
    unittest.main()
