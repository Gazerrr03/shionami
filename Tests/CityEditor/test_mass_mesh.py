"""模型交换离线验收。用 UE 5.9 自带的 python.exe -I -B Tests/CityEditor/test_mass_mesh.py 运行。"""
import io
import json
import math
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
sys.path[:0]=[str(ROOT/"Saved/Tools/Massing/py313"),str(ROOT/"Scripts/LevelControl")]
import numpy as np
import trimesh
from shapely import Polygon

import mass_mesh


SITE=dict(id="main/right/lot/1/2",stamp="B71CA87B",label="转角地块 07",
          originCm=[34219.75,5429.1,625],yawDegrees=35.75,setbackCm=50,
          boundaryCm=[[-1000,-1100],[1200,-1100],[1200,650],[880,1100],[-1000,1100]],
          frontageCm=[[-1000,-1100],[1200,-1100],[1200,650]],
          setbacksCm=[[[-950,-1050],[1150,-1050],[1150,630],[850,1050],[-950,1050]]],
          reference=[dict(name="参考 1",ringCm=[[-400,-500],[300,-500],[300,500],[-400,500]],baseCm=30,topCm=820)])
L_SHAPE=[(-6,-3),(6,-3),(6,1),(1,1),(1,5),(-6,5)]


def prism(name,points=L_SHAPE,z=0,height=8,tag="o"):
    """外部建模器风格的负索引、多边面与 v/vt/vn 记录，按当前对象末尾解析索引。"""
    n=len(points)
    text=[tag+" "+name]
    for level in (z,z+height):
        text.extend(f"v {x} {y} {level}" for x,y in points)
    text.extend(["vt 0 0","vn 0 0 1"])
    def face(ids):
        text.append("f "+" ".join(f"{i-2*n}/1/1" for i in ids))
    face(reversed(range(n)))
    face(range(n,2*n))
    for i in range(n):
        j=(i+1)%n
        face((i,j,n+j,n+i))
    return ("\n".join(text)+"\n").encode("utf-8")


def glb_edit(source,change):
    """修改实际 GLB 的 JSON 块，保留二进制顶点流和其他数据块。"""
    size=struct.unpack_from("<I",source,12)[0]
    doc=json.loads(source[20:20+size])
    change(doc)
    raw=json.dumps(doc,separators=(",",":")).encode()
    raw+=b" "*(-len(raw)%4)
    tail=source[20+size:]
    return struct.pack("<4sIII4s",b"glTF",2,20+len(raw)+len(tail),len(raw),b"JSON")+raw+tail


def band_polygon(band):
    boundary,*holes=band["ringsCm"]
    return Polygon(boundary,holes)


