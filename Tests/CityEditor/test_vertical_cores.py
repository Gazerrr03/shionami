"""独立 P1 核心筒验证。用同一份网页模块表复核跨层连接、真实踏步、门位和回放。"""
import copy
import json
import math
from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parent))
from test_mass_plan import box,read,build,city_mcp,ll,city_building
import city_access


def solved(building,plan):
    args=dict(id=building['id'],action='access',cityAccess=plan)
    city_mcp._arguments('layout_building',args)
    response=city_mcp._solve([building],args)
    return response['patch']['put'][0],response['passage']


def fixture(flights=2):
    return dict(version=1,openFloors=[1,2,3,4],cores=[
        dict(id='stairs1',kind='stairs',xCm=-560,yCm=0,yawDegrees=17,fromFloor=1,toFloor=4,spec=dict(
            flights=flights,widthCm=140,treadCm=29,riseCm=16,landingCm=155,doorWidthCm=110,
            doorOffsetCm=-16,vestibuleCm=215,vestibuleSide='left',vestibuleDoorCm=110,vestibuleOffsetCm=14)),
        dict(id='lift1',kind='lift',xCm=560,yCm=0,yawDegrees=-37,fromFloor=1,toFloor=4,
             spec=dict(vestibuleCm=220,vestibuleSide='right',vestibuleOffsetCm=-7,skipFloors=[2]))])


def local(rows,c):
    th=math.radians(c['yawDegrees'])
    co,si=math.cos(th),math.sin(th)
    for item in rows:
        if '/access/'+c['id']+'/' not in item[0] or not item[11]:
            continue
        dx,dy=item[3]-c['xCm'],item[4]-c['yCm']
        x,y=co*dx+si*dy,co*dy-si*dx
        yield item[10],item[0].rsplit('/',1)[1],(x,y,item[5],*item[6:9])


