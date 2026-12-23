"""使用工作台已保存的比选结果，在隔离街区测试全部门洞与共用走道。"""
import sys
import subprocess
import json
from datetime import datetime
from pathlib import Path
import verify_street_v4_runner as runner
project=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(project/'Scripts/LevelControl'))
import city_building
def main():
    qa=Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213')
    gray='--gray' in sys.argv
    name='GrayV7' if gray else 'LayoutV6'
    out=qa/'Saved/StreetQA/StreetReview'/datetime.now().strftime(name+'_%Y%m%d_%H%M%S')
    out.mkdir(parents=True)
    print(out,flush=True)
    scene=json.loads((project/'Saved/LiveLayout/NewMap/scene.json').read_text(encoding='utf-8-sig'))
    x=json.loads((project/'Saved/CityV4'/name/'Result.json').read_text(encoding='utf8'))
    old=next(c for c in scene['components'] if c['id']==x['id'])
    assert old['cityMassing']==x['cityMassing'] and old['positionCm']==x['positionCm'] and x['yawDegrees']==0
    x['citySource']=old['citySource']
    print(city_building.validate(x,x['sizeCm'])['count'],flush=True)
    scene['components'][scene['components'].index(old)]=x
    (out/'Original.json').write_text(json.dumps(scene,ensure_ascii=False),encoding='utf8')
    result=subprocess.run(['node','-e',"""
const P=require('./Scripts/LevelControl/Web/city_plan.js'),D=require('./Scripts/LevelControl/Web/city_patterns.js');
const x=JSON.parse(require('fs').readFileSync(0,'utf8'));
const data=x.cityPlan.levels.map(l=>{
 const ctx=P.context({params:x.cityForm,mass:x.cityMassing,access:x.cityAccess},l.floor,{footprints:x.planFootprintsCm});
 if(l.rooms.some(r=>r.zone)){
   const G=require('./Scripts/LevelControl/Web/city_gray.js');
   return {floor:l.floor,lines:G.reroute(ctx,l,l.floor===2?160:180),zones:l.rooms.filter(r=>r.zone)};
 }
 const kind=['shop','work','home'][l.floor-1];
 const q=D.options(ctx,D.presets[kind].brief)[0];
 require('assert').deepStrictEqual(l,q.level);
 return {floor:l.floor,lines:q.lines,metrics:q.metrics,rows:q.rows,title:q.title};
});
process.stdout.write(JSON.stringify(data));"""],cwd=project,input=json.dumps(x).encode(),stdout=subprocess.PIPE,check=True)
    (out/'PlanCheck.json').write_text(json.dumps(dict(levels=json.loads(result.stdout),poses={
        'Door':[-436,-618,159,-14,72,94],'Office':[-1260,544,557,-16,-12,89],
        'Landing':[-1378,60,928,-15,8,85],'Walnut':[-1323,-314,170,-24,52,83]} if gray else {
        'Door':[-436,-618,156,0,92,87],'Office':[-1220,244,535,0,1,89],
        'Landing':[-1410,130,935,0,3,89],'Walnut':[-709,-378,934,0,175,86]}),ensure_ascii=False),encoding='utf8')
    runner.run(project,qa,out,False,indoor=True)
if __name__=='__main__':main()
