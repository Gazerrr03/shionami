"""网页模型到 UE 装配的离线测试。全部模型仅留在内存，不读写工作台草案。"""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'Scripts/LevelControl'))
sys.path.insert(0,str(ROOT/'Tests/CityEditor'))
import city_building as building
import city_envelope as envelope
from test_finishes import engine,finishes,source


def samples():
    js="""
const R=require('./Scripts/LevelControl/Web/city_recipe.js'),
  S=require('./Scripts/LevelControl/Web/city_skins.js'),F=require('./Scripts/LevelControl/Web/city_roof.js');
const fixtures={};
for(const id of ['legacy','garden','equipment','mass','mask','parcel']){
  const members=id==='mass'?[require('./Tests/CityEditor/plan_fixture.json')]:[];
  const b=members.length?R.scan(members)[0]:id==='parcel'?R.createOnLot('qa/parcel',{
    id:'testLot',positionCm:[0,0,0],sizeCm:[3800,2600],yawDegrees:0,
    polygonCm:[[-1900,-1300],[1520,-1300],[1900,-820],[1400,1300],[-1840,1120]]
  }):R.create('qa/envelope',[0,0,0],[]);
  if(!members.length)Object.assign(b.params,{priority:'P2',widthCm:2800,depthCm:4900,floors:5,
    use:'shop',corner:'round',corners:'all',entryWidthCm:230,annex:'back',annexFloors:2,
    annexDepthCm:900,facadeFinish:'street'});
  const s=R.init(b,members),list=S.list(s),faces=[];
  s.nightPercent=100;
  if(id!=='legacy'&&id!=='mask')for(const [i,item] of list.entries()){
    const face={...S.defaults(item),material:['metal','oak','stone','concrete','brick'][i%5],color:'#c0FeaE'};
    if(!item.finishOnly&&!members.length&&['front','right','left','annex_front'].includes(item.id)){
      Object.assign(face,{kind:id==='garden'?'walk':'balcony',feature:['fins','band','shade','frame'][i%4],
        window:'ribbon',rail:'glass'});
      if(item.id==='annex_front')face.fromFloor=2;
      if(item.id==='right'){
        faces.push({...face,fromFloor:1,toFloor:1,kind:'plain',material:'brick',window:'solid'});
        face.fromFloor=2;
      }
    }
    faces.push(face);
  }
  if(id!=='legacy')s.envelope={version:1,faces,openings:{fromFloor:3,widthPct:78,heightPct:64,
     offsetX:70,offsetY:-20,style:'double'}};
  if(!['legacy','mask'].includes(id)){
    const roof=F.defaults(id==='equipment'?'equipment':'garden');
    if(id==='equipment') Object.assign(roof,{offsetX:-30,offsetY:40,heightCm:280,material:'oak',color:'#88705a'});
    s.envelope.roof=roof;
  }
  const c=R.compose(b,members,s,R.solve(s));
  R.validate(c);fixtures[id]=c;
}
process.stdout.write(JSON.stringify(fixtures));
"""
    result=subprocess.run(['node','-e',js],cwd=ROOT,capture_output=True)
    if result.returncode:
        raise RuntimeError(result.stderr.decode('utf8','replace')[-2100:])
    return json.loads(result.stdout)


def validate(c):
    return building.validate(c,c['sizeCm'])


def resign(c):
    c['cityShapeKey']=c['cityShapeKey'].split('|env=')[0]+envelope.signature(c,c['cityForm'])
    return c


class EnvelopeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.samples=samples()

    def test_signed_replay(self):
        for case,c in self.samples.items():
            with self.subTest(case=case):
                spec=validate(c)
                rows=json.loads(c['cityModules'])
                self.assertEqual(len(rows)+spec['rooms'],spec['count'])
                if case=='legacy':
                    self.assertNotIn('|env=',c['cityShapeKey'])
                    self.assertNotIn('openings',spec)
                    continue
                self.assertTrue(c['cityShapeKey'].endswith(envelope.signature(c,c['cityForm'])))
                self.assertEqual(spec['openings'],c['cityEnvelope']['openings'])
                if case=='mask':continue
                self.assertTrue(any('/crown/' in row[0] for row in rows))
                self.assertTrue(any(role.startswith('env_') for role in spec['roles']))
                if case in ('equipment','garden'):
                    self.assertTrue(any('annex/f2/env/annex_front/' in row[0] for row in rows))
                    self.assertTrue(any('/corner3/' in row[0] and row[1]=='env_stone_C0FEAE' for row in rows))
                    self.assertTrue(any(r[0].startswith('main/f1/right/') and r[1]=='env_brick_C0FEAE' for r in rows))
                    self.assertTrue(any(r[0].startswith('main/f2/right/') and r[1]=='env_oak_C0FEAE' for r in rows))
                    self.assertTrue(any('/env/' in r[0] and r[1]=='glass' and r[11] for r in rows))
                    self.assertFalse(any('/env/' in k for k,*_ in building.apertures(rows)))

    def test_openings_only_affect_selected_rooms(self):
        before,after=[validate(self.samples[k]) for k in ('legacy','mask')]
        self.assertEqual(before['roles'],after['roles'])
        self.assertEqual(before['rooms'],after['rooms'])
        marked=plain=0
        for a,b in zip(json.loads(before['modules']),json.loads(after['modules']),strict=True):
            if b[1]=='room' and b[10]>=3:
                marked+=1
                self.assertAlmostEqual(b[13],a[13]+1.)
                self.assertTrue(1.1<b[13]<=2.)
                a[13]=b[13]
            elif b[1]=='room':
                plain+=1
                self.assertLess(b[13],1.1)
            self.assertEqual(a,b)
        self.assertGreater(min(marked,plain),0)
        dark=validate(dict(self.samples['mask'],cityNight=0))
        self.assertNotIn('room',dark['roles'])
        self.assertEqual(dark['rooms'],0)
        self.assertEqual(validate(self.samples['legacy']),before)

    def test_scope_and_signature(self):
        house=self.samples['garden']
        for grade in ('P3',None):
            with self.assertRaises(ValueError):
                envelope.signature(house,dict(house['cityForm'],priority=grade))
        with self.assertRaises(ValueError):
            envelope.signature(dict(house,cityDetail={'mode':'complete'}),house['cityForm'])
        with self.assertRaises(ValueError):
            building.check_ownership([dict(house,kind=building.KIT)])
        draft=deepcopy(house)
        draft['cityEnvelope']['roof']['offsetX']=11
        with self.assertRaisesRegex(ValueError,'不一致'):
            validate(draft)
        del draft['cityEnvelope']
        with self.assertRaisesRegex(ValueError,'缺少'):
            validate(resign(draft))

    def test_invalid_parameters(self):
        for section,fields in (
            ('faces',[('id','fake'),('id','a'*33),('material','fake'),('window','hall'),('color','#eeee'),
                      ('fromFloor',False),('toFloor',6),('startPct',90),('railCm',95.5),('extra',0)]),
            ('roof',[('count',25),('heightCm',101),('mode','green'),('offsetX',101),('screen',1),('coverage',34)]),
            ('openings',[('style','other'),('fromFloor',1),('fromFloor',6),('offsetX',-101),('widthPct',9),
                         ('heightPct',101),('offsetY',1.5),('extra',0)])):
            for k,v in fields:
                with self.subTest(section=section,key=k,value=v),self.assertRaises(ValueError):
                    c=deepcopy(self.samples['garden'])
                    obj=c['cityEnvelope'][section]
                    (obj[0] if section=='faces' else obj)[k]=v
                    validate(resign(c))
        c=deepcopy(self.samples['garden'])
        c['cityEnvelope']['faces'].append(c['cityEnvelope']['faces'][0])
        with self.assertRaisesRegex(ValueError,'重叠'):
            validate(resign(c))

    def test_tampered_geometry(self):
        for fragment,col,value in (('/crown/deck',3,3500),('/crown/bed1/body',1,'env_brick_555555'),
                                   ('/crown/bed1/body',11,False),('/crown/bed1/body',8,120),
                                   ('/f2/env/right/',5,120),('/f2/env/right/',7,100),
                                   ('/f2/env/right/',10,1),('/env/right/',1,'env_oak_112233'),
                                   ('/env/right/',1,'env_stone_ffffff'),('/env/right/',1,'env_tile_000000')):
            with self.subTest(fragment=fragment,col=col),self.assertRaises(ValueError):
                c=deepcopy(self.samples['garden'])
                rows=json.loads(c['cityModules'])
                next(r for r in rows if fragment in r[0])[col]=value
                c['cityModules']=json.dumps(rows)
                validate(c)

    def test_existing_indoor_names_are_not_reserved(self):
        # 旧楼层平面的合法 ID 不与立面字段冲突。
        names=['main/f1/plan/'+key+'/finish' for key in ('env','crown')]
        envelope.check({}, {}, json.dumps([[name,'zone_stone'] for name in names]))
        with self.assertRaises(ValueError):
            envelope.check({}, {}, r'[[ "main\/f1\/env\/right\/right\/returnL","wall" ]]')

    def test_world_projection_and_mask_reuse(self):
        with patch.dict(sys.modules,unreal=engine,city_finishes=finishes):
            surfaces=source(ROOT/'Content/Python/gray_finishes.py')
        palette=finishes.CityPalette(None)
        for kind in envelope.MATERIALS:
            role='env_'+kind+'_B5845C'
            mid=surfaces.envelope_material(palette,role)
            self.assertIs(mid,surfaces.envelope_material(palette,role))
            self.assertEqual(mid['parent'].path,finishes._PROJECTED)
            self.assertAlmostEqual(100/mid['Size A'],180 if kind=='oak' else finishes._FINISHES[kind].period_cm)
            self.assertTrue(all(mid[k+' A'] for k in ('Albedo Color','Normal','MaskORM','Albedo Tint')))
            if kind=='oak':self.assertIs(mid,surfaces.material(palette,'zone_wood'))
        self.assertEqual(len(palette.instances),5)
        opening=self.samples['mask']['cityEnvelope']['openings']
        m=surfaces.opening_material(palette,opening)
        self.assertEqual(m['parent'].path,finishes._CE+'M_CE_OpeningInterior')
        self.assertIs(m,surfaces.opening_material(palette,dict(opening,fromFloor=4)))
        self.assertIsNot(m,surfaces.opening_material(palette,dict(opening,style='single')))
        self.assertEqual([m['Mask'+k] for k in ('Width','Height','X','Y','Style')],[.78,.64,.7,-.2,1.])


if __name__=='__main__':
    unittest.main()
