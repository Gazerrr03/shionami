"""离线核对 UE 端槽位协议。实际模型由 phase1_ue.ps1 -Studio -Art 离屏核验。"""
from copy import deepcopy
import unittest

from phase1_ue_fixture import module_packet
from phase1_ue_bridge import frontages
import phase1_ue_modules as ue_modules
from CityPlanning import facade_modules


class ModuleBridge(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = module_packet()["frontageBuildings"]
        cls.choice = next(r for r in cls.source if r["detail"].get("modules",{}).get("overrides"))

    def test_all_stable_keys_and_measured_geometry(self):
        source = deepcopy(self.source)
        # 非正交于世界轴，且首层门落在相邻开间的交界处。
        def rotate(p):
            x,y = p[:2]
            return [x*.8-y*.6,y*.8+x*.6,*p[2:]]
        for building in source:
            building["footprintCm"] = [rotate(p) for p in building["footprintCm"]]
            for key in ("doorCm","streetCm"):
                building[key] = rotate(building[key])
            building["detail"]["serviceDoorCm"] = rotate(building["detail"]["serviceDoorCm"])
        prepared = frontages(source)
        manifest = facade_modules.manifest(source)
        slots = {r["id"]:r["slots"] for r in manifest["buildings"]}
        keys,frames=[],[]
        for i,row in enumerate(prepared):
            for slot,element in enumerate(slots.get(row["id"],())):
                x,y,z = element["centerCm"]
                kind = ue_modules.KINDS.index(element["kind"])
                keys.append((ue_modules.MODULE_BASE + slot*256+kind*32+5)*256+i)
                frames.append(((x,y,z+133.),[element["sizeCm"][0],20.,64.],element["yawDegrees"]))
        kept,_,actual=ue_modules.split(prepared,keys,frames)
        self.assertFalse(kept)
        verified = [dict(id=r["id"],instances=5000,**ue_modules.readback(r,actual[i]))
                    for i,r in enumerate(prepared) if "modules" in r]
        summary = ue_modules.summary(verified)
        self.assertEqual(manifest["moduleCount"],summary["moduleCount"])
        facade_modules.verify_receipt(dict(detailReadback=verified,**summary),source,self.assertTrue)
        with self.assertRaises(ValueError):
            ue_modules.split(prepared,keys+[keys[0]],frames+[frames[0]])
        current = actual[0]
        current[0]=(*current[0][:2],((0,0,0),[1,20,64],90))
        with self.assertRaises(ValueError):
            ue_modules.readback(prepared[0],current)

    def test_invalid_edits_and_footprint(self):
        for values in ({"front/f1/b3":"window"},{"rear/f1/b3":"solid"},{"right/f1/b1":"balcony"},
                       {"left/f12/b1":"shop"},{"left/f2/b1":"/Game/Custom"}, {"rear/f2/b1":"door"}):
            row=deepcopy(self.choice)
            row["detail"]["modules"]["overrides"]=values
            with self.subTest(case=values), self.assertRaises(ValueError):
                frontages([row])
        for cols in ([4,1,4,1],[4,True,4,True],[4,4,4,4,4]):
            row=deepcopy(self.choice)
            row["detail"]["modules"]["columns"]=cols
            with self.subTest(case=cols), self.assertRaises(ValueError):
                frontages([row])


if __name__=="__main__":
    unittest.main()
