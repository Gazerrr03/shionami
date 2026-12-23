"""真实街坊精修输入与实例回读的离线验证。UE 侧的实际装配见 phase1_ue.verify_details。"""
import json
import math
import unittest
from copy import deepcopy

from phase1_ue_fixture import packet
from phase1_ue_bridge import frontages, detail_readback, empty_frontage
import phase1_ue_studio as studio


class DetailPreview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = json.loads(json.dumps(packet(detail=True)))
        cls.rows = source["frontageBuildings"]
        cls.joined = [r for r in cls.rows if r["detail"]["roof"]=="joined"]
        cls.passage = next(r for r in cls.rows if r["detail"]["corridor"])

    def test_real_fixture(self):
        actual = frontages(self.rows)
        self.assertEqual(actual,frontages(list(reversed(self.rows))))
        self.assertEqual(len(actual),64)
        self.assertEqual({r["style"].get("join_side") for r in actual},{None,-1,1})
        only = lambda k: next(r for r in actual if r["style"].get(k))
        self.assertEqual(only("priority")["size"],[1030.,960.,3])
        self.assertAlmostEqual(only("corridor")["style"]["entry"],.35)
        self.assertAlmostEqual(only("corridor")["style"]["service"],.35)
        self.assertEqual(sum(r["style"]["fallback"] for r in actual),1)

    def test_rotation(self):
        row = self.passage
        u,v = math.cos(.63),math.sin(.63)
        def rotate(point):
            a,b,*z = point
            return [a*u-b*v,a*v+b*u,*z]
        moved = dict(row,footprintCm=list(map(rotate,row["footprintCm"])),
                     doorCm=rotate(row["doorCm"]),streetCm=rotate(row["streetCm"]),
                     detail=dict(row["detail"],serviceDoorCm=rotate(row["detail"]["serviceDoorCm"])))
        actual, = frontages([moved])
        self.assertAlmostEqual(actual["style"]["entry"],.35)
        self.assertAlmostEqual(actual["style"]["service"],.35)

    def test_rejected(self):
        r = self.passage
        for patch in (dict(facade="script"),dict(roofGroup="a"),dict(bays=True),dict(bays=7),
                      dict(assetPath="/Game/Any"),dict(fallback=1),dict(interior="warehouse"),
                      dict(serviceDoorCm=[0,0,0]),dict(serviceDoorCm=None),dict(corridor=1)):
            with self.subTest(patch=patch),self.assertRaises(ValueError):
                frontages([dict(r,detail=dict(r["detail"],**patch))])
        for p in (r["footprintCm"][0]+[0],r["footprintCm"][3]+[0],[0,0,float("inf")]):
            with self.assertRaises(ValueError):
                frontages([dict(r,doorCm=p)])
        a,b = self.joined
        for invalid in ([a],[a,dict(b,roadId="other")],[a,dict(b,floors=5,heightCm=1650)],
                        [a,dict(b,detail=dict(b["detail"],p1=True))]):
            with self.assertRaises(ValueError):
                frontages(invalid)

    def test_readback_uses_geometry(self):
        r, = frontages([self.passage])
        counts = [0]*32
        for role in (17,22,23,25,27):
            counts[role] = 1
        counts[30] = 4
        args = [[r],counts,[r["door"]],[r["serviceDoorCm"]]]
        result = detail_readback(*args)
        self.assertEqual(result["serviceDoorCount"],1)
        got, = result["detailReadback"]
        self.assertTrue(got["corridor"])
        self.assertEqual(got["instances"],9)
        self.assertEqual(got["facade"],"modern")
        for key in (17,22,23,25,27,30):
            counts[key] -= 1
            with self.assertRaises(ValueError):
                detail_readback(*args)
            counts[key] += 1
        with self.assertRaises(ValueError):
            detail_readback([r],counts,[[0,0,0]],[r["serviceDoorCm"]])

    def test_fallback_one_piece_and_clear(self):
        r = next(r for r in frontages(self.rows) if r["style"]["fallback"])
        counts = [0]*32
        counts[18] = 1
        args = [[r],counts,[[0]*3],[[0]*3]]
        result = detail_readback(*args)
        self.assertEqual(result["fallbackCount"],1)
        self.assertIsNone(result["detailReadback"][0]["doorCm"])
        counts[24] = 1
        with self.assertRaises(ValueError):
            detail_readback(*args)
        self.assertEqual(empty_frontage()["detailReadback"],[])


