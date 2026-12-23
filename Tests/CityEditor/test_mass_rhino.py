"""使用 UE 自带 Python -I -B 运行。样例仅写入 Saved/CityV3/RhinoRaw。"""
import json
import math
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "Saved/CityV3/RhinoRaw"
sys.path[:0] = [str(ROOT / "Scripts/LevelControl"),
                str(ROOT / "Saved/Tools/Massing" / f"py{sys.version_info.major}{sys.version_info.minor}")]

import mass_rhino as M
import rhino3dm as r
import shapely as sh
from shapely.geometry import Polygon

P = r.Point3d
V = r.Vector3d
SITE = dict(
    id="main/left/lot/0/1", label="弧形街角 02", stamp="sha256:7f65e2",
    originCm=[-1234,3456,225], yawDegrees=34.2,
    boundaryCm=[[0,0],[4000,0],[4300,2400],[3000,2000],[2900,3100],[100,3000],
                [61.73,2992.39],[29.29,2970.71],[7.61,2938.27],[0,2900]],
    frontageCm=[[0,0],[4000,0]], setbackCm=100,
    setbacksCm=[[[100,100],[3900,100],[3750,1800],[100,1800]]],
    reference=[dict(name="参考楼",ringCm=[[50,-250],[500,-250],[500,-50],[50,-50]],
                    baseCm=-10,topCm=500)]
)


def attributes(name, layer=0):
    attr = r.ObjectAttributes()
    attr.Name, attr.LayerIndex = name, layer
    return attr


def box():
    result = r.Brep.CreateFromBox(r.BoundingBox(P(0,0,0),P(4,3,6)))
    result.Rotate(math.pi/6, V(0,0,1), P(0,0,0))
    result.Translate(V(5,2,0))
    return result


def stepped(opened=False):
    mesh = r.Mesh()
    section = [(0,0), (8,0), (8,3), (4,3), (4,7), (0,7)]
    for y in (0, 4):
        for x,z in section:
            mesh.Vertices.Add(x,y,z)
    for a,b,c in ((0,1,3), (1,2,3), (0,3,5), (3,4,5)):
        mesh.Faces.AddFace(a,b,c)
        mesh.Faces.AddFace(6+c,6+b,6+a)
    for i in range(5 if opened else 6):
        j = (i+1)%6
        mesh.Faces.AddFace(i,6+i,6+j,j)
    mesh.Normals.ComputeNormals()
    return mesh


def write(doc, version=8):
    opts = r.File3dmWriteOptions()
    opts.Version = version
    return doc.ToByteArray(opts)


def poly(band):
    rings = band["ringsCm"]
    return Polygon(rings[0],rings[1:])


def sample(doc):
    doc.Objects.AddBrep(box(), attributes("Rotated"))
    block = r.Extrusion.Create(r.PolylineCurve([P(x,y,0) for x,y in
                               [(12,2),(22,2),(18,8),(12,7),(12,2)]]),7.5,True)
    doc.Objects.AddExtrusion(block, attributes("Diagonal"))
    curve = r.Extrusion.Create(r.Circle(P(29,8,0),4).ToNurbsCurve(),6,True)
    doc.Objects.AddExtrusion(curve, attributes("Round"))
    pipe = r.Extrusion.CreatePipeExtrusion(r.Cylinder(r.Circle(P(8,18,0),5),8),2,True,True)
    doc.Objects.AddBrep(pipe.ToBrep(True), attributes("Court"))
    mesh = stepped()
    mesh.Translate(V(15,14,0))
    doc.Objects.AddMesh(mesh, attributes("Steps"))
    doc.InstanceDefinitions.Add("Section", "", P(0,0,0), [box()], [attributes("Block")])
    definition = list(doc.InstanceDefinitions)[0]
    ref = r.InstanceReferenceGeometry(definition.Id, r.Transform.Translation(22,12,2))
    doc.Objects.AddInstanceObject(ref, attributes("Wing"))
    return write(doc)


