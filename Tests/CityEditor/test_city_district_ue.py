"""片区图交接、镜头和院内绿化的离线核验。实际引擎测试由 phase1_ue.ps1 独立执行。"""

import itertools
import json
import math
import unittest
import uuid

from phase1_ue_fixture import packet, district_network
from phase1_ue_bridge import (Display, MAP_NAME, district_input, verify_district, district_view, frontages,
                              ground_tiles, road_parts, courtyard_candidates)
from test_city_phase1 import Isolated, SAMPLE_DATA


class DistrictPreview(Isolated):
    grid = dict(boundsCm=[-9200,-21200,20000,-3600],cols=3,rows=2)

    def test_switch_to_roads_drops_previous_courtyard_task(self):
        display = Display(self.root, SAMPLE_DATA, None, None)
        display.road_stats.update(courtyardTreeCount=30, courtyardCandidates=115, courtyardTaskId=9)
        answer = dict(revision=13, **display.road_stats)
        display.job = (lambda: ([], dict(roadCount=11, pcgCount=12, courtyardTreeCount=0)), answer, [], [], None)
        reply = display.finish_pcg()
        self.assertTrue(reply["ok"])
        self.assertEqual(reply["courtyardTreeCount"], 0)
        self.assertNotIn("courtyardTaskId", reply)
        self.assertNotIn("courtyardCandidates", reply)

    def test_valid_centerlines_and_negative_rounding(self):
        for bounds,cols,rows in [(self.grid["boundsCm"],3,2),([-5525,-12006,4100,-2403],2,3),
                                  ([-48000,-46000,48003,46007],10,10),([10000,-15000,18000,-9000],1,1)]:
            data = district_input(dict(boundsCm=bounds,cols=cols,rows=rows))
            result = district_network.lines(data)
            raw = [point for line in result for point in line]
            reply = verify_district(data,7,raw)
            self.assertEqual(reply["districtLines"],result)
            if cols == 2:
                self.assertEqual(raw[10][0],-712)
                raw[10][0] = raw[11][0] = -713
                with self.assertRaises(ValueError):
                    verify_district(data,7,raw)

    def test_malformed(self):
        for variant in (dict(rows=True),dict(cols=0),dict(rows=11),dict(cols=2.0),dict(boundsCm=[1,0,0,100]),
                        dict(boundsCm=[0,0,5000,1000001]),dict(boundsCm=[1.1,2,3,4]),dict(roads=[])):
            with self.assertRaises(ValueError):
                district_input(dict(self.grid,**variant))
        raw = [point for line in district_network.lines(self.grid) for point in line]
        for bad in (raw[:4],raw[::-1],raw[2:]+raw[:2],[[float("nan"),0,0]]+raw[1:]):
            with self.assertRaises(ValueError):
                verify_district(self.grid,7,bad)

    def test_request_isolated_from_preview(self):
        def create(grid, _expiry):
            p = [point for line in district_network.lines(grid) for point in line]
            responses = iter((None,verify_district(grid,19,p)))
            return lambda: next(responses)
        def no_render(*_):
            self.fail("片区计算不能操作已有预览")
        host = Display(self.root,SAMPLE_DATA,no_render,None,district_start=create)
        host.measured = [{"id":"east-b1"}]
        host.road_stats["roadCount"] = 73
        def request(**updates):
            return dict(dict(requestId=uuid.uuid4().hex,session=host.session,mapName=MAP_NAME,
                             revision=12,district=self.grid), **updates)
        for extra in (dict(results={}),dict(survey={}),dict(mapName="Other"),dict(roadComponents=[]),dict(expires=1)):
            self.assertFalse(host.apply(request(**extra))["ok"])
        valid = request()
        self.assertIsNone(host.apply(valid))
        self.assertIsNone(host.finish_grid())
        reply = host.finish_grid()
        self.assertTrue(reply["ok"])
        self.assertEqual(reply["districtLines"],district_network.lines(self.grid))
        self.assertEqual(reply["buildingCount"],1)
        self.assertEqual(reply["roadCount"],73)
        self.assertIsNone(host.apply(valid))
        self.assertIsNone(host.grid_job)
        self.assertFalse(host.apply(request(revision=11))["ok"])

    def test_real_district(self):
        data = json.loads(json.dumps(packet(district_network.lines(self.grid))))
        plots, buildings = data["frontageGround"], frontages(data["frontageBuildings"])
        self.assertEqual(sum(r["kind"] == "block" for r in plots),6)
        self.assertGreater(len(buildings),64)
        parts = ground_tiles(plots,buildings)
        roads = road_parts(data["roadComponents"])
        points = courtyard_candidates(plots,parts,roads)
        self.assertTrue(points)
        self.assertEqual(points,courtyard_candidates(plots,parts,roads))
        self.assertFalse(courtyard_candidates([],[],roads))
        for x,y,z in points:
            for b in buildings:
                tx,ty = b["tangent"]
                px,py,_ = b["center"]
                w,d,_ = b["size"]
                self.assertTrue(abs(tx*(x-px)+ty*(y-py)) >= w/2+200 or abs(tx*(y-py)-ty*(x-px)) >= d/2+200)

    def test_large_view(self):
        for low,high in [([-9800,-21800,0],[20600,2800,3800]),([-930000,0,-5],[-920000,92000,560]),
                          ([-55500,-4500,0],[43210,3500,1000])]:
            camera,center = district_view(low,high)
            length = math.dist(center,camera)
            front = [(a-b)/length for a,b in zip(center,camera)]
            h = math.hypot(*front[:2])
            right = (-front[1]/h,front[0]/h,0)
            up = (-front[2]*right[1],front[2]*right[0],h)
            for p in itertools.product(*zip(low,high)):
                def dot(axis):
                    return sum((x-y)*u for x,y,u in zip(p,camera,axis))
                self.assertGreater(dot(front),0)
                self.assertLess(abs(dot(right))/dot(front),.881)
                self.assertLess(abs(dot(up))/dot(front),.881*9/16)


if __name__ == "__main__":
    unittest.main()
