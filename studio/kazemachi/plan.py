"""風待町 • arclength streets, buildable terraces, a resident-by-resident walk audit.

The block fabric follows a warped shore. Contour streets are level so a wheelchair
user can reach the community shuttle. Mid-block passageways have a landing at
both ends. A watercourse occupies its own strip, never a buried layer under lots.
"""
from collections import Counter
from dataclasses import dataclass, field
from math import ceil, exp, dist, log
from typing import NamedTuple

import networkx as nx
from shapely.geometry import Polygon, LineString

from kit import *

STREET = ('潮風通り','風待銀座','椿小路','あじさい通り','本の小径','橙坂通り','桜通り','山手通り','猫の細道','空見通り')
V = (0.,44.,83.,129.,180.,223.,271.,321.,369.,416.)
Z = (2.40,3.22,4.65,7.1,10.92,15.72,22.55,30.2,39.5,49.25)
HALF = (7.6,4.25,3.1,5.65,3.1,4.25,3.75,4.9,2.9,3.75)
# River walks are 29 metres apart, with a 17 m channel between them.
BANKS = (36,65)
MAIN = (-413,-278,-151,-39,*BANKS,182,302,414)
# Each district recedes into an orchard or wood, the headlands reach the sea.
SPAN = ((-413,414),(-413,414),(-413,414),(-413,414),(-413,414),(-413,414),(-413,414),(-413,414),(-413,414),(-413,414))
MIDS = ((-345,-221,-92,-2,119,245,354),
        (-345,-219,-92,-2,119,245,354),
        (-368,-313,-227,-84,3,110,245,370),
        (-368,-313,-227,-101,3,140,242,356),
        (-352,-205,-101,-4,140,242,356),
        (-352,-205,-91,-4,121,230,356),
        (-328,-208,-91,5,121,230,361),
        (-328,-220,-100,5,116,239,361),
        (-346,-220,-100,-5,116,239,348))
# Primary cross links are wider than the shortcuts. Only mild grades carry traffic.
def half_link(u):
    if u in BANKS: return 3.5
    if u in (-278,-39,182,302): return 3.9
    if u in (MAIN[0],MAIN[-1]): return 3.5
    if u==-151: return 3.2
    return 1.75 if u%2 else 2.05


def warp(u,v):
    a=sin(u/79+.7)
    bend=29.5*sin((u-23)/100.)+12.8*sin((u+38)/53.)+5.9*cos((u-7)/32.)
    x=u+8.4*sin(v/49+u/117)+5.5*sin(v/84-u/68)-.022*v
    y=v+bend*(.82+.18*cos(v/89))+6.4*sin(u/49+v/59)+5*sin(v/65-u/86)+.035*u
    return (x,y)


def pt(u,v,z):
    return (*warp(u,v),z)


def road(i,u,off=0.,h=0.):
    return pt(u,V[i]+off,Z[i]+h)


def yaw_at(u,v):
    return frame(warp(u-.2,v),warp(u+.2,v))


def normal(u,v):
    a=yaw_at(u,v)
    return (-sin(a),cos(a))


def local(u,v,du,dv,z):
    return rotpt((du,dv,0),yaw_at(u,v),pt(u,v,z))


def cross_links(band):
    return tuple(sorted(MAIN+MIDS[band]))


def links_on(i):
    return sorted(set(cross_links(max(i-1,0)))|set(cross_links(min(i,len(V)-2))))


def quads(u1,u2,v1,v2,z1,z2=None,step=4.):
    if z2 is None: z2=z1
    for a,b in pairs(steps(u1,u2,step)):
        yield [pt(a,v1,z1),pt(b,v1,z1),pt(b,v2,z2),pt(a,v2,z2)]


