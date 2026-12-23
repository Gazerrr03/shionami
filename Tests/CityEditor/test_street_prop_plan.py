"""街具原位更新必须保护改名、手动移动、撤销和用户删掉的资产。仅内存试算。"""
from copy import deepcopy
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'Scripts/LevelControl'))
import street_props as sp
import draft_workspace as workspace


def changed(items,delta):
    new={c['id']:c for c in items if c['id'] not in delta['remove']}
    new.update((c['id'],c) for c in delta['put'])
    return new


class StreetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index=json.loads(sp.INDEX.read_bytes())
        cls.scene=json.loads((ROOT/'Examples/RainCrossing.json').read_bytes())['components']
        cls.first=cls.index['replace'][0]

    def run_plan(self,items,mode='upgrade'):
        return sp.calculate(list(items.values()),self.index,mode)

    def setUp(self):
        self.rows=deepcopy({c['id']:c for c in self.scene})
        self.ids=self.first['sourceIds']
        self.root=self.first['id']

    def test_repeat_roundtrip(self):
        before=deepcopy(self.rows)
        patch=self.run_plan(self.rows)
        self.assertEqual((patch['groups'],len(patch['put']),len(patch['remove'])),(179,359,119))
        self.assertEqual(before,self.rows)
        after=changed(self.scene,patch)
        self.assertEqual(len(after),653)
        self.assertFalse(self.run_plan(after)['put'])
        restore=self.run_plan(after,'restore')
        self.assertEqual(changed(after.values(),restore),before)

    def test_lock_override_and_broken_pair(self):
        for field,value in [('locked',True),('generatedBy','street'),('positionCm',[123,234,0]),('mirrorX',True),
                            ('sizeCm',[9,8,7]),('terrainShiftCm',200),('customData',1)]:
            with self.subTest(field=field):
                rows=deepcopy(self.rows)
                rows[self.ids[0]][field]=value
                patch=self.run_plan(rows)
                self.assertEqual(patch['skipped'],[self.root])
                self.assertEqual(patch['groups'],178)
        del self.rows[self.ids[0]]
        patch=self.run_plan(self.rows)
        self.assertEqual(patch['skipped'],[self.root])
        self.assertFalse(any(i in {c['id'] for c in patch['put']} for i in self.ids))

    def test_rigid_and_rename(self):
        for key in self.ids:
            self.rows[key]['positionCm'][0]+=89
            self.rows[key]['editorGroup']='新分组'
        self.rows[self.root]['editorLabel']='定制命名'
        patch=self.run_plan(self.rows)
        up=changed(self.rows.values(),patch)
        self.assertEqual(up[self.root]['editorLabel'],'定制命名')
        self.assertAlmostEqual(up[self.root]['positionCm'][0]-self.first['components'][0]['positionCm'][0],89,4)
        for c in self.first['components']:
            up[c['id']]['positionCm'][0]+=12
        restore=self.run_plan(up,'restore')
        returned=changed(up.values(),restore)
        for key in self.ids:
            self.assertAlmostEqual(returned[key]['positionCm'][0],self.rows[key]['positionCm'][0]+12,4)
        up[self.root]['positionCm'][1]+=33
        self.assertIn(self.root,self.run_plan(up,'restore')['skipped'])

    def test_reject_changed_replacement(self):
        up=changed(self.rows.values(),self.run_plan(self.rows))
        up[self.root]['streetPropOriginal']['rows'][0]['assetPath']='/Game/Changed.Changed'
        restore=self.run_plan(up,'restore')
        self.assertEqual(restore['skipped'],[self.root])
        self.assertIn(sp.BACKUP,changed(up.values(),restore)[self.root])

    def test_workspace_undo(self):
        patch=self.run_plan(self.rows)
        draft=dict(objects=self.rows,versions={},draftId='test',selected=[],undo=[],redo=[],revision=0,operations=[])
        workspace.edit(draft,dict(opId='1',revision=0,versions={c['id']:0 for c in [*self.scene,*patch['put']]},
                       put=patch['put'],remove=patch['remove']))
        self.assertEqual(len(draft['objects']),653)
        workspace.edit(draft,dict(action='undo',revision=1,opId='2'))
        self.assertEqual(draft['objects'],self.rows)
        workspace.edit(draft,dict(action='redo',revision=2,opId='3'))
        self.assertEqual(len(draft['objects']),653)


if __name__=='__main__':
    unittest.main()
