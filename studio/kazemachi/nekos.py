"""Eight neighbourhood cats. Props, poses, and the small walking itinerary
use the same perches in the town frame. No billboard animals or screen dots."""
from alley import side_yaw, link_profile
from precinct import *
from headland import cape
from ropeway import RIDGE, ANGLE

ECRU='fff0db'
MILK='fff9ef'
JET='2a2431'
RUST='dd7829'
SLATE_BLUE='716b72'
HONEY='f3a33d'
SABLE='744331'
CHALK='eee7d8'
# Base, cheeks, forehead (left and right), back, eyes, narrow band.
COATS=[
    (ECRU,MILK,RUST,JET,RUST,'b0b355','c34236'),
    (JET,ECRU,JET,JET,JET,'ebbe45','dc583e'),
    (SLATE_BLUE,ECRU,'514652','514652','514652','9db367','638995'),
    (HONEY,ECRU,RUST,RUST,'cf672f','7ec79f','2b9096'),
    (ECRU,MILK,ECRU,ECRU,CHALK,'7dc3df','dd4863'),
    (SABLE,CHALK,SABLE,'37303a','403344','f8bf44','6cb8c1'),
    (JET,JET,JET,JET,'4a4047','a2cf60','dfbe5e'),
    (ECRU,MILK,'a99a8d','8b786c','c8b9a4','6098ab','ca3931')]


def fur(m,center,radii,colour,tilt=0,detail=24):
    """Latitude rings with an independent coat pattern on each animal."""
    x,y,z=center
    dx,dy,dz=radii
    n=detail//2
    row=None
    for i in range(n+1):
        b=pi*(i/n-.5)
        edge=[(dx*cos(b)*sin(a),-dy*cos(b)*cos(a),dz*sin(b)) for a in (j*tau/detail for j in range(detail))]
        pts=[(x+k,y+v+tilt*w,z+w) for k,v,w in edge]
        if row is not None:
            for j,(k,v,w) in enumerate(edge):
                col=colour(k/dx,v/dy,w/dz)
                loop=[row[j-1],row[j],pts[j],pts[j-1]]
                if i==1:loop.pop(0)
                if i==n:loop.pop()
                m.face(loop,col)
        row=pts


def head(m,i):
    base,bib,L,R,top,eye,band=COATS[i]
    def mask(x,y,z):
        if i==6:return base
        if y<-.17 and z<-.074*(1-abs(x))+.122-.07*abs(x):return bib
        if y<0 and abs(x)<.08+max(0,.26-z*.4):return bib
        if i in (2,3,5,7) and z>.47 and abs(x)>.06 and sin(16.25*x+2*z)>.74:return shade(top,.813)
        return L if x<.01 else R
    fur(m,(0,0,.012),(.109,.091,.093),mask,detail=36)
    for s,c in ((-1,L),(1,R)):
        # Triangular ears with a folded rim and a warm inner plane.
        outside=(.097*s,-.023,.047)
        inside=(.019*s,-.019,.088)
        apex=(.092*s,-.006,.141)
        back=(.073*s,.042,.063)
        front=(.067*s,-.054,.064)
        for a,b in pairs([outside,apex,inside,back,outside]):m.face([a,b,front],c)
        m.face([outside,apex,back],c)
        m.face([apex,inside,back],c)
        m.face([(.084*s,-.037,.066),(.088*s,-.02,.118),(.05*s,-.036,.085)],'db8e83')
        # Round bright eyes. The film camera comes close enough to see two catchlights.
        with m.at((.045*s,-.08,.017),s*.324):
            if i in (2,5):
                m.line([(-.023,-.002,-.003),(-.01,-.004,.005),(.002,-.006,.007),(.015,-.004,.004),(.022,-.002,-.002)],.0038,JET)
            else:
                m.ell((0,0,0),(.022,.008,.024),'271e2b',2)
                m.ell((0,-.004,-.001),(.019,.008,.019),eye,2)
                m.ell((-.001,-.009,.003),(.0124,.005,.018),JET,2)
                m.ell((-.007,-.013,.012),(.0055,.003,.0061),('fffdf2',GLINT),1)
                m.ell((.007,-.014,-.006),(.0023,.0016,.0026),MILK,1)
        m.ell((.015*s,-.083,-.014),(.023,.013,.016),bib,2)
        m.line([(0,-.096,-.012),(0,-.096,-.022),(.009*s,-.096,-.026),(.018*s,-.092,-.024)],.00147,'92534a')
        for j in (-1,0,1):
            whisker=[(.031*s,-.092,-.015+.005*j),(.075*s,-.097,-.015+.013*j),(.126*s,-.089,-.021+.022*j)]
            m.line(whisker,.00084,'eedcc2' if i in (1,5,6) else '996b55',4)
        if i in (0,3,4,7):m.ell((s*.061,-.073,-.014),(.011,.004,.0049),'edb199')
    m.ell((0,-.094,-.009),(.009,.006,.006),'cc7763',2)
    m.face([(-.009,-.098,-.009),(.009,-.098,-.009),(0,-.098,-.018)],'ab564c')


