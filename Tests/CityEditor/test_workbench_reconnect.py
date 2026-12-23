"""工作台升级时只续接本机回环服务，原标签页的 SSE 地址、草案和修订号保持不变。"""
import http.client
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest


ROOT = Path(__file__).resolve().parents[2]
HARNESS = """
import pathlib, sys
sys.path.insert(0,'Scripts/LevelControl')
import live_layout as ll
ll.ROOT=pathlib.Path(sys.argv[1]).resolve()
ll.SCENE,ll.COMMAND,ll.RECEIPT=[ll.ROOT/(n+'.json') for n in ('scene','command','receipt')]
import whitebox_server as ws
ws.run(resume_session=len(sys.argv)>2)
"""


class Reconnect(unittest.TestCase):
    def setUp(self):
        parent = ROOT/'Saved/CityV4/SessionTest'
        parent.mkdir(exist_ok=True, parents=True)
        folder = tempfile.TemporaryDirectory(dir=parent)
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name)
        self.file = self.path/'whitebox-session.json'
        (self.path/'scene.json').write_bytes((ROOT/'Examples/RainCrossing.json').read_bytes())

    def start(self, resume=False):
        cmd = [sys.executable, '-B', '-c', HARNESS, str(self.path)]
        proc = subprocess.Popen(cmd+(['resume'] if resume else []), cwd=ROOT, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
        self.addCleanup(self.stop, proc)
        return proc

    def stop(self, proc):
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)

    def probe(self, proc):
        end = time.monotonic()+12
        while time.monotonic()<end:
            self.assertIsNone(proc.poll())
            if self.file.is_file():
                data = json.loads(self.file.read_text(encoding='utf-8-sig'))
                httpc = http.client.HTTPConnection('127.0.0.1', data['port'], timeout=2)
                try:
                    httpc.request('POST', '/ping', '{}', {'X-Layout-Token': data['token'], 'Content-Type':'application/json'})
                    reply = httpc.getresponse()
                    self.assertEqual(reply.status, 200)
                    self.assertEqual(json.loads(reply.read())['streetGlints'], 1)
                    httpc.request('GET', '/events?token='+data['token'])
                    events = httpc.getresponse()
                    self.assertEqual(events.status, 200)
                    event = events.readline()
                    self.assertTrue(event.startswith(b'data: '))
                    return json.loads(event[6:])['snapshot']
                except (OSError, http.client.HTTPException):
                    pass
                finally:
                    httpc.close()
            time.sleep(.08)
        self.fail('未能重新订阅本地工作台')

    def test_first_event_and_draft(self):
        original = self.start()
        first = self.probe(original)
        address = self.file.read_bytes()
        saved = (self.path/'draft.json').read_bytes()
        blocked = self.start(True)
        self.assertNotEqual(blocked.wait(timeout=10), 0)
        self.assertIsNone(original.poll())
        self.stop(original)
        current = self.start(True)
        again = self.probe(current)
        self.assertTrue(address == self.file.read_bytes())
        self.assertTrue(saved == (self.path/'draft.json').read_bytes())
        self.assertTrue(first['components'])
        for name in ('draftId', 'revision', 'components', 'versions', 'current', 'base', 'undo', 'redo'):
            self.assertEqual(first[name], again[name])

    def test_reject_missing_or_invalid_session(self):
        for content in ('{}', '[]', '{"port":true,"token":"x"}', '{"port":65536}'):
            self.file.write_text(content, encoding='utf8')
            self.assertNotEqual(self.start(True).wait(timeout=10), 0)
            self.assertTrue(self.file.read_text(encoding='utf8') == content)


if __name__ == '__main__':
    unittest.main()