def link_profile(i,u):
    va=V[i]+HALF[i]
    vb=V[i+1]-HALF[i+1]
    lo,hi=Z[i],Z[i+1]
    if i<3 or i==3 and u in (-278,-39,182,302) or u in (-413,414):
        return [(v, lerp(lo,hi,(v-va)/(vb-va))) for v in steps(va,vb,3.)]
    # Three flights with level landings. Step count and walk time use these same elevations.
    count=ceil((hi-lo)/.172)
    depth=min(.42,(vb-va-6.)/(count+1))
    land=(vb-va-count*depth)/4
    profile=[(va,lo),(va+land,lo)]
    v=va+land
    for k in range(1,count+1):
        z=lerp(lo,hi,k/count)
        profile.extend(((v,z),(v+depth,z)))
        v+=depth
        if k in (count//3,2*count//3,count):
            v+=land
            profile.append((v,z))
    profile[-1]=(vb,hi)
    return profile


def districts(i,u):
    if i>=8: return '空見丘'
    if u<-280: return '西岬'
    if u<-153: return '潮見台' if i>4 else '船大工町'
    if u<15: return '山吹坂' if i>=5 else '風待本町'
    if u<100: return 'せせらぎ町'
    if u<255: return '花見台' if i>4 else '東浜'
    return '青葉町' if i>=3 else '白砂町'


def areaopen(band,a,b):
    if band==8 and (a< -278 or b>302): return 'wood'
    if band>=7 and (b<=-328 or a>=361): return 'orchard'
    if band==7 and (a==-151 or a==-100): return 'shrine'
    if band==8 and a==-151: return 'pagoda'
    if band==5 and a==121: return 'school'
    if band==5 and a==182: return 'field'
    if band==3 and a==-101: return 'library'
    if band==4 and a==-101: return 'square'
    if band==2 and a==-313: return 'boatworks'
    if band==1 and a==119: return 'garden'
    if band==2 and a==245: return 'elementary'
    if band==6 and a==-278: return 'onsen'
    if band==7 and a==239: return 'observatory'
    if band==0 and a==-92: return 'station'
    if band==0 and a==-278: return 'fish'
    if band==0 and a==302: return 'beach'
    if band==4 and a==182: return 'clinic'
    if band==3 and a==-278: return 'nursery'
    if band==5 and a==-39: return 'terrace'
    if band==6 and a==121: return 'grove'
    if band==2 and a==-151: return 'cinema'
    if band==1 and a==-2: return 'canalpark'
    if band==5 and a==-352: return 'court'
    if band==8 and a==65: return 'tea'
    if band==8 and a==182: return 'farm'
    return ''


def make_poly(u1,u2,v1,v2):
    run=steps(u1,u2,2.)
    cross=steps(v1,v2,2.)
    pts=([warp(u,v1) for u in run[:-1]]+[warp(u2,v) for v in cross[:-1]]+
         [warp(u,v2) for u in run[:0:-1]]+[warp(u1,v) for v in cross[:0:-1]])
    return Polygon(pts)


@dataclass
class Block:
    band:int
    a:float
    b:float
    special:str=''
    @property
    def u1(self): return self.a+half_link(self.a)
    @property
    def u2(self): return self.b-half_link(self.b)
    @property
    def u(self): return (self.u1+self.u2)*.5
    @property
    def v1(self): return V[self.band]+HALF[self.band]
    @property
    def v2(self): return V[self.band+1]-HALF[self.band+1]
    @property
    def middle(self):
        return (self.v1+self.v2)*.5+.8*sin(self.a/13)
    @property
    def z(self): return Z[self.band]
    @property
    def name(self): return 'b%d_%s'%(self.band,self.a)


@dataclass
class Lot:
    id:str
    row:int
    u:float
    side:int
    p:tuple
    yaw:float
    width:float
    depth:float
    setback:float
    use:str='home'
    title:str=''
    group:str=''
    style:int=0
    jobs:str=''
    @property
    def front(self):
        return rotpt((0,-self.depth*.5,0),self.yaw,self.p)
    @property
    def poly(self):
        a,b=self.width*.5,self.depth*.5
        return Polygon([rotpt((x,y,0),self.yaw,self.p)[:2] for x,y in ((-a,-b),(a,-b),(a,b),(-a,b))])
    @property
    def district(self):
        return districts(self.row,self.u)


# Signature services are authored first. Fill only underserved areas after a walk audit.
ANCHORS = [
    (0,-360,'repair','岬ボート'),(0,-180,'sushi','鮨 小春'),(0,-123,'ice','うみねこアイス'),
    (0,4,'cafe','純喫茶 灯台'),(0,90,'hotel','旅館 凪'),(0,210,'surf','白波サーフ'),
    (0,265,'cafe','喫茶 青い鳥'),(0,385,'ice','ソーダ水'),
    (1,-330,'bento','お弁当 波止場'),(1,-203,'diner','浜の食堂'),(1,-110,'book','青藍書房'),
    (1,-138,'camera','光写真館'),(1,-69,'flower','はな便り'),(1,-25,'bakery','朝凪ベーカリー'),
    (1,15,'candy','松風堂'),(1,98,'bento','仕出し 水音'),(1,150,'tea','茶房 初音'),
    (1,212,'noodle','中華そば 津々'),(1,305,'market','白砂青果店'),
    (2,-310,'tool','海辺金物店'),(2,-192,'barber','理容シオ'),(2,-147,'record','夕映レコード'),
    (2,-66,'post','風待郵便局'),(2,-21,'police','駅前交番'),(2,16,'laundry','さざなみ洗濯店'),
    (2,180,'bike','朝日自転車'),(2,245,'music','海音楽教室'),(2,378,'bath','汐の湯'),
    (3,-362,'garage','朝日自動車'),(3,-240,'care','潮見ケアセンター'),(3,-120,'bank','風待信用金庫'),
    (3,-40,'townhall','風待町役場'),(3,24,'radio','風待放送局'),(3,109,'pharmacy','あじさい薬局'),
    (3,175,'dental','椿歯科'),(3,270,'sport','白砂スポーツ'),(3,365,'fire','東消防署'),
    (4,-400,'cafe','岬の喫茶室'),(4,-313,'clinic','西岬診療所'),(4,-186,'pottery','藍窯 工房'),
    (4,-142,'wind','風鈴工房 すず'),(4,5,'flower','花籠'),(4,125,'book','潮文庫'),(4,247,'pharmacy','青葉調剤'),
    (5,-345,'grocer','西岬青果'),(5,-254,'piano','波音ピアノ'),(5,-110,'barber','理容 山吹'),
    (5,-38,'nursery','たんぽぽ園'),(5,104,'cafe','珈琲 橙'),(5,296,'vet','ゆき動物病院'),(5,376,'post','青葉郵便局'),
    (6,-331,'ramen','坂のラーメン'),(6,-180,'clinic','山手医院'),(6,-76,'tailor','はる洋裁店'),
    (6,11,'bakery','桜あんぱん'),(6,177,'music','風のピアノ'),(6,278,'convenience','青葉商店'),(6,362,'laundry','青葉ランドリー'),
    (7,-303,'sports','山手道場'),(7,-213,'tea','夕月茶屋'),(7,-23,'market','山手青果店'),
    (7,90,'book','古書 そら'),(7,154,'camera','桜写真室'),(7,323,'clinic','花見台診療所'),
    (8,-232,'soba','蕎麦 石段'),(8,-75,'candy','鳥居前団子'),(8,28,'studio','空色アトリエ'),
    (8,175,'nursery','空見こども園'),(8,290,'bike','坂上自転車'),
    (9,-190,'tea','朝霧茶房'),(9,-10,'cafe','丘の喫茶室'),(9,159,'orchard','みかん直売所')]
GENERAL=[
    ('soba','手打ち蕎麦'),('fish','鮮魚'),('book','本店'),('tofu','豆腐店'),('stationery','文具'),
    ('tailor','仕立屋'),('tea','茶舗'),('bike','輪業'),('hardware','金物'),('barber','理髪店'),
    ('pottery','工房'),('florist','生花店'),('cafe','珈琲店'),('tavern','居酒屋'),('repair','電器'),
    ('music','音楽教室'),('fruit','果物店'),('sushi','寿司'),('bento','弁当'),('ramen','軒'),
    ('noodle','うどん'),('book','書房'),('candy','製菓'),('bakery','製パン'),('tea','茶屋')]
SURNAME='佐藤 鈴木 高橋 田中 伊藤 渡辺 山本 中村 小林 加藤 吉田 山田 佐々木 山口 松本 井上 木村 林 清水 斎藤 山崎 森 池田 橋本 阿部 石川 山下 中島 前田 藤田 小川 後藤 岡田 長谷川 村上 近藤 石井 坂本 遠藤 青木 藤井 西村 福田 太田 三浦 藤原 岡本 松田 中川 原田 小野 田村 竹内 金子 和田 石田 早川 水野 波多野 大島 森田 桜井 大野 夏目 千葉 黒川 宮崎 今井 東 日向 竹田 春日 秋山 大谷 江口 市川 真鍋 長岡 柳本 弓削'.split()
CRAFTS='angler carver florist baker reader student nurse musician artist family cook cyclist tailor camera tea gardener teacher journalist'.split()
SERVICE={
 'fresh':({'market','grocer','convenience'},300,'生鲜杂货'),
 'outdoor':({'garden','square','canalpark','field','grove','terrace','court','park','beach','shrine','tea-garden','promenade'},300,'户外休憩'),
 'transit':({'station','bus'},300,'公共交通'),
 'care':({'clinic','medical'},600,'医疗'),
 'learning':({'school','elementary','library','learning'},600,'学校与图书馆'),
 'meal':({'sushi','cafe','noodle','soba','tea','ramen','diner','bento','tavern','bakery','ice','candy'},600,'饮食'),
 'post':({'post','townhall','kiosk'},600,'邮政与公共服务')
}
INFILL={'fresh':('grocer','商店'),'outdoor':('park','児童遊園'),'care':('clinic','診療所'),
        'learning':('learning','分室図書館'),'meal':('bento','手作り弁当'),'post':('post','郵便局')}


class Town:
    def __init__(self):
        self.blocks=[]
        self.lots=[]
        self.stops=[]
        self.graph=nx.Graph()
        self.nodes=[]
        self.objects=[]
        self.paths={}
        self.sites={}
        self.audit=[]
        self.build()

    def build(self):
        for band in range(9):
            for a,b in pairs(cross_links(band)):
                if (a,b)==BANKS:
                    continue
                block=Block(band,a,b,areaopen(band,a,b))
                self.blocks.append(block)
                if not block.special:
                    self.subdivide(block)
        # Public frontages are assigned before the family-level furnishing seed.
        for i,u,k,name in ANCHORS:
            lots=[l for l in self.lots if l.row==i and l.use=='home']
            lot=min(lots,key=lambda l:abs(l.u-u)-.7*l.width)
            lot.use,lot.title=k,name
        used={l.title for l in self.lots}
        for l in self.lots:
            r=rng('trade',l.id)
            l.style=r.randrange(36)
            l.jobs=r.choice(CRAFTS)
            l.group=r.choice(SURNAME)
            if l.use!='home':
                continue
            chance=(.20,.68 if -170<l.u<120 else .18,.18,.22,.08,.10,.09,.09,.05,.04)[l.row]
            if r.random()<chance:
                k,desc=r.choice(GENERAL)
                l.use=k
                l.title=l.group+desc
                while l.title in used:
                    l.title=r.choice(SURNAME)+desc
                used.add(l.title)
            else:
                l.title=l.group+'邸'
        self.site_graph()
        self.walk_audit()

    def subdivide(self,b):
        for side in (1,-1):
            i=b.band+int(side<0)
            r=rng('lots',b.band,b.a,side)
            v=V[i]+side*HALF[i]
            bound=make_poly(b.u1+.20,b.u2-.20,min(v,b.middle),max(v,b.middle))
            seg=LineString([warp(u,v) for u in steps(b.u1,b.u2,.8)])
            count=max(1,round(seg.length/r.uniform(11.4 if i<4 else 13.2,14.3 if i<4 else 17.2)))
            lanes=[r.random()*.29+.84 for _ in range(count)]
            widths=[seg.length*l/sum(lanes) for l in lanes]
            cursor=0.
            last=None
            for j,w in enumerate(widths):
                target=cursor+w*.5
                cursor+=w
                u=lerp(b.u1,b.u2,target/seg.length)
                a=yaw_at(u,v)+(pi if side==-1 else 0)
                setback=r.uniform(1.24,2.6) if i<4 else r.uniform(2.1,3.8)
                width=min(w-1.56,11.6 if i<6 else 12.5)
                depth=min(r.uniform(8.1,12.7),abs(v-b.middle)-setback-1.0)
                id=f'{i:02d}{"N" if side>0 else "S"}{int(500+b.a):03d}-{j+1}'
                done=False
                # Pull back off acute corners. Every accepted footprint has a complete
                # 54 cm clear border for eaves, piping and emergency access.
                for k in range(10):
                    if done or width<6.38 or depth<6.6:
                        break
                    for offset in (0,.65,-.65,1.35,-1.35,2.05,-2.05,2.95,-2.95):
                        uu=u+offset
                        a=yaw_at(uu,v)+(pi if side==-1 else 0)
                        p=rotpt((0,setback+depth*.5,0),a,pt(uu,v,Z[i]))
                        lot=Lot(id,i,uu,side,p,a,width,depth,setback)
                        poly=lot.poly.buffer(.54,join_style=2)
                        if bound.covers(poly) and (last is None or not poly.intersects(last)):
                            self.lots.append(lot)
                            last=poly
                            done=True
                            break
                    depth-=.31
                    width-=.45

    def node(self,p):
        k=len(self.nodes)
        self.graph.add_node(k)
        self.nodes.append(rnd(p))
        return k

    def edge(self,k,h,delay=0.,stairs=False):
        a,b=self.nodes[k],self.nodes[h]
        length=dist(a,b)
        delta=abs(a[2]-b[2])
        cost=length/1.19+delay+delta*(2.75 if stairs else 1.4)
        self.graph.add_edge(k,h,m=round(length,3),s=round(cost,3))

    def site_graph(self):
        for b in self.blocks:
            if b.special and b.special not in ('wood','farm'):
                self.objects.append([b.band,b.u,b.special,b.special,3.7,'site-'+b.special+'-'+b.name])
        for l in self.lots:
            self.objects.append([l.row,l.u,l.use,l.title,l.setback,l.id])
        for i in (0,3,5,7,9):
            for u in ((-354,-182,-62,108,254,370) if i==0 else (-365,-246,-126,-12,123,215,351) if i!=9 else (-201,-60,118,258)):
                self.stops.append((i,u))
                self.objects.append([i,u,'bus',districts(i,u)+'前',.6,f'stop-{i}-{u}'])
        for u in (-350,-145,100,275,390):
            self.objects.append([0,u,'promenade','海岸遊歩道',.8,f'sea-{u}'])
        self.junction={}
        byid={l.id:l for l in self.lots}
        for i,v in enumerate(V):
            refs=links_on(i)
            places=[o for o in self.objects if o[0]==i]
            knots=sorted(set([*refs,*[o[1] for o in places],*steps(-413,414,9)]))
            last=None
            for u in knots:
                key=self.node(road(i,u))
                if last is not None:
                    self.edge(last,key,2.2 if u in (-278,-39,182,302) and i<=4 else 0)
                last=key
                self.junction[i,u]=key
                for row,x,kind,title,setback,uid in places:
                    if x!=u: continue
                    if uid in byid:
                        door=byid[uid].front
                    elif kind=='bus':
                        # A waiting position on the curb, with room for the shelter
                        # behind it. The transit pole stands next to the traveller.
                        door=road(i,u,HALF[i]-(1.33 if i in (0,3,7) else .965))
                    else:
                        s=-1 if kind=='promenade' else 1
                        door=road(i,u,s*(HALF[i]+setback))
                    h=self.node(door)
                    start=key
                    if uid in byid:
                        lot=byid[uid]
                        # Curves skew the road normal. Line up with the gate before
                        # crossing the front garden on the tighter bends.
                        offset=rotpt(vsub(self.nodes[key],door),-lot.yaw)
                        if abs(offset[0])>1.34:
                            start=self.node(rotpt((0,-lot.setback,0),lot.yaw,door))
                            self.edge(key,start)
                    self.edge(start,h,1.5 if HALF[i]>=4 else 0.)
                    self.sites[uid]=[h,kind,title]
            if i==0: continue
            for u in cross_links(i-1):
                path=[self.junction[i-1,u]]
                profile=link_profile(i-1,u)
                stairs=any(p[0]==q[0] for p,q in pairs(profile))
                for v,z in profile:
                    h=self.node(pt(u,v,z))
                    self.edge(path[-1],h,0.,stairs)
                    path.append(h)
                self.edge(path[-1],self.junction[i,u])
        assert nx.is_connected(self.graph)

    def walk_audit(self):
        # Choose a useful ground-floor programme within the least-served catchment.
        # No synthetic radius buffers. Audit the actual set of homes after each change.
        self.interventions=[]
        for tag,(kinds,limit,label) in SERVICE.items():
            while True:
                sources=[k for k,kind,name in self.sites.values() if kind in kinds]
                times,paths=nx.multi_source_dijkstra(self.graph,sources,weight='s')
                worst=max((l for l in self.lots if l.use=='home'),key=lambda l:times[self.sites[l.id][0]])
                seconds=times[self.sites[worst.id][0]]
                if seconds<=limit-.25:
                    self.paths[tag]=(times,paths)
                    break
                if tag=='transit':
                    lot=worst
                    uid='stop-'+lot.id
                    self.stops.append((lot.row,lot.u))
                    self.sites[uid]=[self.junction[lot.row,lot.u],'bus',lot.district+'バス停']
                    self.interventions.append([tag,uid,round(seconds)])
                    continue
                near=nx.single_source_dijkstra_path_length(self.graph,self.sites[worst.id][0],cutoff=limit*.64,weight='s')
                pool=[l for l in self.lots if l.use=='home' and self.sites[l.id][0] in near]
                def score(l):
                    k=self.sites[l.id][0]
                    return (abs(near[k]-limit*.35)*-.85+.26*times[k]+l.width*2)
                chosen=max(pool,key=score)
                kind,name=INFILL[tag]
                title=chosen.district+name
                if any(l.title==title for l in self.lots): title=chosen.group+name
                chosen.use=kind
                chosen.title=title
                self.sites[chosen.id][1:]=[kind,title]
                self.interventions.append([tag,chosen.id,round(seconds)])
        for l in self.lots:
            if l.use!='home': continue
            key=self.sites[l.id][0]
            row={'id':l.id,'town':l.district,'front':rnd(l.front),'name':l.title,'activity':l.jobs}
            for tag,(times,paths) in self.paths.items():
                dest=paths[key][0]
                site=next(uid for uid,s in self.sites.items() if s[0]==dest)
                length=sum(self.graph[a][b]['m'] for a,b in pairs(paths[key]))
                row[tag]=[site,round(times[key],1),round(length,1)]
            self.audit.append(row)

    def export(self,out=DATA):
        scores={}
        for tag,(kinds,limit,label) in SERVICE.items():
            t=np.array([a[tag][1] for a in self.audit])
            scores[tag]=dict(label=label,limit=limit,median=round(float(np.median(t)),1),p95=round(float(np.percentile(t,95)),1),
                             max=float(t.max()),over=int(sum(t>limit)))
        links=[[a,b,d['m'],d['s']] for a,b,d in self.graph.edges(data=True)]
        json_dump(out/'streets.json',dict(nodes=self.nodes,links=links,sites=self.sites,coverage=scores,homes=self.audit))
        print('Sites',len(self.lots),len(self.blocks),'blocks, uses',Counter(l.use for l in self.lots))
        print('Infill',self.interventions)
        print('Doors',len(self.audit),'network',int(sum(x[2] for x in links)),'m')
        for key,item in scores.items():
            print(key,item)


if __name__=='__main__':
    town=Town()
    town.export()