class MassFiles(unittest.TestCase):
    def setUp(self):
        folder=ROOT/"Saved/CityV3/MeshRaw"
        folder.mkdir(parents=True,exist_ok=True)
        self.work=Path(self.enterContext(tempfile.TemporaryDirectory(dir=folder)))

    def parse(self,data,kind,**kwargs):
        f=self.work/("sample."+kind)
        f.write_bytes(data)
        return mass_mesh.read_masses(f.read_bytes(),kind,**kwargs)

    def test_obj_local_site_roundtrip(self):
        raw=mass_mesh.export_site(SITE)
        lines=raw.decode().splitlines()
        self.assertIn("o LL59_BOUNDARY",lines)
        self.assertIn("o LL59_FRONTAGE",lines)
        self.assertIn("o LL59_SETBACK_001",lines)
        self.assertIn("o LL59_BUILDING_001",lines)
        self.assertGreaterEqual(sum(line.startswith("l ") for line in lines),3)
        vertices=[list(map(float,s.split()[1:])) for s in lines if s.startswith("v ")]
        self.assertEqual(vertices[0],[-10,-11,0])
        self.assertEqual(max(v[2] for v in vertices),8.2)
        # 用独立 OBJ 读取器检查导出的场地面和参考建筑均可解析。
        loaded=trimesh.load_scene(io.BytesIO(raw),file_type="obj",process=False)
        self.assertTrue(len(loaded.geometry))
        with self.assertRaisesRegex(ValueError,"参考"):
            self.parse(raw,"obj")
        data=self.parse(raw+prism("商业"),"obj")
        self.assertEqual(data["siteId"],SITE["id"])
        self.assertEqual(data["stamp"],SITE["stamp"])
        self.assertEqual(data["unit"],"m")
        self.assertEqual([obj["name"] for obj in data["objects"]],["商业"])
        b=data["objects"][0]["bands"][0]
        self.assertEqual((b["baseCm"],b["topCm"]),(0,800))
        self.assertTrue(band_polygon(b).equals(Polygon([(100*x,100*y) for x,y in L_SHAPE])))

    def test_obj_multi_groups_shared_face_and_explicit_units(self):
        # 共用一面时，各对象需独立取截面。无 o 时 g 也应保留对象分组。
        a=prism("A",[(0,0),(550,0),(550,600),(0,600)],z=25,height=300,tag="g")
        b=prism("B",[(550,0),(1250,0),(1250,600),(550,600)],z=25,height=630,tag="g")
        data=self.parse(a+b,"obj",unit="cm")
        self.assertEqual([q["name"] for q in data["objects"]],["A","B"])
        self.assertEqual([q["bands"][0]["topCm"] for q in data["objects"]],[325,655])
        self.assertEqual([band_polygon(q["bands"][0]).area for q in data["objects"]],[330000,420000])
        self.assertIsNone(data["siteId"])

    def test_glb_transforms_instances_and_axis(self):
        mesh=trimesh.creation.box(extents=(4,6,8))
        raw=mesh.export(file_type="glb")
        def rewrite(doc):
            doc["scene"]=0
            doc["scenes"]=[{"nodes":[0,3]}]
            doc["asset"]["extras"]={"LL59_SITE":{"id":"parcel_manual","stamp":"ACDC"}}
            doc["nodes"]=[{"name":"parent","children":[1,2],"translation":[2,1,-3]},
                          {"name":"west","mesh":0,"scale":[1,2,1],"translation":[0,6,0],
                           "rotation":[0,2**-.5,0,2**-.5]},
                          {"name":"east","mesh":0,"matrix":[1,0,0,0,0,1,0,0,0,0,1,0,14,3,-5,1]},
                          {"name":"LL59_REFERENCE","mesh":0}]
        out=self.parse(glb_edit(raw,rewrite),"glb")
        self.assertEqual((out["siteId"],out["stamp"]),("parcel_manual","ACDC"))
        self.assertEqual([o["name"] for o in out["objects"]],["west","east"])
        west,east=[o["bands"][0] for o in out["objects"]]
        self.assertEqual((west["baseCm"],west["topCm"]),(100,1300))
        self.assertEqual((east["baseCm"],east["topCm"]),(100,700))
        self.assertEqual(band_polygon(west).bounds,(-200,100,600,500))
        self.assertEqual(band_polygon(east).bounds,(1400,400,1800,1200))
        other=self.parse(raw,"glb",axis="z")["objects"][0]["bands"][0]
        self.assertEqual(other["topCm"],400)

    def test_glb_multi_material_mesh_and_courtyard(self):
        polygon=Polygon([(-7,-5),(7,-5),(7,5),(-7,5)],[[(-3,-2),(-3,2),(3,2),(3,-2)]])
        mesh=trimesh.creation.extrude_polygon(polygon,8,engine="earcut")
        mesh.apply_transform(trimesh.transformations.rotation_matrix(-math.pi/2,[1,0,0]))
        raw=mesh.export(file_type="glb")
        def separate(doc):
            # 拆成两个共享 POSITION 流的子材质面组，每一半都不能独立闭合。
            prim=doc["meshes"][0]["primitives"][0]
            a=doc["accessors"][prim["indices"]]
            size={5121:1,5123:2,5125:4}[a["componentType"]]
            n=a["count"]//6*3
            doc["accessors"].append(dict(a,count=a["count"]-n,byteOffset=a.get("byteOffset",0)+n*size))
            a["count"]=n
            doc["meshes"][0]["primitives"].append(dict(prim,indices=len(doc["accessors"])-1))
        out=self.parse(glb_edit(raw,separate),"glb")
        band=out["objects"][0]["bands"][0]
        self.assertEqual(len(band["ringsCm"]),2)
        self.assertEqual(band_polygon(band).area,polygon.area*10000)
        self.assertAlmostEqual(band["topCm"],800)

    def test_stl_binary_ascii_and_steps(self):
        # 把立面台阶轮廓横向挤出，回传必须识别两个实际水平分段。
        section=Polygon([(0,0),(8000,0),(8000,3000),(5000,3000),(5000,6500),(0,6500)])
        mesh=trimesh.creation.extrude_polygon(section,6000,engine="earcut")
        mesh.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[1,0,0]))
        raw=mesh.export(file_type="stl")
        data=self.parse(b"solid named".ljust(80,b" ")+raw[80:],"stl")
        self.assertEqual(data["unit"],"mm")
        bands=data["objects"][0]["bands"]
        self.assertEqual([(b["baseCm"],b["topCm"]) for b in bands],[(0,300),(300,650)])
        self.assertEqual([band_polygon(b).area for b in bands],[480000,300000])
        text=mesh.export(file_type="stl_ascii")
        objects=[]
        for name in ("LL59_REFERENCE","A","B"):
            lines=text.splitlines()
            lines[0]="solid "+name
            objects.append("\n".join(lines))
        ascii_data=self.parse(("\n".join(objects)+"\n").encode(),"stl")
        self.assertEqual([v["name"] for v in ascii_data["objects"]],["A","B"])
        for v in ascii_data["objects"]:
            self.assertEqual([band_polygon(b).area for b in v["bands"]],[480000,300000])

    def test_never_fetch_external_resources(self):
        raw=trimesh.creation.box(extents=(6,5,4)).export(file_type="glb")
        def hostile(doc):
            doc["buffers"][0]["uri"]="https://invalid.example/mesh.bin"
        def image(doc):
            doc["images"]=[{"uri":"unavailable.png"}]
        obj=b"mtllib material.mtl\ncall test.obj\ncsh ignored\n"+prism("main")
        with patch("builtins.open",side_effect=AssertionError("不应读取文件")), \
             patch("urllib.request.urlopen",side_effect=AssertionError("不应访问外部链接")):
            self.assertTrue(mass_mesh.read_masses(obj,"obj")["warnings"])
            self.assertTrue(mass_mesh.read_masses(glb_edit(raw,image),"glb")["warnings"])
            with self.assertRaisesRegex(ValueError,"内嵌"):
                mass_mesh.read_masses(glb_edit(raw,hostile),"glb")

    def test_malformed_files_and_limits(self):
        raw=trimesh.creation.box().export(file_type="glb")
        def cycle(doc):
            doc["nodes"][0]["children"]=[0]
        def overflow(doc):
            a=doc["meshes"][0]["primitives"][0]["attributes"]["POSITION"]
            doc["accessors"][a]["count"]=10**9
        def missing(doc):
            doc["bufferViews"][0]["byteOffset"]=len(raw)+40
        bad=[(b"", "obj"),(b"p", "3ds"),(raw[:-2],"glb"),(glb_edit(raw,cycle),"glb"),
             (glb_edit(raw,overflow),"glb"),(glb_edit(raw,missing),"glb"),
             (b"solid bad\nvertex 0 0 0\n","stl"),(bytes(84)+b"one","stl"),
             (b"v 0 0 0\nf -99 -98 -97","obj"),(b"v nan 0 0\n","obj"),
             (b"v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3","obj"),
             (prism("ll59_test"),"obj"),(prism("open").rsplit(b"f ",1)[0],"obj")]
        for i,(data,fmt) in enumerate(bad):
            with self.subTest(i=i),self.assertRaisesRegex(ValueError,"[\u4e00-\u9fff]"):
                mass_mesh.read_masses(data,fmt)
        for item in (dict(unit="feet"),dict(axis="x")):
            with self.assertRaises(ValueError):
                mass_mesh.read_masses(prism("x"),"obj",**item)
        with patch.object(mass_mesh,"MAX_OBJECTS",1),self.assertRaises(ValueError):
            mass_mesh.read_masses(prism("left")+prism("right"),"obj")
        with patch.object(mass_mesh,"MAX_TOTAL_TRIANGLES",30),self.assertRaises(ValueError):
            mass_mesh.read_masses(prism("left")+prism("right"),"obj")
        with patch.object(mass_mesh,"MAX_BYTES",100),self.assertRaises(ValueError):
            mass_mesh.read_masses(prism("left"),"obj")


if __name__=="__main__":
    unittest.main(verbosity=2)
