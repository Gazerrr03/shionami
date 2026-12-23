"""以网页的实际装配结果检查构件、色带、窗片和碰撞，全程仅在内存生成样例。"""
from copy import deepcopy
import json
import subprocess
import unittest

from test_city_envelope import ROOT, building, envelope, resign, validate


def samples():
    js="""
const R=require('./Scripts/LevelControl/Web/city_recipe.js'),
  S=require('./Scripts/LevelControl/Web/city_skins.js');
global.window=global;
require('./Scripts/LevelControl/Web/city_pbr.js');
const out={};
for(const name of ['mix','mass','wing','zones','off','slope']){
  const members=name==='mass'?[require('./Tests/CityEditor/plan_fixture.json')]:[];
  const b=members.length?R.scan(members)[0]:name==='slope'?R.createOnLot('qa/parcel',{
    id:'testLot',positionCm:[0,0,0],sizeCm:[3800,2600],yawDegrees:0,
    polygonCm:[[-1900,-1300],[1520,-1300],[1900,-820],[1400,1300],[-1840,1120]]
  }):R.create('qa/parts',[0,0,0],[]);
  if(!members.length)Object.assign(b.params,{priority:'P2',widthCm:4200,depthCm:2400,floors:6,
    corner:name==='zones'?'round':'square',corners:'all',window:'grid',recess:'none',
    annex:name==='wing'?'back':'none',annexFloors:2,annexWidthCm:1400,annexDepthCm:900,
    use:'office',facadeFinish:'street'});
  const s=R.init(b,members),list=S.list(s);
  s.nightPercent=100;
  function defaults(id){return S.defaults(list.find(f=>f.id===id));}
  function piece(id,uid,kind,fromFloor,toFloor,startPct,endPct,opts={}){
    return {...defaults(id),uid,kind,name:'窗墙 '+uid,enabled:true,fromFloor,toFloor,startPct,endPct,...opts};
  }
  const faces=[],pieces=[],zones=[
    {id:'podium',fromFloor:1,toFloor:2,material:'brick',color:'#A7898b'},
    {id:'crown',fromFloor:s.params.floors,toFloor:s.params.floors,material:'oak',color:'#b38561'}];
  const e={version:1,faces,zones};
  if(name==='mix'){
    faces.push({...defaults('front'),fromFloor:2,toFloor:3,material:'metal',color:'#9D9F9B'});
    pieces.push(
      piece('front','inset','balcony',2,3,2,17,{material:'stone',color:'#c0dDcC',rail:'solid'}),
      piece('front','link','walk',2,3,19,35,{depthCm:220,rail:'metal'}),
      piece('front','out','project',2,3,37,54,{depthCm:150}),
      piece('front','bay','bay',2,3,56,72,{depthCm:76,window:'tall'}),
      piece('front','balcony','window',2,3,74,91,{window:'ribbon',feature:'fins'}),
      piece('front','flat','plain',2,3,91,99,{window:'solid'}),
      piece('front','lobby','walk',1,1,20,80),
      piece('front','real','window',4,6,74,91),
      piece('right','low','window',1,2,30,80),
      piece('front','crown','balcony',2,3,2,91,{enabled:false}));
    e.openings={fromFloor:3,widthPct:78,heightPct:64,offsetX:70,offsetY:-20,style:'double'};
  }else if(name==='mass'){
    pieces.push(piece('front','open','project',2,3,20,40,{depthCm:130}),
                piece('front','live','window',2,3,50,80),piece('e1_0','high','window',4,5,20,80));
  }else if(name==='wing'){
    pieces.push(piece('back','split','window',1,3,10,90),piece('annex_front','wing','window',2,2,10,90));
  }else if(name==='slope'){
    pieces.push(piece('e0_3','sloped','bay',2,4,10,60,{depthCm:100}));
  }else if(name==='off'){
    delete e.zones;
    pieces.push(piece('front','off','bay',2,3,2,91,{enabled:false}));
  }
  if(pieces.length)e.pieces=pieces;
  s.envelope=e;
  const c=R.compose(b,members,s,R.solve(s));
  R.validate(c);
  const panes=CityPBR.panes(CityPBR.apertures(JSON.parse(c.cityModules)),c.id,c.cityForm.use);
  out[name]={c,panes:panes.map(p=>[p.key,p.variant])};
}
process.stdout.write(JSON.stringify(out));
"""
    result=subprocess.run(['node','-e',js],cwd=ROOT,capture_output=True)
    if result.returncode:
        raise RuntimeError(result.stderr.decode('utf8','replace')[-2400:])
    return json.loads(result.stdout)


