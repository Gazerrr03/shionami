"""聚落与街坊的几何、连通、地面冲突、草案事务回归。仅写项目的临时工作区。"""
from copy import deepcopy
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from VerifyParcelEdit import box, create, network, road, solve, building
from VerifyStreetBatch import edit
from VerifyTerrain import terrain
import draft_workspace as workspace
import live_layout as ll
import site_terrain as st


def square(key, x, y, w, d, kind="square", **kw):
    return dict(id="space_"+key, kind=kind, polygonCm=box(x,y,w,d), **kw)


def lane(key, *path, width=300, **kw):
    return dict(id="space_"+key, kind="lane", pointsCm=[list(p) for p in path], widthCm=width, **kw)


def plan(*specs, roads=(), edits=()):
    return dict(network(*roads), spaces=list(specs), parcelEdits=list(edits))


def paving(review):
    return sum(c["sizeCm"][0]*c["sizeCm"][1]*(.5 if c["kind"]=="asset_mesh" else 1)
               for c in review["components"] if c["id"].startswith("street/space/"))/10000


class Spaces(unittest.TestCase):
    def setUp(self):
        self.main=road("main",(-6000,0),(6000,0))
        self.square=square("m",0,0,2000,1000)
        self.terrace=square("y",0,1000,800,500,"yard")
        self.entries=lane("a",(-1000,500),(0,500))
        self.home=Path(__file__).resolve().parents[1]/"Saved/Temp"
        self.home.mkdir(parents=True,exist_ok=True)
        root=Path(self.enterContext(tempfile.TemporaryDirectory(dir=self.home)))
        self.enterContext(patch.multiple(ll,ROOT=root,SCENE=root/"scene.json",
                                         COMMAND=root/"command.json",RECEIPT=root/"receipt.json"))

    def test_two_yards(self):
        plots=[create(str(i),box(x,y,w,h)) for i,(x,y,w,h) in enumerate([
            (0,0,600,1100),(900,0,600,1100),(0,1900,600,700),(900,1900,600,700)])]
        cfg=plan(square("w",0,1100,600,800,"yard"),square("e",900,1100,600,800,"yard"),
                 lane("mid",(750,0),(750,2600)),edits=plots)
        data=solve(cfg)
        self.assertEqual([v["areaM2"] for v in data["spaces"]],[48,48,78])
        self.assertEqual([len(v["frontLotIds"]) for v in data["spaces"]],[2,2,4])
        self.assertEqual([len(v["neighbors"]) for v in data["spaces"]],[1,1,2])
        self.assertEqual([v["access"] for v in data["spaces"]],["private","private","public"])
        self.assertEqual(len(data["components"]),3)
        self.assertEqual(paving(data),174)
        self.assertTrue(all(c["collision"] and c["role"]=="walk" for c in data["components"]))
        house=building(data["lots"][0])
        self.assertEqual(solve(cfg,[house])["spaces"],data["spaces"])

    def test_intersections_subtract_once(self):
        x=lane("x",(-500,0),(500,0),width=200)
        y=lane("y",(0,-500),(0,500),width=200)
        a,b=solve(plan(x,y)),solve(plan(y,x))
        self.assertEqual(a["components"],b["components"])
        self.assertAlmostEqual(paving(a),36)
        c=solve(plan(self.square,lane("l",(-500,500),(500,500),width=200)))
        self.assertAlmostEqual(paving(c),210)
        self.assertEqual(c["spaces"][0]["neighbors"],["space_l"])
        turn=lane("elbow",(0,0),(0,800),(600,800),width=200)
        bent=solve(plan(turn))
        self.assertEqual(bent["spaces"][0]["lengthCm"],1400)
        self.assertAlmostEqual(paving(bent),28)
        concave=dict(self.square,polygonCm=[[0,0],[1000,0],[1000,500],[500,500],[500,1000],[0,1000]])
        self.assertAlmostEqual(paving(solve(plan(concave))),75)

    def test_ground_and_roof_separate(self):
        market=dict(self.square,highRoute=dict(to="space_back",riseCm=1200))
        back=square("back",2000,1000,600,600,"yard")
        res=solve(plan(market,back,self.entries))
        self.assertEqual(res["spaces"][0]["neighbors"],["space_a"])
        self.assertEqual(res["spaces"][1]["neighbors"],[])
        self.assertEqual(solve(plan(self.square,back,self.entries))["components"],res["components"])
        self.assertEqual(solve(plan(self.square,square("b",2000,921,800,900)))["spaces"][0]["neighbors"],[])
        self.assertEqual(solve(plan(self.square,square("b",2000,920,800,900)))["spaces"][0]["neighbors"],["space_b"])
        self.assertEqual(solve(plan(self.square,dict(back,zCm=500,polygonCm=box(0,0,400,400))))["spaces"][0]["neighbors"],[])
        for cfg in [plan(market),plan(market,dict(back,zCm=100)),
                    plan(market,dict(back,highRoute=dict(to="space_m",riseCm=1200))),
                    plan(dict(market,highRoute=dict(to="space_m",riseCm=400)))]:
            with self.assertRaisesRegex(ValueError,"高处路线"):
                solve(cfg)

    def test_invalid_rules(self):
        for cfg in (plan(self.square,self.square),plan(self.square,self.terrace,dict(self.entries,widthCm=0)),
                    plan(dict(self.square,id="bad")),plan(dict(self.square,access="a")),
                    plan(dict(self.square,hours="a")),plan(dict(self.square,polygonCm=box(0,0,0,400))),
                    plan(dict(self.square,polygonCm=[[0,0],[1000,1000],[0,1000],[1000,0]])),
                    plan(lane("z",(0,0),(500,0),(0,0))),plan(lane("short",(0,0),(100,0),(100,500))),
                    plan(self.square,square("other",10,5,500,500,"yard")),
                    plan(self.terrace,lane("through",(0,1200),(1200,1200))),
                    plan(lane("z",(0,0),(0,0))),plan(dict(self.square,name="   ")),
                    plan(dict(self.square,kind="road")),dict(network(),spaces=None)):
            with self.subTest(cfg=cfg),self.assertRaises(ValueError):
                solve(cfg)

    def test_reserved_and_protected(self):
        raw=network(self.main)
        base=solve(raw)
        self.assertEqual(base,solve(dict(raw,spaces=[])))
        lot=base["lots"][0]
        space=dict(self.square,polygonCm=lot["polygonCm"])
        temp=solve(dict(raw,spaces=[space]))
        self.assertEqual(temp["spaces"][0]["reservedLotIds"],[lot["id"]])
        self.assertEqual(len(temp["lots"]),len(base["lots"])-1)
        self.assertEqual(base,solve(raw))
        with self.assertRaisesRegex(ValueError,"道路或人行道"):
            solve(dict(raw,spaces=[self.square]))
        curved=dict(self.main,c1=[-2000,200,0],c2=[2000,-200,0])
        with self.assertRaisesRegex(ValueError,"道路或人行道"):
            solve(plan(self.square,roads=[curved]))
        with self.assertRaisesRegex(ValueError,"地块"):
            solve(dict(raw,spaces=[space],terraceLevels={lot["id"]:0}))
        with self.assertRaisesRegex(ValueError,"地块"):
            solve(plan(self.square,edits=[create("block",box(300,300,900,900))]))
        with self.assertRaisesRegex(ValueError,"建筑"):
            solve(dict(raw,spaces=[space]),[building(lot)])
        for kind,lock in [("box",True),("pillar",False),("wall",False)]:
            with self.assertRaisesRegex(ValueError,"建筑或锁定"):
                solve(plan(self.square),[dict(id="solid",kind=kind,locked=lock,positionCm=[200,200,0],
                                             sizeCm=[200,100,300],yawDegrees=10)])

    def test_workspace_and_terrain(self):
        cfg=plan(self.square,self.terrace,self.entries)
        draft=workspace.new_draft()
        edit(draft,street=cfg)
        before=deepcopy(draft["streetReview"])
        self.assertEqual(len(before["spaces"]),3)
        scene=workspace.candidate(draft)[1]
        self.assertEqual(scene["street"],cfg)
        self.assertTrue(ll.compile_scene(scene,preview=True)["parts"])
        self.assertTrue(ll.compile_scene(scene)["parts"])
        edit(draft,street=plan(self.square))
        edit(draft,"undo")
        self.assertEqual(draft["streetReview"],before)
        edit(draft,"redo")
        self.assertEqual(len(draft["streetReview"]["spaces"]),1)
        snapshot=deepcopy(draft)
        with self.assertRaises(ValueError):
            edit(draft,street=plan(self.square,self.square))
        self.assertEqual(snapshot,draft)
        with self.assertRaisesRegex(ValueError,"建筑或锁定"):
            edit(draft,put=[dict(id="prop",kind="box",locked=True,positionCm=[300,200,0],
                                 sizeCm=[200,100,300],yawDegrees=0)])
        self.assertEqual(snapshot,draft)
        output=st.solve(cfg,[],terrain(64,z=120))
        self.assertEqual(output["spaces"],before["spaces"])
        self.assertFalse(output["issues"])
        self.assertTrue(all(c["terrainShiftCm"]>=120 for c in output["components"]))

    def test_stale_and_restore(self):
        session=workspace.Workspace()
        old=session.load()
        cfg=network(self.main)
        original=solve(cfg)["lots"]
        key=old["draftId"]
        def send(n,rev,street):
            session.perform(dict(opId=str(n),draftId=key,versions={},revision=rev,
                                 strictRevision=True,street=street))
        send(1,0,cfg)
        masked=dict(cfg,spaces=[dict(self.square,polygonCm=original[0]["polygonCm"])])
        send(2,1,masked)
        current=session.load()
        self.assertEqual(len(current["streetReview"]["lots"]),len(original)-1)
        with self.assertRaisesRegex(ValueError,"版本已变化"):
            send(3,1,cfg)
        self.assertEqual(session.load(),current)
        send(4,2,cfg)
        self.assertEqual(session.load()["streetReview"]["lots"],original)


if __name__=="__main__":
    unittest.main()
