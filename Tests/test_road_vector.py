"""本地真实文件回归，使用独立 Python 解析进程和实际路网计算，无需 UE。"""
import base64
import io
import json
import math
from pathlib import Path
import sys
import unittest
import zipfile

ROOT=Path(__file__).resolve().parents[1]
sys.path[:0]=[str(ROOT/p) for p in ('Scripts/LevelControl','Saved/Tools/RoadVectors/py313','Saved/Tools/Massing/py313')]
import road_vector
import street_rules
SAMPLES=ROOT/'Examples'/'Roads'
DWG=Path('E:/CAD2020/AutoCAD 2020/Sample/Sheet Sets/Architectural/Res/Structural Base1.dwg')


def run(name,raw=None,action='build',**kwargs):
    if raw is None:
        raw=(SAMPLES/name).read_bytes()
    return road_vector.dispatch(dict(name=name,file=base64.b64encode(raw).decode(),action=action,**kwargs))


def local(lines,**kw):
    raw=json.dumps(dict(type='MultiLineString',coordinates=lines)).encode()
    return run('sample.geojson',raw,coordinates='local',**kw)


class TestImport(unittest.TestCase):
    def test_examples(self):
        for name,cm,kind in [('ArcCrossing.dxf',.1,'cross'),('Boulevard.svg',100,'cross'),
                             ('Intersection.geojson',100,'branch')]:
            with self.subTest(name=name):
                info=run(name)
                self.assertEqual(info['unitCm'],cm)
                self.assertEqual(info['count'],2)
                self.assertEqual(info['junctionCount'],1)
                self.assertFalse(info['overLimit'])
                check=street_rules.generate(dict(network=True,version=1,roads=info['roads']),[])
                self.assertEqual(check['junctions'][0]['type'],kind)
                if kind=='cross':
                    self.assertIn('c1',info['roads'][0])
                else:
                    self.assertEqual(info['geoOrigin'],[121.4682,31.235])
                    self.assertAlmostEqual(info['sourceBounds'][2],152.43,places=2)

    def test_layer_and_transform(self):
        info=run('Boulevard.svg',layers=['MAIN'],originMode='first',yawDegrees=90,anchorCm=[150,-750,200],scale=.5)
        road=info['roads'][0]
        self.assertEqual(road['a'],[150,-750,200])
        self.assertEqual(road['b'],[150,6250,200])
        self.assertEqual(road['c1'],[-750,1250,200])
        self.assertEqual(info['selectedCount'],1)
        self.assertEqual(len(info['features']),2)

    def test_3dm(self):
        import rhino3dm as rh
        model=rh.File3dm()
        model.Settings.ModelUnitSystem=rh.UnitSystem.Meters
        pts=[rh.Point3d(x,y,0) for x,y in [(0,0),(20,10),(40,10),(60,0)]]
        model.Objects.AddCurve(rh.Curve.CreateControlPointCurve(pts,3))
        row=run('model.3dm',base64.b64decode(model.Encode()),originMode='source')['roads'][0]
        self.assertEqual(row['c1'],[2000,1000,0])
        self.assertEqual(row['c2'],[4000,1000,0])

    @unittest.skipUnless(DWG.is_file(),'未安装 AutoCAD 本地示例')
    def test_real_dwg(self):
        raw=DWG.read_bytes()
        info=run(DWG.name,raw,'inspect')
        self.assertEqual(info['unit'],'in')
        self.assertGreater(info['selectedCount'],100)
        feature=max((f for f in info['features'] if len(f['points'])==2),key=lambda r:math.dist(*r['points']))
        row=run(DWG.name,raw,ids=[feature['id']],originMode='first')['roads'][0]
        self.assertEqual(row['a'],[0,0,0])
        self.assertAlmostEqual(math.dist(row['a'],row['b']),math.dist(*feature['points'])*2.54,places=4)

    def test_shp_zip(self):
        import shapefile
        raw=io.BytesIO()
        with shapefile.Writer(shp=raw,dbf=io.BytesIO(),shx=io.BytesIO(),shapeType=3) as w:
            w.field('road','C')
            w.line([[[0,0],[50,0],[90,0]]])
            w.record('MAIN')
        src=io.BytesIO()
        with zipfile.ZipFile(src,'w') as archive:
            archive.writestr('region/Main.shp',raw.getvalue())
        for name,data in [('route.shp',raw.getvalue()),('roads.zip',src.getvalue())]:
            row=run(name,data)['roads'][0]
            self.assertEqual(math.dist(row['a'],row['b']),9000)

    def test_gpx_kml(self):
        gpx=b'<gpx><trk><trkseg><trkpt lat="31" lon="121"/><trkpt lat="31" lon="121.0005"/></trkseg></trk></gpx>'
        kml=b'<kml><Placemark><LineString><coordinates>121,31,0 121.0005,31,0</coordinates></LineString></Placemark></kml>'
        self.assertEqual(run('route.gpx',gpx)['roads'],run('route.kml',kml)['roads'])

    def test_road_mark_preview(self):
        # 标线保留闭合部分与短线，按 ID 单选中心线时没有误入路网。
        data=b'<svg xmlns="http://www.w3.org/2000/svg"><g id="ROAD_MARK"><path id="STOP" d="M0 0 L1 0 L1 1 Z"/><line id="ZEBRA" x1="3" y1="2" x2="4" y2="2"/></g><line x2="80"/></svg>'
        info=run('mark.svg',data,'inspect')
        shape=info['features'][0]
        self.assertEqual(shape['points'][0],shape['points'][-1])
        self.assertEqual(shape['layer'],'ROAD_MARK')
        self.assertEqual(shape['name'],'STOP')
        self.assertEqual(info['selectedCount'],3)
        self.assertEqual(run('mark.svg',data,ids=['v3'],unit='m')['count'],1)

    def test_join_filter_and_limit(self):
        data=[[(0,0),(50,0)],[(50,0),(0,0)],[(50.02,0),(110,0)],[(65,.04),(65,60)]]
        info=local(data,toleranceCm=5)
        self.assertEqual(info['count'],2)
        self.assertEqual(info['junctionCount'],1)
        data=[[(i*50,0),(i*50,60)] for i in range(19)]
        response=local(data)
        self.assertTrue(response['overLimit'])
        self.assertEqual(response['count'],19)
        self.assertEqual(response['roads'],[])
        self.assertEqual(local(data,ids=['v1','v2'])['count'],2)

    def test_bad_inputs(self):
        for kind,bad in [('svg',b'<!DOCTYPE x [<!ENTITY x SYSTEM "file:///absent">]><svg>&x;</svg>'),
                         ('dwg',b'Fake'),('zip',b'bad')]:
            with self.assertRaises(ValueError):
                run('bad.'+kind,bad)
        with self.assertRaises(ValueError):
            road_vector.dispatch(dict(action='inspect',name='E:/absent',file='!!'))
        with self.assertRaisesRegex(ValueError,'4 米'):
            local([[(0,0),(2,0)]])


if __name__=='__main__':
    unittest.main(verbosity=2)
