"""离线比对武昌首次导入的 SKP 轮廓、工作台占地和最终实例。仅生成清单，绝不改场景。"""
import csv
import json
import math
from collections import Counter
from pathlib import Path
import sys

root=Path(__file__).resolve().parents[3]
base=root/'Levels/Wuchang'
sys.path.insert(0,str(root/'Saved/Wuchang/Editor/Saved/DistrictLib'))
import shapely as sh
from shapely import affinity


def transform(ring,xy,yaw):
    a=math.radians(yaw)
    c,s=math.cos(a),math.sin(a)
    return sh.Polygon([(xy[0]+x*c-y*s,xy[1]+x*s+y*c) for x,y in ring])


def slab(row):
    _,_,shape,x,y,z,w,d,h,yaw,*_=row
    assert shape in ('box','wedge')
    a,b=w/2,d/2
    ring=[(-a,-b),(a,-b)]+([(a,b)] if shape=='box' else [])+[(-a,b)]
    return transform(ring,[x,y],yaw)


def verify():
    scene=json.loads((base/'Wuchang.json').read_bytes())
    survey=json.loads((base/'survey.json').read_bytes())
    zone=sh.Polygon(survey['red'])
    orig={s['faceId']:s for s in survey['original']}
    parcels={l['id']:sh.Polygon(l['polygonCm']) for l in scene['street']['district']['lots']}
    used=set()
    maxerr=(0,None)
    maxdiff={}
    roster=[]
    grades=Counter()
    counts=Counter()
    for c in scene['components']:
        def world(r):
            return transform(r,c['positionCm'],c['yawDegrees'])
        if c.get('generatedBy')=='street':
            continue
        key=c['id']
        s=orig.pop(c['surveySource']['faceId'])
        grade=s['priority']
        assert c['cityForm']['priority']==grade==('P2' if zone.contains(sh.Point(s['imageXY'])) else 'P3'),key
        assert not (grade=='P2' and s['simplified']),key
        lot_id=c['cityLotId']
        assert lot_id=='parcel_wc'+str(s['faceId']) and lot_id not in used and key=='wc/b'+str(s['faceId'])
        used.add(lot_id)
        lot=parcels[lot_id]
        body=c['cityLotFit']['survey']['ring']
        local=sh.Polygon(body)
        footprint=world(body)
        source=sh.Polygon(s['polygonCm'])
        assert lot.covers(footprint) and c['positionCm'][2]==0,key
        assert sh.union_all([sh.Polygon(r) for r in c['planFootprintsCm']]).symmetric_difference(local).area<.5,key
        rows=json.loads(c['cityModules'])
        # 共享直角边先在微米以下取整，避免相同顶点因 sin/cos 浮点尾差在叠加时丢片。
        pieces=[slab(r) for r in rows if r[0].startswith('main/f1/slab/band') and r[1]=='floor']
        assert pieces and c['kind']=='city_building' and not any(r[0].startswith('survey/') for r in rows),key
        actual=sh.union_all(pieces,grid_size=.000001)
        assert abs(sum(sh.area(pieces))-actual.area)<local.area*.0001,key
        error=actual.symmetric_difference(local).area/local.area
        if error>maxerr[0]:
            maxerr=error,key
        projected=affinity.translate(affinity.rotate(actual,c['yawDegrees'],origin=(0,0)),*c['positionCm'][:2])
        assert lot.covers(projected),key
        assert s['heightCm']==c['sizeCm'][2] and min(r[5]-r[8]/2 for r in rows if r[1]=='floor')==0,key
        assert any(r[1]=='roof' for r in rows) and any(r[1] in ('wall','base') for r in rows),key
        counts.update(withDoor=int(any(r[1]=='door' for r in rows)),withGlass=int(any(r[1]=='glass' for r in rows)))
        delta=footprint.symmetric_difference(source).area/source.area
        maxdiff[grade]=max(maxdiff.get(grade,(0,'')),(delta,key))
        counts.update(modules=len(rows),simplified=int(s['simplified']),trimmed=int(s['trimM2']>0),boundary=int(s['boundary']))
        grades[grade]+=1
        roster.append([key,s['faceId'],grade,lot_id,s['road'],round(source.area/1e4,3),round(footprint.area/1e4,3),
                       round(lot.area/1e4,3),s['heightCm']/100,c['cityForm']['floors'],'是' if s['boundary'] else '',
                       '是' if s['simplified'] else '',s['trimM2'],round(delta*100,5),round(error*100,6)])
    assert not orig and len(used)==len(parcels)
    lt=sh.STRtree(list(parcels.values()))
    a,b=lt.query(lt.geometries,predicate='intersects')
    assert all(lt.geometries[i].intersection(lt.geometries[j]).area<.1 for i,j in zip(a,b) if i<j)
    roads=scene['street']['roads']
    red=sh.Polygon(scene['street']['district']['redCm'])
    lines=[sh.LineString([r['a'][:2],r['b'][:2]]).intersection(red) for r in roads if not r.get('simple')]
    assert lt.query(lines,predicate='intersects').size==0,'红线内中线穿地'
    summary=dict(grades=grades,counts=counts,parcels=len(used),maxSlabError=maxerr,maxSourceDiff=maxdiff,
                 redSegments=len(lines),outsideSimplifiedUnreviewed=len(roads)-len(lines),
                 redLengthKm=round(sum(l.length for l in lines)/1e5,4))
    print(json.dumps(summary,ensure_ascii=False))
    with (base/'建筑清单.csv').open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.writer(f)
        writer.writerow(['楼栋 ID','SKP 屋面 ID','等级','推算地块 ID','邻近道路参考名','原占地 ㎡','修复后占地 ㎡','推算地块 ㎡','原高度 m',
                         '估算层数','红线穿过','P3 简化','切除重叠与保护边 ㎡','相对原形差异 %','首层楼板与编辑轮廓差异 %'])
        writer.writerows(sorted(roster,key=lambda row:(row[2],row[1])))
    (base/'验算.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf8')
    assert maxerr[0]<.0001,maxerr


if __name__=='__main__':
    verify()
