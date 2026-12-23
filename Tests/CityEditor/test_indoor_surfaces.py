"""在真实 L 形楼板上核对可染色墙材、共享外墙、门洞跨段 UV 和门前避让。"""
from pathlib import Path
import copy,json,math,subprocess,sys,unittest
project=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(project/'Scripts/LevelControl'))
import city_building as building
import city_plan
import city_mcp

def fixture():
    task=subprocess.run(['node','-e',r"""
const R=require('./Scripts/LevelControl/Web/city_recipe.js'),P=require('./Scripts/LevelControl/Web/city_form.js').plan;
const c=require('./Tests/CityEditor/plan_fixture.json'),b=R.scan([c])[0],s=R.init(b,[c]);
const setup=(a,b,i,style={})=>({id:'w'+i,thicknessCm:12,a,b,doors:[],...style});
const w=setup([-650,250],[650,250],1,{finish:'oak',tint:'#B17A4C',doors:[{id:'d1',swing:1,hinge:'left',widthCm:110,heightCm:210,offsetCm:620}]});
const ctx=P.context(s,1,R.solve(s));
const layer={floor:1,rooms:[],walls:[w,setup([-2390,-825],[-1490,-825],2),setup([-1490,-825],[-1490,-490],3)]};
const q=P.joinExterior(layer,ctx);if(q.merged!==1||q.joined!==1)throw Error('shared edge');
if(P.joinExterior(q.level,ctx).joined)throw Error('unstable join');
const fail={...layer,walls:[{...layer.walls[1],doors:w.doors}]};
let ok=false;try{P.joinExterior(fail,ctx)}catch(e){ok=true}if(!ok)throw Error('lost door');
for(const [i,finish] of Object.keys(P.finishes).entries()){
 const x=700+i*100;
 q.level.walls.push(setup([x,10],[x+80,350],i+4,{finish}));
}
s.plan=P.update(null,q.level);
const house=R.compose(b,[c],s,R.solve(s));R.validate(house);process.stdout.write(JSON.stringify(house))
"""],cwd=project,capture_output=True,check=False)
    if task.returncode:raise RuntimeError(task.stderr.decode('utf-8','replace')[-950:])
    return json.loads(task.stdout)


class Surfaces(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.house=fixture()
        cls.spec=building.validate(cls.house,cls.house['sizeCm'])
        cls.modules=json.loads(cls.spec['modules'])

    def test_density_and_phase(self):
        body=[r for r in self.modules if r[1].startswith('ip_') and r[1]!='ip_trim']
        self.assertEqual({row[1].split('_')[1] for row in body},set(city_plan.FINISHES))
        for row in body:
            self.assertEqual(len(row),16)
            self.assertEqual(row[2],'panel')
            self.assertAlmostEqual(abs(row[12])/row[6],row[13]/row[8],places=7)
            self.assertGreaterEqual(row[15],0)
            self.assertLessEqual(row[13]+row[15],1.00001)
        spans=sorted((p for p in body if '/w1/' in p[0]),key=lambda p:p[3])
        self.assertEqual(len(spans),3)
        for left,right in zip(spans,spans[1:]):
            self.assertAlmostEqual(math.remainder(left[14]+left[12]-right[14],1),0,places=6)
            self.assertAlmostEqual(left[15],right[15])
            self.assertEqual(left[1],'ip_oak_B17A4C')

    def test_trim_and_ends(self):
        trim=[p for p in self.modules if p[1]=='ip_trim']
        self.assertEqual({p[2] for p in trim},{'panel','jamb','cap'})
        self.assertEqual({p[15]*1024 for p in trim},{16,272,528,784})
        for p in trim:
            self.assertAlmostEqual(abs(p[12])*100,p[8] if p[2] in ('jamb','cap') else p[6],places=4)
            self.assertEqual(p[13]*1024,224)
        self.assertEqual(len([p for p in trim if p[2]=='cap' and '/w1/' in p[0]]),2)
        self.assertEqual(len([p for p in trim if p[2]=='cap' and '/w3/' in p[0]]),1)
        self.assertFalse(any('/plan/w2/' in p[0] for p in self.modules))

    def test_invalid(self):
        x=copy.deepcopy(self.house)
        x['cityModules']=x['cityModules'].replace('ip_oak_B17A4C','ip_oak_ABCDEF')
        with self.assertRaises(ValueError):building.validate(x,x['sizeCm'])
        x=copy.deepcopy(self.house)
        x['cityPlan']['levels'][0]['walls'][0]['tint']='#TEST'
        x['cityShapeKey']=x['cityShapeKey'].split('|plan=')[0]+city_plan.signature(x,x['cityForm'])
        with self.assertRaises(ValueError):building.validate(x,x['sizeCm'])

    def test_no_lift_at_door(self):
        a=dict(action='access',id=self.house['id'],cityAccess=dict(version=1,openFloors=[1,2,3],
               cores=[dict(id='lift1',kind='lift',xCm=-20,yCm=80,yawDegrees=-90,fromFloor=1,toFloor=3)]))
        with self.assertRaisesRegex(ValueError,'房门'):
            city_mcp._solve([self.house],a)

if __name__=='__main__':unittest.main()
