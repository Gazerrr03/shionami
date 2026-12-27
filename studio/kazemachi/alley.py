"""Slope kits. The wall, parapet, hanging garden and landing follow actual steps.

A south-facing staircase is a small street in its own right. Walls are owned by
specific upper and lower parcels, so the coping finishes at their real corners.
"""
from ribbons import *
from shapely.geometry import Point
from plants import HYDRANGEA, bloom

LANES={
    (8,-100):('三重塔の坂','544757'),(6,-91):('ねこ坂','427377'),
    (5,-91):('金魚坂','b14131'),(7,-220):('湯の坂','724847'),
    (7,116):('花見坂','99485d'),(6,-328):('檸檬坂','636a29'),
    (8,-5):('見晴らし坂','285277'),(6,5):('雲の坂','57849a'),
    (5,-39):('月待坂','3c546d'),(4,-101):('海鳥坂','29455f'),
    (7,-328):('蜜柑坂','b86635'),(6,182):('校舎裏','945043'),
    (5,-205):('風の石段','555d69'),(7,361):('星明かり坂','4a4775')
}


def side_yaw(u,v):
    return frame(warp(u,v-.1),warp(u,v+.1))


def top_z(prof,v):
    return next((h for (a,h),(b,_) in pairs(prof) if a<=v<b),prof[-1][1])


def side_options(w,b,side,lane,prof,r,m,d):
    # side +1 means an eastern plot. The alternate coping colours and low
    # hedges come from the neighbours, not just the name of the stair.
    k=b.band
    seam=b.v2-(3.5 if b.special in ('wood','orchard') else 3.173) if b.special else b.middle
    uu=b.u1 if side==1 else b.u2
    if abs(uu-lane)>5:raise ValueError((b.name,side))
    z=Z[k+1]
    material=r.choice([('937e6e',STONE),('b3b1a5',BRICK),('73665e',STONE)])
    footing=r.choice([IRON,TEAL,BLACKWOOD,BRONZE])
    end=next((a for (a,h) in prof if h>=z-.114),prof[-1][0]-.16)
    if seam+.23<end:
        trace=[pt(uu,v,z) for v in steps(seam+.067,end-.152,1.612)]
        for p,q in pairs(trace):
            m.beam(p,q,.242,.16,GRANITE)
            m.beam(vadd(p,(0,0,.213)),vadd(q,(0,0,.213)),.179,.282,material)
            m.beam(vadd(p,(0,0,.379)),vadd(q,(0,0,.379)),.236,.076,GRANITE)
        parapet(m,trace,.828,footing,.625,.046,True,True)
        for i,v in enumerate(steps(seam+.264,end-.21,.951)):
            yaw=side_yaw(uu,v)+pi*(side<0)
            gap=z-top_z(prof,v)
            scale=r.uniform(.813,1.27)
            if gap>1.117 and r.random()<.664:
                w.place('ivy/'+str(r.randrange(6)),pt(uu-.129*side,v,z+.349),yaw,(1,1,min(scale,gap*.824)),'petals')
            if r.random()<.187:
                # Tiny trailing plants in a box clamped to the rail.
                p=pt(uu-.183*side,v,z+.46)
                with d.at(p,yaw):
                    d.box((0,0,.053),(.73,.244,.20),CEDAR,top=('52463a',DIRT))
                    for t in (-1,1):d.box((.21*t,-.087,.181),(.026,.089,.324),footing)
                for t in (-1,1):
                    w.place('bush/'+str(r.randrange(16)),rotpt((.153*t,0,.143),yaw,p),yaw,.431,'garden')
            elif not b.special and r.random()<.338:
                w.place('bush/'+str(r.randrange(16)),pt(uu+side*.338,v,z-.012),yaw,r.uniform(.731,1.012),'garden')
            if (i%7)==1 and gap>1.176:
                with d.at(pt(uu-.143*side,v,z-.178),yaw):
                    d.rod((0,0,-gap+.127),(0,0,.249),.037,'858477')
                    d.rod((0,0,-gap+.127),(0,.141,-gap+.127),.044,'767970')
                    for h in steps(.0,gap-.479,1.45):d.post(.0,.0,-h,.048,.049,IRON,6)
    # Pots and a pair of stools touch the treads only on real, level landings.
    for j,((a,h),(t,h1)) in enumerate(pairs(prof)):
        if t-a<2.826 or abs(h-h1)>.019:continue
        mid=(a+t)/2
        if (k,lane)==(6,-91) and 296<a<309:continue
        if 1.679<half_link(lane)<2.5 and j==0 and side>0:
            for u in (-.45,.35):
                v=mid+u+.14
                w.place('pot/'+str(r.randrange(16)),pt(uu-.614*side,v,h+.004),
                        side_yaw(uu,v),r.uniform(.842,1.19),'petals')
        elif r.random()<.415:
            v=mid-.329
            w.place('pot/'+str(r.randrange(16)),pt(uu-.553*side,v,h+.009),side_yaw(uu,v),1.03,'petals')
        if k<6 or j==0 or t>=prof[-1][0]-.7:continue
        if (side>0)!=(h>(Z[k]+z)/2):continue
        p=pt(uu-side*.238,mid,h+.014)
        with d.at(p,side_yaw(uu,mid)):
            d.post(0,0,0,2.689,.062,footing)
            d.post(0,0,0,.14,.118,GRANITE,8)
            d.post(0,0,2.596,.522,.167,('ffd08a',LIGHT),7,.198)
            d.post(0,0,3.122,.124,.258,footing,7,.079)
            d.post(0,0,3.243,.091,.036,BRASS)
            for x,y in circle(6):
                d.rod((x*.164,y*.164,2.639),(x*.198,y*.198,3.171),.012,IRON)
        w.light(vadd(p,(0,0,2.817)),'ffaa54',87,.417)


