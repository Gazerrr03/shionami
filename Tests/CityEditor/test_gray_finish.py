"""滨水商店的灰空间跨端回放。只在内存中构建，保留工作台当前草案。"""
import copy
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'Scripts/LevelControl'))
import city_access
import city_building
import city_plan


def fixture():
    result=subprocess.run(['node','-e',"""
const R=require('./Scripts/LevelControl/Web/city_recipe.js'),P=require('./Scripts/LevelControl/Web/city_plan.js');
const c=require('./Tests/CityEditor/plan_fixture.json'),b=R.scan([c])[0],s=R.init(b,[c]);
const rooms=['stone','wood','soft','outline'].map((zone,i)=>{
 const x=-1080+i*520;
 return {id:'z'+i,name:'展销区 '+i,zone,ring:[[x,-240],[x+520,-240],[x+520,330],[x,330]]};
});
s.plan=P.update(null,{floor:1,rooms,walls:[]});
s.plan=P.update(s.plan,{floor:2,walls:[],rooms:[{id:'z0',name:'体验区',zone:'wood',
 ring:[[0,-300],[400,0],[220,240],[-180,-60]]}]});
s.plan=P.update(s.plan,{floor:3,walls:[],rooms:[{id:'z0',name:'展厅',zone:'outline',
 ring:[[280,90],[-220,90],[-220,360],[280,360]]}]});
const house=R.compose(b,[c],s,R.solve(s));
R.validate(house);
process.stdout.write(JSON.stringify(house));"""],cwd=ROOT,capture_output=True)
    if result.returncode:
        raise RuntimeError(result.stderr.decode('utf-8','replace')[-1600:])
    return json.loads(result.stdout)


class GrayFloor(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.house=fixture()

    def test_replay(self):
        spec=city_building.validate(self.house,self.house['sizeCm'])
        rows=[r for r in json.loads(spec['modules']) if '/plan/' in r[0]]
        self.assertEqual(len(rows),4)
        self.assertEqual({r[1] for r in rows},city_plan.ZONE_ROLES)
        self.assertTrue(all(r[2]=='box' and r[8]==.3 and r[11] is False for r in rows))
        self.assertTrue(all(r[5]==3.15 for r in rows[:3]))
        self.assertEqual(rows[-1][3:11],[110,-30,385.15,500,300,.3,36.87,2])
        self.assertFalse(any(r[10]==3 for r in rows))

    def test_tampered_parts(self):
        for index,value in ((1,'zone_soft'),(2,'wedge'),(3,60),(5,1.5),(6,800),(8,2),(9,90),(10,2),(11,True)):
            with self.subTest(index=index):
                c=dict(self.house)
                rows=json.loads(c['cityModules'])
                part=next(r for r in rows if '/plan/' in r[0])
                part[index]=value
                c['cityModules']=json.dumps(rows)
                with self.assertRaisesRegex(ValueError,'灰空间'):
                    city_building.validate(c,c['sizeCm'])
        for action in ('remove','add'):
            c=dict(self.house)
            rows=json.loads(c['cityModules'])
            part=next(r for r in rows if '/plan/' in r[0])
            if action=='remove':
                rows.remove(part)
            else:
                rows.append(['main/f3/plan/z0/finish',*part[1:10],3,False])
            c['cityModules']=json.dumps(rows)
            with self.assertRaises(ValueError):
                city_building.validate(c,c['sizeCm'])

    def test_zone_guards(self):
        # 重签后再次校验，保证井口、重叠和材质约束也适用于虚线，且不依赖浏览器。
        for patch,msg in (
            ({'zone':'unknown'},'未知灰空间'),
            ({'zone':False},'未知灰空间'),
            ({'ring':[[500,0],[580,0],[580,100]]},'四角矩形'),
            ({'ring':[[500,0],[580,0],[580,100],[512,111]]},'四角与矩形'),
            ({'ring':[[500,0],[549,0],[549,100],[500,100]]},'短边'),
            ({'ring':[[0,0],[80,0],[80,100],[0,100]]},'重叠'),
            ({'ring':[[1410,-200],[2210,-200],[2210,600],[1410,600]]},'楼板'),
            ({'ring':[[-1920,40],[-1800,40],[-1800,120],[-1920,120]]},'井道'),
            ({'ring':[[-2275,275],[-2135,275],[-2135,395],[-2275,395]]},'井道'),
        ):
            with self.subTest(patch=patch):
                c=copy.deepcopy(self.house)
                c['cityPlan']['levels'][0]['rooms'][-1].update(patch)
                c['cityShapeKey']=c['cityShapeKey'].split('|plan=')[0]+city_plan.signature(c,c['cityForm'])
                with self.assertRaisesRegex(ValueError,msg):
                    city_building.validate(c,c['sizeCm'])
        c=copy.deepcopy(self.house)
        del c['cityPlan']['levels'][2]['rooms'][0]['zone']
        with self.assertRaisesRegex(ValueError,'至少'):
            city_plan.check(c,c['cityForm'],c['cityModules'])

    def test_void_and_vestibule(self):
        c=copy.deepcopy(self.house)
        c['cityPlan']['levels'][2]['walls'].append(dict(id='w1',a=[-250,200],b=[320,200],thicknessCm=12,doors=[]))
        with self.assertRaisesRegex(ValueError,'横穿灰空间'):
            city_plan.check(c,c['cityForm'],c['cityModules'])
        c=copy.deepcopy(self.house)
        region=c['cityMassing']['tiers'][0]['regions'][0]
        region['ringsCm'].append([[600,0],[700,0],[700,100],[600,100]])
        with self.assertRaisesRegex(ValueError,'天井'):
            city_plan.check(c,c['cityForm'],c['cityModules'])
        c=copy.deepcopy(self.house)
        c['cityAccess']['cores'][0]['spec']={'vestibuleCm':180}
        c['cityPlan']['levels'][0]['rooms'][-1]['ring']=[[-1680,40],[-1610,40],[-1610,120],[-1680,120]]
        self.assertEqual(next(city_access.core_clearances(c))[:2],(1,3))
        with self.assertRaisesRegex(ValueError,'前室'):
            city_plan.check(c,c['cityForm'],c['cityModules'])


if __name__=='__main__':
    unittest.main()
