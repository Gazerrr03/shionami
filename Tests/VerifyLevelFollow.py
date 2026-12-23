"""关卡切换期间，相同构件 ID、相同地图名和迟到的页面请求相互隔离。"""
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'Scripts/LevelControl'))
import live_layout as ll
import level_follow as levels
import whitebox_server as server


class Follow(unittest.TestCase):
    def setUp(self):
        temp=ROOT/'Saved/Temp'
        temp.mkdir(parents=True,exist_ok=True)
        folder=Path(self.enterContext(tempfile.TemporaryDirectory(dir=temp)))
        home=folder/'NewMap'
        self.enterContext(patch.multiple(ll,ROOT=home,SCENE=home/'scene.json',
                                         COMMAND=home/'command.json',RECEIPT=home/'receipt.json'))
        self.router=levels.Router(server.Hub())

    def open(self,package):
        levels.publish(package)
        scope=levels.current()['scope']
        return scope,self.router.resolve(scope)

    def put(self,hub,x):
        d=hub.workspace.load()
        obj=dict(id='same',kind='box',sizeCm=[100,100,100],positionCm=[x,0,0],yawDegrees=0)
        hub.dispatch('edit',dict(action='patch',opId='first',draftId=d['draftId'],revision=d['revision'],
                                 versions={'same':0},put=[obj],remove=[]))

    def test_switch(self):
        first,a=self.open(levels.DEFAULT)
        self.put(a,100)
        old=a.workspace.path.read_bytes()
        second,b=self.open('/Game/Other/NewMap')
        self.assertFalse(levels.current()['canSync'])
        self.assertNotEqual(a.workspace.path,b.workspace.path)
        self.assertFalse(b.dispatch('snapshot',{})['components'])
        with self.assertRaises(ValueError):
            self.router.resolve(first)
        for route,request in [('export-ue',{}),('terrain',{'action':'read'}),('building',{})]:
            with self.assertRaises(ValueError):
                b.dispatch(route,request)
        self.put(b,900)
        self.assertEqual(old,a.workspace.path.read_bytes())
        self.assertFalse(ll.COMMAND.exists())
        _,c=self.open('/Game/Third/NewMap')
        self.assertFalse(c.dispatch('snapshot',{})['components'])
        _,again=self.open('/Game/Other/NewMap')
        self.assertEqual(900,again.dispatch('snapshot',{})['components'][0]['positionCm'][0])
        third,home=self.open(levels.DEFAULT)
        self.assertNotEqual(third,first)
        for stale in (first,second):
            with self.assertRaises(ValueError):
                self.router.resolve(stale)
        self.assertEqual(old,home.workspace.path.read_bytes())

    def test_temporary_and_pie(self):
        _,a=self.open('/Temp/Untitled_1')
        self.put(a,100)
        self.open(levels.DEFAULT)
        _,b=self.open('/Temp/Untitled_1')
        self.assertFalse(b.dispatch('snapshot',{})['components'])
        for path in ['/Game/../NewMap','/Game/AI_layout/level/UEDPIE_0_NewMap','E:/Elsewhere','/Game/Foo.Bar']:
            with self.assertRaises(ValueError):
                levels.publish(path)
        self.assertEqual('/Temp/Untitled_1',levels.current()['package'])


if __name__=='__main__':
    unittest.main()