def marker(w,band,u,prof,m,d,name,body):
    half=half_link(u)
    v,h=prof[-1]
    a=side_yaw(u,v)-pi/2
    p=pt(u-half+.445,v-1.767,h+.012)
    with m.at(p,a):
        m.post(0,0,0,2.864,.084,BLACKWOOD,8)
        m.post(0,0,0,.272,.166,GRANITE,8)
        for z in (1.189,2.622):
            m.box((.029,.0,z),(.089,.322,.042),BRASS)
        m.box((.0,.0,1.924),(.444,.309,1.765),BLACKWOOD)
        for side in (-1,1):
            with m.at((0,.16*side,1.924),pi if side>0 else 0):
                print_at(m,(0,0,0),.404,1.658,name,CREAM,body,'brush',vert=True,lit=True)
        m.post(0,0,2.802,.175,.375,('435568',SLATE),4,.091)
    v,z=prof[0]
    x=half-.367
    for s in (-1,1):
        p=pt(u+x*s,v+1.076,z+.012)
        with d.at(p,a):
            d.box((0,0,.374),(.22,.219,.748),GRANITE)
            d.box((0,0,.974),(.216,.215,.452),('ffdeab',LIGHT))
            d.box((0,0,1.222),(.325,.324,.089),TEAL)
            for i in (-1,1):
                for k in (-1,1):d.post(.102*i,.104*k,.747,.463,.013,BLACKWOOD,4)
        w.light(vadd(p,(0,0,1.071)),'ffa456',46,.314)
    if band<5 or band==7 and u==-328:return
    # A different decoration on each run down to the port. The crossarms
    # meet both strings at their actual end points, keeping the headroom clear.
    for i,((v,h),(v2,h2)) in enumerate(pairs(prof)):
        if v2-v<2.5 or h>=Z[band+1]-.7 or h<Z[band]+1.05:continue
        t=(v+v2)*.5
        if u==-91 and band==6 and h>Z[band]+3.6:continue
        a=pt(u-half+.246,t,h+3.986); b=pt(u+half-.246,t,h+3.986)
        for x,y,z in (a,b):m.post(x,y,h,4.109,.046,BLACKWOOD)
        cable(m,a,b,.362,.017,IRON,12)
        for j in range(7):
            f=(j+.5)/7
            x,y,z=along(a,b,f)
            z-=.362*4*f*(1-f)
            if band%2==1:
                p=x,y,z-.207
                lantern(d,p,.152,(('ed6653' if j%2 else 'ffd190'),LIGHT))
                if j==3:w.light((x,y,z-.363),'ff9c64',96,.604)
            else:
                with d.at((x,y,z),side_yaw(u,t)-pi/2):
                    d.face([(-.135,0,0),(.057,.045,-.32),(.136,0,0)],
                           ((body,CREAM,'d6553e','95c7c4')[j%4],BRUSH))


def slopes(w,town):
    edges={}
    for b in town.blocks:
        edges[b.band,b.a,1]=b
        edges[b.band,b.b,-1]=b
    for band in range(3,9):
        for u in cross_links(band):
            if abs(u)>410 or u in BANKS:continue
            prof=link_profile(band,u)
            if not any(a==b for (a,h),(b,z) in pairs(prof)):continue
            m=Mesh();d=Mesh()
            r=rng('coping',band,u)
            for s in (-1,1):
                if b:=edges.get((band,u,s)):side_options(w,b,s,u,prof,r,m,d)
            if (band,u) in LANES:
                marker(w,band,u,prof,m,d,*LANES[band,u])
            w.put(f'edge/{band}/{u}',m,'street',bundle='slopes')
            w.put(f'ledge/{band}/{u}',d,'detail',bundle='slopes')
