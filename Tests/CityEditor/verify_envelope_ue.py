"""在独立的 UE 5.9 副本中装配并检查网页保存的 P1、P2 楼，保留原始街区和执行器。"""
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
    out=qa/'Saved/StreetQA/StreetReview'/datetime.now().strftime('EnvelopeV8_%Y%m%d_%H%M%S')
    out.mkdir(parents=True)
    print(out,flush=True)
    scene=json.loads((project/'Saved/LiveLayout/NewMap/scene.json').read_text(encoding='utf-8-sig'))
    ids={}
    for name in ('Wharf','Prism'):
        x=json.loads((project/f'Saved/CityV4/EnvelopeV8/{name}.json').read_text(encoding='utf8'))
        old=next(c for c in scene['components'] if c['id']==x['id'])
        assert x['positionCm']==old['positionCm'] and x.get('cityMassing')==old.get('cityMassing')
        for k in ('citySource','cityBoards'):
            if k in old:x[k]=old[k]
        spec=city_building.validate(x,x['sizeCm'])
        print(name,spec['count'],spec['rooms'],flush=True)
        ids[name]=x['id']
        scene['components'][scene['components'].index(old)]=x
    (out/'Original.json').write_text(json.dumps(scene,ensure_ascii=False),encoding='utf8')
    poses={'Garden':[1540,-276,2535,-44,61,69],
           'Tier':[865,125,1515,-2,23,79],
           'Equipment':[440,-980,5890,-58,112,83],
           'Balcony':[-652,-2710,1380,-5,70,80],
           'Walkway':[210,2440,1820,3,-104,80],
           'Opening':[-25,-1980,3120,4,88,80]}
    owners={k:ids['Wharf' if k in ('Garden','Tier') else 'Prism'] for k in poses}
    traces={ids['Prism']:[
        dict(id='balcony_clear',a=[-430,-1472,918],b=[221,-1472,918],blocked=False),
        dict(id='balcony_rail',a=[132,-1472,918],b=[132,-1670,918],blocked=True),
        dict(id='walk_clear',a=[-370,1465,1788],b=[370,1465,1788],blocked=False),
        dict(id='walk_rail',a=[200,1465,1788],b=[200,1690,1788],blocked=True)]}
    (out/'PlanCheck.json').write_text(json.dumps(dict(poses=poses,owners=owners,traces=traces)),encoding='utf8')
    runner.run(project,qa,out,False,envelope=True)


if __name__=='__main__':
    main()