class StudioPreview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source=json.loads(json.dumps(packet(studio=True)))
        cls.rows=cls.source["frontageBuildings"]
        cls.sample=next(r for r in cls.rows if r["detail"].get("studio",{}).get("sign")=="awning")
        cls.side=next(r for r in cls.rows if r["detail"].get("studio",{}).get("sign")=="none")

    def test_studio_fixture_preserves_original(self):
        before=deepcopy(self.rows)
        rows=frontages(self.rows)
        custom=[r for r in rows if "studio" in r]
        self.assertEqual(len(custom),4)
        self.assertEqual({r["style"]["signage"] for r in custom},{0,1,2,3})
        self.assertEqual(sum(len(r["style"]["furnishings"]) for r in custom),10*5)
        selected=next(r for r in custom if r["id"]==self.sample["id"])
        self.assertEqual(selected["style"]["level_uses"],[1,2,3,0])
        self.assertEqual(selected["style"]["window_kinds"],[1,1,1,1,4,2,2,4,3,1,4,2,4,1,1,4])
        self.assertEqual(self.rows,before)
        self.assertEqual(empty_frontage()["studioCount"],0)

    def test_reject_untrusted_and_out_of_range(self):
        edit=self.sample["detail"]["studio"]
        p=edit["props"][0]
        for props in ([p,p],[p]*25,[dict(p,id="path")],[dict(p,x=2)],[dict(p,y=True)],[dict(p,turn=4)],
                      [dict(p,floor=1)],[dict(p,floor=0,kind="table")],[dict(p,kind="script")],
                      [dict(p,path="/Game/Any")],[p,dict(p,id="p_ffffffee")],[dict(p,kind="table",floor=1,x=35)]):
            row=deepcopy(self.sample)
            row["detail"]["studio"]["props"]=props
            with self.subTest(props=props), self.assertRaises(ValueError):
                frontages([row])
        w=edit["windows"][0]
        for change in (dict(sign="custom"),dict(windows=[w,w]),dict(windows=[dict(w,floor=1)]),
                       dict(windows=[dict(w,bay=5)]),dict(windows=[dict(w,kind="open")]),
                       dict(levels=[dict(floor=3,use="other")]),dict(levels=[dict(floor=6,use="shop")]),
                       dict(asset="unexpected"),dict(props=None)):
            row=deepcopy(self.sample)
            row["detail"]["studio"].update(change)
            with self.subTest(change=change),self.assertRaises(ValueError):
                frontages([row])
        joined=deepcopy([r for r in self.rows if r["detail"]["roof"]=="joined"])
        next(b for b in joined if "studio" in b["detail"])["detail"]["studio"]["props"]=[p]
        with self.assertRaises(ValueError):
            frontages(joined)

    def test_oriented_measured_bounds(self):
        row,=frontages([self.side])
        self.assertEqual(row["yaw"],-90)
        pos=row["center"]
        # 该通风井中心位于临街边后 28% 处，楼体 -90° 再转 -270°，世界朝向为 0°。
        x,y=pos[0]-1200*.22,pos[1]
        base=3*330-41
        pieces=[((x,y,base+47.3),(50.4,50.4,94.6),0),((x,y,base+102.3),(80,80,15.4),0),
                ((x,y,base+7.7),(75.2,75.2,15.4),0)]
        prop,measured=studio._measure(pieces,row,1,0)
        self.assertEqual(prop,dict(kind="vent",floor=0,x=50,y=28,turn=3))
        self.assertAlmostEqual(measured["yawDegrees"],-360)
        self.assertAlmostEqual(math.dist(measured["sizeCm"],[80,80,110]),0)
        for bad in (pieces[:1],pieces[:2]+[((x,y,base+7.7),(100,100,15.4),0)],
                    pieces[:2]+[((x,y,base+7.7),(75.2,75.2,15.4),5)]):
            with self.assertRaises(ValueError):
                studio._measure(bad,row,1,0)

    def test_real_slot_and_mismatched_window(self):
        row=deepcopy(self.sample)
        row["detail"]["studio"]=dict(sign="board",windows=[dict(floor=2,bay=1,kind="wide")],
                                      levels=[dict(floor=2,use="shop")],props=[])
        actual,=frontages([row])
        keys=[code*256 for code in (1,10,301)]
        frames=[((1075,-16607,286),(972,16,52),0),((568.75,-16587,365),(310.5,30,8),0),
                ((1075,-16000,330),(1350,1200,10),0)]
        slots=studio.collect([actual],keys,frames)[0]
        self.assertEqual(studio.readback(actual,slots)["studio"],row["detail"]["studio"])
        for bad in (dict(slots)|{10:[((568.75,-16587,365),(250,30,8),0)]},
                    dict(slots)|{10:[((1075,-16587,365),(310.5,30,8),0)]},
                    {10:slots[10],301:slots[301]}):
            with self.assertRaises(ValueError):
                studio.readback(actual,bad)

    def test_focus_views(self):
        row,=frontages([self.sample])
        before=deepcopy(row)
        eye,aim=studio.camera(row,"interior",2)
        self.assertTrue(330<aim[2]<eye[2]<660)
        self.assertTrue(-16600<aim[1]<eye[1]<-15400)
        roof_eye,roof_aim=studio.camera(row,"roof")
        self.assertGreater(roof_eye[2],roof_aim[2])
        self.assertEqual(roof_aim[2],1650)
        self.assertLess(studio.camera(row)[0][1],-16600)
        self.assertEqual(row,before)
        for level in (0,6,True,1.5):
            with self.assertRaises(ValueError):
                studio.camera(row,"interior",level)
        with self.assertRaises(ValueError):
            studio.camera(row,"other")
        legacy=deepcopy(self.sample)
        del legacy["detail"]["studio"]
        with self.assertRaises(ValueError):
            studio.camera(frontages([legacy])[0],"interior",2)


if __name__ == "__main__":
    unittest.main()
