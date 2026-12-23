"""多工程和草稿的隔离回归。仅使用 Saved/Temp 临时根目录，不连接 UE。"""

from concurrent.futures import ThreadPoolExecutor
import http.client
import json
import threading
import unittest
from unittest.mock import patch
import uuid

from test_city_phase1 import Isolated, CityServer, Rejected, PREFIX, MAP_NAME
from test_city_phase4 import DEFAULT
from CityPlanning import district_network
from CityPlanning.workspace import MAX_WORK


def request(key, revision=1, **fields):
    base = dict(protocol="city/1", scope=MAP_NAME, projectId=key, baseRevision=revision, opId=uuid.uuid4().hex)
    return {**base, **fields}


def draft(key, version=0, revision=1, **fields):
    work = dict(revision=revision, tool="road", view="plan", camera=dict(center=[214, 123], zoom=4.5),
                draft=dict(roads=[dict(id="a", a=[0,0,0], b=[7000,0,0])]))
    return request(key, revision, version=version, work={**work, **fields})


class Projects(Isolated):
    def setUp(self):
        super().setUp()
        self.server = CityServer(self.root)
        self.addCleanup(self.server.server_close)
        self.call = self.server.dispatch
        self.river = self.server.project.path.read_bytes()
        self.first = self.call("projectcreate", dict(name=" 北城 ", opId="new-1"))["key"]
        self.second = self.call("projectcreate", dict(name="南城", opId="new-2"))["key"]

    def tearDown(self):
        self.assertEqual(self.river, self.server.project.path.read_bytes())

    def rejected(self, code, route, data, key="river"):
        with self.assertRaises(Rejected) as exc:
            self.call(route, data, key)
        self.assertEqual(exc.exception.info["code"], code)

    def preview(self, key, road="main", op="preview"):
        rules = self.call("roadread", {}, key)["rules"]
        rules["roads"] = [dict(id=road, a=[0, 5000, 0], b=[12000, 5000, 0])]
        return self.call("roadpreview", request(key, opId=op, rules=rules), key)

    def test_create_empty_and_reopen(self):
        key = self.first
        self.assertRegex(key, r"^city_[a-f0-9]{12}$")
        record = self.call("projectcreate", dict(name="北城", opId="new-1"))
        self.assertEqual(record, dict(key=key, name="北城", kind="blank", revision=1, projectId=key))
        self.rejected("OP_CONFLICT", "projectcreate", dict(name="冲突", opId="new-1"))
        self.assertEqual([p["key"] for p in self.call("projectlist", {})["projects"]], ["river", self.second, key])
        self.assertEqual(self.call("snapshot", {})["project"]["projectId"], "sample-river")
        with CityServer(self.root) as other:
            project = other.dispatch("snapshot", {}, key)["project"]
            self.assertEqual(project["projectId"], key)
            self.assertEqual(project["name"], "北城")
            self.assertEqual(project["results"], {})
            for field in ("nodes", "edges", "areas", "rules"):
                self.assertEqual(project[field], [])
            self.assertEqual(project["street"]["roads"], [])
            capabilities = other.dispatch("capabilities", {}, key)
            self.assertEqual(capabilities["roadContext"], [])
            self.assertEqual(capabilities["targets"], [])
            empty = other.dispatch("roadread", {}, key)
            for field in ("components", "centerlines", "blocks"):
                self.assertEqual(empty["geometry"][field], [])
            self.assertEqual(other.dispatch("projectcreate", dict(name="北城", opId="new-1")), record)

    def test_invalid_keys_and_names_do_not_create_any_project(self):
        baseline = self.call("projectlist", {})
        for key in ("../river", "city_000000000000", "", "sample-river", "..\\city", "C:/", "new"):
            self.rejected("PROJECT_NOT_FOUND", "snapshot", {}, key)
        for name in ("", " ", 3, None, "a"*49, "x\nfoo", "城市\x00名"):
            self.rejected("INVALID_INPUT", "projectcreate", dict(name=name, opId="new-3"))
        self.assertEqual(self.call("projectlist", {}), baseline)

    def test_preview_commit_and_undo_per_project(self):
        a, b = self.first, self.second
        left, right = self.preview(a), self.preview(b, "other")
        self.rejected("WRONG_SCOPE", "commit", request(a, previewId=left["previewId"]), b)
        self.rejected("INVALID_PREVIEW", "commit", request(b, previewId=left["previewId"]), b)
        for key, trial in ((a, left), (b, right)):
            adopted = self.call("commit", request(key, opId="same", previewId=trial["previewId"]), key)
            self.assertEqual(adopted["project"]["revision"], 2)
        undo = self.call("undo", request(a, 2), a)
        self.assertEqual(undo["project"]["street"]["roads"], [])
        with CityServer(self.root) as other:
            self.assertEqual(other.dispatch("roadread", {}, b)["rules"]["roads"][0]["id"], "other")
            redo = other.dispatch("redo", request(a, 3), a)
            self.assertEqual(redo["project"]["street"]["roads"][0]["id"], "main")
            self.assertEqual({p["key"]:p["revision"] for p in other.dispatch("projectlist", {})["projects"]},
                             {"river":12, a:4, b:2})

    def test_blank_district_has_no_hidden_river_or_walk(self):
        key = self.first
        rules = self.call("roadread", {}, key)["rules"]
        for box in (DEFAULT["boundsCm"], [-9800,-3000,20600,15800]):
            options = dict(DEFAULT, boundsCm=box, exit="none")
            result = self.call("districtplan", request(key, rules=rules, options=options), key)
            self.assertEqual(len(result["rules"]["roads"]), 9)
            self.assertEqual(result["summary"]["buildingCount"], 92)
            self.assertEqual(len(result["summary"]["blockIds"]), 6)
        river = self.call("roadread", {})["rules"]
        self.rejected("DISTRICT_OVERLAP", "districtplan", self.request(rules=river, options=options))
        trial = self.call("refineexample", request(key, rules=result["rules"]), key)
        review = self.call("refineread", request(key, rules=trial["rules"]), key)
        self.assertIn(trial["selected"], [r["id"] for r in review["geometry"]["frontage"]["buildings"]])

    def test_draft_does_not_commit_or_replace_tickets(self):
        key = self.first
        preview = self.preview(key)
        saved = self.server.projects.open(key).path.read_bytes()
        command = draft(key)
        self.assertEqual(self.call("workread", {}, key), dict(version=0, work=None))
        for _ in range(2):
            self.assertEqual(self.call("worksave", command, key), {"version":1})
        self.assertEqual(self.server.projects.open(key).path.read_bytes(), saved)
        for other in (self.second, "river"):
            self.assertEqual(self.call("workread", {}, other), dict(version=0, work=None))
        self.rejected("WRONG_SCOPE", "worksave", command, self.second)
        self.rejected("OP_CONFLICT", "worksave", dict(command, work={"revision":1}), key)
        self.call("commit", request(key, previewId=preview["previewId"]), key)
        self.rejected("STALE_BASE", "worksave", draft(key, version=1), key)
        with CityServer(self.root) as other:
            self.assertEqual(other.dispatch("workread", {}, key), dict(version=1, work=command["work"]))
            clear = draft(key, version=1, revision=2, draft=None)
            self.assertEqual(other.dispatch("worksave", clear, key), dict(version=2))
            self.assertEqual(self.call("workread", {}, key)["work"], clear["work"])

    def test_two_tabs_compare_versions_and_size_limit(self):
        key = self.first
        for bad in (dict(version=True), dict(version=-1), dict(work=[]), dict(work={"revision":True}),
                    dict(work={"revision":2}), dict(work={}), dict(scope="other")):
            self.rejected("WRONG_SCOPE" if "scope" in bad else "INVALID_INPUT", "worksave", dict(draft(key), **bad), key)
        self.rejected("BUDGET_EXCEEDED", "worksave", draft(key, draft="中"*(MAX_WORK//3)), key)
        start = threading.Barrier(2)
        def attempt(view):
            start.wait(timeout=3)
            try:
                self.call("worksave", draft(key, view=view), key)
                return view
            except Rejected as exc:
                return exc.info["code"]
        with ThreadPoolExecutor(2) as pool:
            states = list(pool.map(attempt, ("plan", "mass")))
        self.assertEqual(states.count("WORK_CONFLICT"), 1)
        states.remove("WORK_CONFLICT")
        self.assertEqual(self.call("workread", {}, key)["work"]["view"], states[0])

    def test_shared_qa_session_and_separate_logical_revisions(self):
        display, key = self.server.display, self.first
        session = "c"*32
        def signal(name):
            return dict(mapName=MAP_NAME, session=session, roadEditing=True, districtEditing=True,
                        revision=13 if name == "receipt.json" else None)
        def receipt(packet):
            result = dict(packet, ok=True, buildingCount=0, measured=[], roadCount=0)
            if "district" in packet:
                result.update(districtTaskId=10, districtNode="CreatePoints → CityDistrict",
                              districtLines=district_network.lines(packet["district"]))
            return result
        with (patch.object(display, "ready", return_value=session), patch.object(display, "read", side_effect=signal),
              patch.object(display, "send_packet") as send, patch.object(display, "receive", side_effect=receipt)):
            for item in (key, self.second):
                data = request(item, opId="display", roads=True)
                answer = self.call("display", data, item)
                self.assertEqual((answer["revision"], answer["wireRevision"]), (1, 13))
                self.assertEqual(send.call_args.args[0]["results"], {})
                self.assertEqual(send.call_args.args[0]["roadComponents"], [])
                self.assertEqual(self.call("display", data, item), answer)
            self.assertEqual(send.call_count, 2)
            rules = self.call("roadread", {}, key)["rules"]
            planned = self.call("districtplan", request(key, rules=rules, options=dict(DEFAULT, exit="none")), key)
            self.assertEqual((planned["source"], planned["wireRevision"]), ("pcg",13))
            self.rejected("WRONG_SCOPE", "display", self.request(), key)
            self.rejected("STALE_BASE", "display", request(key, 13), key)

    def test_http_and_live_streams_are_scoped(self):
        server = self.server
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 3)
        self.addCleanup(server.shutdown)
        def post(key, route, body):
            conn = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=3)
            try:
                conn.request("POST", PREFIX+route, json.dumps(body), headers={
                    "Content-Type":"application/json", "X-Layout-Token":server.token, "X-City-Project":key})
                response = conn.getresponse()
                return response.status, json.loads(response.read())
            finally:
                conn.close()
        def stream(key, status=200):
            conn = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=4)
            self.addCleanup(conn.close)
            conn.request("GET", PREFIX+"events?token="+server.token+"&scope="+MAP_NAME+"&project="+key)
            result = conn.getresponse()
            self.addCleanup(result.close)
            self.assertEqual(result.status, status)
            return result
        def read(source):
            source.readline()
            event = json.loads(source.readline().split(b": ",1)[1])
            source.readline()
            return event
        a, b = self.first, self.second
        sa, sb = stream(a), stream(b)
        self.assertEqual((read(sa)["projectId"], read(sb)["projectId"]), (a,b))
        for key, source in ((a,sa), (b,sb)):
            self.assertEqual(post(key,"snapshot",{})[1]["project"]["projectId"], key)
            self.assertEqual(post(key,"worksave",draft(key,draft="x"*150000)), (200, {"version":1}))
            preview = self.preview(key)
            code, _ = post(key, "commit", request(key, previewId=preview["previewId"]))
            self.assertEqual(code, 200)
            frame = read(source)
            self.assertEqual((frame["projectId"],frame["revision"],frame["type"]), (key,2,"commit"))
        self.assertEqual(read(stream(a))["snapshot"]["project"]["projectId"], a)
        self.assertEqual(post("../river","snapshot",{})[1]["code"], "PROJECT_NOT_FOUND")
        stream("missing",409)
        stream(a+"&project="+b,409)


if __name__ == "__main__":
    unittest.main()
