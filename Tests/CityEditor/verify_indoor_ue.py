"""隔离副本中回放浏览器生成的街区和楼层，测试用户工作台的预览、导入和 PIE 实体。"""
from pathlib import Path
from datetime import datetime
import sys, json, subprocess
import verify_street_v4_runner as runner
project=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(project/'Scripts/LevelControl'))
import city_building,city_mcp

def main():
    qa=Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213')
    out=qa/'Saved/StreetQA/StreetReview'/datetime.now().strftime('Indoor_%Y%m%d_%H%M%S')
    out.mkdir(parents=True)
    print(out,flush=True)
    scene=json.loads((project/'Saved/CityV5/Start/scene.json').read_text(encoding='utf-8-sig'))
    x=json.loads((project/'Saved/CityV4/IndoorV51620/Result.json').read_text(encoding='utf8'))
    assert x['cityPlan']['levels'][0]['walls'][0]['doors'][0]['offsetCm']==570
    old=next(c for c in scene['components'] if c['id']==x['id'])
    assert old['cityMassing']==x['cityMassing'] and old['positionCm']==x['positionCm'] and x['yawDegrees']==0
    x['citySource']=old['citySource']
    ca=json.loads(json.dumps(x['cityAccess']))
    ca['cores'][1]['spec']=dict(flights=3,widthCm=130,treadCm=28,riseCm=17,landingCm=148,
        doorSide='front',doorWidthCm=120,doorOffsetCm=0,vestibuleCm=210,vestibuleSide='left',vestibuleDoorCm=110,vestibuleOffsetCm=0)
    for c in ca['cores']:
        for k in ['xCm','yCm','yawDegrees']:c.pop(k,None)
    args=dict(action='access',id=x['id'],cityAccess=ca)
    city_mcp._arguments("layout_building",args)
    result=city_mcp._solve([x],args)
    x=result['patch']['put'][0]
    # 用首层空处的三块试板复核其余材料，试板不写入工作台草案。
    trial=subprocess.run(['node','-e',"""
const R=require('./Scripts/LevelControl/Web/city_recipe.js');
const x=JSON.parse(require('fs').readFileSync(0,'utf8')),b=R.scan([x])[0],s=R.init(b,[x]);
const ws=s.plan.levels[0].walls;
for(const [i,finish] of ['brick','concrete','metal'].entries()){
 const x=530+325*i;
 ws.push({id:'q'+(i+1),a:[x,470],b:[x+310,470],finish,thicknessCm:12,doors:[]});
}
const y=R.compose(b,[x],s,R.solve(s));R.validate(y);process.stdout.write(JSON.stringify(y));
"""],cwd=project,input=json.dumps(x).encode(),capture_output=True,check=True)
    x=json.loads(trial.stdout)
    print('wharf',city_building.validate(x,x['sizeCm'])['count'],result['passage']['shadow'],flush=True)
    scene['components'][scene['components'].index(old)]=x
    for c in scene['components']:
        if c.get('cityForm') and c.get('editorLabel') in ('棱镜百货','广场裙楼'):
            a=dict(action='form',id=c['id'],params={'facadeFinish':'street'})
            new=city_mcp._solve([c],a)['patch']['put'][0]
            city_building.validate(new,new['sizeCm'])
            c.update(new)
    (out/'Original.json').write_text(json.dumps(scene,ensure_ascii=False),encoding='utf8')
    runner.run(project,qa,out,False,indoor=True)

if __name__=='__main__':main()
