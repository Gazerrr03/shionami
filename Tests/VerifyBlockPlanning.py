"""街坊从道路到建筑、建筑间隙与屋面的一次事务。临时场景只在工程 Saved/Temp。"""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'Scripts/LevelControl'))
import block_planning as bp
import block_roof as roof
import draft_workspace as ws
import kit_facade
import live_layout as ll
import street_network as sn
from VerifyStreetBatch import edit


def block():
    points=[[0,0,0],[12000,0,0],[12000,9600,0],[0,9600,0]]
    roads=[dict(id=f'road_{i+1}',a=a,b=b,widthCm=800,bikeCm=150,walkCm=300,depthCm=1200,frontCm=1200)
           for i,(a,b) in enumerate(zip(points,points[1:]+points[:1]))]
    return dict(version=1,network=True,radiusCm=600,roads=roads,markings=False,fixtures=False)


def faces(rules):
    roads,nodes,_=sn.layout(rules)
    return bp.faces(roads,nodes)


def houses(plan,targets):
    source="""
    const B=require('./Scripts/LevelControl/Web/block_planner');
    const {plan,targets}=JSON.parse(require('fs').readFileSync(0,'utf8'));
    const wanted=new Map(targets.map(t=>[t.id,t]));
    process.stdout.write(JSON.stringify(plan.plots.filter(s=>wanted.has(s.id)).map(s=>B.build(wanted.get(s.id),s,28))));
    """
    return json.loads(subprocess.check_output(['node','-e',source],cwd=ROOT,
                      input=json.dumps(dict(plan=plan,targets=targets)).encode()))