class FacadeParts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.samples=samples()
        cls.mix=cls.samples['mix']['c']

    def test_signed_replay_and_panes(self):
        for case,sample in self.samples.items():
            with self.subTest(case=case):
                c=sample['c']
                spec=validate(c)
                panes=building.window_plan(c['cityModules'],c['id'],c['cityForm']['use'])
                self.assertEqual(sample['panes'],[[r[1],r[9]] for r in panes])
                self.assertEqual(spec['rooms'],len(panes))
                self.assertTrue(c['cityShapeKey'].endswith(envelope.signature(c,c['cityForm'])))
                self.assertFalse(any('/balcony/' in row[1] or '/real/' in row[1] for row in panes))
                if case=='mix':
                    self.assertTrue(any('/part/u-balcony/' in r[1] for r in panes))
                    self.assertIn('/part/u-out/door/leaf',c['cityModules'])
                    self.assertEqual([r[9] for r in panes if r[9] in (5,7) and '/part/u-lobby/' in r[1]],[5,7])
                    self.assertFalse(any('/part/u-crown/' in r[0] for r in json.loads(c['cityModules'])))
                    self.assertTrue(all((row[13]>=1.1)==(row[10]>=3)
                                        for row in json.loads(spec['modules']) if row[1]=='room'))
                elif case=='mass':
                    self.assertIn('/part/u-open/project/deck',c['cityModules'])
                    self.assertIn('/part/u-open/jambL',c['cityModules'])
                    self.assertNotIn('/part/u-open/door/leaf',c['cityModules'])
                    self.assertFalse(any('/part/u-open/' in r[1] for r in panes))
                    self.assertIn('/real/part/u-live/',c['cityModules'])
                    self.assertTrue(any('/part/u-high/' in row[1] for row in panes))
                elif case=='wing':
                    for fragment in ('main/f1/part/u-split/l/','main/f1/part/u-split/r/','annex/f2/part/u-wing/'):
                        self.assertIn(fragment,c['cityModules'])
                elif case=='off':
                    self.assertNotIn('/part/',c['cityModules'])

    def test_paint_order(self):
        rows=json.loads(self.mix['cityModules'])
        for prefix,want in (
                ('main/f2/part/u-inset/','env_stone_C0DDCC'),('main/f2/part/u-bay/','env_metal_9D9F9B'),
                ('main/f2/front/','env_metal_9D9F9B'),('main/f2/part/u-low/','env_brick_A7898B'),
                ('main/f6/part/u-real/','env_oak_B38561'),('main/f4/part/u-real/','wall')):
            with self.subTest(prefix=prefix):
                actual={r[1] for r in rows if r[0].startswith(prefix)
                        and (r[1].startswith('env_') or r[1] in ('base','wall'))}
                self.assertEqual(actual,{want})
        zone=json.loads(self.samples['zones']['c']['cityModules'])
        self.assertTrue(any('/corner2/' in r[0] and r[1]=='env_oak_B38561' for r in zone))
        self.assertFalse(any('/priority/' in r[0] and r[1].startswith('env_') for r in zone))

    def test_malformed_table(self):
        for field,value in (('uid','A'),('uid','aba/b'),('uid','a'*13),('uid','bay'),('name',''),
                            ('name',' '),('name','a'*25),('name','\n'),('enabled',1),('kind','arc'),
                            ('id','bad'),('startPct',17),('endPct',20),('toFloor',7),('railCm',89),
                            ('depthCm',119),('extra',True),('window','punch'),('material','marble')):
            with self.subTest(field=field,value=value),self.assertRaises(ValueError):
                c=deepcopy(self.mix)
                c['cityEnvelope']['pieces'][0][field]=value
                validate(resign(c))
        for index,field,value in ((2,'depthCm',301),(3,'depthCm',29),(3,'window','solid'),(-1,'enabled',True)):
            with self.subTest(index=index,field=field),self.assertRaises(ValueError):
                c=deepcopy(self.mix)
                c['cityEnvelope']['pieces'][index][field]=value
                validate(resign(c))
        for zone in (dict(material='inherit'),dict(fromFloor=2),dict(toFloor=6),dict(color='#fff'),
                     dict(id='base'),dict(enabled=True)):
            with self.subTest(zone=zone),self.assertRaises(ValueError):
                c=deepcopy(self.mix)
                c['cityEnvelope']['zones'][0].update(zone)
                validate(resign(c))
        c=deepcopy(self.mix)
        c['cityEnvelope']['pieces']*=15
        with self.assertRaisesRegex(ValueError,'128'):
            resign(c)

    def test_untrusted_modules(self):
        for fragment,col,value in (('/project/deck',7,60),('/project/deck',11,False),
                                   ('/project/deck',4,10),('/balcony/sideL/cap',11,False),
                                   ('/bay/sill',8,10),('/bay/head',11,False),('/bay/head',9,180),
                                   ('/bay/returnL',11,False),('/part/u-inset/returnL',7,90),
                                   ('/part/u-bay/',10,5),('/part/u-link/',5,10),
                                   ('/part/u-inset/returnL',1,'env_metal_9D9F9B'),
                                   ('/part/u-inset/returnL',1,'wall'),
                                   ('/part/u-inset/returnL',0,'main/f2/part/u-crown/returnL')):
            with self.subTest(fragment=fragment,column=col),self.assertRaises(ValueError):
                c=deepcopy(self.mix)
                rows=json.loads(c['cityModules'])
                next(r for r in rows if fragment in r[0])[col]=value
                c['cityModules']=json.dumps(rows)
                validate(c)
        for fragment in ('/project/deck','/bay/head','/returnL','/balcony/sideR/infill','/f2/part/u-balcony/','/part/'):
            with self.subTest(removed=fragment),self.assertRaises(ValueError):
                c=deepcopy(self.mix)
                c['cityModules']=json.dumps([r for r in json.loads(c['cityModules']) if fragment not in r[0]])
                validate(c)

    def test_lot_setback(self):
        c=deepcopy(self.samples['slope']['c'])
        c['cityEnvelope']['pieces'][0]['depthCm']=101
        with self.assertRaisesRegex(ValueError,'退距'):
            validate(resign(c))

    def test_missing_and_stale_edits(self):
        c=deepcopy(self.mix)
        c['cityEnvelope']['pieces'][0]['name']='入口露台'
        with self.assertRaisesRegex(ValueError,'不一致'):
            validate(c)
        validate(resign(c))
        del c['cityEnvelope']['pieces']
        with self.assertRaises(ValueError):
            validate(resign(c))
        envelope.check({}, {}, '[["main/f1/plan/part/finish","zone_stone"]]')
        with self.assertRaisesRegex(ValueError,'缺少'):
            envelope.check({}, {}, '[["main/f1/part/u-a/beam","wall"]]')


if __name__=='__main__':
    unittest.main()