class VerticalCores(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sample=build(read([(box(-1450,-1450,1450,1450),0,1520)]))

    def test_three_layouts(self):
        for flights in (1,2,3):
            with self.subTest(flights=flights):
                plan=fixture(flights)
                c,info=solved(self.sample,plan)
                parts=json.loads(c['cityModules'])
                self.assertEqual(c['cityAccess'],plan)
                self.assertLess(len(parts),12000)
                self.assertEqual(info['cores'][0]['stops'],[1,2,3,4])
                self.assertEqual(info['cores'][1]['stops'],[1,3,4])
                spec=city_building.validate(c,c['sizeCm'])
                self.assertEqual([e['floor'] for e in spec['lifts'][0]['stops']],[1,3,4])
                self.assertTrue(spec['cityAccessEnabled'])
                self.assertTrue(ll.compile_scene({'components':[c]},preview=True)['parts'])
                real=ll.compile_scene({'components':[c]},preview=False)['cityBuildings'][c['id']]
                self.assertEqual(real['lifts'],spec['lifts'])
                shaft={(n,k):p for n,k,p in local(parts,plan['cores'][1])}
                self.assertIn((2,'closed'),shaft)
                self.assertFalse(any(n==2 and k.startswith('vest') for n,k in shaft))
                self.assertEqual(shaft[3,'vestlintel'][3],10)
                self.assertAlmostEqual(shaft[3,'vestlintel'][0],125,places=2)
                self.assertAlmostEqual(shaft[1,'frontR'][0]-shaft[1,'frontR'][3]/2,70,places=2)
                self.check_walk(plan,c,parts,flights)

    def check_walk(self,plan,c,parts,flights):
        # 沿每跑中轴逐步抽检，平台和返廊取中线点，检查可容纳常用第三人称角色的净空。
        solids={(n,k):p for n,k,p in local(parts,plan['cores'][0])}
        levels=c['cityMassing']['levelsCm']
        z=lambda n:levels[n-1]+(3 if n==1 else 18)
        steps=math.ceil(max(z(n+1)-z(n) for n in (1,2,3))/(16*flights))
        for n in (1,2,3):
            dz=(z(n+1)-z(n))/(flights*steps)
            self.assertLessEqual(dz,16)
            left,right=solids[n,'frontL'],solids[n,'frontR']
            self.assertAlmostEqual(right[0]-right[3]/2-(left[0]+left[3]/2),110,places=2)
            self.assertAlmostEqual(left[0]+left[3]/2+55,-16,places=2)
            self.assertAlmostEqual(solids[n,'vestlintel'][0],solids[n,'right'][0]*-1,places=2)
            path=[]
            for j,tag in enumerate({1:['up'],2:['up','return'],3:['up','cross','return']}[flights]):
                for i in range(steps-1):
                    x,y,t,w,d,h=solids[n,tag+str(i)]
                    self.assertEqual((w,d),(29,140) if tag=='cross' else (140,29))
                    self.assertAlmostEqual(t+h/2,z(n)+dz*(j*steps+i+1),delta=.002)
                    path.append((x,y,t+h/2))
                if j+1<flights:
                    x,y,t,w,d,h=solids[n,'landingBack' if not j else 'landingRight']
                    path.append((x,y,t+h/2))
            if flights==1:
                x,y,t,w,d,h=solids[n+1,'passage']
                self.assertAlmostEqual(w,140)
                path.append((x,y,t+h/2))
            if flights==3:
                self.assertIn((n,'cross0'),solids)
            else:
                self.assertNotIn((n,'cross0'),solids)
            for x,y,foot in path:
                for key,(cx,cy,cz,w,d,h) in solids.items():
                    if cz+h/2<=foot+35 or cz-h/2>=foot+184:
                        continue
                    dx=max(0,abs(x-cx)-w/2)
                    dy=max(0,abs(y-cy)-d/2)
                    self.assertGreater(math.hypot(dx,dy),35,(n,key,x,y,foot))
        self.assertIn((4,'guard'),solids)
        self.assertNotIn((4,'up0'),solids)

    def test_side_and_legacy(self):
        plan=fixture()
        plan['cores'][0]['spec']={'doorSide':'right','doorOffsetCm':6}
        del plan['cores'][1]['spec']
        c,info=solved(self.sample,plan)
        spec=city_building.validate(c,c['sizeCm'])
        self.assertEqual(len(spec['lifts'][0]['stops']),4)
        stairs={(n,k):p for n,k,p in local(json.loads(c['cityModules']),plan['cores'][0])}
        self.assertIn((1,'front'),stairs)
        self.assertNotIn((1,'right'),stairs)
        self.assertAlmostEqual(stairs[1,'lintel'][0],165,delta=.002)
        del plan['cores'][0]['spec']
        c,info=solved(self.sample,plan)
        self.assertEqual(city_access.signature(c,c['cityForm']),
                         '|access=1:1,2,3,4:stairs1,stairs,-560,0,17,1,4;lift1,lift,560,0,-37,1,4')
        self.assertTrue(city_building.validate(c,c['sizeCm'])['lifts'])

    def test_dimension_limits(self):
        # 两组极值覆盖短平台、最长踏步、侧开门边界及各方向旋转后的楼板裁剪。
        for count in (1,2,3):
            for small in (True,False):
                with self.subTest(flights=count,small=small):
                    p=fixture(count)
                    p['cores']=p['cores'][:1]
                    c=p['cores'][0]
                    c.update(xCm=0,yCm=0,yawDegrees=33*count)
                    spec=c['spec']
                    if small:
                        spec.update(widthCm=105,treadCm=24,riseCm=19,landingCm=125,
                                    doorSide='left',doorWidthCm=105,doorOffsetCm=0,vestibuleCm=0)
                    else:
                        spec.update(widthCm=220,treadCm=38,riseCm=14,landingCm=280,
                                    doorWidthCm=220,vestibuleCm=160,vestibuleDoorCm=130,vestibuleOffsetCm=0)
                    built,_=solved(self.sample,p)
                    city_building.validate(built,built['sizeCm'])

    def test_validation(self):
        for i,bad in [(0,{'widthCm':-1}),(0,{'doorWidthCm':300}),(0,{'skipFloors':[2,2]}),
                      (0,{'skipFloors':[2,3,4]}),(1,{'skipFloors':[6]}),(1,{'doorWidthCm':125}),
                      (0,{'doorSide':'left'}),(0,{'vestibuleCm':120}),(0,{'vestibuleOffsetCm':160}),
                      (0,{'flights':4}),(0,{'doorOffsetCm':250}),(0,{'unknown':1})]:
            with self.subTest(bad=bad),self.assertRaises(ValueError):
                p=fixture()
                p['cores'][i]['spec'].update(bad)
                solved(self.sample,p)
        c,_=solved(self.sample,fixture(3))
        for suffix in ('cross1','landingRight','vestfrontL','lintel','guard'):
            with self.subTest(suffix=suffix):
                parts=json.loads(c['cityModules'])
                panel=next(x for x in parts if x[0].endswith('/stairs1/'+suffix))
                panel[3]+=2
                with self.assertRaises(ValueError):
                    city_building.validate(dict(c,cityModules=json.dumps(parts)),c['sizeCm'])
        modified=copy.deepcopy(c)
        modified['cityAccess']['cores'][1]['spec']['skipFloors']=[3]
        with self.assertRaises(ValueError):
            city_building.validate(modified,c['sizeCm'])

    def test_cover_and_transfer(self):
        p=fixture()
        p['cores'][0]['spec']['skipFloors']=[4]
        p['cores'][1]['spec']['skipFloors']=[1,2]
        c,info=solved(self.sample,p)
        self.assertEqual(info['cores'][1]['stops'],[3,4])
        self.assertEqual(city_building.validate(c,c['sizeCm'])['lifts'][0]['stops'][0]['floor'],3)
        p['cores'][0]['spec']['skipFloors']=[3,4]
        with self.assertRaises(ValueError):
            solved(self.sample,p)
        p=fixture()
        p['cores'][0].update(xCm=0,yCm=1100,yawDegrees=0)
        with self.assertRaises(ValueError):
            solved(self.sample,p)
        p=fixture()
        for core in p['cores']:
            del core['xCm'],core['yCm']
        c,info=solved(self.sample,p)
        self.assertTrue(all('xCm' in k for k in c['cityAccess']['cores']))
        self.assertEqual(len(info['cores']),2)
        city_building.validate(c,c['sizeCm'])


if __name__=='__main__':
    unittest.main(verbosity=2)
