"""在隔离目录验证路网规则、UE 构件映射、地块关联和草案历史。"""
from copy import deepcopy
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT/"Scripts/LevelControl"))
import draft_workspace as workspace
import live_layout as ll
import street_rules
from street_geometry import cut, rect, turn


def road(k, a, b, **kw):
    return dict(id=k,a=[*a,0],b=[*b,0],widthCm=800,walkCm=300,bikeCm=170,**kw)


def network(*roads):
    return dict(version=1,network=True,roads=list(roads))


def ring(c):
    x,y,z = c["positionCm"]
    w,h,_ = c["sizeCm"]
    theta = math.radians(c["yawDegrees"])
    a,b = math.cos(theta),math.sin(theta)
    if "planFootprintsCm" in c:
        return [(x+a*u-b*v,y+b*u+a*v) for u,v in c["planFootprintsCm"][0]]
    return rect((x,y),(a,b),-w/2,w/2,-h/2,h/2)


def overlap(p, q):
    intersection,_ = cut(p,q)
    return sum(turn(intersection[0],intersection[k],intersection[k+1])
               for k in range(1,len(intersection)-1))/2


class Streets(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = """
          const root='./Scripts/LevelControl/Web/';
          const K=require(root+'city_kit_layout.js'),R=require(root+'city_recipe.js'),F=require(root+'city_form.js');
          const b=R.create('test/house',[0,0,0],[]),s=R.init(b,[]);
          s.params=F.normalize({...s.params,widthCm:850,depthCm:850,floors:2,annex:'none',corner:'square',entryOffsetCm:0});
          const home=R.compose(b,[],s,F.build(s.params));
          console.log(JSON.stringify([home,K.component({id:'test/kit',sequence:['wall_400']})]));
        """
        cls.home,cls.kit=json.loads(subprocess.check_output(["node","-e",source],cwd=PROJECT))

    def setUp(self):
        scratch=PROJECT/"Saved/CityV2/Streets"
        scratch.mkdir(parents=True, exist_ok=True)
        root=Path(self.enterContext(tempfile.TemporaryDirectory(dir=scratch)))
        self.enterContext(patch.multiple(ll,ROOT=root,SCENE=root/"scene.json",
                                        COMMAND=root/"command.json",RECEIPT=root/"receipt.json"))
        self.draft=workspace.new_draft()
        self.main=road("main",(-6000,0),(6000,0))
        self.side=road("side",(0,-4500),(0,4500))

    def edit(self,action="patch",put=(),remove=(),**extra):
        d=self.draft
        ids=set(remove)|{c["id"] for c in put}
        requested_versions={k:d["versions"].get(k,0) for k in ids}
        return workspace.edit(d,dict(action=action,opId=f'test-{d["revision"]}',versions=requested_versions,
                                    revision=d["revision"],put=list(put),remove=list(remove),**extra))

    def test_crossing(self):
        result=street_rules.generate(network(self.main,self.side),[])
        self.assertEqual(result,street_rules.generate(network(self.side,self.main),[]))
        self.assertEqual(result["junctions"][0]["type"],"cross")
        self.assertEqual(result["trees"],[])
        self.assertEqual(sum(c.get("streetPart")=="stop" for c in result["components"]),4)
        self.assertEqual({c["role"] for c in result["components"]},
                         {"road","walk","bike","curb","fixture","marking"})
        for c in result["components"]:
            asset=c["materialPath"].split(".")[0].removeprefix("/Game/")
            self.assertTrue((PROJECT/"Content"/(asset+".uasset")).is_file(),asset)
            if c["role"]=="bike":
                self.assertEqual(c["sizeCm"][1],170)
        self.assertEqual(len(ll.compile_scene(result)["parts"]),len(result["components"]))
        for l in result["lots"]:
            yaw=math.radians(l["yawDegrees"])
            front=[l["positionCm"][0]+math.sin(yaw)*l["sizeCm"][1]/2,
                   l["positionCm"][1]-math.cos(yaw)*l["sizeCm"][1]/2]
            self.assertAlmostEqual(abs(front[1 if l["roadId"]=="main" else 0]),870)

    def test_oblique(self):
        for roads in [(self.main,road("side",(0,0),(3555,4500))),
                      (road("a",(-5600,0),(0,0)),road("b",(0,0),(3500,-4000)),road("c",(0,0),(3500,4000))),
                      (self.main,road("b",(3310,-2664),(-3310,2664)))]:
            out=street_rules.generate(network(*roads),[])
            self.assertEqual(len(out["junctions"]),1)
            self.assertEqual(out["junctions"][0]["arms"],4 if roads[1]["a"][1] else 3)
            self.assertTrue(any(c["kind"]=="asset_mesh" for c in out["components"]))
            ll.compile_scene(out)
            pads=[lot["polygonCm"] for lot in out["lots"]]
            pavement=[ring(c) for c in out["components"] if c["role"] in ("walk","road")
                      and c.get("streetPart")!="infill"]
            for i,p in enumerate(pads+pavement):
                for q in (pads+pavement)[:i]:
                    self.assertLess(overlap(p,q),.3)

    def test_arc_tangents_and_control_clearance(self):
        wide=dict(self.main,widthCm=1400,walkCm=400,bikeCm=240)
        for degrees in (45,75,90,114,135):
            angle=math.radians(degrees)
            side=road("side",(0,0),(6500*math.cos(angle),6500*math.sin(angle)))
            side.update(widthCm=740,walkCm=310,bikeCm=150)
            rules=network(wide,side)
            result=street_rules.generate(rules,[])
            corners=result["junctions"][0]["corners"]
            self.assertEqual(len(corners),2)
            units={"main":(1,0),"side":(math.cos(angle),math.sin(angle))}
            for corner in corners:
                for arc,center,radius in (("arcCm","centerCm","radiusCm"),("roadArcCm","roadCenterCm","roadRadiusCm")):
                    pts=corner[arc]
                    origin=corner[center]
                    for p in pts:
                        self.assertAlmostEqual(math.dist(p,origin),corner[radius],places=5)
                    for point,name in zip((pts[0],pts[-1]),corner["roadIds"]):
                        offset=sum((v-base)*u for v,base,u in zip(point,origin,units[name]))
                        self.assertAlmostEqual(offset,0,places=5)
                for c in result["components"]:
                    if c.get("streetPart") in ("zebra","signal","stop","lamp"):
                        self.assertLess(overlap(ring(c),corner["cutCm"]),.1)
            rules["radiusCm"]=0
            self.assertFalse(street_rules.generate(rules,[])["junctions"][0]["corners"])

    def test_door_clearance_and_pavement(self):
        r=network(road("main",(-2400,0),(2400,0),frontCm=2400))
        self.edit(street=r)
        lot=self.draft["streetReview"]["lots"][0]
        x,y,z=lot["positionCm"]
        house=dict(self.home,cityLotId=lot["id"],positionCm=lot["positionCm"])
        def posts():
            return [c["positionCm"][0] for c in self.draft["objects"].values()
                    if c.get("streetPart")=="lamp" and c["id"].endswith("/post") and c["positionCm"][1]*y>0]
        self.assertIn(x,posts())
        self.edit(put=[house])
        self.assertTrue(posts())
        self.assertTrue(all(abs(px-x)>=house["cityForm"]["entryWidthCm"]/2+158-.01 for px in posts()))
        floor=[p for p in self.draft["objects"].values() if p.get("streetPart")=="forecourt"]
        self.assertTrue(floor)
        self.assertTrue(all(c["collision"] for c in floor))
        self.assertAlmostEqual(floor[0]["positionCm"][2]+floor[0]["sizeCm"][2],z)
        self.edit("undo")
        self.assertIn(x,posts())
        self.assertFalse(any(p.get("streetPart")=="forecourt" for p in self.draft["objects"].values()))

    def test_history_and_stale_lots(self):
        rules=network(self.main)
        self.edit(street=rules)
        full=deepcopy(self.draft["streetReview"])
        lot=full["lots"][0]
        house=dict(self.home,cityLotId=lot["id"],positionCm=lot["positionCm"])
        self.edit(put=[house])
        review=self.draft["streetReview"]
        self.assertEqual(review["lots"][0]["buildingId"],house["id"])
        self.assertFalse(review["lotWarnings"])
        snap=deepcopy(self.draft)
        with self.assertRaisesRegex(ValueError,"街段冲突"):
            self.edit(street=network(dict(self.main,widthCm=1500)))
        self.assertEqual(self.draft,snap)
        self.edit(street=network(dict(self.main,a=[-4000,0,0],b=[8000,0,0])))
        self.assertTrue(self.draft["streetReview"]["lotWarnings"])
        self.edit("undo")
        self.assertEqual(self.draft["streetReview"],review)
        self.edit("redo")
        self.assertTrue(self.draft["streetReview"]["lotWarnings"])
        self.edit(street=None)
        self.assertEqual(self.draft["objects"],{house["id"]:house})
        self.assertEqual(self.draft["streetReview"],{})
        self.edit("undo")
        self.assertTrue(self.draft["streetReview"]["lotWarnings"])
        self.edit("redo")
        self.assertIsNone(self.draft["street"])
        self.assertFalse(self.draft["streetReview"])
        self.edit("undo")
        self.edit("undo")
        self.edit(remove=[house["id"]])
        self.assertEqual(self.draft["streetReview"],full)

    def test_kit_and_building_masks(self):
        self.edit(street=network(self.main))
        full=deepcopy(self.draft["streetReview"]["lots"])
        for sample in [self.kit,self.home]:
            item=dict(sample,positionCm=full[1]["positionCm"])
            self.edit(put=[item])
            occupied=self.draft["streetReview"]["lots"]
            self.assertEqual(len(occupied),len(full)-1)
            self.edit("undo")
            self.assertEqual(self.draft["streetReview"]["lots"],full)
            self.edit("redo")
            self.assertEqual(self.draft["streetReview"]["lots"],occupied)
            with self.assertRaisesRegex(ValueError,"街段冲突"):
                self.edit(put=[dict(item,positionCm=[0,0,0])])
            self.edit(remove=[item["id"]])
            self.assertEqual(self.draft["streetReview"]["lots"],full)

    def test_legacy_and_different_heights(self):
        elevated=dict(self.side,a=[0,-4200,900],b=[0,4200,900])
        out=street_rules.generate(network(self.main,elevated),[])
        self.assertFalse(out["junctions"])
        self.assertFalse(any(c.get("streetPart")=="zebra" for c in out["components"]))
        old=dict(version=1,roads=[dict(id="main",a=[-3000,-765,0],b=[3000,-765,0]),
                                  dict(id="side",a=[-1350,-765,0],b=[-1350,2600,0])])
        result=street_rules.generate(old,[])
        self.assertTrue(result["trees"])
        for i,l in enumerate(result["lots"]):
            for other in result["lots"][:i]:
                self.assertLess(overlap(ring(l),ring(other)),.2)


if __name__=="__main__":
    unittest.main(verbosity=2)
