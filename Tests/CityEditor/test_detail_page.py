"""真实文件到页面姿态、材质与代理体。仅操作 E 盘临时包，不启动 UE。"""
import base64
from contextlib import ExitStack
import hashlib
import json
import math
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
sys.path[:0]=[str(ROOT/"Scripts/LevelControl"),str(ROOT/"Saved/Tools/Massing/py313"),str(ROOT/"Examples/P1Detail")]
import numpy as np
import rhino3dm as rh
import fixtures
import city_building as cb
import city_detail as cd
import detail_exchange as de
import detail_import as di


def read_page(preview,component=None,exchange=None):
    data=json.dumps(dict(preview=preview,component=component,exchange=exchange),allow_nan=False).encode()
    return json.loads(subprocess.check_output(["node",str(Path(__file__).with_suffix(".cjs"))],input=data,cwd=ROOT))


def positions(component,preview):
    """比较每一个网页白模引用与交给 UE 的同一套装配数据。"""
    page=read_page(preview,component)
    spec=cb.validate(component,component["sizeCm"])
    rows=json.loads(spec["modules"])
    visible=[r for r in rows if r[1]=="detail"]
    measures=[]
    for x,r in zip(page["poses"],visible,strict=True):
        a=math.radians(spec["yaw"])
        u,v,h=r[3:6]
        offsets=(u*math.cos(a)-v*math.sin(a),u*math.sin(a)+v*math.cos(a),h)
        expected=[p+q for p,q in zip(spec["origin"],offsets)]
        error=math.dist(expected,x["pos"])
        angle=abs(math.remainder(r[9]+spec["yaw"]-x["yaw"],360))
        if "SM_P1D_"+r[2][7:]!=x["id"] or error>.001 or angle>.0001 or x["size"]!=[1,1,1]:
            raise AssertionError((x,r,expected))
        measures.append(dict(id=r[0],mesh=x["id"],worldPositionCm=expected,yawDegrees=r[9]+spec["yaw"],
                             positionErrorCm=error,yawErrorDegrees=angle))
    return spec,dict(details=len(measures),instances=len(rows),rooms=spec["rooms"],
            maxPositionErrorCm=max(x["positionErrorCm"] for x in measures),
            maxYawErrorDegrees=max(x["yawErrorDegrees"] for x in measures),
            opaque=page["opaque"],transparent=page["transparent"],poses=measures)


def rhino():
    model=rh.File3dm()
    model.Settings.ModelUnitSystem=rh.UnitSystem.Meters
    layer=rh.Layer()
    layer.Name="DETAIL_Shop"
    model.Layers.Add(layer)
    for n,(label,rgba,x) in enumerate([("BlueGlass",(100,128,220,255),-4),("WarmMetal",(202,151,90,255),0)]):
        material=rh.Material()
        material.Name=label
        material.DiffuseColor=rgba
        model.Materials.Add(material)
        attrs=rh.ObjectAttributes()
        attrs.Name=label
        attrs.LayerIndex=0
        attrs.MaterialIndex=n
        attrs.MaterialSource=rh.ObjectMaterialSource.MaterialFromObject
        bounds=rh.BoundingBox(rh.Point3d(x,-3,0),rh.Point3d(x+4,3,4))
        model.Objects.AddBrep(rh.Brep.CreateFromBox(bounds),attrs)
    return model.ToByteArray()


def dense_grid(n=362):
    """262088 个独立三角面，略高于网页预算，低于单件 30 万面。"""
    y,x=np.mgrid[:n+1,:n+1]
    xyz=np.stack((x*.02,np.minimum(x,n-x)*.001,y*.02),axis=-1).astype("<f4")
    a=(y[:-1,:-1]*(n+1)+x[:-1,:-1])
    faces=np.stack((a,a+n+1,a+1,a+1,a+n+1,a+n+2),axis=-1).astype("<u4")
    buf=xyz.tobytes()+faces.tobytes()
    d=dict(asset=dict(version="2.0"),scene=0,scenes=[dict(nodes=[0])],
           nodes=[dict(name="DETAIL_DECOR_Dense",mesh=0)],
           meshes=[dict(primitives=[dict(attributes=dict(POSITION=0),indices=1)])],
           buffers=[dict(byteLength=len(buf))],bufferViews=[dict(buffer=0,byteLength=xyz.nbytes),
           dict(buffer=0,byteOffset=xyz.nbytes,byteLength=faces.nbytes)],accessors=[
           dict(bufferView=0,componentType=5126,count=(n+1)**2,type="VEC3"),
           dict(bufferView=1,componentType=5125,count=n*n*6,type="SCALAR")])
    txt=json.dumps(d).encode()
    txt+=b" "*(-len(txt)%4)
    return struct.pack("<4sIII4s",b"glTF",2,len(txt)+len(buf)+28,len(txt),b"JSON")+txt+struct.pack("<I4s",len(buf),b"BIN\0")+buf


