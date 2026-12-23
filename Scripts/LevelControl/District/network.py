"""给原生街网增加空间索引与 SKP 地块约束。车道、转弯、标线及设施沿用 street_network。"""
from collections import defaultdict
from functools import lru_cache
import sys, math, json
import live_layout as ll
import parcel_edit
from street_curve import bounds,meets
_lib=ll.PROJECT/'Saved/DistrictLib'
if _lib.is_dir() and str(_lib) not in sys.path:
    sys.path.insert(0,str(_lib))
import shapely as sh


@lru_cache(1)
def paved(raw,preview):
    from street_network import _generate
    return _generate(json.loads(raw),[],preview)


class Index:
    """候选面按原顺序返回，以保证原有街网求差顺序与稳定编号。"""
    def __init__(self):
        self.cells=defaultdict(list)
        self.rows=[]
    def cells_for(self,b):
        for x in range(math.floor((b[0]-.01)/5000),math.floor((b[2]+.01)/5000)+1):
            for y in range(math.floor((b[1]-.01)/5000),math.floor((b[3]+.01)/5000)+1):
                yield x,y
    def append(self,p,value=None):
        if len(p)<3:return
        box=bounds(p)
        for cell in self.cells_for(box):self.cells[cell].append(len(self.rows))
        self.rows.append((box,p if value is None else value))
    def extend(self,ps):
        for p in ps:self.append(p)
    def near(self,p):
        box=bounds(p)
        keys=sorted({i for cell in self.cells_for(box) for i in self.cells.get(cell,())})
        return [self.rows[i][1] for i in keys if meets(self.rows[i][0],box,.01)]


def polygon(c):
    x,y=c['positionCm'][:2]
    a,b=[w/2 for w in c['sizeCm'][:2]]
    r=math.radians(c.get('yawDegrees',0));co,si=math.cos(r),math.sin(r)
    body=(c.get('cityLotFit') or {}).get('survey',{}).get('ring')
    ring=body or (c.get("planFootprintsCm") or [[(-a,-b),(a,-b),(a,b),(-a,b)]])[0]
    return sh.Polygon([(x+u*co-v*si,y+v*co+u*si) for u,v in ring])


@lru_cache(1)
def parcels(raw):
    data,edits=json.loads(raw)
    if data['version']!=1 or len(data['lots'])>6000:raise ValueError("地块版本或数量不符")
    lots=data['lots']
    if edits:
        keys=parcel_edit.sources(edits)
        updates=parcel_edit.apply([l for l in lots if l['id'] in keys],edits,[],[],[])
        lots=[l for l in lots if l['id'] not in keys]+updates
    keys={l['id']:i for i,l in enumerate(lots)}
    if len(keys)!=len(lots):raise ValueError('地块编号重复')
    shapes=[sh.Polygon(l['polygonCm']) for l in lots]
    idx=sh.STRtree(shapes)
    i,j=idx.query(shapes,predicate='intersects')
    if not sh.is_valid(shapes).all() or any(a<b and shapes[a].intersection(shapes[b]).area>.1 for a,b in zip(i,j)):
        raise ValueError('地块重叠或自交')
    return lots,keys,idx


def bind(rules,items,network):
    raw=json.dumps([rules['district'],rules.get('parcelEdits')],separators=(',',':'),allow_nan=False)
    originals,keys,idx=parcels(raw)
    lots=[dict(l) for l in originals]
    issues=list(network["issues"])
    for c in items:
        if c.get('generatedBy') or (c.get('kind') not in ll.city_building.KINDS and not c.get('locked')):continue
        poly=polygon(c)
        z=c.get('elevationCm',c['positionCm'][2])
        binding=c.get('cityLotId')
        slot=keys.get(binding)
        if binding and slot is None:
            issues.append(dict(id=c['id'],reason='关联地块不存在'))
        elif slot is not None:
            lot=lots[slot]
            if lot.get('buildingId'):issues.append(dict(id=c['id'],reason='同一地块关联多栋楼'))
            lot['buildingId']=c['id']
            if abs(z-lot['positionCm'][2])>.1 or not idx.geometries[slot].covers(poly):
                issues.append(dict(id=c['id'],reason='楼栋超出关联地块或底标高不符'))
        elif z<400:
            for j in idx.query(poly,predicate='intersects'):
                if idx.geometries[j].intersection(poly).area>1:lots[j]['occupiedBy']=c['id']
            if network['_surface'].query(poly,predicate='intersects').size:issues.append(dict(id=c['id'],reason='占用道路'))
    for lot in lots:
        if lot.get('occupiedBy') and lot.get('buildingId'):issues.append(dict(id=lot['occupiedBy'],reason='占用已建地块'))
    return dict(components=[dict(c) for c in network['components']],lots=lots,issues=issues,trees=[],rejected=[],
                junctions=network['junctions'],centerlines=network['centerlines'],lotWarnings=[])


def validate(rules,output,nodes,centerlines):
    source,_,idx=parcels(json.dumps([rules['district'],rules.get('parcelEdits')],separators=(',',':'),allow_nan=False))
    # 路检严格裁到红线内，跨界路口仅以内部面积参与。外区中线保持可编辑。
    zone=sh.Polygon(rules['district']['redCm'])
    sh.prepare(zone)
    outside={r['id'] for r in rules['roads'] if r.get('simple')}
    pieces=[];shapes=[]
    for c in output:
        if c['role'] not in ('road','walk','fixture','curb') or c['id'].split('/')[1] in outside:continue
        p=polygon(c)
        if not zone.intersects(p):continue
        pieces.append(c)
        shapes.append(p if zone.covers(p) else zone.intersection(p))
    issues=[]
    for i,j in zip(*idx.query(shapes,predicate='intersects')):
        p,q=shapes[i],idx.geometries[j]
        if p.intersection(q).area>.1:
            issues.append(dict(id=source[j]['id'],road=pieces[i]['id'],reason='路面或设施占用地块'))
    return dict(components=output,issues=issues,_surface=sh.STRtree(shapes),centerlines=centerlines,junctions=nodes)