def pose(w,i,p,yaw,s,zone):
    base,bib,L,R,top,eye,band=COATS[i]
    def coat(x,y,z):
        if y<-.525 and abs(x)<.53+.324*z:return bib
        if i==0 and .11<z<.652 and x<.52 and y>.234:return JET
        if y>.01 and z<.88:
            if i in (2,3,5,7) and sin(z*19-y*3)>.65:return shade(top,.76)
            return top
        return base
    animal='neko-'+str(i)
    m=Mesh()
    fur(m,(0,.021,.161),(.101,.122,.161),coat,-.323)
    m.ell((0,-.048,.268),(.085,.082,.096),base,2)
    for j,k in ((-1,L),(1,R)):
        m.ell((.064*j,.029,.085),(.058,.087,.084),k if i!=0 else top,2)
        m.ell((.081*j,-.009,.024),(.037,.074,.023),bib,2)
        m.rod((.042*j,-.1,.034),(.048*j,-.046,.218),.029,base,12,.038)
        m.ell((.042*j,-.117,.023),(.037,.048,.024),bib,2)
        for c in (-1,1):m.rod((.042*j+.008*c,-.151,.031),(.042*j+.008*c,-.161,.013),.0013,shade(bib,.72))
    m.post(0,-.051,.258,.02,.088,band,24)
    m.loop((0,-.139,.256),.012,.003,BRASS,12,'y')
    m.ell((0,-.144,.238),(.016,.012,.016),'f5c44c',2)
    m.rod((-.015,-.157,.237),(.015,-.157,.237),.0017,'815333')
    m.ell((0,-.157,.233),(.003,.002,.004),JET)
    w.put(animal,m,'props',zone,'neighbours',True,p,yaw,s)
    face=Mesh()
    head(face,i)
    w.put(animal+'/head',face,'props',zone,'neighbours',False,rotpt((0,-.066*s,.345*s),yaw,p),yaw,s,animal+'#head')
    tail=Mesh()
    prev=(0,0,0)
    for j in range(1,19):
        a=j/18
        if i in (3,6,7):
            # Curl along the seat, away from the bench back.
            tip=(.179*sin(.599*pi*a),.038*sin(pi*a)-.198*a*a,.047*sin(pi*a)-.011*sin(2*pi*a))
        else:
            tip=(.133*sin(1.431*pi*a)*sin(pi*.5*a),.213*a,.151*a**2-.024*sin(pi*a))
        tint=top if j<15 else (bib if i in (0,1,3,5,7) else R)
        if j%5 in (2,3) and i in (2,3,5,7):tint=shade(tint,.693)
        tail.rod(prev,tip,.024,tint,9)
        tail.ell(tip,(.024,)*3,tint)
        prev=tip
    w.put(animal+'/tail',tail,'props',zone,'neighbours',False,rotpt((0,.098*s,.072*s),yaw,p),yaw,s,animal+'#tail')


def fishboxes(m):
    # Dry return crates outside the fish auction. Stencils face the wharf.
    for x,n,y,a in ((0,2,0,0),(-.916,1,.145,-.27),(.924,2,.031,.105)):
        with m.at((x,y,0),a):
            for i in range(n):
                with m.at((0,0,i*.376),.044*i):
                    m.box((0,0,.185),(.821,.541,.369),CEDAR,False)
                    for j in range(5):
                        m.box((.161*(j-2),0,.364),(.158,.561,.024),LIGHTWOOD)
                    for s in (-1,1):
                        for j in range(3):m.box((0,s*.28,.066+j*.116),(.842,.025,.112),LIGHTWOOD)
                        m.box((s*.358,0,.185),(.069,.622,.376),TIMBER)
                    print_at(m,(0,-.294,.18),.57,.175,'風待水産',INDIGO,'eee1bc','brush',mode='bare')


def kiosk(m):
    m.box((0,0,.344),(.68,.579,.704),('24646c',TILE),False)
    m.box((0,0,.716),(.788,.629,.061),BRASS)
    m.box((0,0,.385),(.654,.597,.527),('d54c38',LIME))
    print_at(m,(0,-.3,.387),.59,.472,'星の座',CREAM,'ae3538','heavy',sub='T I C K E T',lit=True)
    for s in (-1,1):
        m.box((s*.332,0,.394),(.048,.619,.612),BRASS)
        for j in range(5):
            m.ell((.33*s,-.313,.152+j*.126),(.022,.024,.021),('ffcc75',LIGHT))


