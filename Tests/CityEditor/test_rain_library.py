"""UE Python -I -B Tests/CityEditor/test_rain_library.py，只读快照与库。"""
import collections
import hashlib
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"Scripts/LevelControl"))
import rain_library as lib
import live_layout as ll


class TestRainLibrary(unittest.TestCase):
    def setUp(self):
        self.index=lib.index()
        self.cs=self.index["components"]

    def test_source(self):
        path=ROOT/"Saved/CityV4/Before_scene.json"
        self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(),self.index["sourceSha256"])
        self.assertEqual(lib.place("scene/rain"),json.loads(path.read_bytes())["components"])
        self.assertEqual({c["id"]:c for c in self.cs},{c["id"]:c for c in json.loads(
            (ROOT/"Examples/RainCrossing.json").read_bytes())["components"]})
        self.assertEqual(len(self.cs),592)
        self.assertEqual(len({c["assetPath"] for c in self.cs}),339)
        self.assertEqual(len(lib.catalog()["entries"]),961)
        self.assertTrue(lib.catalog("斜向人行横道")["count"])
        self.assertTrue(lib.catalog("KAIRO")["count"])
        sources=json.loads((lib.LIBRARY/"sources.json").read_bytes())
        self.assertEqual(set(sources),{c["id"] for c in self.cs})
        self.assertEqual(sum(map(len,sources.values())),23172)

    def test_geometry_and_materials(self):
        report=json.loads((lib.LIBRARY/"validation.json").read_bytes())
        self.assertEqual(report["fbx"],198)
        self.assertLess(report["maxErrorCm"],.01)
        for path,asset in self.index["assets"].items():
            for mat in asset["materials"]:
                p=ROOT/"Content"/(mat.split(".")[0].removeprefix("/Game/")+".uasset")
                self.assertTrue(p.is_file(),str(p))
            if not asset["original"]:
                src=ROOT/"ArtSource/CityEditor/RainLibrary/FBX"/(path.split(".")[-1]+".fbx")
                self.assertEqual(hashlib.sha256(src.read_bytes()).hexdigest(),asset["sha256"])
        for row in self.cs+[r["component"] for r in self.index["signs"]+lib.markings()]:
            self.assertEqual(len(ll.expand(row)),1,row["id"])
            self.assertEqual(row["collision"],lib.asset(row["assetPath"])["collision"],row["id"])
        self.assertEqual(lib.place(self.cs[0]["id"],[12,20,5],"other")[0]["positionCm"],[12,20,5])

    def test_traffic(self):
        marks=lib.markings()
        self.assertEqual(len(marks),118)
        counts=collections.Counter(r["category"] for r in marks)
        self.assertEqual(counts["arrow"],24)
        self.assertEqual(counts["stop"],4)
        self.assertEqual(counts["dash"],12)
        self.assertEqual(sorted((r["count"],r["strideCm"]) for r in marks if r["category"].startswith("zebra")),
                         [(20,96),(28,94),(31,104)])
        self.assertEqual(set(q for m in marks for q in m["sourceIds"]),set(k for host,values in
            json.loads((lib.LIBRARY/"sources.json").read_bytes()).items() for k,_ in values if k.startswith(
                ("street/cross/","street/line/","street/paint/"))))

    def test_signs(self):
        signs=lib.signs(None,self.cs)
        self.assertEqual(len(signs),182)
        self.assertEqual(len(set(x["hostId"] for x in signs)),42)
        self.assertEqual(len(set(x["buildingId"] for x in signs)),28)
        self.assertEqual(len([s for s in signs if s["curved"]]),3)
        choice=next(s for s in signs if s["art"]=="watchA")
        group=choice["buildingId"]
        original={c["id"]:c for c in self.cs}
        data=dict(original)
        def apply(p):
            for key in p["remove"]:
                del data[key]
            for row in p["put"]:
                data[row["id"]]=row
        apply(lib.split(self.cs,group,{choice["id"]:dict(heightCm=845,offsetCm=[0,0,35])}))
        self.assertEqual(data[choice["id"]]["sizeCm"][2],845)
        import site_terrain as st
        host=data[choice["hostId"]]
        panel=data[choice["id"]]
        self.assertEqual(st.group_key(panel,'city'),st.group_key(host,'city'))
        terrain=dict(version=1,source='design',id='slope',cols=127,rows=127,originCm=[-25200,-25200],
                     stepCm=400,heightsCm=[i+j*.25 for i in range(127) for j in range(127)],grade=True,scope='city')
        before=st.normalize(terrain)
        after=st.normalize(terrain)
        a,_=st.place(before,self.cs,{})
        b,_=st.place(after,list(data.values()),{})
        self.assertEqual(a[host["id"]]['terrainShiftCm'],b[host["id"]]['terrainShiftCm'])
        self.assertEqual(b[host["id"]]['terrainShiftCm'],b[panel["id"]]['terrainShiftCm'])
        self.assertEqual(before["gradedCm"],after["gradedCm"])
        self.assertEqual(lib.sync(list(data.values())),dict(put=[],remove=[]))
        apply(lib.split(list(data.values()),group,None))
        self.assertEqual(data,original)


if __name__=="__main__":
    sys.stdout.reconfigure(encoding="utf8")
    sys.stderr.reconfigure(encoding="utf8")
    unittest.main(verbosity=2)