class TestBlock(unittest.TestCase):
    def setUp(self):
        folder=ROOT/'Saved/Temp'
        folder.mkdir(parents=True,exist_ok=True)
        root=Path(self.enterContext(tempfile.TemporaryDirectory(dir=folder)))
        self.enterContext(patch.multiple(ll,ROOT=root,SCENE=root/'scene.json',COMMAND=root/'command.json',RECEIPT=root/'receipt.json'))
        self.d=ws.new_draft()
        self.key=faces(block())[0]['id']

    def suggest(self,**options):
        opts=dict(layout='mixed',library=True,park=True,angle=28,width=1200,depth=1400)
        opts.update(options)
        return bp.suggest(self.d,deepcopy(self.d['street'] or block()),self.key,opts)

    def plan(self,**options):
        s=self.suggest(**options)
        put=houses(s['street']['blockPlans'][self.key],s['targets'])
        remove=sorted(set(s['replace'])-{c['id'] for c in put})
        req=dict(draftId=self.d['draftId'],revision=self.d['revision'],blockId=self.key,
                 street=s['street'],put=put,remove=remove,versions={c:self.d['versions'].get(c,0)
                 for c in remove+[c['id'] for c in put]})
        result=bp.preview(deepcopy(self.d),req)
        edit(self.d,street=result['street'],put=result['accepted'],remove=result['deletes'])
        self.assertEqual(result['review'],self.d['streetReview'])
        return result

    def test_closure(self):
        b=block()
        self.assertEqual(1,len(faces(b)))
        b['roads'].pop()
        self.assertEqual([],faces(b))

    def test_lanes_follow_walls(self):
        # 尚未排楼时，无论道路、地籍或旧表单的内巷选项如何，详规不预切任何内巷用地。
        s=self.suggest(layout='loose',lane=True)
        self.assertFalse(any(p['use']=='lane' for p in s['street']['blockPlans'][self.key]['plots']))
        edit(self.d,street=s['street'])
        self.assertFalse(self.d['streetReview'].get('blockLanes'))
        edit(self.d,put=houses(s['street']['blockPlans'][self.key],s['targets']))
        lanes=self.d['streetReview']['blockLanes']
        self.assertTrue(any(p['widthCm']==400 for p in lanes))
        masks=list(sn.occupied_masks(self.d['objects'].values()))
        for path in lanes:
            self.assertEqual(2,len(path['between']))
            self.assertFalse(any(bp.hit(path['polygonCm'],m[2]) for m in masks))
        lane=next(p for p in lanes if p['widthCm']==400)
        removed='house/'+lane['between'][0]
        edit(self.d,remove=[removed])
        self.assertNotIn(lane['id'],{p['id'] for p in self.d['streetReview'].get('blockLanes',[])})
        self.assertNotIn('street/block/'+lane['id'],self.d['objects'])
        edit(self.d,'undo')
        self.assertEqual(lanes,self.d['streetReview']['blockLanes'])

    def test_no_lane_on_park_or_civic_site(self):
        for layout in ['park','library']:
            r=self.plan(layout=layout)
            self.assertFalse(r['review'].get('blockLanes'))
            self.assertEqual(len(r['accepted']),int(layout=='library'))

    def test_removal_and_replan(self):
        r=self.plan(layout='row',width=800)
        plot=r['street']['blockPlans'][self.key]['plots'][2]
        edit(self.d,remove=['house/'+plot['id']])
        for width in [800,1600]:
            plan=self.plan(layout='row',width=width)['street']['blockPlans'][self.key]
            self.assertFalse(any(bp.hit(plot['polygonCm'],p['polygonCm']) for p in plan['plots']))

    def test_interior_network(self):
        r=self.plan()
        review=r['review']
        net=review['blockNetworks'][self.key]
        self.assertFalse(net['unserved'])
        self.assertGreater(len(net['served']),8)
        self.assertGreaterEqual(len(net['exits']),2)
        self.assertGreater(len(net['runs']),10)
        masks=[m for _,_,m,_,_ in sn.occupied_masks(self.d['objects'].values())]
        masks.extend(p['polygonCm'] for p in review.get('spaces',[]))
        for ring in net['runs']:
            self.assertTrue(bp.pe.inside(ring,review['blocks'][0]['polygonCm']))
            self.assertFalse(any(bp.hit(ring,m) for m in masks))
        # 网格路线合并成矩形铺装后仍能沿共边从所有内宅走到每个外街口。
        runs=net['runs']+[x['polygonCm'] for x in review['blockLanes'] if x['id'] in net['exits']]
        linked={0}
        boxes=[bp.bounds(p) for p in runs]
        def touches(l,r):
            return min(l[2],r[2])+.01>=max(l[0],r[0]) and min(l[3],r[3])+.01>=max(l[1],r[1])
        for _ in runs:
            linked.update([i for i,b in enumerate(boxes) if any(touches(b,boxes[j]) for j in linked)])
        self.assertEqual(len(runs),len(linked))

    def test_sizes_and_corners(self):
        s=self.suggest(layout='stagger',infill=0)
        plots=s['street']['blockPlans'][self.key]['plots']
        self.assertGreaterEqual(sum(len(p['polygonCm'])>4 and p.get('adaptive',False) for p in plots),4)
        self.assertGreater(len(set(p['frontCm'] for p in plots)),1)
        self.assertFalse(any(p.get('inner') for p in plots))
        r=self.plan(layout='mixed',innerWidth=800,innerDepth=900,rhythm='regular')
        homes=[c['cityForm'] for c in r['accepted'] if '/in_' in c['cityLotId']]
        self.assertTrue(homes)
        self.assertEqual({(800,900)},{(p['widthCm'],p['depthCm']) for p in homes})

    def test_missing_kit_is_local(self):
        actual=kit_facade.street_front
        def partly_missing(c):
            return ([],['grid_400']) if c['id'].endswith('/s0_3') else actual(c)
        with patch.object(kit_facade,'street_front',partly_missing):
            first=self.plan(layout='row')
        self.assertTrue(first['accepted'])
        self.assertEqual(len(first['skipped']),1)
        self.assertFalse(set(first['skipped'])&{c['cityLotId'] for c in first['accepted']})
        fixed=self.plan(layout='row')
        self.assertFalse(fixed['skipped'])
        self.assertTrue(set(first['skipped']).issubset({c['cityLotId'] for c in fixed['accepted']}))

    def test_shared_eaves(self):
        group=[dict(id=str(i),kind='city_building',positionCm=[i*1000,0,0],
                    sizeCm=[1000,1200,720],pitchRoof=dict(angle=28,insetCm=15000),
                    cityForm=dict(parapetCm=0),planFootprintsCm=[[[-500,-600],[500,-600],[500,600],[-500,600]]])
               for i in range(3)]
        def count():
            return sum(bool(m['triangles']) for m in roof.generate(group).values())
        self.assertEqual(3,count())
        for c in group:
            c['roofGroup']=['0','1','2']
        for i,expected in [(1,3),(0,2)]:
            self.assertEqual(1,count())
            group[i]['sizeCm'][2]+=360
            self.assertEqual(expected,count())
            group[i]['sizeCm'][2]-=360
        group[0]['positionCm'][1]=1200
        self.assertEqual(2,count())
        group[0]['positionCm'][1]=0
        group[0]['positionCm'][0]-=180
        self.assertEqual(2,count())


if __name__=='__main__':
    unittest.main()
