"""在独立的 UE 5.9 副本中装配并检查网页保存的 P2 立面构件表，保留原始街区和执行器。"""
import sys
import json
from datetime import datetime
from pathlib import Path

import verify_street_v4_runner as runner

project=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(project/'Scripts/LevelControl'))
import city_building


def main():
    qa=Path('E:/AAA_UE/LiveLayout59_Local/QA/LL59_ExportQA_20261213')
    out=qa/'Saved/StreetQA/StreetReview'/datetime.now().strftime('PartsV9_%Y%m%d_%H%M%S')
    out.mkdir(parents=True)
    print(out,flush=True)
    scene=json.loads((project/'Saved/LiveLayout/NewMap/scene.json').read_text(encoding='utf-8-sig'))
    ids={}
    for name in ('Prism',):
        x=json.loads((project/f'Saved/CityV4/PartsV9/{name}.json').read_text(encoding='utf8'))
        old=next(c for c in scene['components'] if c['id']==x['id'])
        assert x['positionCm']==old['positionCm'] and x.get('cityMassing')==old.get('cityMassing')
        for k in ('citySource','cityBoards'):
            if k in old:x[k]=old[k]
        spec=city_building.validate(x,x['sizeCm'])
        print(name,spec['count'],spec['rooms'],flush=True)
        ids[name]=x['id']
        scene['components'][scene['components'].index(old)]=x
    (out/'Original.json').write_text(json.dumps(scene,ensure_ascii=False),encoding='utf8')
    poses={'Street':[-710,-3230,981,7,67,78],
           'Detail':[-625,-2310,1105,3,67,84],
           'Upper':[300,-3550,2780,-20,98,78],
           'Walkway':[230,2540,1085,3,-92,80]}
    owners={k:ids['Prism'] for k in poses}
    traces={ids['Prism']:[
        dict(id='balcony_clear',a=[72,-1492,919],b=[258,-1492,919],blocked=False),
        dict(id='balcony_rail',a=[168,-1492,919],b=[168,-1660,919],blocked=True),
        dict(id='walk_clear',a=[-236,1494,919],b=[625,1494,919],blocked=False),
        dict(id='walk_rail',a=[175,1494,919],b=[175,1690,919],blocked=True)]}
    (out/'PlanCheck.json').write_text(json.dumps(dict(poses=poses,owners=owners,traces=traces)),encoding='utf8')
    runner.run(project,qa,out,False,envelope=True)


if __name__=='__main__':
    main()
