"""P1 截面 → 同款 JS 配方 → Python 校验 → 预览/正式装配。隔离求解，不提交工作台。"""
from pathlib import Path
import copy
import json
import math
import subprocess
import sys
import unittest

ROOT=Path(__file__).resolve().parents[2]
SCR=ROOT/'Scripts/LevelControl'
sys.path[:0]=[str(SCR),str(ROOT/'Saved/Tools/Massing/py313')]
from shapely import Point,Polygon,box
from shapely.ops import unary_union
from shapely.affinity import translate
import numpy as np
import trimesh

import city_building
import city_mcp
import live_layout as ll
from mass_compile import compile_plan
from mass_exchange import site_for,request_for
import mass_plan
import mass_sections as ms

LOT=dict(id='m/03',positionCm=[-800,2400,-50],yawDegrees=31,
         polygonCm=[[-4000,-800],[2000,-800],[2000,5600],[-4000,5600]],frontageIndices=[0,1])
SITE=site_for(LOT,'city/sample')
ASSEMBLE="""
const R=require('./Web/city_recipe.js');
const fs=require('node:fs');
const {t,style}=JSON.parse(fs.readFileSync(0,'utf8'));
const b=R.create('city/sample',[0,0,0],[]);b.cityLotId=t.mass.siteId;
const s=R.init(b,[]);Object.assign(s.params,style);
const {model,state}=R.fromMass(b,s,t),c=R.compose(b,[],state,model);
R.validate(c);
const reopened=R.init(R.scan([c])[0],[c]);
require('node:assert/strict').deepEqual(reopened.mass,t.mass);
process.stdout.write(JSON.stringify(c));
"""


def read(shapes,options=None,**meta):
    model=dict(unit='m',objects=[dict(name='wing '+str(i),bands=[ms.poly_band(p,a,b)])
                                 for i,(p,a,b) in enumerate(shapes)],**meta)
    return compile_plan(SITE,model,options or {})


def build(t,style=None):
    p=subprocess.run([str(city_mcp._node()),'-e',ASSEMBLE],cwd=SCR,timeout=15,
                     input=json.dumps(dict(t=t,style=style or {})).encode(),capture_output=True)
    if p.returncode:
        raise ValueError(p.stderr.decode('utf-8','replace')[:1100])
    return json.loads(p.stdout)


