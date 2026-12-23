"""检验四个装配里的实际端口，包括与转角对应的高度和朝向。"""
import math, json, collections
from pathlib import Path

def mates(data):
    import kit_preflight as qa
    from collections import defaultdict, Counter
    stats=Counter()
    required=('hd_cap','hd_base','hd_slab','hd_impost','hd_keystone','hd_corbel','hinge','lamp','yard_base',
              'civic_cap','civic_base','civic_cornice','lib_lion','lib_gallery','lib_eagle','lib_pediment','lib_arch',
              'hd_apron_rear','hd_string_rear','hd_attic_rear','hd_corner','landing_rail')
    missing=[]
    for ex in data['examples']:
        by=defaultdict(list)
        for it in ex['items']:
            x,y,z=it['p'];pose=dict(xyz=[x,-y,z],yaw=-it['angle'])
            ports={p['id']:p for p in data['parts'][it['key']]['ports']}
            for name in ports:
                role,pos,n,up=qa.world(ports,name,pose)
                by[role].append((it['uid'],it['key'],name,pos,n,up))
        for role,group in by.items():
            for i,(uid,k,id,pt,n,up) in enumerate(group):
                linked=False
                for j,(oid,_,_,at,v,u) in enumerate(group):
                    if uid==oid or math.dist(pt,at)>.01 or math.dist(up,u)>.0001:continue
                    if math.dist(n,[-a for a in v])>.0001:continue
                    if i<j:stats[role]+=1
                    linked=True
                if not linked and (role in required or role.endswith(('_window','_lining')) or id=='front' or k=='cafe_fan'):
                    missing.append((ex['key'],k,id,role,[round(x,3) for x in pt]))
    if missing:
        raise ValueError((len(missing),'没有配对的必接端口',missing[:16]))
    return stats

if __name__=='__main__':
    import sys
    here=Path(__file__).resolve().parent
    sys.path.insert(0,str(here.parents[1]/'Scripts/LevelControl'))
    values=mates(json.loads((here/'Publish/parts.json').read_bytes()))
    print(sum(values.values()),values)
