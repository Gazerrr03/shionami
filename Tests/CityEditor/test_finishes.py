"""离线验证城市编辑材质协议和原楼页面的逐槽着色范围。实际 MID 回读用 check_finishes_ue.py。"""
import base64
import csv
import gzip
import json
import os
import struct
import sys
import unittest
from collections import Counter, defaultdict, namedtuple
from importlib.util import spec_from_file_location, module_from_spec
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'Scripts/LevelControl'))
VERIFY = ROOT/'Docs/Validation/RainCrossing/UV/Final'
PROJECT = Path(os.environ.get('LL_CITY_QA', ROOT))


def source(file):
    spec = spec_from_file_location(file.stem, file)
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Asset:
    def __init__(self, path):
        self.path = path

    def get_path_name(self):
        return self.path


class Instance(Asset):
    def get_editor_property(self, prop):
        if prop == 'parent':
            return Asset('/Game/SenseiMaterials/Materials/M_BlendMaster.M_BlendMaster')
        raise KeyError(prop)


class Mesh(Asset):
    def __init__(self, path, slots):
        super().__init__(path)
        self.slots = slots

    def get_editor_property(self, prop):
        return {'static_materials': self.slots}[prop]

    def get_material(self, index):
        return self.slots[index]


class Component:
    def __init__(self, mesh):
        self.mesh = mesh
        self.slots = list(mesh.slots)

    def get_editor_property(self, prop):
        return {'static_mesh': self.mesh}[prop]

    def get_material(self, index):
        return self.slots[index]

    def set_material(self, index, target):
        self.slots[index] = target


Color = namedtuple('Color', 'r g b a')


class Dynamic(dict):
    def __init__(self, world, parent, creation_flags):
        super().__init__(parent=parent, flags=creation_flags)

    set_vector_parameter_value = set_scalar_parameter_value = set_texture_parameter_value = dict.__setitem__

    def get_vector_parameter_value(self, key):
        return self.get(key, Color(.6, .7, .8, 1.))


def load_asset(path):
    if not path.startswith('/Game/') or not (PROJECT/'Content'/(path[6:] + '.uasset')).is_file():
        raise AssertionError('引用的资源不存在 ' + path)
    return (Instance if '/MI_' in path else Asset)(path)


engine = SimpleNamespace(MaterialInstanceConstant=Instance, Material=Asset, Texture2D=Asset,
                         LinearColor=Color, load_asset=load_asset, MIDCreationFlags=SimpleNamespace(TRANSIENT=1),
                         MaterialLibrary=SimpleNamespace(create_dynamic_material_instance=Dynamic))
with patch.dict(sys.modules, unreal=engine):
    finishes = source(ROOT/'Content/Python/city_finishes.py')
protocol = source(ROOT/'Scripts/LevelControl/city_building.py')


PERIODS = dict(brick=192, concrete=240, stone=160, metal=200)


