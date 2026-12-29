import tempfile
import unittest
import wave
from pathlib import Path
import numpy as np
from analyze import analyze, continues, segments, split_blanks, suggestion, compare, features


class MusicTest(unittest.TestCase):
    def test_speech_and_short_audio(self):
        self.assertEqual(segments(np.tile([0., 1.], (100, 1)), 97.5, []), [])
        self.assertEqual(segments(np.ones((4, 2)), 3.9, []), [])

    def test_short_pause_and_discussion(self):
        scores = np.tile([1., 0.], (130, 1))
        scores[25:28] = [0., 1.]
        scores[60:80] = [0., 1.]
        first, second = segments(scores, 126.4, [])
        self.assertEqual(first['start_s'], 0)
        self.assertLess(first['end_s'], second['start_s'])
        self.assertEqual(second['end_s'], 126.4)

    def test_short_blank_between_songs(self):
        # Le lissage de YAMNet enjambe trois secondes de blanc : c'est le niveau qui sépare.
        scores = np.tile([1., 0.], (200, 1))
        scores[100:103] = 0
        rows = segments(scores, 195, [])
        self.assertEqual(len(rows), 1)
        self.assertEqual(split_blanks(rows, [[97.5, 100.5]]),
                         [dict(start_s=0, end_s=98.5), dict(start_s=99.5, end_s=195)])

    def test_blank_inside_a_song(self):
        row = dict(start_s=0, end_s=200, outside_trim=True)
        # Intro calme, accord final, blancs hors du passage : rien n'est coupé ni perdu.
        for blanks in ([], [[30, 33]], [[190, 193]], [[30, 33], [190, 193]], [[198, 204]], [[210, 215]]):
            self.assertEqual(split_blanks([row], blanks), [row])
        # Quelques notes entre deux blancs suivent le morceau le plus proche.
        self.assertEqual(split_blanks([row], [[90, 92], [100, 106]]),
                         [dict(row, end_s=101), dict(row, start_s=105)])

    def analyze_with_blank(self, query, songs, blanks=((99, 102),), passages=None):
        """Analyse complète sur des empreintes synthétiques, deux par seconde."""
        from unittest.mock import patch
        from tempfile import TemporaryDirectory
        import analyze
        passages = passages or [dict(start_s=0, end_s=len(query) / 2)]
        refs = [dict(id=i, song_id=song) for i, (song, _) in enumerate(songs)]
        with TemporaryDirectory() as cache, patch.object(analyze, 'detect', return_value=(None, len(query) / 2)), \
                patch.object(analyze, 'segments', return_value=passages), \
                patch.object(analyze, 'chroma', return_value=query), \
                patch.object(analyze, 'reference_features', side_effect=lambda r, _: features(songs[r['id']][1])):
            return analyze.analyze(dict(path='x', trim=[], cache=cache, refs=refs, blanks=blanks))

    def test_rejoin_pause_inside_a_song(self):
        rng = np.random.default_rng(3)
        song, other, hush = (rng.random((n, 12)).astype('f') for n in (400, 400, 6))
        paused = np.vstack([song[:198], hush, song[198:]])
        result = self.analyze_with_blank(paused, [(1, song), (2, other)])
        row, = result['segments']
        self.assertEqual((row['start_s'], row['end_s'], row['rejoined']), (0, 203, [[100, 101]]))
        self.assertEqual((row['match']['song_id'], row['match']['completeness']), (1, 'complete'))
        self.assertEqual(result['references'], 2)
        # Sans prise du morceau pour comparer, la coupure reste.
        self.assertEqual(len(self.analyze_with_blank(paused, [(2, other)])['segments']), 2)
        # Une séparation qui ne vient pas d'un blanc court n'est jamais défaite.
        apart = [dict(start_s=0, end_s=100), dict(start_s=101, end_s=203)]
        self.assertEqual(len(self.analyze_with_blank(paused, [(1, song)], (), apart)['segments']), 2)

    def test_keep_cut_between_takes(self):
        rng = np.random.default_rng(4)
        song, other, hush = (rng.random((n, 12)).astype('f') for n in (400, 400, 6))
        songs = [(1, song), (2, other)]
        for name, after in (('du début', song), ('8 s plus tôt', song[182:]), ('plus loin', song[260:]),
                            ('autre morceau', other)):
            with self.subTest(name):
                rows = self.analyze_with_blank(np.vstack([song[:198], hush, after]), songs)['segments']
                self.assertEqual(len(rows), 2)
                self.assertFalse(any('rejoined' in row for row in rows))

    def test_continues_needs_a_solid_common_reference(self):
        first, second = [(None, (14, 0, 200, 0, 200), 400)], [(None, (30, 0, 200, 200, 400), 400)]
        self.assertFalse(continues(first, second, 200))
        first = [(None, (30, 0, 190, 0, 190), 400)]
        self.assertTrue(continues(first, second, 200))

    def test_trim_before_matching(self):
        rows = segments(np.tile([1., 0.], (100, 1)), 97.5, [20, 80])
        self.assertEqual(rows[1], dict(start_s=20, end_s=80))
        self.assertTrue(rows[0]['outside_trim'] and rows[2]['outside_trim'])

    def test_ambiguous_or_short_match(self):
        self.assertIsNone(suggestion({1: (32, 0, 100), 2: (31, 0, 100)}))
        self.assertIsNone(suggestion({}))
        self.assertFalse(suggestion({1: (16, 0, 30)})['strong'])

    def test_excerpt_recognition(self):
        x = features(np.random.default_rng(42).random((400, 12)).astype('f'))
        best = suggestion({1: compare(x[30:130], x), 2: compare(x[30:130], x[220:])})
        self.assertEqual(best, dict(song_id=1, strong=True))

    def test_whole_take_skips_segmentation(self):
        from unittest.mock import patch
        from tempfile import TemporaryDirectory
        import analyze
        c = np.random.default_rng(42).random((400, 12)).astype('f')
        with TemporaryDirectory() as cache, patch.object(analyze, 'detect', side_effect=AssertionError), \
                patch.object(analyze, 'chroma', return_value=c), \
                patch.object(analyze, 'reference_features', return_value=features(c)):
            result = analyze.analyze(dict(path='take', whole=True, cache=cache, refs=[dict(song_id=5)]))
        self.assertEqual(len(result['segments']), 1)
        self.assertEqual(result['segments'][0]['match']['completeness'], 'complete')

    def test_recognizes_a_take_from_its_file(self):
        """Du fichier au titre, comme après un envoi : lecture par ffmpeg et cache compris."""
        def saved(path, seed):
            t = np.arange(8000 * 60) / 8000
            roots = np.random.default_rng(seed).integers(0, 12, 60)[t.astype(int)]
            y = sum(np.sin(2 * np.pi * 220 * 2 ** ((roots + k) / 12) * t) for k in (0, 4, 7)) / 4
            with wave.open(str(path), 'wb') as f:
                f.setnchannels(1), f.setsampwidth(2), f.setframerate(8000)
                f.writeframes((y * 32000).astype('<i2').tobytes())
            return str(path)
        with tempfile.TemporaryDirectory() as folder:
            place = Path(folder)
            refs = [dict(id=i, song_id=i, path=saved(place / f'{i}.wav', i), duration_s=60) for i in (1, 2)]
            job = dict(path=saved(place / 'new.wav', 2), whole=True, trim=[], refs=refs, cache=folder + '/cache')
            for _ in range(2):  # la seconde fois, depuis le cache
                result = analyze(job)
                self.assertEqual(result['references'], 2)
                self.assertEqual(result['segments'][0]['match']['song_id'], 2)

    def test_completeness(self):
        from analyze import estimate
        refs = [dict(duration_s=200, manual='complete')]
        for seconds, left, right, expected in [(195, 4, 391, 'complete'), (90, 150, 330, 'partial'),
                                                (40, 240, 320, 'passage')]:
            hit = [(refs[0], (36, 0, seconds * 2, left, right), 400)]
            self.assertEqual(estimate(seconds, refs, 210, hit)['completeness'], expected)
        self.assertEqual(estimate(60, [], 240, [])['completeness'], 'passage')
        self.assertEqual(estimate(240, [], 240, [])['completeness'], 'unknown')
        self.assertEqual(estimate(40, [], None, [])['completeness'], 'unknown')

    def test_refine_preserves_original_and_ignores_short_matches(self):
        from analyze import refine
        row = dict(start_s=10, end_s=280)
        raw = np.ones((600, 12))
        refine(row, dict(coverage_pct=30, aligned=[50, 240]), raw)
        self.assertNotIn('original_start_s', row)
        refine(row, dict(coverage_pct=94, aligned=[50, 240]), raw)
        self.assertEqual((row['original_start_s'], row['original_end_s']), (10, 280))
        self.assertTrue(10 < row['start_s'] < 60 and 250 < row['end_s'] < 280)
