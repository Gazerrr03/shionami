"""曲线街道回归。仅操作项目 Saved/CityV2 下的临时工作区，不连接 UE 或网页服务。"""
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
import live_layout as ll
import street_rules
from street_curve import Guide, bounds, connect, meets
from street_geometry import cut, rect, turn
from street_lots import area, contains
from street_network import entrances, records


def road(key,a,b,c1=None,c2=None):
    result=dict(id=key,a=[*a,0],b=[*b,0],widthCm=800,bikeCm=160,walkCm=350)
    if c1 is not None:
        result.update(c1=[*c1,0],c2=[*c2,0])
    return result


def rules(*rows):
    return dict(version=1,network=True,roads=list(rows))


def footprint(item):
    x,y,_=item["positionCm"]
    w,h,_=item["sizeCm"]
    theta=math.radians(item["yawDegrees"])
    vx,vy=math.cos(theta),math.sin(theta)
    if item.get("planFootprintsCm"):
        return [(x+u*vx-v*vy,y+u*vy+v*vx) for u,v in item["planFootprintsCm"][0]]
    return rect((x,y),(vx,vy),-w/2,w/2,-h/2,h/2)


class CurvedStreetTests(unittest.TestCase):
    def setUp(self):
        folder=PROJECT/"Saved/CityV2/Streets"
        folder.mkdir(parents=True,exist_ok=True)
        root=Path(self.enterContext(tempfile.TemporaryDirectory(dir=folder)))
        self.enterContext(patch.multiple(ll,ROOT=root,SCENE=root/"scene.json",
                                        COMMAND=root/"command.json",RECEIPT=root/"receipt.json"))
        self.arc=road("main",(-6000,0),(6000,0),(-3000,3500),(3000,3500))
        self.ess=road("main",(-6000,0),(6000,0),(-3000,4500),(3000,-4500))

    def verify(self,config):
        response=street_rules.generate(config,[])
        self.assertFalse(response["issues"])
        self.assertFalse(response["trees"])
        self.assertEqual(response,street_rules.generate(dict(config,roads=config["roads"][::-1]),[]))
        quick=street_rules.generate(config,[],preview_curve=True)
        for key in ("lots","junctions","centerlines"):
            self.assertEqual(quick[key],response[key])
        self.assertLessEqual(len(quick["components"]),len(response["components"]))
        self.assertEqual(len({c["id"] for c in response["components"]}),len(response["components"]))
        self.assertLessEqual(len(response["components"]),ll.STREET_LIMIT)
        ll.compile_scene(response)
        surfaces=[]
        for c in response["components"]:
            if c["role"] in ("road","walk") and c.get("streetPart")!="infill":
                p=footprint(c)
                surfaces.append((bounds(p),p))
        for lot in response["lots"]:
            poly=lot["polygonCm"]
            self.assertTrue(all(turn(poly[i-1],p,poly[(i+1)%len(poly)])>=-.01 for i,p in enumerate(poly)))
            self.assertTrue(all(contains(poly,p,.02) for p in footprint(lot)))
            self.assertGreaterEqual(min(lot["sizeCm"][:2]),499.99)
            self.assertAlmostEqual(area(poly)/1e4,lot["areaM2"],places=2)
            self.assertGreaterEqual(len(lot["frontageIndices"]),2)
            self.assertTrue(all((i+1)%len(poly)==j for i,j in zip(lot["frontageIndices"],lot["frontageIndices"][1:])))
            surfaces.append((bounds(poly),poly))
        for i,(a,p) in enumerate(surfaces):
            for b,q in surfaces[:i]:
                if meets(a,b):
                    self.assertLess(area(cut(p,q)[0]),.3)
        return response

    def test_stations_not_crossings(self):
        for line in (self.arc,self.ess):
            result=self.verify(rules(line))
            self.assertEqual(result["junctions"],[])
            self.assertGreater(result["centerlines"][0]["lengthCm"],12000)
            self.assertGreater(len(result["centerlines"][0]["pointsCm"]),10)
            self.assertFalse(any(c.get("streetPart") in ("signal","stop","zebra") for c in result["components"]))
            self.assertTrue(any(c.get("streetPart")=="lamp" for c in result["components"]))
            self.assertGreaterEqual(len(result["lots"]),16)
            self.assertLess(len(result["lots"]),28)

    def test_shared_tangent_continuation(self):
        next_row=road("next",(6000,0),(14000,-2500),(8000,-2333),(9500,-4500))
        out=self.verify(rules(self.arc,next_row))
        self.assertEqual(out["junctions"],[])
        self.assertEqual(out["centerlines"][0]["pointsCm"][-1],out["centerlines"][1]["pointsCm"][0])

    def test_continuous_stroke(self):
        # 从同一条 S 形三次曲线抽取多组等参子曲线，检查真实断面而非仅比较端点。
        g=Guide(self.ess)
        for count in (2,4,8,9,12,16):
            def control(t,sign):
                return tuple(x+d*sign/(3*count) for x,d in zip(g.point(t),g.derivative(t)))
            segments=[]
            for i in range(count):
                a,b=i/count,(i+1)/count
                segments.append(road(f"r{i:02d}",g.point(a),g.point(b),control(a,1),control(b,-1)))
            config=rules(*segments)
            rows=records(config)
            self.assertEqual(connect(rows,config),[])
            for r,q in zip(rows,rows[1:]):
                for distance in (0, r["half"]-r["bike"],r["half"],r["edge"]):
                    for sign in (-1,1):
                        u=r["ribbon"].at(-1,sign*distance)
                        v=q["ribbon"].at(0,sign*distance)
                        self.assertLess(math.dist(u,v),.001)
            out=street_rules.generate(config,[])
            self.assertFalse(any(c.get("streetPart") in ("signal","stop","zebra") for c in out["components"]))
            self.assertEqual(len(out["centerlines"]),count)

    def test_branch_and_cross(self):
        for t in (.35,.5,.65):
            x,y=Guide(self.arc).point(t)
            out=self.verify(rules(self.arc,road("side",(x,y),(x,y+4600))))
            self.assertEqual([n["arms"] for n in out["junctions"]],[3])
            self.assertLess(math.dist(out["junctions"][0]["point"][:2],(x,y)),.5)
            self.assertEqual(len(out["junctions"][0]["corners"]),2)
            self.assertEqual(sum(c.get("streetPart")=="stop" for c in out["components"]),3)
        another=road("cross",(0,-5000),(0,7000),(3000,-3000),(-3000,3000))
        out=self.verify(rules(self.arc,another))
        self.assertEqual([n["arms"] for n in out["junctions"]],[4])
        self.assertEqual(sum(c.get("streetPart")=="stop" for c in out["components"]),4)

    def test_hand_drawn_fit_and_street_budget(self):
        fit="""
        const draw=require('./Scripts/LevelControl/Web/street_stroke.js');
        const points=Array.from({length:141},(_,i)=>[i*310,1800*Math.sin(Math.PI*8*i/140),0]);
        console.log(JSON.stringify(draw.fit(points)));
        """
        pieces=json.loads(subprocess.check_output(["node","-e",fit],text=True,cwd=PROJECT))
        self.assertGreater(len(pieces),1)
        cfg=rules(*(dict(v,id=f"r{i}",widthCm=800,bikeCm=150,walkCm=300) for i,v in enumerate(pieces)))
        out=street_rules.generate(cfg,[])
        self.assertFalse(out["junctions"])
        self.assertFalse(any(c.get("streetPart") in ("signal","stop","zebra") for c in out["components"]))
        self.assertLessEqual(len(out["components"]),ll.STREET_LIMIT)
        with patch.object(ll,"STREET_LIMIT",len(out["components"])-1):
            with self.assertRaisesRegex(ValueError,"预算"):
                street_rules.generate(cfg,[])

    def test_disjoint_heights_and_invalid_controls(self):
        elevated=road("high",(0,-5000),(0,5000))
        for k in ("a","b"):
            elevated[k][2]=900
        out=street_rules.generate(rules(self.ess,elevated),[])
        self.assertFalse(out["junctions"])
        for bad in (dict(self.arc,c1=None),dict(self.ess,c2=[3,4,400]),dict(self.arc,c2=[5,5])):
            with self.assertRaises(ValueError):
                street_rules.generate(rules(bad),[])

    def test_self_crossing_and_hairpin(self):
        loop=road("loop",(-1500,0),(1500,0),(9000,17000),(-9000,17000))
        folded=road("kink",(-1500,0),(1500,0),(5000,500),(-5000,500))
        for config in (loop,folded):
            with self.assertRaisesRegex(ValueError,"重叠|半径|折返"):
                street_rules.generate(rules(config),[])

    def test_entry_projection_and_competing_lot(self):
        line=road("straight",(-6000,0),(6000,0))
        r=records(rules(line))[0]
        form=dict(entryWidthCm=200,entryOffsetCm=0,depthCm=850)
        building=dict(id="sample",kind=ll.city_building.KIND,positionCm=[200,1400,0],cityForm=form,
                      yawDegrees=90,cityLotId="main/left/lot/0/0",cityEntranceCm=[-490,-100,-90])
        self.assertEqual(entrances(r,[building])[1],[(6042.,6558.)])
        config=rules(self.arc)
        target=street_rules.generate(config,[])["lots"][0]
        original=dict(building,positionCm=target["positionCm"],sizeCm=[500,500,300],cityLotId=target["id"])
        blocker=dict(original,id="other",cityLotId=None)
        changed=street_rules.generate(config,[original,blocker])
        visible=next(v for v in changed["lots"] if v["id"]==target["id"])
        self.assertEqual(visible["polygonCm"],target["polygonCm"])
        self.assertEqual(visible["occupiedBy"],"other")
        self.assertTrue(changed["lotWarnings"])

    def test_building_fit(self):
        result=street_rules.generate(rules(self.arc,road("side",(0,2625),(0,7800))),[])
        script="""
        const root='./Scripts/LevelControl/Web/',F=require(root+'city_form.js'),R=require(root+'city_recipe.js');
        const lots=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
        for(const lot of lots){
          const b=R.createOnLot('test/'+lot.id,lot);
          const s=R.init(b,[]),model=F.build(s.params,s.fit);
          const c=R.compose(b,[],s,model);
          if(c.cityLotId!==lot.id||(s.fit&&c.cityEntranceCm?.length!==3)||(!s.fit&&lot.curved))throw Error(lot.id);
        }"""
        subprocess.run(["node","-e",script],input=json.dumps(result["lots"]),text=True,check=True,cwd=PROJECT)


if __name__=="__main__":
    unittest.main(verbosity=2)