class TestFinishes(unittest.TestCase):
    def setUp(self):
        self.palette = finishes.CityPalette(object())

    def test_gray_floor_world_projection(self):
        with patch.dict(sys.modules, unreal=engine, city_finishes=finishes):
            gray = source(ROOT/'Content/Python/gray_finishes.py')
        for role, family, period in (('zone_stone','T_Rain_Sidewalk_',240),
                                     ('zone_wood','T_IP_Oak_',180),('zone_soft','T_IP_Plaster_',160)):
            mat = gray.material(self.palette, role)
            self.assertIs(mat, gray.material(self.palette, role))
            self.assertEqual(mat['parent'].path, finishes._CE + 'MI_CE_Surface')
            self.assertAlmostEqual(100 / mat['Size A'], period)
            for param, suffix in (('Albedo Color A','BC'), ('Normal A','N'), ('MaskORM A','ORM')):
                self.assertTrue(mat[param].path.endswith(family + suffix))
        self.assertEqual(len(self.palette.instances), 3)
        with self.assertRaises(ValueError):
            gray.material(self.palette, 'zone_outline')

    def test_roles_assets_and_reuse(self):
        for kind in protocol.FINISHES:
            if kind == 'original':
                continue
            style = protocol.style(dict(material=kind, color='#BDCDef', accent='#D0885A'))
            for role in protocol.ROLES | {'facade'}:
                mid = self.palette.material(role, style)
                self.assertIs(mid, self.palette.material(role, dict(style, color='#BCDDEF'))
                              if role not in ('wall', 'base','facade') else self.palette.material(role, style))
                self.assertEqual(mid['flags'], 1)
                parent = dict(light='M_CE_Light', glass='M_CE_Glass', facade='MI_CE_Facade')
                expected = finishes._PROFILE if role in finishes._BANDS else finishes._CE + parent.get(role,'MI_CE_Surface')
                self.assertEqual(mid['parent'].path,expected)
            wall = self.palette.material('wall', style)
            self.assertIs(wall, self.palette.material('wall', dict(style, color=style['color'].upper())))
            self.assertAlmostEqual(100. / wall['Size A'], PERIODS[kind])
            self.assertNotIn('Albedo Tint B', wall)
        self.assertEqual(len(self.palette.instances), 37)
        self.assertGreater(finishes._linear('#A0A0A0')[0], .35)
        self.assertAlmostEqual(finishes._linear('#808080')[0], .2158605)

    def test_fixed_facade_keeps_original_trim_and_color_controls(self):
        for kind in ('concrete','metal','stone','brick'):
            style = dict(material=kind, color='#919191', accent='#ABB0C0')
            facade = self.palette.material('facade',style)
            wall = self.palette.material('wall',style)
            self.assertEqual(facade['Size A'], 400 / PERIODS[kind])
            self.assertNotIn('Tiling B',facade)
            self.assertNotIn('Tiling A',facade)
            self.assertNotIn('Tiling A',wall)
            for texture in ('Albedo Color','Normal','MaskORM'):
                self.assertIs(facade[texture+' A'],wall[texture+' A'])
                self.assertNotIn(texture+' B',facade)
            if kind == 'concrete':
                self.assertTrue(wall['MaskORM A'].path.endswith('T_FP_Concrete_ORM'))
            other = self.palette.material('facade',dict(style,accent='#FF5A1C'))
            self.assertNotEqual(other['Albedo Tint B'],facade['Albedo Tint B'])
            self.assertEqual(other['Albedo Tint A'],facade['Albedo Tint A'])
        self.assertTrue(self.palette.material('room',{}).path.endswith('/M_CityEditor_Interior'))

    def test_profile_scale_and_pier(self):
        for family in PERIODS:
            style = dict(material=family,color='#AB9176',accent='#886633')
            mats = {k:self.palette.material(k,style) for k in finishes._BANDS}
            for k,(lo,hi) in finishes._BANDS.items():
                mid = mats[k]
                self.assertEqual(mid['Tiling A'],Color(1,(hi-lo-4)/1024,0,(lo+2)/1024))
                for port,suffix in [('Albedo Color A','BC'),('Normal A','N'),('MaskORM A','ORM')]:
                    self.assertTrue(mid[port].path.endswith('T_FP_'+family.capitalize()+'Trim_'+suffix))
            rows = [['f2/finish/pier/cover0','base','box',0,0,550,225,4,193,0,2,False],
                    ['f1/shop/sill','base','box',0,0,15,580,20,30,0,1,True],
                    ['f1/shop/lintel','base','box',0,0,380,580,20,40,0,1,True],
                    ['f1/shop/post','frame','box',0,0,185,4,4,340,0,1,True]]
            actual = json.loads(self.palette.bind_profiles(json.dumps(rows),mats,style))
            self.assertEqual([r[1] for r in actual],['wall','profile_base_3','profile_sign_3','profile_post'])
            self.assertEqual(mats['profile_base_3']['Tiling A'].r,3)
            self.assertEqual(mats['wall']['Size A'],100/PERIODS[family])
            for old,new in zip(rows,actual):
                self.assertEqual(old[:1]+old[2:],new[:1]+new[2:])

    def test_bounds(self):
        for color in (None, '#FFF', '#FFFFFFFF', '#000000\n', '/Game/Bad'):
            with self.assertRaises(ValueError):
                self.palette.material('wall', dict(material='stone', color=color))
        with self.assertRaises(ValueError):
            self.palette.material('wall', dict(material='/Game/Bad', color='#000000'))
        with self.assertRaises(ValueError):
            self.palette.material('unknown', {})
        self.assertEqual(self.palette.instances, {})

    def test_component_isolation_and_restore(self):
        slots = [load_asset(finishes._MAT + name) for name in
                 ('MI_Rain_Tile_ar_ash', 'MI_Rain_Exterior', 'MI_Rain_Tile_ar_onyx',
                  'M_Rain_Glazing', 'M_Rain_Signs', 'M_Rain_Lumina', 'MI_Rain_White')]
        mesh = Mesh('test', slots)
        one, two = Component(mesh), Component(mesh)
        original = dict(material='original', color='#FFFFFF')
        self.assertEqual(self.palette.paint(one, original), 0)
        self.assertFalse(self.palette.instances)
        tint = dict(original, color='#8080FF')
        self.assertEqual(self.palette.paint(one, tint), 2)
        self.assertEqual(self.palette.paint(one, tint), 0)
        a = one.slots[0]
        self.assertIs(a['parent'], mesh.slots[0])
        self.assertAlmostEqual(a['Albedo Tint B'].g, .7 * .2158605)
        self.assertAlmostEqual(a['Albedo Tint A'].b, .8)
        self.assertEqual(self.palette.paint(one, dict(material='stone', color='#FF0000')), 2)
        self.assertIs(one.slots[0], one.slots[1])
        self.assertNotIn('Albedo Color B', one.slots[0])
        self.assertAlmostEqual(one.slots[0]['Albedo Tint B'].b, .20)
        self.assertAlmostEqual(one.slots[0]['Size A'], 400 / 160)
        self.assertEqual(one.slots[2:], mesh.slots[2:])
        self.assertEqual(self.palette.paint(one, tint), 2)
        self.assertIs(one.slots[0], a)
        self.assertEqual(two.slots, slots)
        self.assertEqual(self.palette.paint(one, original), 2)
        self.assertEqual(one.slots, slots)

    def test_preview_matches_original_ue_sections(self):
        """UE 实测 CSV 与 CB01 的原楼预览按材质槽逐段比对。合并的自发光叠片不重复计入。"""
        sections = defaultdict(dict)
        first = {}
        with (VERIFY/'materials.csv').open(encoding='utf-8-sig') as stream:
            paths = {row['material']: row['path'] for row in csv.DictReader(stream)}
        with (VERIFY/'sections.csv').open(encoding='utf-8-sig') as stream:
            for row in csv.DictReader(stream):
                name, part, mat = row['mesh'], row['part'], row['material']
                if first.setdefault(name, part) != part or mat == 'M_Rain_Lumina':
                    continue
                entry = sections[name].setdefault(int(row['section']), (mat, Counter()))
                self.assertEqual(entry[0], mat)
                entry[1][row['layer']] += int(row['triangles'])
        web = (ROOT/'Scripts/LevelControl/Web/city_original.js').read_text(encoding='utf-8')
        payload = json.JSONDecoder().raw_decode(web.split('const packed = ', 1)[1])[0]
        self.assertTrue(payload)
        for path, blob in payload.items():
            data = gzip.decompress(base64.b64decode(blob))
            magic, vertices, count = struct.unpack_from('<4sII', data)
            self.assertEqual(magic, b'CB01')
            roles = data[12 + vertices*12 + count*6 + 3::4]
            name = path.rsplit('.', 1)[1]
            groups = [entry for _,entry in sorted(sections[name].items())]
            mesh = Mesh(path, [(Instance if m.startswith('MI_') else Asset)(paths[m]) for m,_ in groups])
            paintable = {i for i, _, _ in self.palette._wall_slots(mesh)}
            offset = 0
            for i, (slot, layers) in enumerate(groups):
                n = sum(layers.values())
                encoded = roles[offset:offset+n]
                self.assertEqual(encoded.count(0x81), layers['B'] if i in paintable else 0, (name, slot, 'B'))
                self.assertEqual(encoded.count(1), layers['A'] if i in paintable else 0, (name, slot, 'A'))
                offset += n
            self.assertEqual(offset, count, name)


if __name__ == '__main__':
    unittest.main()
