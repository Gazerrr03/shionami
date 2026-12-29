# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2.0"]
# ///
"""Asset-independent checks for the optional walkable edition pass."""

import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'studio' / 'kazemachi'))
from check_component_uv import DT, pcuv, stretch
from component_profiles import PROFILES, remodel
from kit import VERT
from refine_components import PERIODS, frames


class ComponentTests(unittest.TestCase):
    def test_profiles(self):
        self.assertEqual(len(PROFILES), 15)
        for key in PROFILES:
            with self.subTest(key=key):
                original, triangles = remodel(key)
                v, f, changed = frames(original, triangles)
                self.assertTrue(changed)
                np.testing.assert_array_equal(original['p'][triangles], v['p'][f])
                np.testing.assert_array_equal(original['c'][triangles], v['c'][f])
                tags = v['c'][f[:, 0], 3]
                tile = (tags > 0) & (tags < 16)
                p = v['p'][f[tile]].astype(float)
                q = v['uv'][f[tile]].astype(float) * PERIODS[tags[tile], None, None]
                self.assertLess(stretch(p, q).max(), 2.05)
                self.assertTrue(np.isfinite(q).all())
        bench, _ = remodel('prop/bench')
        self.assertTrue(np.isclose(bench['p'][:, 2], 0.478).any())

    def test_split_projection_keeps_print_and_mixed_faces(self):
        vertices = np.zeros(7, dtype=VERT)
        vertices['p'] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [2, 1, 0], [1, 1, 1]]
        vertices['c'][:, 3] = [2] * 4 + [16] * 3
        vertices['uv'] = 0.35
        indices = np.array([[0, 1, 2], [0, 1, 3], [4, 5, 6]], dtype='<u4')
        v, f, _ = frames(vertices, indices)
        self.assertEqual(len(v), 9)
        self.assertFalse(set(f[0]) & set(f[1]))
        np.testing.assert_array_equal(v[f[2]], vertices[indices[2]])
        mixed = np.array([[0, 1, 4]], dtype='<u4')
        self.assertFalse(frames(vertices, mixed)[2])

    def test_placed_scale_readback(self):
        v = np.zeros(3, dtype=DT)
        v['p'] = [[0, 0, 0], [1, 0, 0.5], [0, 1, -0.25]]
        v['c'][:, 3] = 102
        v['uv'] = [-0.5, 0.25]
        f = np.array([[0, 1, 2]])
        p, q = pcuv(v, f, [2.3, 1.0, 0.64], np.array([6]))
        self.assertAlmostEqual(float(stretch(p, q)[0]), 2.0, places=6)
        # A doubled texture axis must be caught. A collapsed island must not pass.
        self.assertAlmostEqual(float(stretch(p, q * [2, 1])[0]), 2.5, places=5)
        self.assertTrue(np.isinf(stretch(p, q * 0)[0]))


if __name__ == '__main__':
    unittest.main()
