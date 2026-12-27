"""Tenant-specific street fronts, fittings and visits for walkable civic lots."""
from service_frame import Frame


def build(w,world,folder,streets,navigation):
    import yakuba,bousai,tegami,koban,housou,shinkin,karada,petclinic,kodomo,seibi,sentaku,aoba,yamate,sento,enogu,ryokan
    painters={'townhall':yakuba.build,'fire':bousai.build,'post':tegami.build,'police':koban.build,
              'radio':housou.build,'bank':shinkin.build,'vet':petclinic.build,
              'nursery':kodomo.build,'garage':seibi.build,'laundry':sentaku.build,'convenience':aoba.build,
              'sports':yamate.dojo,'sport':yamate.stadium,'bath':sento.build,'studio':enogu.build,
              'hotel':ryokan.build,
              **{k:getattr(karada,k) for k in ('care','dental','pharmacy','clinic')}}
    houses=sorted([h for h in world['houses'] if h['use'] in painters],key=lambda h:h['id'])
    zones={h['id'] for h in houses}
    scales={r[9]:r[5:8] for r in world['instances'] if r[8]=='shell' and r[9] in zones}
    # Retain the night lamps, street numbers, sliding door, all residents,
    # mail drops, vending machines and the side/rear service alley.
    for records,stats,meshes in ((world['instances'],world['stats'],world['meshes']),
                                 (w.records,w.stats,w.meshes)):
        keep=[]
        for r in records:
            key=r[0]
            if r[9] in zones and key.startswith(('address/','house/','facade/','case/','prop/poster',
                                                'pot/','rooms/','tenant/')):
                stats['triangles']-=meshes[key][3]
                stats['instances']-=1
            else:keep.append(r)
        records[:]=keep
    for i,h in enumerate(houses):
        lot=Frame(w,world,h,scales[h['id']],100+i)
        painters[h['use']](lot)
        from partitions import business
        business(lot)
        lot.save()
    from partitions import backrooms
    backrooms(w,world)
    print('Civic premises',len(houses),'floor visits',len(world.get('serviceRooms',())))
