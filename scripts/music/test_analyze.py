import unittest
import numpy as np
from analyze import segments, suggestion, compare, features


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
        self.assertEqual(result['segments'][0]['match'], dict(song_id=5, strong=True))
