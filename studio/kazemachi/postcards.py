"""Scouted walking viewpoints in the finished edition.

Keep the base identifiers and the same walkable level. Move under the cherry
branches, forward of the school gate and between the summit telescopes. All
coordinates are local to an existing survey mark or parcel.
"""
from plan import V, Z, HALF, pt, road, rotpt, rnd

SETUPS = {
    # Viewpoint, precinct, eye station on the floor, point of interest.
    'station': ('station',(-10.46,-13.413,.077),(-3.192,-.633,4.929)),
    'pagoda': ('pagoda',(0,-17.35,.021),(0,2.87,13.77)),
    'school': ('school',(-4.294,-13.894,.041),(3.88,4.832,6.754)),
    'plaza': ('square',(4.11,-11.96,.088),(-1.081,.286,2.371)),
    'film': ('cinema',(-12.563,-15.388,.034),(-2.04,-10.4,6.487)),
    'wind-shrine': ('shrine',(-.053,-13.419,.014),(0,.47,4.387)),
    'onsen': ('onsen',(1.541,-11.57,.032),(-1.51,-2.17,2.831)),
    'ridge': ('kazamori-ropeway',(14.989,10.976,.067),(29.666,92.,-23.61)),
    'library': ('library',(.47,-.172,.142),(-10.177,2.409,2.187)),
    'stars': ('observatory',(-4.076,-14.91,.074),(-1.289,2.655,8.871)),
}


def scout(w, raw):
    def point(p):
        x,y,z=p
        return rnd([x,z,-y])
    for v in raw['views']:
        name=v['id']
        if name in SETUPS:
            kind,feet,target=SETUPS[name]
            site=next(i for i in raw['precincts'] if kind in (i['kind'],i['id']))
            def at(p):return point(rotpt(p,site['yaw'],site['center']))
            v.update(position=at(feet),target=at(target))
        elif name=='ginza':
            v.update(position=point(road(1,-133,-HALF[1]+.92,.061)),target=point(road(1,-145.752,-.87,2.02)))
    for i,u,key,label in ((6,-91,'nekozaka','ねこ坂 · 石阶望海'),(5,-39,'tsukimachi','月待坂 · 坂道灯笼')):
        top=pt(u+.133,V[i+1]-HALF[i+1]-1.671,Z[i+1]+.027)
        bottom=pt(u,V[i]+HALF[i]+1.9,Z[i]+1.676)
        w.view(key,label,top,bottom)
    w.view('nobori','せせらぎ町 · 鲤鱼旗',road(2,47.,HALF[2]-.568,.079),pt(53,V[2]+17.,Z[2]+1.426))
    w.view('tracks','潮風通り · 白砂电车站',road(0,332.,-HALF[0]+.92,.16),road(0,319.248,1.91,2.02))