class Plan(unittest.TestCase):
    def test_shapes(self):
        variants={
            'round':[(Point(0,0).buffer(600),0,1250)],
            'arcade':[(Point(0,0).buffer(850).difference(Point(0,0).buffer(350)),0,1520)],
            'court':[(box(-1200,-1000,1200,1000).difference(box(-480,-450,450,450)),0,1100)],
            'split':[(box(-1400,-1200,1400,1200),0,650),(box(-1100,-900,-200,890),650,2100),
                     (box(200,-800,1100,770),650,2700)],
            'L':[(box(-1400,-1000,500,1000).union(box(-500,-1000,1400,-200)),0,1200)],
            'cross':[(box(-1400,-400,1400,400),0,1100),(box(-400,-1500,400,1400),0,1850)],
            'slope':[(Polygon([(-980,-950),(50,-950),(550,-70),(900,1120),(-990,980)]),0,1200)]}
        for name,shapes in variants.items():
            with self.subTest(name=name):
                t=read(shapes)
                m=t['mass']
                c=build(t)
                self.assertEqual(c['cityForm']['priority'],'P1')
                self.assertEqual(c['cityForm']['interior'],'lobby')
                self.assertEqual(c['positionCm'][2],-50)
                self.assertAlmostEqual(c['sizeCm'][2],max(p[2] for p in shapes))
                self.assertEqual('entryChord' in m,name in ('round','arcade'))
                self.assertEqual(mass_plan.digest(c['cityMassing']),m['digest'])
                assembly=city_building.validate(c,c['sizeCm'])
                self.assertTrue(any('lobby' in row[0] for row in json.loads(assembly['modules'])))
                for preview in (False,True):
                    payload=ll.compile_scene({'components':[c]},preview=preview)
                    self.assertGreater(len(payload['parts']),0)
                    if preview:
                        self.assertTrue(any('/mass-' in p['id'] for p in payload['parts']))
                    else:
                        self.assertEqual(payload['cityBuildings'][c['id']]['count'],assembly['count'])
                for layer in m['tiers']:
                    z=(layer['baseCm']+layer['topCm'])/2
                    expected=unary_union([p for p,a,b in shapes if a<=z<=b])
                    filled=unary_union([Polygon(x) for x in layer['fillsCm']])
                    self.assertLess(expected.symmetric_difference(translate(filled,*m['offsetCm'])).area,.2)
                    # 模块化楼板由矩形和直角楔组成。检查每层真实面积和顶封板标高。
                    spans=json.loads(c['cityModules'])
                    caps=[v for v in spans if v[1]=='roof' and v[10]==layer['toFloor']]
                    self.assertTrue(caps)
                    self.assertAlmostEqual(max(v[5]+v[8]*.5 for v in caps),layer['topCm'],places=2)
                    for floor in range(layer['fromFloor'],layer['toFloor']+1):
                        slabs=[v for v in spans if '/slab/band' in v[0] and v[10]==floor]
                        self.assertTrue(slabs)
                        area=sum(v[6]*v[7]*(.5 if v[2]=='wedge' else 1) for v in slabs)
                        self.assertLess(abs(area-expected.area)/expected.area,.0001)
                if name=='split':
                    self.assertEqual([len(k['regions']) for k in m['tiers']],[1,2,1])
                if name=='court':
                    self.assertEqual(len(m['tiers'][0]['regions'][0]['ringsCm']),2)

    def test_placement_and_caps(self):
        rect=box(0,-600,1000,600)
        t=read([(rect,100,890),(box(100,-500,900,500),890,1935),(box(200,-300,800,300),1935,2550)],
               {'ground':True,'yawDegrees':90,'xCm':80,'yCm':-120})
        a=math.radians(31)
        x,y,z=t['positionCm']
        self.assertAlmostEqual(x,-800+80*math.cos(a)-380*math.sin(a),places=3)
        self.assertAlmostEqual(y,2400+80*math.sin(a)+380*math.cos(a),places=3)
        self.assertEqual(z,-50)
        self.assertEqual(t['mass']['levelsCm'],[0,440,790,1138.33333,1486.66667,1835,2142.5,2450])
        self.assertEqual(t['mass']['offsetCm'],[80,380])
        c=build(t,{'interior':'shop','window':'ribbon'})
        self.assertTrue(any('/shop/' in x[0] for x in json.loads(c['cityModules'])))
        self.assertEqual(c['cityForm']['window'],'ribbon')

    def test_reject_or_retain(self):
        base=box(-900,-700,900,700)
        for shapes,meta,error in [
            ([(base,0,650)],{'siteId':'other'},'另一个地块'),
            ([(base,0,650)],{'stamp':'old'},'边界已变化'),
            ([(base,0,240)],{},'无法容纳楼层'),
            ([(base,0,800),(base,900,2000)],{},'没有支撑'),
            ([(base,0,800),(box(1200,1000,1800,1600),800,1500)],{},'悬空'),
            ([(base,0,32000)],{},'40 层'),
            ([(base,25,725)],{},'最低面'),
            ([(box(-800,-1400,550,3700),0,650)],{},'越过用地边界'),
            ([(box(0,0,420,500),0,650)],{},'宽深')]:
            with self.subTest(error=error),self.assertRaisesRegex(ValueError,error):
                read(shapes,**meta)
        t=read([(base,0,400),(base,400,800)])
        self.assertEqual(len(t['mass']['tiers']),1)
        self.assertEqual(t['objects'],2)
        self.assertEqual(t['mass']['levelsCm'][-1],800)
        c=build(t)
        for k,value in [('siteId','wrong'),('levelsCm',[0,600]),('widthCm',501),('offsetCm',[100,100])]:
            bad=copy.deepcopy(c)
            bad['cityMassing'][k]=value
            with self.subTest(key=k),self.assertRaises(ValueError):
                city_building.validate(bad,bad['sizeCm'])
        bad=copy.deepcopy(c)
        bad['cityEntranceCm'][1]+=100
        with self.assertRaisesRegex(ValueError,'入口'):
            city_building.validate(bad,bad['sizeCm'])

    def test_stamp_and_rules(self):
        self.assertEqual(SITE['stamp'],site_for(dict(LOT,positionCm=[-800,2400,150]),'city/sample')['stamp'])
        self.assertNotEqual(SITE['stamp'],site_for(dict(LOT,yawDegrees=30),'city/sample')['stamp'])
        draft=dict(draftId='stub',revision=1,objects={},streetReview=dict(lots=[LOT]))
        data=dict(action='export',draftId='stub',revision=1,anchorId='city/sample',priority='P1',lotId=LOT['id'],format='3dm')
        self.assertEqual(request_for(draft,data)['site']['stamp'],SITE['stamp'])
        for key,value in [('priority','P3'),('draftId','other'),('lotId','m/02'),('format','stl'),('revision',2)]:
            with self.subTest(key=key),self.assertRaises(ValueError):
                request_for(draft,dict(data,**{key:value}))

    def test_closed_mesh_rules(self):
        ring=trimesh.creation.annulus(340,690,height=450,sections=32)
        self.assertEqual(len(ms.slice_triangles(ring.vertices,ring.faces)[0]['ringsCm']),2)
        with self.assertRaisesRegex(ValueError,'未闭合'):
            ms.slice_triangles(ring.vertices,ring.faces[:-1])
        boxmesh=trimesh.creation.box([850,920,900])
        coords=boxmesh.vertices.copy()
        coords[coords[:,2]>0,0]+=120
        with self.assertRaisesRegex(ValueError,'倾斜墙面'):
            ms.slice_triangles(coords,boxmesh.faces)
        coords[0,2]=np.nan
        with self.assertRaisesRegex(ValueError,'顶点'):
            ms.slice_triangles(coords,boxmesh.faces)


if __name__=='__main__':
    unittest.main()
