"""py -3 -B Tests/CityEditor/test_city_mcp.py。隔离样例与回环 HTTP，不启动 UE。"""
from http.server import ThreadingHTTPServer
import json
import math
import os
from pathlib import Path
import secrets
import shutil
import sys
import tempfile
import threading
import unittest
from unittest import mock

PROJECT = Path(__file__).resolve().parents[2]
ARCHIVE = "rain/across/archive"
SKIN = "rain/architecture/across/archive/skin"


class BuildingMcp(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # 测试只在 Saved/Temp 内使用隔离副本，保留主工程存档。
        scratch = PROJECT / "Saved" / "Temp"
        scratch.mkdir(parents=True, exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=scratch, prefix="LL59_CityMCP_Test_")
        cls.addClassCleanup(tmp.cleanup)
        cls.root = Path(tmp.name)
        cache = mock.patch.dict(os.environ, {k: str(cls.root) for k in ("TEMP", "TMP", "TMPDIR")})
        cache.start()
        cls.addClassCleanup(cache.stop)
        src = PROJECT / "Scripts/LevelControl"
        dst = cls.root / "Scripts/LevelControl"
        (dst/"Web").mkdir(parents=True)
        (cls.root/"Config").mkdir()
        shutil.copyfile(PROJECT/"Config/LiveLayoutCamera.json", cls.root/"Config/LiveLayoutCamera.json")
        for script in (*src.glob("*.py"), src/"city_mcp.cjs", src/"terrain_groups.json",
                       *(src/"Web"/name for name in ("city_form.js","city_skins.js","city_parts.js","city_roof.js","city_access.js","city_plan.js","city_program.js","city_patterns.js","city_gray.js","city_facade_finish.js","city_footprint.js","city_recipe.js","city_catalog.js"))):
            shutil.copyfile(script, dst/script.relative_to(src))
        sys.path.insert(0, str(dst))
        cls.addClassCleanup(sys.path.remove, str(dst))
        global ll, mcp, web
        import live_layout as ll
        import city_mcp as mcp
        import whitebox_server as web
        if ll.PROJECT != cls.root or mcp.HERE != dst or web.ll.PROJECT != cls.root:
            raise RuntimeError("检测到非隔离脚本，请单独运行此测试文件")
        server = ThreadingHTTPServer(("127.0.0.1", 0), web.Handler)
        cls.server = server
        server.token = secrets.token_urlsafe(32)
        ll.atomic(web.connection(), {"port":server.server_port, "token":server.token})
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        cls.addClassCleanup(server.server_close)
        cls.addClassCleanup(thread.join, 2)
        cls.addClassCleanup(server.shutdown)

    def reset(self, example="RainCrossing"):
        data = (json.loads((PROJECT/"Examples"/(example+".json")).read_text("utf-8-sig"))
                if example else {"components":[]})
        ll.atomic(ll.SCENE, data)
        self.scene = ll.SCENE.read_bytes()
        self.path = ll.ROOT/"draft.json"
        ll.atomic(self.path, web.draft_workspace.new_draft())
        self.server.hub = web.Hub()
        self.workspace = self.server.hub.workspace

    def setUp(self):
        self.reset()

    def tearDown(self):
        self.assertEqual(self.scene, ll.SCENE.read_bytes())
        for name in ("command.json","receipt.json","preview-ticket.json","city-live.json","batch-history.json"):
            self.assertFalse((ll.ROOT/name).exists(), name)

    def query(self, **args):
        return mcp.call("layout_buildings", args)

    def request(self, action, id=ARCHIVE, **kwargs):
        return mcp.call("layout_building", dict(action=action, id=id, **kwargs))

    def tokens(self):
        d = self.workspace.load()
        return dict(write=True,draftId=d["draftId"],revision=d["revision"],opId=secrets.token_hex(12))

    def write(self, action, id=ARCHIVE, **args):
        tokens = self.tokens()
        result = self.request(action, id, **tokens, **args)
        self.assertTrue(result["written"])
        self.assertEqual(result["revision"], tokens["revision"]+1)
        self.assertEqual(result["opId"], tokens["opId"])
        return result

    def test_envelope_trial_apply_and_preserve(self):
        self.reset(None)
        key="bld/custom"
        self.write("create",key,params=dict(priority="P2",floors=6,widthCm=2000,depthCm=2400))
        before=self.workspace.load()
        first=self.request("envelope",key,face=dict(id="right",kind="balcony",fromFloor=3,toFloor=5),
                           roof=dict(mode="garden",count=5),openings=dict(style="transom",heightPct=45))
        self.assertEqual(before,self.workspace.load())
        self.assertFalse(first["written"])
        data=mcp.call("layout_building",first["apply"])
        self.assertTrue(data["written"])
        report=self.query(id=key)["building"]
        self.assertGreater(report["roofReport"]["placed"],0)
        self.assertIn("right",{f["id"] for f in report["faceOptions"]})
        next_edit=self.write("envelope",key,face=dict(id="right",color="#987654"),roof=dict(count=3))
        env=next_edit["building"]["cityEnvelope"]
        self.assertEqual(env["faces"][0]["kind"],"balcony")
        self.assertEqual(env["faces"][0]["color"],"#987654")
        self.assertEqual(env["faces"][0]["fromFloor"],3)
        self.assertEqual(env["roof"]["count"],3)
        self.assertEqual(env["openings"]["heightPct"],45)
        for args in (dict(face=dict(id="bogus")),dict(roof=dict(count=True)),dict(openings=dict(widthPct=1)),
                     dict(face=dict(id="right"),faces=[]),dict(faces=[dict(id="front"),dict(id="front")])):
            with self.assertRaises(ValueError):
                self.request("envelope",key,**args)
        after=self.write("envelope",key,faces=[],roof=dict(mode="none"),openings=dict(style="none"))
        self.assertNotIn("cityEnvelope",after["building"])

    def test_envelope_table_apply_and_inheritance(self):
        self.reset(None)
        key="bld/layers"
        self.write("create",key,params=dict(priority="P2",floors=6,widthCm=2400,depthCm=2400))
        zones=[dict(id="podium",fromFloor=1,toFloor=2,material="metal",color="#223344"),
               dict(id="crown",fromFloor=5,toFloor=6,material="oak",color="#556677")]
        span=dict(id="right",fromFloor=2,toFloor=3)
        first=dict(**span,kind="project",name="西挑台",startPct=8,endPct=38)
        before=self.workspace.load()
        trial=self.request("envelope",key,piece=first,zones=zones)
        self.assertEqual(self.workspace.load(),before)
        self.assertFalse(trial["written"])
        receipt=mcp.call("layout_building",trial["apply"])
        self.assertTrue(receipt["written"])
        self.assertEqual(receipt["revision"],trial["revision"]+1)
        env=receipt["building"]["cityEnvelope"]
        self.assertEqual(env,trial["building"]["cityEnvelope"])
        self.assertEqual(env["zones"],zones)
        uid=env["pieces"][0]["uid"]
        self.assertRegex(uid,r"^[a-z][a-z0-9_]{0,11}$")
        self.assertEqual(trial["apply"]["piece"]["uid"],uid)
        self.assertEqual(receipt["pieceUid"],uid)
        self.assertNotIn("uid",first)
        with self.assertRaisesRegex(ValueError,"版本"):
            mcp.call("layout_building",trial["apply"])
        second=dict(**span,kind="bay",uid="east",startPct=58,endPct=84,depthCm=90)
        pair=self.write("envelope",key,piece=second)["building"]["cityEnvelope"]["pieces"]
        self.assertEqual([p["uid"] for p in pair],[uid,"east"])
        self.assertEqual(pair[0],env["pieces"][0])
        self.assertEqual(pair[1]["window"],"grid")
        # 仅指定颜色时，先取第 2 层裙房的材质。新增立面覆盖后，后一条构件改色取立面的材质。
        self.write("envelope",key,piece=dict(uid=uid,color="#EDDCCB"))
        updated=self.write("envelope",key,face=dict(**span,material="brick"),
                           piece=dict(uid="east",color="#098765",enabled=False))
        parts=updated["building"]["cityEnvelope"]["pieces"]
        self.assertEqual([p["material"] for p in parts],["metal","brick"])
        self.assertEqual([p["enabled"] for p in parts],[True,False])
        self.assertEqual(parts[1]["depthCm"],90)
        self.write("style",key,style=dict(material="concrete"))
        resized=self.write("form",key,params=dict(floors=8))["building"]["cityEnvelope"]
        self.assertEqual(resized["zones"],[zones[0],dict(zones[1],fromFloor=7,toFloor=8)])
        self.assertEqual(resized["pieces"],parts)
        remove=self.request("envelope",key,removePiece=uid)
        self.assertEqual(remove["apply"]["removePiece"],uid)
        remaining=mcp.call("layout_building",remove["apply"])["building"]["cityEnvelope"]
        self.assertEqual(remaining["pieces"],parts[1:])
        self.assertEqual(remaining,self.query(id=key)["building"]["cityEnvelope"])
        cleared=self.write("envelope",key,pieces=[],zones=[],faces=[])
        self.assertNotIn("cityEnvelope",cleared["building"])

    def test_envelope_upgrade_and_replace(self):
        self.reset(None)
        key="bld/legacy"
        self.write("create",key,params=dict(priority="P1",floors=5,widthCm=2400,depthCm=2400))
        span=dict(id="right",fromFloor=3,toFloor=4)
        self.write("envelope",key,face=dict(**span,kind="balcony",startPct=8,endPct=42,material="stone"))
        new=dict(**span,kind="window",uid="p1",startPct=58,endPct=88)
        migrated=self.write("envelope",key,piece=new)["building"]["cityEnvelope"]
        self.assertEqual(migrated["faces"][0]["material"],"stone")
        self.assertEqual(migrated["faces"][0]["kind"],"plain")
        rows={p["uid"]:p for p in migrated["pieces"]}
        self.assertEqual(len(rows),2)
        self.assertEqual(rows.pop("p1")["kind"],"window")
        self.assertEqual(next(iter(rows.values()))["kind"],"balcony")
        other=dict(**span,kind="walk",uid="hall",startPct=8,endPct=42)
        trial=self.request("envelope",key,pieces=[other,new])
        changed=mcp.call("layout_building",trial["apply"])["building"]["cityEnvelope"]
        self.assertEqual([p["uid"] for p in changed["pieces"]],["hall","p1"])
        same=self.request("envelope",key,pieces=changed["pieces"])
        self.assertEqual(same["building"]["cityEnvelope"],changed)
        switched=self.write("envelope",key,piece=dict(uid="p1",kind="bay"))["building"]["cityEnvelope"]
        self.assertEqual(switched["pieces"][1]["depthCm"],65)
        self.assertEqual(switched["pieces"][0],changed["pieces"][0])

    def test_envelope_disabled_rows_and_floor_guard(self):
        self.reset(None)
        key="bld/shelved"
        self.write("create",key,params=dict(priority="P2",floors=6,widthCm=2400,depthCm=2400))
        original=self.workspace.load()["objects"][key]["cityModules"]
        part=dict(id="right",kind="bay",fromFloor=4,toFloor=6,enabled=False)
        trial=self.request("envelope",key,piece=part)
        uid=trial["pieceUid"]
        mcp.call("layout_building",trial["apply"])
        self.write("envelope",key,piece=dict(part,kind="plain"))
        self.assertEqual(self.workspace.load()["objects"][key]["cityModules"],original)
        before=self.path.read_bytes()
        with self.assertRaisesRegex(ValueError,"楼层"):
            self.write("form",key,params=dict(floors=3))
        self.assertEqual(before,self.path.read_bytes())
        shortened=self.write("form",key,params=dict(floors=5))
        pair=shortened["building"]["cityEnvelope"]["pieces"]
        self.assertEqual([p["toFloor"] for p in pair],[5,5])
        self.assertEqual(pair[0]["uid"],uid)
        self.assertNotEqual(pair[1]["uid"],uid)
        rows=[dict(part,toFloor=5,uid="b"+str(i)) for i in range(128)]
        full=self.write("envelope",key,pieces=rows)
        self.assertEqual(len(full["building"]["cityEnvelope"]["pieces"]),128)
        with self.assertRaisesRegex(ValueError,"128"):
            self.request("envelope",key,piece=dict(part,toFloor=5))
        cleared=self.write("envelope",key,pieces=[])
        self.assertNotIn("cityEnvelope",cleared["building"])

    def test_envelope_invalid_rows_do_not_write(self):
        self.reset(None)
        key="bld/check"
        self.write("create",key,params=dict(priority="P2",floors=6,widthCm=2400,depthCm=2400))
        first=dict(id="right",uid="a",kind="project",fromFloor=2,toFloor=4,startPct=5,endPct=42)
        zone=dict(id="podium",fromFloor=1,toFloor=3,material="metal",color="#223344")
        before=self.path.read_bytes()
        for bad in (dict(piece=first,pieces=[]),dict(piece=first,removePiece="a"),dict(piece={}),
                    dict(piece=dict(uid="a")),dict(piece=dict(uid="a",name="未知行")),dict(removePiece="missing"),
                    dict(piece=dict(first,id="bad")),dict(piece=dict(first,uid="bad-name")),
                    dict(piece=dict(first,name="x"*25)),dict(piece=dict(first,enabled=1)),
                    dict(piece=dict(first,unknown=12)),dict(piece=dict(first,depthCm=301)),
                    dict(piece=dict(first,kind="bay",depthCm=29)),dict(piece=dict(first,kind="walk",depthCm=100)),
                    dict(pieces=[first,dict(first,enabled=False)]),dict(pieces=[first,dict(first,uid="b")]),
                    dict(pieces=[first]*129),dict(zones=[dict(zone,fromFloor=2)]),
                    dict(zones=[dict(zone,id="crown")]),dict(zones=[dict(zone,material="inherit")]),
                    dict(zones=[zone,dict(zone,id="crown",fromFloor=3,toFloor=6)])):
            with self.subTest(keys=list(bad)),self.assertRaises(ValueError):
                self.request("envelope",key,**bad,**self.tokens())
        with self.assertRaises(ValueError):
            self.request("form",key,pieces=[])
        self.assertEqual(before,self.path.read_bytes())

    def test_grade_old_asset_preservation(self):
        original=self.workspace.load()['objects']
        trial=self.request('grade',params={'priority':'P1'})
        self.assertEqual(trial['building']['priority'],'P1')
        self.assertEqual(trial['building']['mode'],'original')
        self.assertEqual(original,self.workspace.load()['objects'])
        edit=self.write('grade',params={'priority':'P1'})
        marked=self.workspace.load()['objects']
        self.assertEqual(set(edit['versions']),set(edit['building']['ids']))
        for k,c in original.items():
            self.assertEqual(marked[k],dict(c,cityPriority='P1') if k in edit['versions'] else c)
        self.assertEqual(self.query(query='P1')['count'],1)
        converted=self.write('form',params={'interior':'shop'})
        self.assertEqual(converted['building']['priority'],'P1')
        self.assertEqual(converted['building']['params']['interior'],'shop')
        self.write('restore')
        self.assertEqual(marked,self.workspace.load()['objects'])

    def test_floor_program_and_joined_facade(self):
        self.reset(None)
        key='bld/plan'
        self.write('create',key,params=dict(priority='P1',interior='lobby',use='office',
                   widthCm=2400,depthCm=1940,floors=3,facadeFinish='street'))
        brief='前台、三间办公室、会议室20平方米、茶水间，走廊净宽1.5米'
        before=self.workspace.load()
        alt=self.request('plan',key,floor=1,brief=brief,planMode='floor',
                         planRules={'wallCm':16,'areaWeight':90,'minWidthCm':160,'requireFacade':True})
        self.assertEqual(alt['apply']['planRules']['wallCm'],16)
        for rules in ({'wallCm':7},{'minWidthCm':601},{'units':2},{'unknown':2}):
            with self.assertRaises(ValueError):
                self.request('plan',key,floor=1,brief=brief,planRules=rules)
        proposal=self.request('plan',key,floor=1,brief=brief,variant=1)
        self.assertEqual(self.workspace.load(),before)
        self.assertTrue(mcp.call('layout_building',proposal['apply'])['written'])
        c=self.workspace.load()['objects'][key]
        layer=c['cityPlan']['levels'][0]
        self.assertEqual(len(layer['rooms']),6)
        self.assertEqual(sum(len(w['doors']) for w in layer['walls']),6)
        self.assertEqual(c['cityPlan'],self.query(id=key)['building']['cityPlan'])
        self.assertEqual(c['cityForm']['facadeFinish'],'street')
        for w in layer['walls']:
            for j,bound in enumerate((1200,970)):
                if w['a'][j]==w['b'][j]:
                    self.assertGreater(bound-abs(w['a'][j]),80)
        for args in [dict(floor=1,brief=brief),dict(floor=2,brief=brief),dict(floor=1,brief=brief,variant=8),
                     dict(floor=1,brief=' '),dict(brief=brief),dict(floor=1,brief=brief,params={})]:
            with self.assertRaises(ValueError):
                self.request('plan',key,**args)
        self.write('form',key,params=dict(facadeFinish='standard'))
        self.assertNotIn('facadeFinish',self.workspace.load()['objects'][key]['cityForm'])
        self.assertEqual(self.workspace.load()['objects'][key]['cityPlan'],c['cityPlan'])
        self.write('plan',key,floor=1,brief='两室一厅一卫',replacePlan=True)
        self.assertEqual(len(self.query(id=key)['building']['cityPlan']['levels'][0]['rooms']),4)

    def test_priority_interior_night_and_signs(self):
        self.reset(None)
        key='bld/quarter'
        def current():
            c=self.workspace.load()['objects'][key]
            return c,json.loads(ll.city_building.validate(c,c['sizeCm'])['modules'])
        self.write('create',key,params=dict(priority='P1',interior='lobby',use='mixed',floors=4),
                   nightPercent=100)
        c,m=current()
        self.assertTrue(any('/priority/lobby/' in r[0] for r in m))
        self.assertFalse(any(r[10]==1 and (r[1]=='room' or r[0].endswith('/inside')) for r in m))
        self.assertTrue(any(r[1]=='room' and r[10]>1 for r in m))
        self.write('grade',key,params=dict(priority='P2'))
        self.assertEqual(current()[0]['cityForm']['signType'],'fascia')
        text='望城商场' if sys.platform=='win32' else 'METRO 24'
        for kind in ('fascia','blade','billboard'):
            self.write('form',key,params=dict(signType=kind,signText=text,signWidthCm=500))
            c,m=current()
            self.assertNotIn('interior',c['cityForm'])
            self.assertTrue(any(r[1]=='room' and r[10]==1 for r in m))
            self.assertEqual(self.query(query=text)['count'],1)
            original={r[0]:r for r in json.loads(c['cityModules'])}
            # 灯箱不动，字形按阅读轴反射，防止网页正向、UE 镜像。
            letters=[r for r in m if '/letter' in r[0]]
            self.assertGreater(len(letters),15)
            for r in letters:
                a=original[r[0]]
                frame=original[r[0].split('/letter')[0]+('/blade' if kind=='blade' else '/case')]
                angle=math.radians(frame[9]+(90 if kind=='blade' else 0))
                def along(v):
                    return (v[3]-frame[3])*math.cos(angle)+(v[4]-frame[4])*math.sin(angle)
                self.assertAlmostEqual(along(a),-along(r),places=3)
                self.assertEqual(a[5:],r[5:])
            self.assertEqual(self.query(id=key)['building']['params']['signText'],text)
        self.write('form',key,params={'floors':5})
        self.assertEqual(current()[0]['cityForm']['signText'],text)
        self.write('grade',key,params={'priority':'P3'})
        c,m=current()
        self.assertNotIn('signType',c['cityForm'])
        self.assertNotIn('signText',c['cityForm'])
        self.assertTrue(any('/priority/closed/leaf' in r[0] and r[11] for r in m))
        self.assertFalse(any('/priority/sign/' in r[0] or '/lobby/' in r[0] for r in m))
        for fields in ({'priority':'P4'},{'priority':'P3','signWidthCm':500},
                       {'priority':'P2','interior':'lobby'},{'priority':'P2','signText':'<script>'}):
            with self.assertRaises(ValueError):self.request('form',key,params=fields)
        with self.assertRaises(ValueError):self.request('grade',key,params={'floors':9})

    def test_query_trial_and_no_side_effects(self):
        config = self.root/"Config/LiveLayoutCamera.json"
        old = config.read_bytes()
        self.addCleanup(config.write_bytes, old)
        config.write_text(json.dumps({**json.loads(old), "replayOnSubmit":True}), "utf-8")
        files = lambda: {f.name:f.read_bytes() for f in ll.ROOT.iterdir() if f.is_file()}
        before = files()
        self.assertEqual(set(mcp.TOOLS), {"layout_buildings", "layout_building"})
        self.assertEqual(self.query()["count"],46)
        self.assertEqual(self.query(query="档案")["buildings"][0]["id"], ARCHIVE)
        self.assertEqual(self.query(id=SKIN), self.query(id=ARCHIVE))
        detail = self.query(id=ARCHIVE)
        self.assertEqual(detail["versions"], {k:0 for k in detail["building"]["ids"]})
        self.assertEqual(detail["building"]["style"]["material"], "original")
        body = dict(floors=8, floorCm=316, groundCm=455, parapetCm=80, window="curtain",
                    corner="round",corners="left",radiusCm=350,bays=9,recess="both",annex="back")
        with mock.patch.dict(os.environ, {"NODE_OPTIONS":"--invalid-environment-option"}):
            result = self.request("form", params=body, name="日照商馆")
        self.assertFalse(result["written"])
        self.assertEqual(result["building"]["sizeCm"][2], 455+7*316+80)
        self.assertEqual(result["building"]["params"]["annex"],"back")
        self.assertGreater(result["building"]["moduleCount"],100)
        self.assertEqual(result["versions"], detail["versions"])
        self.assertEqual(len(result["removeIds"]), 2)
        self.assertEqual(len(self.request("form","rain/hub")["versions"]),33)
        self.assertEqual(len(self.request("form","rain/stairs")["versions"]),45)
        self.assertEqual(self.server.hub.serial,0)
        self.assertEqual(files(),before)

    def test_edit_and_restore_with_tombstones(self):
        before = self.workspace.load()["objects"]
        tint = self.write("style", SKIN, style={"material":"metal"})
        self.assertEqual(tint["building"]["style"]["color"], "#667B8E")
        self.assertEqual(tint["building"]["mode"],"original")
        self.assertEqual(len(tint["versions"]),3)
        for k, c in self.workspace.load()["objects"].items():
            if k in tint["versions"]:
                self.assertEqual(c.pop("cityPaint"), tint["building"]["style"])
            self.assertEqual(c,before[k])
        self.write("style", style={"color":"#9aaBcD"})
        painted = self.workspace.load()["objects"]
        self.assertEqual(painted[SKIN]["cityPaint"]["color"],"#9AABCD")
        change = self.write("form", params={"floors":5,"use":"shop","window":"ribbon","canopy":False})
        self.assertEqual(change["building"]["style"]["material"],"metal")
        anchor = change["building"]["anchorId"]
        proposal = self.workspace.load()["objects"][anchor]
        self.assertEqual(proposal["cityForm"]["floors"],5)
        self.assertTrue(change["building"]["canRestore"])
        self.assertNotIn(SKIN,self.workspace.load()["objects"])
        self.write("style",style={"accent":"#00ff99"})
        changed = self.workspace.load()["objects"][anchor]
        self.assertEqual(changed["cityStyle"]["accent"],"#00FF99")
        self.assertEqual(changed["cityModules"],proposal["cityModules"])
        detail = self.query(id=anchor)
        restore = self.request("restore")
        self.assertEqual(detail["restoreVersions"],restore["versions"])
        self.assertEqual(restore["versions"][SKIN],change["revision"])
        with self.assertRaisesRegex(ValueError,"墓碑"):
            self.write("restore",versions={**restore["versions"], SKIN:0})
        self.write("restore",versions=restore["versions"])
        self.assertEqual(self.workspace.load()["objects"],painted)
        self.write("style",style={"material":"original"})
        self.assertEqual(self.workspace.load()["objects"],before)
        self.assertEqual(self.server.hub.serial,6)
        self.assertIsNone(self.workspace.load()["preview"])

    def test_new_building_sizing_conflicts_and_undo(self):
        self.reset(None)
        name, target = "天际商场 & A区", "city/一号"
        new = self.write("create", target, positionCm=[0,0,13], yawDegrees=30, totalCm=3750,
                         name=name, params={"use":"shop","corner":"chamfer","window":"tall"})
        b = new["building"]
        self.assertEqual(b["name"],name)
        self.assertAlmostEqual(b["sizeCm"][2],3750,delta=.025)
        self.assertFalse(b["canRestore"])
        self.assertEqual(b["positionCm"],[0,0,13])
        self.assertEqual(b["yawDegrees"],30)
        self.assertEqual(self.query(query="天际")["count"],1)
        self.assertEqual(b["style"]["material"],"stone")
        self.assertEqual(self.request("create","city/b",positionCm=[50,50,13])["conflicts"][0]["id"],target)
        with self.assertRaisesRegex(ValueError,"相交"):
            self.write("create","city/b",positionCm=[50,50,13])
        self.write("create","city/b",positionCm=[50,50,13],allowOverlap=True)
        web.call("edit",dict(self.tokens(),action="undo"))
        self.assertEqual(self.query()["count"],1)
        self.assertEqual(self.request("create","city/b")["versions"]["city/b"],3)
        with self.assertRaisesRegex(ValueError,"占用"):
            self.write("create",target)
        with self.assertRaisesRegex(ValueError,"备份"):
            self.write("restore",target)
        with self.assertRaisesRegex(ValueError,"材质"):
            self.write("style",target,style={"material":"original"})

    def test_legacy_whitebox_and_sample(self):
        for src, building, count in (("RainCrossing-Blockout","rain/blockout/hub",18),("corner-shop","sample/shop",1)):
            self.reset(src)
            start = self.workspace.load()["objects"]
            self.assertEqual(self.query()["count"],count)
            with self.assertRaisesRegex(ValueError,"白盒"):
                self.request("style",building,style={"color":"#112233"})
            self.write("form",building,params={"window":"solid","corner":"square"})
            self.write("restore",building)
            self.assertEqual(self.workspace.load()["objects"],start)

    def test_stale_duplicate_incomplete_versions_and_locks(self):
        opts = self.tokens()
        trial = self.request("style",style={"material":"brick"})
        with self.assertRaisesRegex(ValueError,"全部"):
            self.request("style",**opts,style={"material":"brick"},versions={SKIN:0})
        first = self.request("style",**opts,style={"material":"brick"},versions=trial["versions"])
        with self.assertRaisesRegex(ValueError,"版本"):
            self.request("form",**opts)
        with self.assertRaisesRegex(ValueError,"操作 ID"):
            self.request("form",**{**opts,"revision":first["revision"]})
        with self.assertRaisesRegex(ValueError,"草案"):
            self.request("form",**{**self.tokens(),"draftId":"old"})
        dupe = self.request("style", **self.tokens(),style={"material":"brick"})
        self.assertFalse(dupe["written"])
        self.assertEqual(dupe["revision"],first["revision"])
        for key,value in (("locked",True), ("generatedBy","street")):
            data=self.workspace.load()
            data["objects"][SKIN][key]=value
            ll.atomic(self.path,data)
            self.assertTrue(self.query(id=ARCHIVE)["building"]["locked"])
            with self.assertRaisesRegex(ValueError,"锁定|派生"):
                self.write("form")
            data["objects"][SKIN].pop(key)
            ll.atomic(self.path,data)
        self.assertEqual(self.workspace.load()["revision"],first["revision"])

    def test_race_with_unrelated_patch(self):
        real = mcp._solve
        def race(components,args):
            result = real(components,args)
            web.call("edit", dict(self.tokens(),action="patch",versions={"outside":0},put=[
                dict(id="outside",kind="box",sizeCm=[80,80,80],positionCm=[10,30,0])]))
            return result
        with mock.patch.object(mcp,"_solve",side_effect=race), self.assertRaisesRegex(ValueError,"版本已变化"):
            self.write("form")
        d = self.workspace.load()
        self.assertEqual(d["revision"],1)
        self.assertIn(SKIN,d["objects"])
        self.assertIn("outside",d["objects"])
        self.assertEqual(self.server.hub.serial,1)

    def test_invalid_backup_or_reserved_id(self):
        b = self.write("form")["building"]
        with self.assertRaisesRegex(ValueError,"占用"):
            self.write("create",SKIN)
        d = self.workspace.load()
        sources = d["objects"][b["anchorId"]]["citySource"]
        sources.append(dict(id="unrelated",kind="box",positionCm=[20,30,0],sizeCm=[50,80,90]))
        ll.atomic(self.path,d)
        with self.assertRaisesRegex(ValueError,"成员不匹配"):
            self.write("restore")
        self.assertNotIn("unrelated",self.workspace.load()["objects"])
        self.assertEqual(self.server.hub.serial,1)

    def test_stale_scene(self):
        moves=ll.ROOT/"placement-edits.json"
        ll.atomic(moves,dict(version=1,moves={}))
        self.addCleanup(moves.unlink)
        self.assertTrue(self.query()["stale"])
        with self.assertRaisesRegex(ValueError,"重载"):
            self.write("form")

    def test_reject_invalid_calls(self):
        start = self.path.read_bytes()
        for bad in (dict(write=True),dict(write="yes"),dict(action="apply"),dict(versions={SKIN:True}),
                    dict(revision=False),dict(totalCm=1200,params={"floors":5}),dict(positionCm=[4,2]),
                    dict(yawDegrees=361),dict(name="   "),dict(style={"color":"#123"}),dict(style={"material":"mud"}),
                    dict(params={"floors":True}),dict(params={"canopy":1}),dict(params={"bays":1.75}),
                    dict(params={"floors":41}),dict(params={"widthCm":float("nan")}),dict(params={"widthCm":499}),
                    dict(params={"window":"__proto__"}),dict(params={"__proto__":{}}),dict(cityModules="[]"),
                    dict(action="style"),dict(action="style",style={"color":"#333333"},params={"floors":2}),
                    dict(action="restore",style={"material":"stone"}),dict(action="create",id="city/../a"),
                    dict(action="create",id="constructor"),dict(action="create",id="city/a & call anything"),
                    dict(params={"floorCm":250,"sillCm":200,"windowHeightCm":200}),
                    dict(action="style",style={"accent":"#ffaaff"}),dict(id="unknown")):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                mcp.call("layout_building",{"action":"form","id":ARCHIVE,**bad})
        with self.assertRaises(ValueError):
            self.query(query="街",id=ARCHIVE)
        with mock.patch.dict(os.environ,{"LIVE_LAYOUT_NODE":"node.exe --unknown"}), self.assertRaisesRegex(RuntimeError,"Node"):
            self.query()
        self.assertEqual(start,self.path.read_bytes())


if __name__ == "__main__":
    unittest.main(verbosity=2)
