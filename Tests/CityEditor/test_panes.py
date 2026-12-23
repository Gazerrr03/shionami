"""浏览器每个真实窗格的稳定键、亮度排序及视差图集必须与 UE 装配一致。"""
from pathlib import Path
import sys, unittest, subprocess, json, math
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'Scripts/LevelControl'))
import city_building as city

JS="""
global.window=global;
const form=require('./city_form.js');
require('./city_pbr.js');
const results=[];
for(const [use,window] of [['home','ribbon'],['office','curtain'],['mixed','grid'],['shop','tall'],['mixed','solid']]){
  const raw=form.build({use,window,floors:6,widthCm:3500,depthCm:2200,bays:8,corner:'round',recess:'both'}).parts;
  const panes=CityPBR.panes(CityPBR.apertures(raw),'city/panes',use);
  results.push({use,window,raw,keys:panes.map(p=>[p.key,p.variant,Math.floor(p.packed/1000)%100,p.x,p.y,p.w])});
}
process.stdout.write(JSON.stringify(results));
"""
class Panes(unittest.TestCase):
    def test_all_windows(self):
        results=json.loads(subprocess.check_output(['node','-e',JS],cwd=ROOT/'Scripts/LevelControl/Web'))
        variants=set()
        for item in results:
            raw=json.dumps(item['raw'],separators=(',',':'))
            plan=city.window_plan(raw,'city/panes',item['use'])
            self.assertEqual(len(plan),len(item['keys']))
            self.assertEqual(len(plan),len({r[1] for r in plan}))
            for i,(_,key,x,y,_,width,_,_,_,variant) in enumerate(plan):
                browser=item['keys'][i]
                self.assertEqual(browser[:2],[key,variant])
                self.assertLess(math.dist([x,y,width],browser[3:]),.001)
                variants.add(variant)
            prev=[]
            for pct in (0,1,10,25,50,92,100):
                table,n=city.night_windows(raw,'city/panes',item['use'],pct)
                self.assertEqual(n,(len(plan)*pct+50)//100)
                self.assertEqual(n,sum(row[2]<pct for row in item['keys']))
                lights=json.loads(table)[len(item['raw']):]
                self.assertEqual(lights[:len(prev)],prev)
                self.assertEqual([row[12] for row in lights],[row[9] for row in plan[:n]])
                self.assertTrue(all(not r[11] for r in lights))
                prev=lights
            if item['window'] in ('curtain','ribbon'):
                front=[(i,k) for i,k in enumerate(item['keys']) if k[0].startswith('main/f3/front/')]
                self.assertGreater(len(front),1)
                self.assertGreater(len({k[2] for i,k in front}),1)
        self.assertEqual(variants,set(range(8)))

if __name__=='__main__':
    unittest.main()
