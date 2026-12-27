"""橘の屋敷 | Player residence on the upper west citrus terrace.
Build from the pristine snapshot, never from an already populated court.
The estate is a player home. Keep the NPC census, the east wood, paths,
contour streets and the entire orchard separate from the new work.
"""
from kit import *
from plan import Block, make_poly
from shapely.geometry import Polygon
from math import dist as mathdist

SITE='site-wood-b8_-413'


class Estate:
    def __init__(self,base,parcel,folder,draft):
        self.o=(*parcel['center'][:2],39.5)
        self.a=parcel['yaw']
        self.site=parcel
        self.w=World(folder)
        self.draft=draft
        # The appended data belongs to this build's staging folder.
        self.w.files['craft']=(folder/'craft.kz').open('ab')
        self.w.meshes=base['meshes'].copy()
        self.r=rng('tachibana', SITE)
        self.layers={}
        self.rooms=[]
        self.doors=[]
        self.saved=0

    def pt(self,p):
        return rotpt(p,self.a,self.o)

    def place(self,key,p,yaw=0,s=1,layer='garden',actor=''):
        self.w.place(key,self.pt(p),self.a+yaw,s,layer,SITE,actor)

    def part(self,name,layer='craft'):
        m=Mesh()
        if name in self.layers:raise KeyError(name)
        self.layers[name]=(m,layer)
        return m

    def view(self,key,caption,p,q):
        self.w.view(key,'橘の屋敷 · '+caption,self.pt(p),self.pt(q))

    def light(self,p,power=35,c='ffcd89'):
        self.w.light(self.pt(p),c,power,.38)

    def pack(self):
        # Share the registered detail bundle with the rest of town.
        # The original mesh table and offsets stay valid, including old trees.
        name='craft.kz'
        try:
            for key,(m,layer) in self.layers.items():
                if not m.tris:continue
                if m.local:raise ValueError(key)
                k='tachibana/'+key
                ao=0 if self.draft or layer=='water' else 9
                self.w.add(k,m,'craft',ao)
                if layer:self.place(k,(0,0,0),layer=layer)
        finally:
            self.w.files['craft'].close()
        assert (self.w.dir/name).stat().st_size < 126*1024*1024

    def preserve(self,rec):
        if rec[9]!=SITE:return True
        x,y,h=rotpt(vsub(rec[1:4],self.o),-self.a)
        if rec[8] not in ('trees','medium','treeFar','petals','garden'):return False
        save=abs(x)>28.2 or y>16.6 or (y< -16.25 and abs(x+9.1)>5.6)
        if save and rec[8]=='trees':
            self.saved+=1
            self.edge.block((x,y,1.34),(.29*rec[5],.29*rec[5],2.75))
        return save

    def approach(self,site,streets):
        node=min((i for i,p in enumerate(streets['nodes']) if abs(p[2]-39.5)<.02),
                 key=lambda i: mathdist(streets['nodes'][i],site['front']))
        k=len(streets['nodes'])
        d=mathdist(streets['nodes'][node],site['front'])
        assert d<9
        streets['links'].append([node,k,round(d,4),round(d/1.19,4)])
        streets['nodes'].append(site['front'])
        streets['sites'][SITE]=[k,'estate','空見丘 · 橘の屋敷']
        site['look']=[-.27,-1,-.175]



def install(folder,w,nav,s,meta,closeups,*,draft=False):
    """Called once on the unpublished walkable edition. No film assets are changed."""
    from tachibana_house import build_home
    from tachibana_garden import landscape
    from tachibana_loft import add_rooms
    site=next(q for q in w['precincts'] if q['id']==SITE)
    assert site['kind']=='wood' and SITE not in s['sites']
    home=Estate(w,site,folder,draft)
    b=Block(8,-413,-346,'wood')
    poly=make_poly(b.u1,b.u2,b.v1,b.v2-3.5)
    envelope=Polygon([home.pt((x,y,0))[:2] for x,y in ((-27.7,-16.1),(27.7,-16.1),(27.7,16.4),(-27.7,16.4))])
    assert poly.contains(envelope)
    site.update(name='空見丘 · 橘の屋敷',kind='estate',center=list(home.o),front=rnd(home.pt((-9.10,-18.4,0))))
    home.approach(site,s)
    home.edge=home.part('perimeter','landmark')
    base=[r for r in w['instances'] if home.preserve(r)]
    # Erase the old footpath and trunk colliders by detaching their instances.
    delta=len(base)-len(w['instances'])
    oldtri=sum(w['meshes'][r[0]][3] for r in w['instances'] if r[9]==SITE)
    newtri=sum(w['meshes'][r[0]][3] for r in base if r[9]==SITE)
    home.w.stats.update(instances=delta,triangles=newtri-oldtri)
    build_home(home)
    landscape(home)
    add_rooms(home,s)
    home.pack()
    v=home.w
    w['instances']=base+v.records
    w['meshes']=v.meshes
    w['lights']+=v.lights
    assert not w['routes'].keys() & v.routes.keys()
    w['routes'].update(v.routes)
    w['actors']+=v.actors
    nav.update(v.colliders)
    assert not {q['id'] for q in w['views']} & {q['id'] for q in v.views}
    w['views'].extend(v.views)
    for k,d in v.stats.items():
        w['stats'][k]+=d
        closeups[k]=closeups.get(k,0)+d
    assert w['stats']['instances']==len(w['instances'])
    assert w['stats']['parts']==len(w['meshes'])
    # Spawn uses a stable view ID. Room anchors are in player-space metres
    # (Y up). All production views, residents and their IDs remain intact.
    meta['playerHome']=dict(parcel=SITE,entry='engawa',area=round(poly.area,2),name='橘の屋敷')
    w['playerHome']=dict(**meta['playerHome'],rooms=home.rooms,doorways=home.doors,
                         nativeTrees=home.saved,views=[q['id'] for q in v.views])
    print('Tachibana',len(home.rooms),'rooms,',len(home.doors),'doors,',home.saved,'trees retained')
