"""按发布顺序核对当前工程的立面、视差窗与原有保护材质。无需启动 UE。"""
import hashlib
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
REPORTS = ROOT / 'Docs/Validation/CityEditor'


def read(rel):
    return json.loads((REPORTS / rel).read_text(encoding='utf-8-sig'))


def digest(path):
    with path.open('rb') as handle:
        return hashlib.file_digest(handle, 'sha256').hexdigest()


def package(asset):
    if not asset.startswith('/Game/'):
        raise ValueError(asset)
    return 'Content/' + asset[6:].split('.')[0] + '.uasset'


class TestPbrRelease(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = read('PBRRelease.json')
        cls.marso = read('V2/Marso.json')
        cls.rooms = read('V2/InteriorBuild.json')
        cls.palette = read('V3/Workbench/Palette.json')
        cls.runtime = read('FacadeGlass/Runtime.json')
        cls.new_palette = read('FacadeGlass/Palette.json')
        cls.glass = read('FacadeGlass/Glass.json')
        cls.textures = read('FacadeGlass/Textures.json')

    def test_packages(self):
        # 先核对覆盖范围，避免新清单意外替换受保护的其他资产。
        base = {'Content/'+key: value for key, value in self.base['packageHashes'].items()}
        protected = {'Content/'+key: value for key, value in self.base['protected'].items()}
        marso = self.marso['files']
        room = package(self.rooms['asset'])
        self.assertEqual(self.marso['scope'], 'published')
        self.assertEqual(base.keys() & marso.keys(),
                         {package(v['mesh']) for v in self.marso['modules'].values()})
        self.assertEqual(protected.keys() & marso.keys(),
                         {'Content/SenseiMaterials/Materials/M_BlendMaster.uasset'})
        self.assertEqual(room, 'Content/AI_layout/CityEditor/M_CityEditor_Interior.uasset')
        self.assertIn(room, protected)
        self.assertNotIn(room, marso)
        self.assertTrue(base.keys().isdisjoint(protected))
        current = {**protected, **base, **marso, room: self.rooms['packageSHA256']}
        self.assertEqual(len(current), 118)
        panels=read('V5/Panels.json')
        key='Content/SenseiMaterials/Materials/M_BlendMaster.uasset'
        self.assertTrue(panels['ok'] and panels['verifyOnly'] and panels['scope']=='published')
        self.assertEqual(panels['previousMaster'],current[key])
        self.assertEqual(panels['switch'],dict(parameter='UseInteriorPanelUV',defaultValue=False,
                        marsoUV=1,defaultUV=0,perInstance=['scaleU','scaleV','offsetU','offsetV']))
        self.assertEqual(set(current)&set(panels['files']),{key})
        self.assertEqual(self.runtime['interior_finishes']['before'],panels['runtimeSHA256'])
        for name,item in self.runtime.items():
            self.assertEqual(digest(ROOT/'Content/Python'/(name+'.py')),item['after'])
        current.update(panels['files'])
        self.assertEqual(len(current),133)
        changes=read('FacadeGlass/Packages.json')
        self.assertEqual(len(changes),58)
        self.assertEqual(sum(r['before'] is not None for r in changes.values()),28)
        self.assertEqual(current.keys() & changes.keys(),{package(k) for k in self.glass['parents']})
        checked={package(k):v for r in [self.glass,self.textures] for k,v in r['hashes'].items()}
        self.assertEqual(checked,{k:v['after'] for k,v in changes.items()})
        for name in current.keys() & changes.keys():
            self.assertEqual(current[name],changes[name]['before'])
        current.update(checked)
        self.assertEqual(len(current),187)
        for name, expected in current.items():
            with self.subTest(asset=name):
                path = (ROOT / name).resolve()
                self.assertTrue(path.is_relative_to(ROOT/'Content'))
                self.assertEqual(digest(path), expected)

    def test_glass_and_seams(self):
        for record in [self.glass,self.new_palette,self.textures]:
            self.assertTrue(record['ok'])
            self.assertEqual(record['engine'],self.palette['engine'])
        self.assertEqual(len(self.glass['parents']),4)
        self.assertEqual(len(self.glass['meshes']),23)
        self.assertEqual(len(self.glass['instances']),5)
        for info in self.glass['parents'].values():
            self.assertIn('MSM_THIN_TRANSLUCENT',info['lit'])
            self.assertIn('TLM_SURFACE_PER_PIXEL_LIGHTING',info['lighting'])
            self.assertTrue(info['ssr'] and info['ism'])
            self.assertLess(info['ports']['OPACITY']['value'],.04)
        source=ROOT/'ArtSource/CityEditor/FacadePBR'
        self.assertFalse(self.textures['build'])
        self.assertEqual(len(self.textures['maps']),24)
        for name,r in self.textures['maps'].items():
            self.assertEqual(r['size'],1024 if 'Trim' in name else 2048)
            self.assertEqual(r['srgb'],name.endswith('_BC'))
            self.assertEqual(digest(source/'Maps'/(name+'.png')),r['source'])
            self.assertIn('TC_NORMALMAP' if name.endswith('_N') else 'TC_BC7',r['compression'])
        for key,cm in [('Brick',192),('Stone',160),('Concrete',240),('Metal',200)]:
            tile=read(source/'Audit'/(key+'.json'))
            self.assertFalse(tile['warnings'])
            self.assertEqual(tile['size'],2048)
            self.assertEqual(tile['tier'],'A')
            trim=read(source/'Audit'/(key+'TrimAudit.json'))
            self.assertFalse([r for r in trim['watch'] if r[2]<=3])
            self.assertEqual(len(trim['rows']),6)
            self.assertTrue(trim['channels']['Atlas/Normal_GL.png']['flipG'])
            info=self.new_palette['finishes'][key.lower()]
            self.assertAlmostEqual(info['sizeA'],100/cm,places=5)
            self.assertAlmostEqual(info['facadeTilingA'],400/cm,places=5)
            self.assertEqual(info['textures'],['T_FP_'+key+'_'+m for m in ['BC','N','ORM']])

    def test_materials(self):
        for record in (self.base, self.marso, self.rooms, self.palette):
            self.assertEqual(record['engine'], self.palette['engine'])
        self.assertTrue(self.palette['engine'].startswith('5.9.'))
        self.assertTrue(self.rooms['ok'] and self.palette['ok'])
        self.assertEqual(self.runtime['city_finishes']['before'],self.palette['sha256'])
        self.assertEqual(self.runtime['city_finishes']['after'],self.new_palette['sha256'])
        self.assertEqual(self.new_palette['roles'],14)
        self.assertEqual(self.new_palette['uniqueMIDs'],53)
        self.assertEqual(digest(ROOT/'ArtSource/CityEditor/CityInterior.hlsl'), self.rooms['shaderSHA256'])
        self.assertEqual(digest(ROOT/'ArtSource/CityInteriorsV2/T_InteriorAtlasV2.tga'), self.rooms['sourceV2'])
        self.assertEqual(package(self.palette['room']), package(self.rooms['asset']))
        self.assertEqual(self.palette['roles'], 14)
        self.assertEqual(self.palette['uniqueMIDs'], 36)
        self.assertEqual(set(self.palette['finishes']), {'stone', 'metal', 'brick', 'concrete'})
        for values in self.palette['finishes'].values():
            self.assertEqual(len(set(values['textures'])), 3)
            self.assertEqual(len(set(values['trimMaps'])), 3)
        self.assertEqual(len(self.marso['modules']), 14)
        for key, module in self.marso['modules'].items():
            with self.subTest(module=key):
                self.assertEqual(module['source']['id'], key)
                self.assertEqual(module['source']['normal'], 'DirectX')
                self.assertEqual(set(module['source']['sha256']), {'BC', 'N', 'ORM'})
                self.assertEqual({t.rsplit('_', 1)[1] for t in module['used']}, {'BC', 'N', 'ORM'})
                for asset in [module['path'], module['mesh'], *module['used']]:
                    self.assertIn(package(asset), self.marso['files'])
                self.assertLess(max(module['maxStretch']), 1.001)


if __name__ == '__main__':
    unittest.main()
