"""本地 Node 发送构件，试装文件只落于临时目录。模拟 PIE 核对接收、替换、撤销及异常回收。"""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from types import SimpleNamespace as NS
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / 'Scripts/LevelControl'
sys.path[:0] = [str(SCRIPTS), str(ROOT/'Content/Python')]
import city_live
import live_layout as ll
import rain_trial

NODE = """
const R=require('./rain_library.js'), F=require('./city_recipe.js');
global.window=global;require('./city_trial.js');
const anchor='rain/architecture/hub/core/skin';
const newB=F.create('city/test',[100,210,6],[]),state=F.init(newB,[]);
const old=R.place('building/rain/hub'), clone=R.place('building/rain/hub',[700,200,900],'copy');
const style=F.style('concrete');
function packet(rows,anchor){
  const b=F.scan(rows).find(x=>x.anchorId===anchor);
  const p=R.split(rows,anchor,{}), split=p.put;
  const show={style,ids:b.ids,adPreview:CityTrial.ads(anchor,split)};
  return {rows,split,show};
}
const list=R.signs(anchor),board={key:'abc_xyz_01',hidden:false,sourceId:list[0].id,
 offsetCm:[50,-20,340],widthCm:250,heightCm:88,yawDegrees:5};
state.boards=[board,{...board,key:'abc_xyz_02',offsetCm:[85,-20,500]}];
const building=F.compose(newB,[],state,F.solve(state),false);
const attached=R.attached(building).map(x=>x.component);
const form={ids:[],building,adPreview:CityTrial.ads(building.id,attached)};
console.log(JSON.stringify({hub:packet(old,anchor),copy:packet(clone,'copy/'+anchor),form,attached}));
"""


class Mesh:
    def __init__(self, path):
        self.path = path

    def get_material(self, slot):
        return (self.path, slot)


class Batch:
    def __init__(self, path='old', rows=None):
        self.mesh = Mesh(path)
        self.rows = rows or []
        self.slot = self.mesh.get_material(0)
        self.visible = True

    def get_editor_property(self, name):
        assert name == 'static_mesh'
        return self.mesh

    def set_static_mesh(self, mesh):
        self.mesh = mesh

    def get_instance_count(self):
        return len(self.rows)

    def component_has_tag(self, tag):
        return tag == 'LiveLayoutCityTrial'

    def is_visible(self):
        return self.visible

    def set_visibility(self, value, cascade):
        assert not cascade
        self.visible = value

    def get_material(self, slot):
        return self.slot

    def get_materials(self):
        return [self.slot]

    def set_material(self, slot, value):
        self.slot = value


class Palette:
    def __init__(self, world):
        pass

    def paint(self, comp, style):
        comp.slot = style['color']
        return 1

    def material(self, key, style):
        return key


class Lib:
    @staticmethod
    def assemble_building(actor, anchor, origin, yaw, modules, finishes, collision):
        assert not collision and anchor is None
        rows = json.loads(modules)
        m = Batch('box', rows)
        m.origin = origin
        m.slot = finishes.get('ad')
        actor.batches.append(m)
        return len(rows)

    @staticmethod
    def preview_facade(actor, mesh, location, yaw, scale):
        comp = Batch(mesh.path, [(location, yaw, scale)])
        comp.mesh = mesh
        actor.batches.append(comp)
        return comp

    @staticmethod
    def clear_buildings(actor, trial):
        assert trial
        actor.batches.clear()


