"""合批来自不同方向的局部变换，验证几何比对程序本身。"""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from instance_geometry import inspect_instances


def part(x=4692.508, d=10., yaw=298.125, mesh='Cube', collision=False):
    return mesh, collision, (x, -4939.703, 226.5), (7., d, 287.), yaw


class TestInstances(unittest.TestCase):
    def test_world_heading(self):
        result = inspect_instances([part(), part(yaw=0)], [part(yaw=360.), part(yaw=-61.87499999999997)])
        self.assertLess(result['maxYawErrorDeg'], 1.e-10)
        self.assertEqual(result['maxPositionErrorCm'], 0)

    def test_order_and_adjacent_cells(self):
        got = inspect_instances([part(0.), part(30.), part(0.)], [part(30.), part(-.001), part(.003)])
        self.assertAlmostEqual(got['maxPositionErrorCm'], .003)
        with self.assertRaises(AssertionError):
            inspect_instances([part(0.), part(0.)], [part(0.), part(30.)])

    def test_reject_mismatches(self):
        for other in (part(x=4692.6), part(d=10.08), part(yaw=298.13), part(collision=True), part(mesh='Wedge')):
            with self.subTest(other=other), self.assertRaises(AssertionError):
                inspect_instances([part()], [other])


if __name__ == '__main__':
    unittest.main()
