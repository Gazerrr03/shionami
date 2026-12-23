"""建筑点交接与并行预览协议。只用固定协议样例和 Saved/Temp 隔离目录。"""
import json
import math
import unittest
import uuid

from phase1_ue_fixture import packet
from phase1_ue_bridge import Display, empty_frontage, frontages, road_parts, tree_candidates, ground_tiles
from test_city_phase1 import Isolated, MAP_NAME, SAMPLE_DATA


class FrontagePreview(Isolated):
    @classmethod
    def setUpClass(cls):
        cls.source = json.loads(json.dumps(packet()))
        cls.buildings = cls.source["frontageBuildings"]

    def test_real_fixture(self):
        rows = frontages(self.buildings)
        self.assertEqual(len(rows),64)
        self.assertEqual(len({r["blockId"] for r in self.buildings}),4)
        self.assertEqual(rows,frontages(list(reversed(self.buildings))))
        parts = road_parts(self.source["roadComponents"])
        candidates = tree_candidates(parts, [], rows)
        self.assertLess(len(candidates),len(tree_candidates(parts, [])))
        for row in rows:
            a,b,_ = row["door"]
            u,v = row["tangent"]
            self.assertTrue(all(abs((x-a)*u+(y-b)*v) >= 175 or not 0 <= (x-a)*v-(y-b)*u <= 3600
                                for x,y,_ in candidates))

    def test_rotation_and_orientation(self):
        angle = math.radians(37)
        def turn(x,y):
            return [x*math.cos(angle)-y*math.sin(angle), x*math.sin(angle)+y*math.cos(angle)]
        row = dict(self.buildings[0], footprintCm=[turn(*p) for p in ((0,0),(1000,0),(1000,1500),(0,1500))],
                   doorCm=[*turn(500,0),0], streetCm=[*turn(500,-200),0])
        result, = frontages([row])
        self.assertAlmostEqual(result["yaw"],37)
        self.assertAlmostEqual(result["size"][0],1000)
        self.assertAlmostEqual(result["size"][1],1500)
        self.assertAlmostEqual(math.dist(result["center"][:2],turn(500,750)),0)

    def test_ground_layers_and_boundaries(self):
        rows = self.source["frontageGround"]
        plotted = ground_tiles(rows, [])
        built = ground_tiles(rows, frontages(self.buildings))
        self.assertEqual(len({t[0] for t in plotted}), len(rows))
        self.assertEqual({t[1] for t in plotted},{1,2,3,4,6})
        self.assertEqual({t[1] for t in built},{1,2,3,4,5,6})
        self.assertEqual(ground_tiles([], []),[])
        for bad in ([rows[0]]*2, [dict(rows[0],kind="road")],
                    [dict(rows[0],polygonCm=[[0,0],[500,500],[0,500],[500,0]])]):
            with self.assertRaises(ValueError):
                ground_tiles(bad, [])

    def test_reject_malformed_geometry(self):
        row = self.buildings[0]
        for invalid in (dict(heightCm=100),dict(floors=True),dict(heightCm=4290,floors=13),
                        dict(footprintCm=list(reversed(row["footprintCm"]))), dict(streetCm=[0,0,float("nan")]),
                        dict(doorCm=[0,0,0]), dict(assetPath="/Game/Any"), dict(parcelId=""),dict(zCm=400)):
            with self.assertRaises(ValueError):
                frontages([dict(row,**invalid)])
        for invalid in ([row,row], [row,dict(row,id="duplicate-plot")], [row]*241, {}):
            with self.assertRaises(ValueError):
                frontages(invalid)

    def test_async_preserves_earlier_geometry(self):
        calls = []
        def request(boxes, roads, pcg, expiry, buildings, tiles):
            calls.append((pcg,len(buildings)))
            stats = dict(roadCount=len(roads),pcgCount=0,**empty_frontage())
            stats.update(frontageCount=len(buildings))
            updates = iter([None,([],stats)])
            return lambda: next(updates)
        host = Display(self.root,SAMPLE_DATA,lambda _:[],None,road_render=lambda _:None,frontage_start=request)
        def send(rows):
            return host.apply(dict(self.source, requestId=uuid.uuid4().hex, mapName=MAP_NAME,
                                   session=host.session, revision=1, results={}, frontageBuildings=rows, pcg={"enabled":False}))
        self.assertIsNone(send(self.buildings))
        self.assertIsNone(host.finish_pcg())
        self.assertEqual(host.finish_pcg()["frontageCount"],len(self.buildings))
        rejected = send([dict(self.buildings[0],floors=13)])
        self.assertFalse(rejected["ok"])
        self.assertEqual(rejected["frontageCount"],len(self.buildings))
        self.assertIsNone(send([]))
        self.assertIsNone(host.finish_pcg())
        self.assertEqual(host.finish_pcg()["frontageCount"],0)
        self.assertEqual(calls,[(None,64),(None,0)])


if __name__ == "__main__":
    unittest.main()