class TestTrial(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = json.loads(subprocess.check_output(['node','-e',NODE],cwd=SCRIPTS/'Web'))
        cls.ue = NS(StaticMesh=Mesh,InstancedStaticMeshComponent=Batch,CityBuildingLibrary=Lib,
            load_asset=Mesh,Vector=lambda *p:list(p),load_class=lambda *a:True,
            SystemLibrary=NS(is_valid=lambda x:True),
            GameplayStatics=NS(get_all_actors_of_class=lambda world,cls:[world]),log_warning=lambda s:None)
        global runtime
        plugin = patch.dict(sys.modules, {'unreal':cls.ue,'city_finishes':NS(CityPalette=Palette)})
        plugin.start()
        cls.addClassCleanup(plugin.stop)
        import city_runtime as runtime

    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=ROOT/'Saved',prefix='AdTrial_')
        self.addCleanup(tmp.cleanup)
        p = patch.object(ll,'ROOT',Path(tmp.name))
        p.start()
        self.addCleanup(p.stop)
        self.workspace = NS(path=ll.ROOT/'draft.json',load=lambda:self.draft)
        self.trial = city_live.Trial(self.workspace)
        self.actor = NS(batches=[],get_components_by_class=lambda _:self.actor.batches)
        self.editor = NS(get_game_world=lambda:self.actor)
        self.fixture = deepcopy(self.__class__.fixture)
        self.prepare(self.fixture['hub']['rows'])
        self.addCleanup(runtime.stop)

    def prepare(self, rows, scene=None):
        self.draft = dict(objects={c['id']:c for c in rows},draftId='test',revision=17,base={})
        scene = scene if scene is not None else rows
        ll.atomic(ll.ROOT/'scene.json',dict(components=scene))
        ll.atomic(self.workspace.path,self.draft)
        self.before = self.workspace.path.read_bytes(),(ll.ROOT/'scene.json').read_bytes()
        self.built = {c['id']:Batch(c['assetPath']) for c in scene}
        runtime._built = self.actor,list(self.built.items())
        runtime._last_write = 0

    def send(self, data):
        with patch.object(city_live.layout_state,'heartbeat'),patch.object(city_live.layout_state,'verify'):
            self.trial.dispatch(dict(draftId='test',revision=17,owner='unit_test',action='show',**data))
        msg = ll.read_json(self.trial.path,{})
        self.assertNotIn('/Game/',json.dumps(msg.get('ads')))
        return msg

    def tick(self):
        runtime._last_write = runtime._next_poll = 0
        runtime.tick(self.editor,lambda world:True)
        return ll.read_json(self.trial.result,{})

    def tearDown(self):
        self.assertEqual(self.before,(self.workspace.path.read_bytes(),(ll.ROOT/'scene.json').read_bytes()))

    def test_original_and_edits_then_stop(self):
        show = self.fixture['hub']['show']
        msg = self.send(show)
        result = self.tick()
        self.assertTrue(result['ok'],result)
        self.assertEqual((result['adHosts'],result['adInstances'],result['adHidden']),(5,17,5))
        self.assertEqual(sum(m.get_instance_count() for m in self.actor.batches),22)
        self.assertTrue(all(not self.built[key].visible for key in msg['adHide']))
        for row,expected in zip([a for a in msg['ads'] if a['kind']=='board'],
                                [c for c in self.fixture['hub']['split'] if 'rainSign' in c]):
            self.assertEqual(rain_trial.expand(row),ll.expand(expected)[0])
        rows = show['adPreview']['boards']
        rows.pop()
        rows[0]['source'] = rows[1]['source']
        rows[0]['sizeCm'][0] *= 1.2
        rows[0]['positionCm'][2] += 80
        self.send(show)
        report = self.tick()
        self.assertEqual(report['adInstances'],16)
        self.assertEqual(sum(m.get_instance_count() for m in self.actor.batches),21)
        self.trial.clear()
        self.tick()
        self.assertFalse(self.actor.batches)
        self.assertTrue(all(c.visible and c.slot==c.mesh.get_material(0) for c in self.built.values()))

    def test_clone(self):
        data = self.fixture['copy']
        self.prepare(data['rows'])
        self.send(data['show'])
        self.assertEqual(self.tick()['adInstances'],17)

    def test_full_catalog(self):
        script = NODE.split('console.log')[0] + """
        const scene=R.place('scene/rain');
        const packets=F.scan(scene).filter(b=>R.signs(b.anchorId,scene).length).map(b=>{
          const rows=scene.filter(c=>b.ids.includes(c.id));
          return packet(rows,b.anchorId);
        });
        console.log(JSON.stringify(packets));
        """
        packets = json.loads(subprocess.check_output(['node','-e',script],cwd=SCRIPTS/'Web'))
        self.assertEqual(len(packets),28)
        n = hosts = 0
        for data in packets:
            self.trial.clear()
            self.prepare(data['rows'])
            msg = self.send(data['show'])
            report = self.tick()
            self.assertTrue(report['ok'],report)
            n += report['adInstances']
            hosts += report['adHosts']
            for item in msg['ads']:
                source = next(c for c in data['split'] if c['id']==item['id'])
                expected = ll.expand(source)[0]
                expected['collidable'] = False
                self.assertEqual(rain_trial.expand(item),expected)
        self.assertEqual((n,hosts),(182,42))

    def test_form_instances_and_same_mesh(self):
        msg = self.send(self.fixture['form'])
        for row,expected in zip(msg['ads'],self.fixture['attached']):
            self.assertEqual(rain_trial.expand(row),ll.expand(expected)[0])
        rep = self.tick()
        self.assertTrue(rep['ok'],rep)
        self.assertEqual((rep['adInstances'],rep['adBatches'],rep['adHosts']),(2,1,0))
        self.assertGreater(rep['instances'],0)
        self.assertIs(self.actor.batches[0].mesh,self.actor.batches[1].mesh)
        self.assertEqual([m.get_instance_count() for m in self.actor.batches[:2]],[1,1])
        self.assertTrue(all(c.visible for c in self.built.values()))

    def test_restore_split_formal_after_removed_children(self):
        data = self.fixture['hub']
        rows = {c['id']:c for c in data['rows']+data['split']}
        self.prepare(data['rows'],list(rows.values()))
        show = data['show']
        show['adPreview'].update(boards=[],split=[])
        msg = self.send(show)
        self.assertTrue(all(item['kind']=='original' for item in msg['ads']))
        result = self.tick()
        self.assertEqual((result['adHosts'],result['adHidden'],result['adInstances']),(5,22,0))
        self.trial.clear()
        self.tick()
        self.assertTrue(all(c.visible for c in self.built.values()))

    def test_reject_foreign_part_path_or_owner(self):
        for change in ({'host':'other'}, {'id':'other'}, {'extra':True}, {'mirrorX':1},
                       {'source':'/Game/Evil'}, {'assetPath':'/Game/Evil'}, {'sizeCm':[1,2,-3]}):
            show = deepcopy(self.fixture['hub']['show'])
            show['adPreview']['boards'][0].update(change)
            with self.assertRaises(ValueError):
                self.send(show)
        show = deepcopy(self.fixture['hub']['show'])
        show['adPreview']['split'].append('other')
        with self.assertRaises(ValueError):
            self.send(show)
        extra = deepcopy(self.fixture['form'])
        extra['adPreview']['boards'][0]['host'] = 'other'
        with self.assertRaises(ValueError):
            self.send(extra)
        self.assertFalse(self.actor.batches)

    def test_cleanup_failure(self):
        show = self.fixture['hub']['show']
        self.send(show)
        self.tick()
        self.send(show)
        with patch.object(self.ue,'load_asset',side_effect=[Mesh('ok'),None]):
            self.assertFalse(self.tick()['ok'])
        self.assertFalse(self.actor.batches)
        self.assertTrue(all(c.visible for c in self.built.values()))

    def test_lease_and_mixed_buildings(self):
        data = self.fixture['hub']
        show = data['show']
        self.send(show)
        self.tick()
        self.assertTrue(self.actor.batches)
        with patch.object(runtime.time, 'time',return_value=self.trial.path.stat().st_mtime+30):
            self.tick()
        self.assertFalse(self.actor.batches)
        self.assertTrue(all(c.visible and c.slot==c.mesh.get_material(0) for c in self.built.values()))
        self.trial.clear()
        clone = self.fixture['copy']
        self.prepare(data['rows']+clone['rows'])
        show['ids'].append(clone['show']['ids'][0])
        with self.assertRaises(ValueError):
            self.send(show)

    def test_legacy(self):
        data = self.fixture['hub']['show']
        data.pop('adPreview')
        self.assertNotIn('ads',self.send(data))
        self.assertEqual(self.tick()['painted'],len(data['ids']))
        self.assertFalse(self.actor.batches)


if __name__ == '__main__':
    unittest.main()
