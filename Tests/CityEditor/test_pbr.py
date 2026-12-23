"""py -3 -B Tests/CityEditor/test_pbr.py。可设 LL_CITY_QA 复核完成的 UE 报告和磁盘包。"""
import json
import os
import unittest
from importlib.util import find_spec, module_from_spec, spec_from_file_location
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
spec = spec_from_file_location('build_pbr', ROOT/'ArtSource/CityEditor/build_pbr_ue.py')
build = module_from_spec(spec)
spec.loader.exec_module(build)


class TestPbr(unittest.TestCase):
    @unittest.skipUnless(find_spec('PIL'), '通道读回需要 Pillow，请使用 py -3')
    def test_channels(self):
        """原烘焙 AO 逐像素保留。条带不能上下颠倒或在边界处错行。"""
        from PIL import Image
        concrete, trim = list(build.pack_sources())
        name, image, source, rule = concrete
        self.assertEqual(name, 'T_CE_Concrete_ORM')
        self.assertEqual(rule['periodCm'], 400)
        with Image.open(source) as old:
            for channel in 'RG':
                self.assertEqual(image.getchannel(channel).tobytes(), old.getchannel(channel).tobytes())
        self.assertEqual(image.getchannel('B').getextrema(), (0, 0))
        name, image, source, rule = trim
        self.assertEqual(name, 'T_CE_CityTrim_ORM')
        self.assertEqual(rule['uv'], '原始 UV0')
        with Image.open(source) as old:
            self.assertEqual(image.getchannel('R').tobytes(), old.getchannel('R').tobytes())
        ends = [384, 704, 960, 1216, 1408, 1600, 1728, 1856, 2048]
        self.assertEqual([row[0] for row in build.BANDS], ends)
        for y0, y1, band in zip([0]+ends[:-1], ends, build.BANDS):
            _, g, b = image.crop((0, y0, image.width, y1)).getextrema()
            self.assertEqual(g, (round(255*band[2]),)*2)
            self.assertTrue(0 < g[0] < 255)
            self.assertEqual(b, (255, 255) if 960 <= y0 < 1408 else (0, 0))

    @unittest.skipUnless(os.environ.get('LL_CITY_QA'), '仅对已完成隔离验收的 QA 运行')
    def test_ue_evidence(self):
        qa = Path(os.environ['LL_CITY_QA'])
        out = qa/'Saved/CityEditor/Finishes'
        before, generated, after, palette = (
            json.loads((out/(name+'.json')).read_text(encoding='utf-8'))
            for name in ('PBRBefore', 'PBRBuild', 'PBRAfter', 'Palette'))
        for result in (before, generated, after, palette):
            self.assertTrue(result['ok'])
            self.assertEqual(result['engine'], after['engine'])
        self.assertTrue(after['engine'].startswith('5.9.'))
        self.assertEqual(palette['roles'], 14)
        self.assertEqual(set(palette['finishes']), {'concrete','metal','stone','brick'})
        # 初版隔离机随后装入 V2 视差窗与 V3 调色脚本。旧签收单只和当时的发布单核对，
        # 现有盘上文件则同时核对独立的后续 UE 回读和主工程，避免把跨版差异当成损坏。
        reports = ROOT/'Docs/Validation/CityEditor'
        first = json.loads((reports/'PBRRelease.json').read_text(encoding='utf-8-sig'))
        latest = json.loads((reports/'V3/Workbench/Palette.json').read_text(encoding='utf-8-sig'))
        self.assertTrue(latest['ok'])
        self.assertEqual(first['engine'], palette['engine'])
        self.assertEqual(latest['engine'], palette['engine'])
        self.assertEqual(palette['sha256'], first['palette'])
        runtime = json.loads((reports/'FacadeGlass/Runtime.json').read_text(encoding='utf-8'))
        self.assertEqual(latest['sha256'], runtime['city_finishes']['before'])
        self.assertEqual(runtime['city_finishes']['after'],build.digest(ROOT/'Content/Python/city_finishes.py'))
        self.assertEqual(latest['roles'], palette['roles'])
        self.assertEqual(set(latest['finishes']), set(palette['finishes']))
        self.assertEqual(after['hashes'], generated['hashes'])
        self.assertEqual(set(after['existingDiff']), set(before['plannedExisting']))
        self.assertEqual(set(after['protected']), set(before['protected']))
        for path in before['protected']:
            self.assertEqual(after['hashes'][path], before['hashes'][path], path)
        packages = dict(after['hashes'])
        if (out/'InteriorV2.json').is_file():
            actual = json.loads((out/'InteriorV2.json').read_text(encoding='utf-8-sig'))
            room = json.loads((reports/'V2/InteriorBuild.json').read_text(encoding='utf-8-sig'))
            self.assertEqual(actual, room)
            self.assertTrue(room['ok'])
            self.assertEqual(room['engine'], palette['engine'])
            asset = '/Game/AI_layout/CityEditor/M_CityEditor_Interior'
            self.assertEqual(room['asset'], asset)
            self.assertEqual(packages[asset], first['protected'][asset[6:]+'.uasset'])
            self.assertEqual(room['packageSHA256'], build.digest(ROOT/'Content'/(asset[6:]+'.uasset')))
            packages[asset] = room['packageSHA256']
            self.assertEqual(latest['sha256'], build.digest(qa/'Content/Python/city_finishes.py'))
        else:
            self.assertEqual(first['palette'], build.digest(qa/'Content/Python/city_finishes.py'))
        for group in (packages, {p:t['sha256'] for p,t in after['textures'].items()}):
            for path, digest in group.items():
                self.assertTrue(path.startswith('/Game/'))
                self.assertEqual(digest, build.digest(qa/'Content'/(path[6:]+'.uasset')), path)
        for name, info in after['channels'].items():
            self.assertEqual(info['sourceSHA256'], build.digest(build.ART/info['source']))
            self.assertEqual(info['sha256'], build.digest(out/(name+'.png')))


if __name__ == '__main__':
    unittest.main()