class Page(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base=ROOT/"Saved/CityV4/Detail"
        base.mkdir(parents=True,exist_ok=True)
        env=ExitStack()
        cls.addClassCleanup(env.close)
        cls.root=Path(env.enter_context(tempfile.TemporaryDirectory(dir=base,prefix="web_")))
        (cls.root/"Saved/Temp").mkdir(parents=True)
        for module in (cd,de):
            env.enter_context(patch.object(module,"PROJECT",cls.root))

    def model(self,fmt,raw,**options):
        site=dict(id="building/demo",stamp="f"*24,originCm=[1200,450,18],yawDegrees=90,
                  boundaryCm=[[-2500,-2500],[2500,-2500],[2500,2500],[-2500,2500]],setbackCm=100)
        result=de.process(dict(site=site,format=fmt,options=options,data=base64.b64encode(raw).decode()))
        return result,de.geometry(result["detail"]["digest"])

    def test_rhino_slots(self):
        r,preview=self.model("3dm",rhino())
        self.assertEqual({m["slots"][0]["role"] for m in preview["assets"]},{"glass","metal"})
        data=read_page(preview,exchange=r)
        self.assertEqual((data["opaque"],data["transparent"]),(12,12))
        positions(data["component"],preview)

    def test_glb_slots(self):
        raw=fixtures.glb()
        folder=self.root/"author"
        d=di.build(raw,"glb",{},folder)
        (folder/"source.glb").write_bytes(raw)
        (self.root/"ArtSource/P1Detail").mkdir(parents=True,exist_ok=True)
        folder.rename(self.root/"ArtSource/P1Detail"/d["digest"])
        preview=de.geometry(d["digest"])
        self.assertEqual([s["role"] for s in preview["assets"][0]["slots"]],["trim","glass"])
        data=read_page(preview)
        self.assertEqual((data["opaque"],data["transparent"]),(8,16))
        self.assertEqual(len({p["id"] for p in data["poses"]}),1)
        self.assertEqual(data["poses"][1]["yaw"],-90)

    def test_repeat_and_outside(self):
        raw=(ROOT/"Examples/P1Detail/CornerShop.obj").read_bytes()
        first,p=self.model("obj",raw)
        path=self.root/"ArtSource/P1Detail"/p["digest"]
        def snapshot():
            return {f.name:(hashlib.sha256(f.read_bytes()).hexdigest(),f.stat().st_mtime_ns) for f in (path/"assets").glob("*.fbx")}
        before=snapshot()
        self.assertEqual(len(before),25)
        second,q=self.model("obj",raw)
        self.assertEqual(p["digest"],q["digest"])
        self.assertEqual(before,snapshot())
        self.assertEqual(first["mass"]["digest"],second["mass"]["digest"])
        data=read_page(p,exchange=first)
        _,report=positions(data["component"],p)
        self.assertEqual((report["details"],report["instances"]),(101,101))
        with self.assertRaisesRegex(ValueError,"边界|越过"):
            self.model("obj",raw,xCm=2450)
        self.assertEqual(before,snapshot())

    def test_dense_proxy(self):
        raw=dense_grid()
        folder=self.root/"mesh"
        d=di.build(raw,"glb",{},folder)
        (folder/"source.glb").write_bytes(raw)
        (self.root/"ArtSource/P1Detail").mkdir(parents=True,exist_ok=True)
        folder.rename(self.root/"ArtSource/P1Detail"/d["digest"])
        p=de.geometry(d["digest"])
        self.assertEqual(d["stats"]["triangles"],262088)
        self.assertEqual(p["proxies"],1)
        self.assertIsNone(p["assets"][0]["geometry"])
        data=read_page(p)
        self.assertEqual(data["poses"][0]["id"],"box")
        self.assertEqual(data["proxies"],1)
        self.assertEqual(data["opaque"]+data["transparent"],0)


if __name__=="__main__":
    sys.stdout.reconfigure(encoding="utf8")
    sys.stderr.reconfigure(encoding="utf8")
    unittest.main(verbosity=2)
