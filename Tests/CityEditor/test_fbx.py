"""py -3 -B Tests/CityEditor/test_fbx.py。离线核对 FBX、目录、母件摘要和逐面验收规则。"""
import json
import math
from pathlib import Path
import re
import struct
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/"ArtSource/CityEditor"))
import check_facade_ue as qa

KIT = ROOT/"library/kits/metro_facade"
DB = json.loads(qa.MANIFEST.read_text("utf-8"))
PARTS = {part["id"]:part for part in json.loads((KIT/"catalog.json").read_text("utf-8"))["parts"]}
ASSETS = qa.manifest()


def collision_faces(row):
    """独立重剖分所有凸包，测试 Chaos 重新选择四边形对角线的情形。"""
    for points in qa.reference(row)["hulls"]:
        count = len(points)//2
        for z in [0,count]:
            for k in range(1,count-1):
                yield [points[i+z] for i in (0,k,k+1)]
        for k in range(count):
            j = (k+1)%count
            yield [points[i] for i in (k,j,j+count)]
            yield [points[i] for i in (k,j+count,k+count)]


class MetroFacade(unittest.TestCase):
    def test_library_and_files(self):
        self.assertEqual(set(PARTS),set(ASSETS))
        self.assertEqual(qa.sha(KIT/"metro_facade.blend"), DB["sourceHash"])
        self.assertEqual(qa.sha(KIT/"catalog.json"), DB["catalogHash"])
        self.assertEqual(len({row["assetPath"] for row in ASSETS.values()}),14)
        self.assertEqual(len({row["geometryHash"] for row in ASSETS.values()}),14)
        self.assertEqual({f.stem for f in qa.SOURCE.glob("*.fbx")}, {a["name"] for a in ASSETS.values()})
        self.assertEqual(sum(row["triangles"] for row in ASSETS.values()),2864)
        self.assertEqual(sum(row["sourceTriangles"] for row in ASSETS.values()),3004)
        self.assertEqual(sum(row["removedContactTriangles"] for row in ASSETS.values()),140)
        self.assertEqual(DB["glassContactPolicy"]["pairs"],35)
        self.assertEqual(sum(row["convexCount"] for row in ASSETS.values()),228)
        for key,row in ASSETS.items():
            with self.subTest(key=key):
                catalog=PARTS[key]
                self.assertEqual(row["ports"],catalog["ports"])
                self.assertEqual(row["pivotCm"],[0,0,0])
                self.assertEqual(catalog["ports"][0]["xyz"], row["pivotCm"])
                self.assertEqual([m[0] for m in catalog["modules"] if m[11]], row["collisionKeys"])
                self.assertEqual(len(row["collisionKeys"]),row["convexCount"])
                self.assertEqual(sum(12 if m[2]=="box" else 8 for m in catalog["modules"]),row["sourceTriangles"])
                count={"round_r200":33,"chamfer_200":2}.get(key,0)
                ids=[i for p in row["glassContactPairs"] for i in p["sourcePolygonIds"]]
                self.assertEqual(len(set(ids)),2*count)
                self.assertEqual(row["sourceFaces"]-row["retainedFaces"],2*count)
                self.assertEqual(row["sourceTriangles"]-row["triangles"],4*count)
                glass=sum(12 if m[2]=="box" else 8 for m in catalog["modules"] if m[1]=="glass")
                self.assertEqual(row["roundtrip"]["trianglesBySlot"].get("LL_Glazing",0),glass-4*count)
                raw=(qa.SOURCE/(row["name"]+".fbx")).read_bytes()
                self.assertTrue(raw.startswith(b"Kaydara FBX Binary"))
                self.assertIn(b"LayerElementColor",raw)
                self.assertIn(b"Channel",raw)
                self.assertIn(b"UVMap",raw)
                self.assertFalse(re.search(rb"\.(png|tga|jpeg|jpg|exr|bmp)\b",raw,re.I))
                self.assertEqual([label for label in qa.PATHS if label.encode() in raw], row["slots"])
                ucx = set(re.findall(rb"UCX_SM_CE_[a-z0-9_]+_\d{3}",raw))
                self.assertEqual(ucx,{f"UCX_{row['name']}_{i:03}".encode() for i in range(row["convexCount"])})
                self.assertLess(row["roundtrip"]["maxErrorCm"],.001)
                self.assertLess(row["roundtrip"]["maxUVError"],1.e-6)
                self.assertLess(row["roundtrip"]["maxUVRatio"],1.001)
                # 只有窄弧片存在 1/1024 内的相邻坐标，回读后额外 UV 岛必须将它们隔开。
                risks=qa.weld_risks(qa.reference(row)["faces"])
                self.assertEqual(risks,row["uv0WeldRisks"])
                self.assertEqual(risks>0,key=="round_r200")
                self.assertEqual(row["uvChannels"],2)
                self.assertEqual(row["roundtrip"]["weldRisks"],0)
                self.assertIn(b"UVMap1",raw)
                self.assertEqual(row["marso"]["sourceHash"],qa.sha(qa.HERE/"MarsoUV"/(key+".json")))
                marso = row["roundtrip"]["marso"]
                self.assertEqual(marso["trianglesBySlot"],row["roundtrip"]["trianglesBySlot"])
                self.assertLess(marso["maxUVRatio"],1.001)
                self.assertLess(marso["maxUVError"],1.e-6)

    def test_render_reference_and_hulls(self):
        def f32(x):
            return struct.unpack("<f", struct.pack("<f",x))[0]
        for key,row in ASSETS.items():
            with self.subTest(key=key):
                # 模拟渲染缓冲的浮点换算、打包法线、三角形重排和循环顶点移位。
                faces = qa.reference(row)["faces"]
                for face in faces:
                    for index in (2,3,4):
                        vertices = face[index]
                        face[index] = vertices[1:]+vertices[:1]
                        for v in vertices:
                            v[:] = [f32(a) if index != 4 else round(a*127)/127 for a in v]
                surface=qa.compare_surface(row,faces[::-1])
                self.assertEqual(surface["trianglesBySlot"],row["roundtrip"]["trianglesBySlot"])
                self.assertEqual(surface["channel"],row["roundtrip"]["channel"])
                hulls=qa.compare_hulls(row,list(collision_faces(row)))
                self.assertEqual(hulls["doorClear"],True if key in ("shop_400","door_200") else None)
                points=[p for face in faces for p in face[2]]
                lo,hi=qa.bounds(points)
                self.assertLess(math.dist([(a+b)/2 for a,b in zip(lo,hi)],row["sourceOriginCm"]),.001)
                self.assertLess(math.dist(qa.minus(hi,lo),row["sourceSizeCm"]),.001)

    def test_reject_bad_surface_and_collision(self):
        row=ASSETS["shop_400"]
        for field in ("flip","normal","uv","color","slot","missing"):
            with self.subTest(field=field):
                faces=qa.reference(row)["faces"]
                first=faces[0]
                if field=="flip":
                    for vertices in first[2:]:
                        vertices.reverse()
                elif field=="normal":
                    first[4][0]=[-v for v in first[4][0]]
                elif field=="uv":
                    first[3][0][0]+=.1
                elif field=="color":
                    first[1]=1-first[1]
                elif field=="slot":
                    first[0]=1
                else:
                    faces.pop()
                with self.assertRaises(ValueError):
                    qa.compare_surface(row,faces)
        collision=list(collision_faces(row))
        collision.append([[110,-10,0],[290,-10,0],[290,-10,250]])
        with self.assertRaises(ValueError):
            qa.compare_hulls(row,collision)
        with self.assertRaises(ValueError):
            qa.compare_hulls(row,[])


if __name__=="__main__":
    unittest.main(verbosity=2)
