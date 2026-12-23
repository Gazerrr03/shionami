"""UE Python 3.13 -I -B Tests/CityEditor/test_detail_import.py。仅使用本机 Blender 和 E 盘隔离目录。"""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[2]
SCRIPTS=ROOT/"Scripts/LevelControl"
DEMO=ROOT/"Examples/P1Detail"
sys.path[:0]=[str(SCRIPTS),str(ROOT/"Saved/Tools/Massing/py313"),str(DEMO)]
import detail_import as di
import fixtures
import rhino3dm as rh
import numpy as np


class DetailTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base=ROOT/"Saved/CityV4/Detail"
        base.mkdir(parents=True,exist_ok=True)
        cls.tmp=Path(tempfile.mkdtemp(dir=base,prefix="Verified_"))
        print(cls.tmp)

    def sample(self,name,opts=None):
        folder=self.tmp/name
        return di.build((DEMO/(name+".obj")).read_bytes(),"obj",opts or {},folder)

    def test_complete_and_glb_fbx(self):
        shop=self.sample("CornerShop")
        self.assertEqual(shop["mode"],"complete")
        self.assertEqual(shop["stats"]["assets"],25)
        self.assertEqual(shop["stats"]["instances"],101)
        self.assertEqual(shop["portals"][0]["sizeCm"],[220,30,265])
        self.assertEqual(shop["stats"]["repaired"],shop["stats"]["uniqueTriangles"])
        for asset in shop["assets"]:
            geo=json.loads((self.tmp/"CornerShop"/asset["geometry"]).read_bytes())
            pts=np.array(geo["verticesCm"])[geo["faces"]]
            uv=np.array(geo["uv"])[geo["faces"]]
            lengths=np.linalg.norm(pts[:,1]-pts[:,0],axis=1)
            self.assertLess(np.max(abs(np.linalg.norm(uv[:,1]-uv[:,0],axis=1)*400-lengths)),.001)
            for i in shop["instances"]:
                if i["asset"]!=asset["id"]:
                    continue
                for h in geo["hulls"]:
                    v=np.array(h["verticesCm"])@di.axis(i["yawDegrees"]).T+i["positionCm"]
                    lo,hi=v.min(axis=0),v.max(axis=0)
                    # 通行净宽 216 cm、净高 258 cm。允许铺地占用 3 cm。
                    self.assertFalse(np.all(hi>[-108,-480,4]) and np.all(lo<[108,-360,262]),i["name"])
        model=di.build(fixtures.glb(),"glb",{},self.tmp/"Glass")
        self.assertEqual(model["stats"]["reused"],1)
        self.assertEqual(model["stats"]["stretched"],4)
        self.assertEqual(model["stats"]["repaired"],0)
        self.assertEqual(model["instances"][1]["yawDegrees"],-90)
        self.assertEqual([s["sourceName"] for s in model["assets"][0]["slots"]],["BrassTrim","BlueGlass"])
        from blender_workflow import executable
        env=dict(os.environ,TEMP=str(self.tmp),TMP=str(self.tmp),TMPDIR=str(self.tmp),BLENDER_USER_RESOURCES=str(self.tmp))
        cmd=[str(executable()),"-b","--factory-startup","--disable-autoexec","--offline-mode","--python-exit-code","1",
             "--python",str(SCRIPTS/"Detail/verify.py"),"--",str(self.tmp/"CornerShop"),str(self.tmp/"Glass")]
        done=subprocess.run(cmd,env=env,cwd=self.tmp,timeout=90,capture_output=True)
        self.assertEqual(done.returncode,0,done.stderr+done.stdout[-600:])
        reports=json.loads(done.stdout.split(b"P1DETAIL_VERIFY ")[1].splitlines()[0])
        self.assertEqual(reports[0],dict(assets=25,triangles=368,hulls=23,images={}))
        self.assertEqual(reports[1]["images"],dict(baseColor=[190,140,58],normal=[126,159,250],orm=[245,170,25]))
        self.assertEqual(len(model["textureSha256"]),3)
        (self.tmp/"reopen.json").write_bytes(di.packet(reports))

    def test_overlay(self):
        overlay=self.sample("CanopyOverlay",dict(fbx=False))
        self.assertEqual(overlay["mode"],"overlay")
        self.assertEqual(overlay["stats"]["instances"],8)
        self.assertEqual(overlay["structure"]["objects"][0]["bands"][0]["topCm"],760)
        self.assertFalse(any(i["name"].startswith("MASS") for i in overlay["instances"]))

    def test_numbered_instances(self):
        # 作者只给每根窗框编了序号，没有不同的材质槽。
        text=[]
        for k in range(1024):
            x,z=k%64*2,k//64*4
            text.extend([f"o DETAIL_Frame_{k}",f"v {x} 0 {z}",f"v {x+1} 0 {z}",f"v {x} 0 {z+3}","f -3 -2 -1"])
        raw=("\n".join(text)+"\n").encode()
        d=di.build(raw,"obj",{"fbx":False},self.tmp/"Frame")
        self.assertEqual((d["stats"]["assets"],d["stats"]["reused"]),(1,1023))
        self.assertEqual(d["instances"][-1]["name"],"DETAIL_Frame_1023")
        self.assertEqual(d["assets"][0]["slots"][0]["role"],"metal")

    def test_uv_anisotropy(self):
        raw=b"o DETAIL_Wall\nv 0 0 0\nv 4 0 0\nv 4 0 4\nvt 0 0\nvt 1 0\nvt 1 10\nf 1/1 2/2 3/3\n"
        for mode in ("keep","repair","retile"):
            path=self.tmp/mode
            d=di.build(raw,"obj",dict(fbx=False,uvMode=mode),path)
            self.assertEqual(d["stats"]["stretched"],1)
            self.assertEqual(d["stats"]["repaired"],int(mode=="retile"))
            uv=np.asarray(json.loads((path/d["assets"][0]["geometry"]).read_bytes())["uv"])
            self.assertEqual(np.ptp(uv[:,1]),1 if mode=="retile" else 10)

    def test_rhino(self):
        p=rh.Point3d
        m=rh.File3dm()
        m.Settings.ModelUnitSystem=rh.UnitSystem.Meters
        l=rh.Layer()
        l.Name="DETAIL_Door"
        m.Layers.Add(l)
        s=rh.Material()
        s.Name="RoseMetal"
        s.DiffuseColor=(155,42,32,255)
        m.Materials.Add(s)
        a=rh.ObjectAttributes()
        a.LayerIndex=0
        a.MaterialIndex=0
        a.MaterialSource=rh.ObjectMaterialSource.MaterialFromObject
        b=rh.Brep.CreateFromBox(rh.BoundingBox(p(0,0,0),p(1,2,3)))
        m.Objects.AddBrep(b,a)
        e=rh.Extrusion.Create(rh.Circle(p(4,4,0),2).ToNurbsCurve(),3,True)
        m.Objects.AddExtrusion(e,a)
        m.InstanceDefinitions.Add("chair","",p(0,0,0),[b],[a])
        ref=rh.InstanceReferenceGeometry(list(m.InstanceDefinitions)[0].Id,rh.Transform.Translation(4,5,6))
        m.Objects.AddInstanceObject(ref,a)
        report=di.build(m.ToByteArray(),"3dm",dict(fbx=False),self.tmp/"Rhino")
        self.assertEqual(report["stats"]["assets"],2)
        self.assertEqual(report["stats"]["reused"],1)
        self.assertEqual(report["instances"][-1]["positionCm"],[450,600,600])
        self.assertEqual(report["assets"][0]["slots"][0]["color"],"#9B2A20")
        self.assertGreater(report["assets"][1]["triangles"],200)

    def test_reject(self):
        for raw,fmt,opt in ((fixtures.glb(True),"glb",{}),(b"x","3dm",{}),(b"","obj",{}),
                            (b"x","obj",{"axis":"w"}),(b"x","obj",{"path":"external"}),
                            (b"x","obj",{"scale":float("inf")})):
            with self.subTest(fmt=fmt,opt=opt),self.assertRaises(ValueError):
                di.build(raw,fmt,opt,self.tmp/"invalid")


if __name__=="__main__":
    sys.stdout.reconfigure(encoding="utf8")
    sys.stderr.reconfigure(encoding="utf8")
    unittest.main(verbosity=2)
