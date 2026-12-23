"""离线核对沿街内接矩形、接口联动、原尺装配与异常回读，不依赖本机项目存档。"""
from copy import deepcopy
import math
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "Scripts/LevelControl"))
from CityPlanning import hudson_district as d


def sample(angle=0):
    frame = dict(originCm=[5040,-6120,0],yawDegrees=angle)
    poly = [d.world_frame(frame,x,y,0)[:2] for x,y in
            ((900,0),(-900,0),(-700,-2100),(800,-2100))]
    parcel = dict(id="lot",blockId="block",roadId="road",frontageCm=poly[:2],polygonCm=poly,depthCm=2100)
    return d.parcel_input(parcel,dict(id="house",zCm=0,floors=3))


class TestDistrict(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.kit = d.catalog(ROOT)
        cls.ix = next(i for i,t in enumerate(cls.kit["templates"])
                      if t["style"]=="limestone" and t["floors"]==3 and t["bays"]==2)
        cls.t = cls.kit["templates"][cls.ix]

    def test_alignment(self):
        for angle in (0,30,90,180,-57.1):
            p=sample(angle)
            self.assertAlmostEqual(p["frontCm"],1500)
            self.assertAlmostEqual(p["depthCm"],2100)
            for u,i in ((750,3),(-750,2)):
                self.assertLess(math.dist(d.world_frame(p,u,-2100,0)[:2],p["parcelCm"][i]),.001)
        with self.assertRaises(ValueError):
            d.offset(dict(sample(),frontCm=200),self.t)

    def test_choices(self):
        used=set()
        for t in self.kit["templates"]:
            groups={}
            for i,c in enumerate(d.parts(t)):
                g,keys=d.interchangeable(t,i,c)
                self.assertIn(c["key"],keys)
                self.assertEqual(groups.setdefault(g,len(keys)),len(keys))
                self.assertTrue(1<=len(keys)<=4)
                if t["id"].endswith("_original"):
                    self.assertFalse(g)
                used.update(keys)
        self.assertEqual(used,set(self.kit["units"])|{"__slab"})

    def test_readback(self):
        p=sample(31)
        dx,dy=d.offset(p,self.t)
        measured=[]
        paired=[]
        for i,c in enumerate(d.parts(self.t)):
            x,y,z=c["pivotCm"]
            group,keys=d.interchangeable(self.t,i,c)
            if group>=1000000:
                paired.append((i,keys))
            scale=[v/100 for v in c["sizeCm"]] if c["key"]=="__slab" else [1]*3
            measured.append(dict(key=keys[-1],pivotCm=d.world_frame(p,x+dx,y+dy,z),
                                 yawDegrees=c["yawDegrees"]+p["yawDegrees"],scale=scale))

        def check(rows):
            return d.readback(dict(lots=[p]),self.kit,19,[self.ix],rows)
        self.assertEqual(check(measured)["buildingCount"],1)
        self.assertGreater(len(paired),1)
        i,pair=paired[0]
        for k,v in (("key",pair[0]),("key","__slab"),("scale",[2,1,1]),("pivotCm",[0,0,0])):
            copy=deepcopy(measured)
            copy[i][k]=v
            with self.assertRaises(ValueError):
                check(copy)
        for rows in (measured[:-1],measured*2):
            with self.assertRaises(ValueError):
                check(rows)


if __name__=="__main__":
    unittest.main()