def pawprints(m):
    for i in range(8):
        d=i/7
        x=sin(pi*d)*.366 + (-.066 if i%2 else .066)
        with m.at((x,-.331-d*1.299,.018),.767*(d-.5)):
            m.ell((0,0,0),(.032,.026,.008),RUST)
            for j in range(4):
                m.ell(((j-1.5)*.022,.045-.011*abs(1.5-j),0),(.009,.014,.008),RUST)


def ledge(m):
    from plants import bloom
    r=rng('nekosaka')
    m.box((0,0,.297),(.427,1.733,.584),('c4946e',BRICK),False)
    m.box((0,0,.587),(.49,1.799,.052),PLASTER)
    for i in range(3):m.box(((i-1)*.168,0,.628),(.154,1.832,.036),CEDAR)
    for s in (-1,1):
        m.post(0,.691*s,.646,.195,.082,TEAL,14,.123)
        m.loop((0,.691*s,.832),.12,.012,TEAL)
        for j in range(9):
            tip=(r.uniform(-.121,.121),.691*s+r.uniform(-.12,.12),r.uniform(.919,1.094))
            m.rod((0,.691*s,.822),tip,.007,'3d734e',5)
            bloom(m,tip,.051,r.choice(['ed705d','ff9b62','fff4d6']),r)
    with m.at((-.951,0,0)):pawprints(m)


def neighbours(w):
    def site(kind):
        slot=next(b for b in w.precincts if b['kind']==kind)
        return slot['center'],slot['yaw'],slot['id']
    def local(i,nick,label,clue,memory,frame,pos,turn,scale,approach,prop=None):
        o,a,zone=frame
        p=rotpt(pos,a,o)
        pose(w,i,p,a+turn,scale,zone)
        if prop:
            m=Mesh()
            prop(m)
            w.put('perch/'+str(i),m,'street',zone,'neighbours',8,rotpt((*pos[:2],0),a,o),a)
        at=rotpt(approach,a,o)
        w.neighbours.append(dict(id=i,name=nick,place=label,hint=clue,note=memory,
                            point=rnd(vadd(p,(0,0,.293*scale))),approach=rnd(at),ink=COATS[i][3]))
    lot=next(l for l,s,d,z in cape().sites if s==316)
    local(0,'なぎ','风铃坂','听见玻璃叮当响时，往矮处找。','画师一站起来洗笔，木凳就归它了。',
          (lot.front,lot.yaw,lot.id),(1.884,-.858,.552),.358,.89,(-3.492,-1.992,.026))
    mail=next(r for r in w.records if r[0]=='prop/mail' and r[9].startswith('site-station'))
    local(1,'こづつみ','风待町站','每天三次，邮差都得和它打招呼。','邮筒晒得暖烘烘，等过三班电车也不想下来。',
          (mail[1:4],mail[4],mail[9]),(0,0,1.627),-.328,.95,(.295,-5.861,.02))
    local(2,'しらす','渔港朝市','等木箱晒干，听渔船汽笛。','昨夜风大，今天的第一尾鱼要到八点才上岸。',
          site('fish'),(5.3,-8.142,.752),-.214,1.108,(.391,-8.887,.022),fishboxes)
    local(3,'きなこ','潮骚花园','藤萝下，和读书人分一把椅子。','书翻一页，耳朵就动一下。',
          site('garden'),(-9.894,-2.218,.505),pi-.18,.974,(-13.947,-.361,.063))
    local(4,'つき','星座影院','最早拿到晚场票的是谁？','散场后还在听片尾曲。街坊都管它叫小经理。',
          site('cinema'),(6.873,-10.892,.747),-.321,1.029,(1.976,-13.068,.022),kiosk)
    a=side_yaw(-91,301.41)-pi/2
    profile=link_profile(6,-91)
    z=next(h for (v,h),(e,_) in pairs(profile) if v<=301.41<e)
    local(5,'こむぎ','猫坂','沿着石头上的小脚印上楼。','走累了就坐一坐。这里正好能看见渡轮转弯。',
          (pt(-91+.976,301.41,z),a,'nekozaka'),(0,0,.646),-1.334,1.,(-.938,2.648,.188),ledge)
    local(6,'すみ','山吹温泉','泡完脚，回头看看檐下的长椅。','最喜欢黄昏，木屐和玻璃瓶叮叮当当的时候。',
          site('onsen'),(7.355,-4.121,.506),.201,.911,(3.52,-8.156,.017))
    local(7,'くも','风守山上站','缆车到站，去海的方向坐一会儿。','它记得住红色那辆，到了就用尾巴打招呼。',
          (RIDGE,ANGLE+pi,'summit'),(10.477,5.914,.63),pi+.394,1.096,(14.12,10.462,.019))