class TestRhino(unittest.TestCase):
    def setUp(self):
        self.payload = M.export_site(SITE)
        self.doc = r.File3dm.FromByteArray(self.payload)

    def test_site_locked_layers_and_exact_boundary(self):
        m = self.doc
        self.assertEqual(m.ArchiveVersion,70)
        self.assertEqual(m.Settings.CurrentLayerId, m.Layers[0].Id)
        self.assertEqual(m.Layers[0].Name,"MASS")
        self.assertFalse(m.Layers[0].IsLocked)
        self.assertTrue(all(l.IsLocked and l.Name.startswith("LL59_") for l in list(m.Layers)[1:]))
        refs = {o.Attributes.Name: o.Geometry for o in m.Objects}
        for key in ("Parcel","Setback 1","Street arrow","Origin X","参考楼 roof"):
            self.assertIn(key,refs)
        line = refs["Parcel"].TryGetPolyline()[1]
        self.assertEqual([[round(pt.X*100,3),round(pt.Y*100,3)] for pt in list(line)[:-1]], SITE["boundaryCm"])
        mesh = refs["Platform Z=0 m"]
        pts = [(v.X*100,v.Y*100) for v in mesh.Vertices]
        self.assertTrue(all(v.Z == 0 for v in mesh.Vertices))
        tris = [Polygon([pts[f.A],pts[f.B],pts[f.C]]) for f in mesh.Faces]
        self.assertLess(sh.union_all(tris).hausdorff_distance(Polygon(SITE["boundaryCm"])),.001)
        self.assertAlmostEqual(sum(g.area for g in tris),Polygon(SITE["boundaryCm"]).area,delta=.5)
        report = M.read_masses(self.payload)
        self.assertEqual(report["objects"],[])
        self.assertTrue(report["warnings"])
        self.assertEqual(report["siteId"],SITE["id"])
        self.assertEqual(report["stamp"],SITE["stamp"])
        self.assertEqual(report["unit"],"Meters")

    def test_real_file_multiple_geometries(self):
        data = sample(self.doc)
        self.assertEqual(r.File3dm.FromByteArray(data).ArchiveVersion,80)
        report = M.read_masses(data)
        self.assertEqual(report["siteId"],SITE["id"])
        self.assertEqual(report["stamp"],SITE["stamp"])
        bands = {x["name"]:x["bands"] for x in report["objects"]}
        self.assertEqual(len(report["objects"]),6)
        expected = Polygon([(500+100*(x*math.cos(math.pi/6)-y*.5),200+100*(x*.5+y*math.cos(math.pi/6)))
                            for x,y in [(0,0),(4,0),(4,3),(0,3)]])
        self.assertLess(poly(bands["Rotated"][0]).hausdorff_distance(expected),.001)
        self.assertTrue(poly(bands["Diagonal"][0]).equals(Polygon([(1200,200),(2200,200),(1800,800),(1200,700)])))
        self.assertEqual(bands["Diagonal"][0]["topCm"],750)
        self.assertEqual(len(bands["Round"][0]["ringsCm"][0]),64)
        self.assertAlmostEqual(poly(bands["Round"][0]).area / (math.pi*400**2),1.,delta=.002)
        self.assertEqual(len(bands["Court"][0]["ringsCm"]),2)
        self.assertAlmostEqual(poly(bands["Court"][0]).area / (math.pi*(500**2-200**2)),1.,delta=.002)
        self.assertEqual([(s["baseCm"],s["topCm"],poly(s).area) for s in bands["Steps"]],
                         [(0,300,320000),(300,700,160000)])
        wing = bands["Wing/Block"][0]
        self.assertEqual((wing["baseCm"],wing["topCm"]),(200,800))
        self.assertLess(poly(wing).hausdorff_distance(sh.affinity.translate(expected,2200,1200)),.001)
        OUTPUT.mkdir(parents=True,exist_ok=True)
        (OUTPUT/"Site.3dm").write_bytes(self.payload)
        (OUTPUT/"Mass.3dm").write_bytes(data)
        (OUTPUT/"Mass.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")

    def test_units_and_custom_layer(self):
        for unit,scale in [(r.UnitSystem.Millimeters,.1),(r.UnitSystem.Feet,30.48),(r.UnitSystem.Centimeters,1)]:
            with self.subTest(unit=unit):
                doc = r.File3dm()
                doc.Settings.ModelUnitSystem = unit
                layer = r.Layer()
                layer.Name = "Other"
                doc.Layers.Add(layer)
                doc.Objects.AddBrep(box(), attributes("Tower"))
                result = M.read_masses(write(doc,7))
                self.assertIsNone(result["siteId"])
                self.assertIsNone(result["stamp"])
                self.assertEqual(result["unit"],unit.name)
                self.assertAlmostEqual(result["objects"][0]["bands"][0]["topCm"],6*scale,places=4)

    def test_accidental_reference_layer(self):
        attr = attributes("Tower",1)
        attr.SetUserString("LL59.reference","1")
        self.doc.Objects.AddBrep(box(), attr)
        self.doc.Objects.AddLine(P(0,0,0),P(4,5,6),attributes("Construction"))
        result = M.read_masses(write(self.doc))
        self.assertEqual([o["name"] for o in result["objects"]],["Tower"])
        self.assertTrue(any("参考图层" in w for w in result["warnings"]))

    def test_partial_arc_profile(self):
        loop = r.PolyCurve()
        loop.Append(r.Line(P(0,0,0),P(8,0,0)))
        loop.Append(r.Arc(P(8,0,0),P(10,2,0),P(8,4,0)))
        loop.Append(r.Line(P(8,4,0),P(0,4,0)))
        loop.Append(r.Line(P(0,4,0),P(0,0,0)))
        self.doc.Objects.AddExtrusion(r.Extrusion.Create(loop,4,True),attributes("Arc"))
        band = M.read_masses(write(self.doc))["objects"][0]["bands"][0]
        self.assertEqual(len(band["ringsCm"][0]),35)
        self.assertAlmostEqual(poly(band).area/(320000+math.pi*200**2/2),1.,delta=.001)

    def test_brep_multiple_levels(self):
        section = [(0,0),(8,0),(8,3),(4,3),(4,7),(0,7),(0,0)]
        side = r.PolylineCurve([P(x,z,0) for x,z in section])
        stepped_brep = r.Extrusion.Create(side,4,True).ToBrep(True)
        stepped_brep.Rotate(math.pi/2,V(1,0,0),P(0,0,0))
        self.doc.Objects.AddBrep(stepped_brep,attributes("Loft"))
        bands = M.read_masses(write(self.doc))["objects"][0]["bands"]
        self.assertEqual([(s["baseCm"],s["topCm"],poly(s).area) for s in bands],
                         [(0,300,320000),(300,700,160000)])

    def test_nested_block_rotation_and_translation(self):
        doc = self.doc
        doc.InstanceDefinitions.Add("Sub", "", P(0,0,0), [stepped()], [attributes("Mesh")])
        child = r.InstanceReferenceGeometry(list(doc.InstanceDefinitions)[0].Id, r.Transform.Translation(4,5,6))
        doc.InstanceDefinitions.Add("Top", "", P(0,0,0), [child], [attributes("Part")])
        turn = r.Transform.Rotation(math.pi/2,P(0,0,0))
        parent = r.InstanceReferenceGeometry(list(doc.InstanceDefinitions)[1].Id, turn)
        doc.Objects.AddInstanceObject(parent,attributes("Group"))
        objects = M.read_masses(write(doc))["objects"]
        self.assertEqual([o["name"] for o in objects],["Group/Part/Mesh"])
        first, last = objects[0]["bands"]
        self.assertEqual((first["baseCm"],last["topCm"]),(600,1300))
        self.assertEqual(poly(first).bounds,(-900,400,-500,1200))
        self.assertEqual(poly(last).bounds,(-900,400,-500,800))

    def test_open_mesh(self):
        self.doc.Objects.AddMesh(stepped(True),attributes("Open"))
        with self.assertRaisesRegex(ValueError,"Open.*闭合"):
            M.read_masses(write(self.doc))

    def test_slanted_body(self):
        g = box()
        g.Rotate(.15,V(1,0,0),P(0,0,0))
        self.doc.Objects.AddBrep(g,attributes("Slope"))
        with self.assertRaisesRegex(ValueError,"Slope.*倾斜"):
            M.read_masses(write(self.doc))

    def test_bad_file(self):
        for contents in (b"",b"bad header"*200):
            with self.assertRaises(ValueError):
                M.read_masses(contents)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    unittest.main(verbosity=2)
