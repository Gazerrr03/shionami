"""地块编辑的纯几何、草案历史与建筑接口回归。测试数据仅在隔离目录中创建。"""
from copy import deepcopy
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

PROJECT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(PROJECT/"Scripts/LevelControl"))
import draft_workspace as workspace
import live_layout as ll
import parcel_edit as pe
import street_rules
from street_lots import area
from VerifyStreetNetwork import network,road,ring


def box(x,y,w,d):
    return [[x,y],[x+w,y],[x+w,y+d],[x,y+d]]


def create(name,p,z=0):
    return dict(op="create",id="parcel_"+name,polygonCm=p,zCm=z)


def merge(*ids):
    return dict(op="merge",id=ids[0],ids=list(ids))


def change(key,p):
    return dict(op="shape",id=key,polygonCm=p)


def rules(*edits,roads=()):
    return dict(network(*roads),parcelEdits=list(edits))


def solve(config,objects=()):
    return street_rules.generate(config,list(objects))


def building(lot):
    script="""
    const root='./Scripts/LevelControl/Web/',F=require(root+'city_form.js'),R=require(root+'city_recipe.js');
    const lot=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    const b=R.createOnLot('test/'+lot.id,lot);
    const state=R.init(b,[]),model=F.build(state.params,state.fit);
    console.log(JSON.stringify(R.compose(b,[],state,model)));
    """
    return json.loads(subprocess.check_output(["node","-e",script],text=True,input=json.dumps(lot),cwd=PROJECT))


class ParcelTests(unittest.TestCase):
    def setUp(self):
        scratch=PROJECT/"Saved/CityV2/Streets"
        scratch.mkdir(parents=True,exist_ok=True)
        root=Path(self.enterContext(tempfile.TemporaryDirectory(dir=scratch)))
        self.enterContext(patch.multiple(ll,ROOT=root,SCENE=root/"scene.json",
                                        COMMAND=root/"command.json",RECEIPT=root/"receipt.json"))
        self.main=road("main",(-6000,0),(6000,0))
        self.a=create("a",box(0,0,1200,1200))
        self.b=create("b",box(1200,0,1000,900))
        self.join=merge("parcel_a","parcel_b")

    def test_no_roads_and_undo(self):
        draft=workspace.new_draft()
        def edit(action="patch",**extra):
            rev=draft["revision"]
            return workspace.edit(draft,dict(opId=f"p{rev}",action=action,versions={},revision=rev,**extra))
        edit(street=rules())
        self.assertFalse(draft["streetReview"]["lots"])
        edit(street=rules(self.a,self.b))
        before=deepcopy(draft["streetReview"])
        edit(street=rules(self.a,self.b,self.join))
        after=deepcopy(draft["streetReview"])
        self.assertEqual(len(after["lots"]),1)
        edit("undo")
        self.assertEqual(draft["streetReview"],before)
        edit("redo")
        self.assertEqual(draft["streetReview"],after)
        restored=deepcopy(draft)
        with self.assertRaisesRegex(ValueError,"重叠"):
            edit(street=rules(self.a,self.b,change("parcel_a",box(0,0,1400,1200))))
        self.assertEqual(draft,restored)

    def test_concave_building_and_ground(self):
        cfg=rules(self.a,self.b,self.join)
        result=solve(cfg)
        lot=result["lots"][0]
        self.assertEqual(lot["id"],"parcel_a")
        self.assertTrue(lot["edited"] and lot["concave"] and lot["buildable"])
        self.assertFalse(result["components"] or result["trees"])
        self.assertEqual(lot["areaM2"],234)
        self.assertEqual(lot["sizeCm"],[2200,900,1])
        self.assertEqual(area(lot["buildPolygonCm"]),1980000)
        house=building(lot)
        out=solve(cfg,[house])
        self.assertEqual(out["lots"][0]["buildingId"],house["id"])
        self.assertFalse(out["lotWarnings"])
        self.assertTrue(out["components"])
        self.assertAlmostEqual(sum(area(ring(c)) for c in out["components"]),2340000,places=2)
        for c in out["components"]:
            self.assertEqual(c["streetPart"],"forecourt")
            self.assertTrue(c["collision"] and pe.inside(ring(c),lot["polygonCm"]))
        ll.compile_scene(dict(components=out["components"]+[house]))

    def test_gap_repeat_merge_and_resize(self):
        gap=create("b",box(1400,0,800,900))
        c=create("c",box(2200,0,1600,900))
        shared=[self.a,gap,c,self.join,merge("parcel_a","parcel_c")]
        lot=solve(rules(*shared))["lots"][0]
        self.assertEqual(lot["areaM2"],378)
        self.assertEqual(len(lot["polygonCm"]),6)
        self.assertEqual(solve(rules(*shared,change("parcel_a",box(0,0,4200,1200))))["lots"][0]["areaM2"],504)
        self.assertFalse(solve(rules(*shared,change("parcel_a",box(0,0,4200,360))))["lots"][0]["buildable"])
        single=solve(rules(self.a,gap,c,merge("parcel_a","parcel_c","parcel_b")))["lots"][0]
        self.assertEqual(single["areaM2"],lot["areaM2"])

    def test_street_trim_and_curved_lots(self):
        turn=road("side",(1000,0),(1800,5600))
        curve=dict(self.main,c1=[-3000,3500,0],c2=[3000,3500,0])
        for rows in ((self.main,turn),(curve,)):
            base=solve(rules(roads=rows))
            a=next(l for l in base["lots"] if l.get("curved"))
            b=next(l for l in base["lots"] if l["id"]!=a["id"] and
                   l["id"].rsplit("/",1)[0]==a["id"].rsplit("/",1)[0] and
                   abs(int(l["id"].split("/")[-1])-int(a["id"].split("/")[-1]))==1)
            cfg=rules(merge(a["id"],b["id"]),roads=rows)
            out=solve(cfg)
            self.assertEqual(len(out["lots"]),len(base["lots"])-1)
            merged=next(l for l in out["lots"] if l["id"]==a["id"])
            self.assertGreaterEqual(merged["areaM2"]+.02,a["areaM2"]+b["areaM2"])
            self.assertTrue(pe.inside(a["polygonCm"],merged["polygonCm"]))
            self.assertTrue(pe.inside(b["polygonCm"],merged["polygonCm"]))
            self.assertGreater(len(merged["polygonCm"]),4)
            self.assertEqual(street_rules.generate(cfg,[],preview_curve=True)["lots"],out["lots"])

    def test_road_and_neighbor_rejected(self):
        rows=[self.main]
        a,b,c=solve(rules(roads=rows))["lots"][:3]
        for edit in [change(a["id"],box(-6000,200,1200,1900)),create("x",box(100,-700,500,600))]:
            with self.assertRaisesRegex(ValueError,"道路"):
                solve(rules(edit,roads=rows))
        with self.assertRaisesRegex(ValueError,"重叠"):
            solve(rules(merge(a["id"],c["id"]),roads=rows))
        with self.assertRaisesRegex(ValueError,"原地块"):
            solve(rules(merge(a["id"],b["id"])))
        with self.assertRaisesRegex(ValueError,"道路"):
            solve(rules(create("n",box(-8000,900,1200,600)),create("s",box(-8000,-1800,1200,600)),
                        merge("parcel_n","parcel_s"),roads=[dict(self.main,a=[-10000,0,0])]))

    def test_arc_block_and_oversized_land(self):
        arc=dict(self.main,c1=[-3000,3500,0],c2=[3000,3500,0])
        base=solve(rules(roads=[arc]))
        for side in ("left","right"):
            ids=[l["id"] for l in base["lots"] if l["side"]==side]
            cfg=rules(merge(*ids),roads=[arc])
            lot=next(l for l in solve(cfg)["lots"] if l["id"]==ids[0])
            self.assertTrue(lot["curved"] and lot["buildable"] and lot["concave"])
            self.assertGreater(lot["sizeCm"][0],3500)
            self.assertGreater(lot["frontageCm"],9000)
            self.assertTrue(pe.inside(lot["buildPolygonCm"],lot["polygonCm"]))
            self.assertTrue(pe.inside(ring(lot),lot["polygonCm"]))
            self.assertFalse(solve(cfg,[building(lot)])["lotWarnings"])
        block=solve(rules(create("big",box(0,0,19200,15900))))["lots"][0]
        self.assertEqual(block["areaM2"],30528)
        self.assertLessEqual(max(block["sizeCm"][:2]),15000)

    def test_concave_cut_cannot_split_existing_building(self):
        host=create("site",box(0,0,1800,1700))
        lot=solve(rules(host))["lots"][0]
        house=building(lot)
        # 各角点仍留在地块内，中央退台已经切入楼体。
        notch=[[0,0],[1800,0],[1800,1700],[1000,1700],[1000,900],[800,900],[800,1700],[0,1700]]
        with self.assertRaisesRegex(ValueError,"完整包含"):
            solve(rules(host,change(lot["id"],notch)),[house])
        with self.assertRaisesRegex(ValueError,"多栋"):
            solve(rules(host),[house,dict(house,id="second")])

    def test_occupied_lot_replay(self):
        rows=[self.main]
        a,b=solve(rules(roads=rows))["lots"][:2]
        cfg=rules(merge(a["id"],b["id"]),roads=rows)
        lot=solve(cfg)["lots"][0]
        house=building(lot)
        out=solve(cfg,[house])
        self.assertEqual(out["lots"][0]["buildingId"],house["id"])
        self.assertFalse(out["lotWarnings"])
        with self.assertRaisesRegex(ValueError,"编号"):
            solve(rules(merge(b["id"],a["id"]),roads=rows),[house])
        with self.assertRaisesRegex(ValueError,"已有建筑"):
            solve(rules(cfg["parcelEdits"][0],change(a["id"],a["polygonCm"]),roads=rows),[house])
        with self.assertRaisesRegex(ValueError,"压占"):
            solve(rules(self.a),[dict(id="wall",kind="box",locked=True,positionCm=[300,400,0],sizeCm=[50,50,20])])

    def test_invalid_points_and_ids(self):
        bad=[[[0,0],[100,100],[0,100],[100,0]],[[0,0],[0,50],[0,100]],[[True,0],[200,100],[0,100]],
             [[0,0],[100,0],[20,float("nan")]],[[0,0,10],[1,2],[1,3]]]
        for p in bad:
            with self.assertRaises(ValueError):
                solve(rules(create("bad",p)))
        for item in (None,42,{},dict(op="merge"),dict(op="merge",id="a",ids=["a","a"]),create("bad/path",box(0,0,900,900))):
            with self.assertRaises(ValueError):
                solve(rules(item))
        with self.assertRaisesRegex(ValueError,"同高"):
            solve(rules(self.a,dict(self.b,zCm=500),self.join))
        p=box(0,0,1200,1000)
        reverse=solve(rules(create("reverse",p[::-1]+[p[-1]])))["lots"][0]
        self.assertGreater(pe.signed(reverse["polygonCm"]),0)


if __name__=="__main__":
    unittest.main(verbosity=2)
