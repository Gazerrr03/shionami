"""Issue domestic elevations, metric furniture and visitor targets together."""
from math import atan2
from rooms import *
from keepsakes import STORIES, PREFER, nearest_sites, cabinet, wall_board
from homeplan import solve, BRIDGE, TYPES

LACQUER=('764533',PLANK)
STRAW=('d3ba81',TATAMI)
SEASALT=('e9e5d2',LIME)
ECRU=('f4efe1',BOARD)
PORCELAIN='f7f6e8'
AQUA=('a7cfc9',TILE)
AIZOME=('355479',BRUSH)
RUSSET=('ac5240',BRUSH)


def slide(m,mode):
    cloth=mode in ('wash','linen')
    m.box((0,0,1.038),(.952,.039,2.076),AQUA if cloth else ECRU)
    for x in (-.448,.448):m.box((x,0,1.038),(.045,.062,2.076),LACQUER)
    for j in range(4):
        z=.036+j*.672
        m.box((0,0,z),(.943,.055,.032),TIMBER)
    for s in (-1,1):
        m.box((.341,s*.036,.961),(.059,.017,.164),IRON)
        if cloth:m.box((0,s*.029,1.597),(.367,.005,.123),TEAL)
    if mode=='bed':
        for j in range(6):
            m.box((-.322+j*.127,-.026,1.704),(.017,.023,.614),TIMBER)
    if mode=='wc':
        for s in (-1,1):print_at(m,(0,s*.037,1.535),.268,.162,'WC',PORCELAIN,TEAL,'sign')


def sanitary(m,mode):
    if mode=='wc':
        # The pan, pedestal and water tank share the occupied volume.
        m.block((0,0,.312),(.448,.731,.624))
        m.ell((0,-.057,.283),(.218,.312,.186),PORCELAIN,2)
        m.box((0,.278,.428),(.42,.198,.779),PORCELAIN)
        m.box((0,.013,.161),(.274,.389,.322),PORCELAIN)
        m.ell((0,-.056,.439),(.219,.309,.033),'e0ded1',2)
        m.ell((0,-.048,.464),(.211,.302,.022),PORCELAIN,2)
        m.rod((.16,.172,.668),(.16,.109,.668),.025,SILVER)
        m.post(0,.243,.813,.088,.021,SILVER)
        m.rod((0,.24,.899),(0,.115,.908),.021,SILVER)
    elif mode=='washer':
        m.box((0,0,.437),(.553,.56,.874),PORCELAIN,False)
        for y,r,tone in ((-.283,.212,SILVER),(-.308,.185,PANEL),(-.323,.144,'87a6ab')):
            m.rod((0,y,.401),(0,y-.017,.401),r,tone,18)
        m.box((-.128,-.291,.743),(.203,.03,.076),PANEL)
        for j in range(3):m.rod((.067+j*.068,-.302,.739),(.067+j*.068,-.329,.739),.023,TEAL)
        m.box((0,0,.941),(.496,.383,.114),AIZOME)
        m.box((0,.028,1.037),(.482,.373,.084),PORCELAIN)
    elif mode=='compact':
        m.box((0,0,.418),(.409,.391,.836),LIGHTWOOD,False)
        m.box((0,0,.843),(.434,.427,.049),PORCELAIN)
        m.ell((0,-.025,.872),(.174,.141,.026),AQUA,1)
        m.line([(0,.152,.861),(0,.152,1.083),(0,-.023,1.083)],.017,SILVER)
        m.box((0,.18,1.498),(.398,.042,.629),TIMBER)
        m.box((0,.151,1.498),(.352,.023,.584),('b7d1cf',METAL))
    elif mode=='wash':
        m.box((0,0,.412),(.553,.511,.824),('8eabaf',BOARD),False)
        m.box((0,0,.822),(.582,.532,.059),PORCELAIN)
        m.ell((0,-.033,.861),(.213,.152,.023),AQUA,1)
        m.line([(0,.146,.84),(0,.146,1.078),(0,-.02,1.078)],.02,SILVER)
        m.box((0,.232,1.569),(.515,.048,.768),TIMBER)
        m.box((0,.201,1.572),(.459,.026,.718),('aad1d8',METAL))
        m.box((0,.194,1.973),(.497,.102,.065),('fff2cc',LIGHT))
    else:
        bath=mode=='tub'
        length=1.11 if bath else .781
        m.box((0,0,.027),(length,.717,.053),AQUA,True)
        if bath:
            for s in (-1,1):
                m.box((s*.519,0,.224),(.072,.736,.446),PORCELAIN,False)
                m.box((0,.328*s,.213),(.989,.066,.423),PORCELAIN,False)
            m.box((0,0,.352),(.931,.577,.02),('88cfce',CRYSTAL))
        m.line([(-.281,.291,.11),(-.281,.291,1.928),(-.281,-.01,1.928)],.026,SILVER)
        m.rod((-.281,-.01,1.924),(-.281,-.067,1.857),.061,SILVER,9,.101)
        m.rod((-.31,.237,.914),(.148,.237,.914),.036,SILVER,9)
        for s in (-1,1):m.post(.221+s*.068,.262,.081,.266,.043,PORCELAIN if s<0 else TEAL,9)
        m.box((length*.5,.047,1.226),(.027,.61,1.793),('ebeecc',SCREEN),False)


def galley(m,wide):
    # A compact combo from a real catalogue size or a separate worktop.
    width=2.52 if wide else 2.04
    # The rail also carries the extractor where a window starts mid-bay.
    m.box((-.291,.321,1.44),(width-.588,.034,1.497),('ead9bd',TILE))
    m.box((-.291,.314,2.202),(width-.581,.089,.072),LACQUER)
    for j in range(3):
        m.box((-width/2+.067+j*(width-.722)/2,.298,1.51),(.053,.058,1.344),TIMBER)
    counter=width-.588
    left=-width/2
    x=left+counter/2
    m.box((x,0,.44),(counter,.601,.88),TIMBER,False)
    m.box((x,0,.878),(counter,.632,.045),PORCELAIN)
    for j in range(4):
        xx=left+(j+.5)*counter/4
        m.box((xx,-.309,.457),(.236*counter,.052,.746),LIGHTWOOD)
        m.box((xx,-.348,.724),(.138,.029,.037),SILVER)
    m.box((left+.348,0,.906),(.543,.384,.02),SILVER)
    m.box((left+.348,0,.918),(.447,.32,.012),'567277')
    m.line([(left+.56,.231,.903),(left+.56,.231,1.184),(left+.388,.122,1.184),
            (left+.388,.122,1.098)],.027,SILVER)
    hob=left+counter-.321
    m.box((hob,0,.91),(.561,.461,.024),PANEL)
    for k in (-1,1):m.loop((hob+.134*k,0,.933),.104,.01,SILVER,12)
    m.box((hob,.019,1.761),(.599,.528,.114),PANEL)
    m.box((hob,.184,2.054),(.406,.18,.486),SILVER)
    m.post(hob+.13,.006,.935,.165,.103,SEAL,14)
    m.post(hob+.13,.006,1.104,.015,.109,BRASS,14)
    m.box((left+.368,.172,1.995),(.693,.233,.573),LIGHTWOOD)
    m.rod((left+.08,.137,1.636),(left+.642,.137,1.636),.017,IRON)
    for j in range(4):
        xx=left+.149+j*.123
        m.rod((xx,.141,1.62),(xx,.107,1.47),.011,BRONZE)
        m.ell((xx,.092,1.42),(.03,.018,.063),SILVER,1)
    fridge=width/2-.284
    m.box((fridge,0,.871),(.568,.617,1.742),('bfd0ce',METAL),False)
    for z in (.536,1.428):
        m.box((fridge,-.314,z),(.567,.038,.022),PANEL)
        m.box((fridge-.125,-.344,z+.066),(.181,.023,.03),SILVER)
    m.box((fridge,-.319,1.251),(.177,.026,.212),PORCELAIN)
    m.post(fridge,.007,1.769,.08,.171,TIMBER,13)
    for j in range(3):m.ell((fridge+(j-1)*.096,.014,1.823),(.065,.071,.064),'ef9521',1)


def bento(m,large,style):
    width=1.34 if large else .836
    table(m,(0,0,0),width,.659,.722,LIGHTWOOD)
    for y in (-1,1):
        for x in ((-.328,.328) if large else (0,)):
            chair(m,(x,.622*y,0),0 if y>0 else pi)
            m.box((x,.153*y,.733),(.575,.243,.012),AIZOME if style%2 else RUSSET)
            m.post(x-.131,.152*y,.743,.076,.084,PORCELAIN,12,.111)
            m.ell((x-.131,.152*y,.817),(.108,.093,.047),PORCELAIN,1)
            cup(m,x+.146,.143*y,.739,TEAL)
            for j in range(2):m.rod((x+.015+j*.022,.061*y,.747),(x+.015+j*.022,.259*y,.747),.005,BLACKWOOD,5)


def sleeper(m,twin,weave):
    width=.964 if twin else 1.242
    level=.096 if weave else .331
    m.box((0,0,level/2),(width,2.046,level),TIMBER,False)
    m.box((0,0,level+.065),(width-.01,2.022,.13),PORCELAIN)
    m.box((0,-.267,level+.194),(width,1.483,.124),AIZOME if weave else RUSSET)
    m.box((0,.414,level+.211),(width,.173,.124),('ffeed9',BRUSH))
    m.ell((0,.74,level+.201),(.38,.233,.091),PORCELAIN,2)
    for j in range(3):m.box((0,-.837+.045*j,level+.258),(width-.022,.015,.008),PORCELAIN)


def threshold(m,variant):
    # Hinged slipper drawers, a bag ledge, writing light and an umbrella well.
    m.box((0,0,.447),(.961,.338,.894),('996a4c 8c6351 674842 87644a 614537 9d6a4c'.split()[variant],PLANK),False)
    for j in range(4):
        m.box((0,.174,.154+j*.203),(.904,.025,.184),LIGHTWOOD)
        m.box((0,.204,.204+j*.203),(.16,.025,.026),IRON)
    m.box((0,0,.906),(.99,.371,.036),LACQUER)
    m.post(.277,0,.928,.18,.06,TEAL,10,.088)
    for j in range(4):
        m.rod((.277,0,1.055),(.155+j*.083,.014,1.345-.029*j),.008,TEAL,5)
        m.ell((.155+j*.083,.014,1.345-.029*j),(.052,.043,.066),RUSSET,1)
    m.box((-.153,0,.948),(.423,.238,.046),AIZOME)
    m.rod((.623,-.012,.009),(.623,-.012,.421),.112,BRONZE,13)
    for j in range(2):
        xx=.624+j*.042
        m.rod((xx,0,.115),(xx,0,.956),.011,IRON,7)
        m.rod((xx,0,.883),(xx,0,.241),.046,AIZOME if not j else RUSSET,10,.071)
        m.rod((xx,0,.956),(xx+.053,0,.956),.018,TIMBER,6)
    for s in (-1,1):
        m.post(.388*s,0,1.529,.309,.062,('ffea94',LIGHT))
        m.post(.388*s,0,1.832,.021,.08,BRONZE)
        m.post(.388*s,0,1.848,.962,.008,BRONZE,5)
        m.post(.388*s,0,2.795,.043,.07,LACQUER)


def veranda(m):
    m.box((0,0,1.095),(.753,.018,2.166),('96c2c8',GLASS))
    for sign in (-1,1):
        m.box((sign*.351,0,1.097),(.052,.049,2.194),TIMBER)
        m.box((0,0,1.097+sign*1.067),(.753,.049,.06),TIMBER)
    m.box((0,0,.583),(.65,.052,.038),TIMBER)
    # Inside meeting bead on the right stile. Kept off the opposite
    # leaf's face and below the head rail, including at packed precision.
    m.box((.369,.0285,1.089),(.024,.008,2.178),LACQUER)


def chest(m):
    # A low tansu keeps the stair view clear. Two banks of finger pulls,
    # feet, a folded cloth and a lacquer tray sit below the window sill.
    m.box((0,0,.385),(1.228,.526,.738),LIGHTWOOD,False)
    m.box((0,0,.048),(1.176,.508,.096),LACQUER)
    m.box((0,0,.766),(1.235,.541,.041),CEDAR)
    for side in (-1,1):
        x=side*.302
        for n in range(3):
            z=.207+.21*n
            m.box((x,-.27,z),(.587,.035,.19),TIMBER if n<2 else LIGHTWOOD)
            m.box((x,-.291,z),(.114,.01,.049),IRON)
            m.rod((x-.056,-.31,z),(x+.056,-.31,z),.012,BRASS,7)
    for j in range(2):
        m.box((-.26,0,.802+.029*j),(.459,.29,.031),AIZOME if j else SEASALT)
    m.post(.335,.025,.789,.032,.143,LACQUER,16,.159)
    m.post(.335,.025,.819,.005,.141,STRAW,16)


def wardrobe(m):
    m.box((0,0,1.05),(1.234,.53,2.1),LIGHTWOOD,False)
    for s in (-1,1):
        x=.306*s
        m.box((x,-.278,1.223),(.601,.041,1.688),SEASALT)
        m.box((.105*s,-.312,1.068),(.026,.041,.174),BRONZE)
        for i in range(2):
            m.box((x,-.273,.119+i*.166),(.602,.037,.159),TIMBER)
            m.box((x,-.306,.119+i*.166),(.099,.038,.025),IRON)


def alcove(m,i,label):
    # A shallow tokonoma with a regional print, storage and task lighting.
    r=rng('niche',label)
    m.box((0,.099,1.094),(1.49,.041,2.188),('c49972',BOARD))
    m.box((0,0,.249),(1.491,.273,.498),LACQUER,False)
    m.box((0,-.015,.503),(1.507,.301,.041),LIGHTWOOD)
    for side in (-1,1):
        m.box((.725*side,0,1.302),(.045,.281,1.727),CEDAR)
        m.box((.352*side,-.143,.257),(.676,.046,.394),STRAW)
        m.box((.112*side,-.167,.244),(.026,.02,.102),IRON)
    m.box((0,-.025,2.169),(1.549,.342,.052),LACQUER)
    m.box((0,-.127,2.132),(1.22,.061,.026),('ffe5a4',LIGHT))
    motifs=('boat','bough','cat','railcar','shrine','beacon','cinema','goldfish')
    m.box((-.163,.067,1.39),(.752,.046,1.073),ECRU)
    print_at(m,(-.163,.038,1.391),.649,.983,label,INDIGO,'fff6db','brush',mode='woodcut/'+motifs[i])
    for z in (.837,1.945):m.rod((-.573,.031,z),(.243,.031,z),.023,TIMBER,6)
    vase(m,(.476,-.04,.531),SPINES[i],r)
    for j in range(3):
        m.box((-.418,-.032,.552+.064*j),(.416,.217,.061),SPINES[(i+j)%9])
    cup(m,.027,-.06,.523,TEAL)


def home_kit(w):
    for key in sorted(STORIES):w.add('life/object/'+key,cabinet(key),'keepsakes',8)
    for i in range(12):w.add('life/memory/'+str(i),wall_board(i),'keepsakes',7)
    def add(key,fn,*args):
        m=Mesh()
        fn(m,*args)
        w.add(key,m,'homes',6)
    for i in range(6):
        add('life/door/'+str(i),threshold,i)
        add('life/kitchen/'+str(i),bento,i>=3,i)
    for k in ('wc','bed','wash'):add('panel/'+k,slide,k)
    for k in ('wc','washer','wash','compact','tub','shower'):add('water/'+k,sanitary,k)
    for i,name in enumerate(('網元','縁側','通り庭','家事','坂道','平屋','工房','海風')):
        add('fitting/alcove'+str(i),alcove,i,name)
    add('panel/veranda',veranda)
    add('fitting/storage',wardrobe)
    add('fitting/chest',chest)
    for i in range(2):
        add('fitting/galley'+str(i),galley,i)
        for j in range(2):add(f'fitting/rest{i}-{j}',sleeper,i,j)


class House:
    def __init__(self,w,h,plan):
        self.w,self.h,self.p=w,h,plan
        self.id=h['id']
        self.s,self.dy=h['flight']
        self.a,self.b=[d/2 for d in h['dims']]
        self.sx,self.sy=self.a/A,self.b/D
        self.L=-self.a+.205
        self.R=(2.497*self.sx-.062 if h['levels']>1 else self.a-.213)
        self.m=Mesh()
        self.level=0

    def side_storage(self,y):
        # Use actual openings in the selected shell, including mirrored
        # plans, rather than assuming the outer wall can support a wardrobe.
        conflict=any(f==self.level and hi>y-.636 and lo<y+.636 for f,lo,hi in self.windows)
        x=self.L+.079+.09*self.sx
        self.item('fitting/chest' if conflict else 'fitting/storage',x,y,pi/2)

    def pt(self,x,y,z=0):
        return rnd(rotpt((x*self.s,y,self.level*LEVEL+SILL+z),self.h['yaw'],self.h['origin']))

    def feet(self,x,y,z=0):
        X,Y,Z=self.pt(x,y,z)
        return [X,Z,-Y]

    def use(self,tag,x,y):
        self.p['uses'].append([tag,self.level,self.feet(x,y)])

    def item(self,key,x,y,yaw=0,z=0,actor='',scale=1.):
        angle=self.h['yaw']+self.s*yaw
        self.w.place(key,self.pt(x,y,z),angle,scale,'furniture',self.id,actor)
        if actor:
            self.p['doors'].append([key,self.level,self.pt(x,y,z)])
        else:
            self.p['objects'].append([key,self.level,*rnd([x,y,yaw,z])])

    def wall(self,x,y,w,d,height=2.91,c=SEASALT):
        if min(w,d)<.002:return
        self.m.box((x,y,height/2),(w,d,height),c,False)
        self.m.box((x,y,.046),(w+.012,d+.012,.092),TIMBER)
        self.m.box((x,y,height-.046),(w+.012,d+.012,.092),LACQUER)

    def divider(self,x,start,end,centre,direction,mode):
        left,right=sorted([start,end])
        # Fixed jambs and head, with a dedicated 109 mm side pocket.
        for a,b in ((left,centre-.454),(centre+.454,right)):
            self.wall(x,(a+b)/2,.081,b-a)
        self.m.box((x,centre,2.517),(.081,.908,.786),SEASALT,False)
        # Rabbet overlaps the leaf edges in both front and oblique views.
        # The leading stop and the head do not enter the sliding track.
        for side in (-1,1):
            self.m.box((x+.004,centre+.468*side,1.045),(.112,.077,2.09),TIMBER)
        self.m.box((x,centre,2.086),(.114,.961,.115),TIMBER)
        self.m.box((x+.167,centre+.474*direction,2.087),(.021,1.974,.125),LACQUER)
        self.m.box((x+.106,centre-.498*direction,1.044),(.121,.039,2.088),LACQUER)
        self.m.box((x+.056,centre+.465*direction,2.109),(.19,1.895,.054),LACQUER)
        self.item('panel/'+mode,x+.109,centre,pi/2,actor='partition#'+str(direction*self.s*.964))

    def return_jamb(self,x,depth):
        # The solid cheek turns into the opaque entrance pier. Keep the
        # moving leaf's raceway free even on deep, mirrored plots.
        back=max(depth,.414*self.sy)
        front=.382*self.sy
        self.m.box((x-.05,-self.b+(back+front)/2,1.445),(.19,back-front+.021,2.89),TIMBER)
        self.m.box((x-.021,-self.b+.21*self.sy,2.563),(.129,.399*self.sy,.624),SEASALT)
        self.m.box((x-.062,-self.b+.127*self.sy,1.126),(.157,.153*self.sy,2.252),TIMBER)

    def wet(self,end,full):
        outer=self.b-(.59 if end<0 else .206)
        inner=outer-2.312
        L=self.L
        E=(-1.355*self.sx if end<0 else -.528) if full else L+1.195
        mid=L+1.052 if full else E
        entry=end*(outer-1.612)
        self.wall((L+E)/2,end*inner,E-L+.083,.086)
        self.wall((L+E)/2,end*outer,E-L+.076,.051,2.4,('dbd6c2',TILE))
        self.wall(L-.014,end*(outer-1.156),.048,2.31,2.335,('d2dcca',TILE))
        self.divider(mid,end*inner,end*outer,entry,end,'wc')
        if end<0 and not self.level:self.return_jamb(E,.59)
        self.m.box(((L+E)/2,end*(outer-1.16),.006),(E-L,2.241,.012),AQUA)
        turn=0 if end>0 else pi
        wx=(mid+L)/2
        self.item('water/wc',wx,end*(outer-.452),turn)
        self.p.setdefault('pans',[]).append([self.level,self.feet(wx,end*(outer-.389),1.012)])
        self.use('wc',wx,end*(outer-1.255))
        self.use('wc-entry',wx,entry)
        self.m.box((L+.032,end*(outer-1.127),.742),(.055,.637,.047),TIMBER)
        self.m.rod((L+.094,end*(outer-.814),.561),(L+.094,end*(outer-1.048),.561),.069,PORCELAIN,9)
        if full:
            self.divider(E,end*inner,end*outer,entry,end,'wash')
            width=E-mid
            compact=width<1.682
            basin=mid+(.402 if compact else .473)
            bath='tub' if width>=2.001 else 'shower'
            bx=E-(.655 if bath=='tub' else .46)
            self.item('water/compact' if compact else 'water/wash',basin,end*(outer-.338),turn)
            self.item('water/'+bath,bx,end*(outer-.445),turn)
            self.use('basin',basin,entry)
            self.use('bathe',bx,entry)
            if width>2.64:
                self.item('water/washer',mid+1.135,end*(outer-.364),turn)
                self.use('wash-clothes',mid+1.135,entry)
            self.use('change',E-.394,entry)
        return inner-.079

    def sleep(self,end,limit):
        # Put the pillow against the quiet end. The sight screen continues
        # past the foot, even with the entrance fully open.
        start=self.b-(.633 if end<0 else .249)
        E=(-1.36*self.sx if self.level==0 and end<0 else -.59)
        L=self.L
        free=E-L
        span=start+limit
        double=free>=3.12 and self.p['members']>1
        cross=self.p['bed_axis']=='cross' and free>=2.88
        gate=end*(-limit+.661)
        self.divider(E,-end*limit,end*start,gate,end,'bed')
        if self.level==0:
            # Return the screen across the front end, behind the entry pocket.
            # A high transom keeps borrowed light above all sight lines.
            with self.m.at(((L+E)/2,-self.b+.534,0)):
                self.m.box((0,0,.993),(free+.148,.076,1.986),('efe3c9',BOARD),False)
                self.m.box((0,0,2.342),(free+.148,.041,.683),('ffe9af',SCREEN))
                for z in (.092,1.983,2.681):
                    self.m.box((0,0,z),(free+.156,.104,.064),TIMBER)
                for j in range(7):
                    self.m.box(((j-3)*free/7,.032,2.342),(.041,.04,.68),TIMBER)
            self.wall(E,-self.b+.589,.082,.159)
            self.return_jamb(E,.534)
            self.m.box(((L+E)/2,-self.b+.534,2.79),(free+.144,.069,.218),SEASALT)
        self.wall((E+L)/2,-end*limit,E-L,.075)
        self.use('bed-in',E-.375,gate)
        for j in range(2 if double else 1):
            key='fitting/rest%d-%d'%(double,self.p['generation']=='昭和')
            if cross:
                x,y=L+1.106,end*(start-.824)
                rot=pi/2
                self.use('bed-foot',x+1.364,y)
            else:
                x,y=L+(.601+1.836*j if double else .781),end*(start-1.094)
                rot=0 if end>0 else pi
                self.use('bed-foot',x,y-end*1.386)
            self.item(key,x,y,rot)
            self.p.setdefault('pillows',[]).append([self.level,self.feet(x-.74*sin(rot),y+.74*cos(rot),.61)])
        if double:self.use('bed-gap',L+1.504,end*(start-1.218))
        if span>4.44:
            self.side_storage(-end*(limit-.847))
            self.use('storage',L+1.107,-end*(limit-.847))
        # The sleeping area has a quiet strip for reading and folding linen.
        if span>6.243 and not cross:
            k=list(TYPES).index(self.p['family'])
            self.item('fitting/alcove'+str(k),L+.156,end*(start-2.98),pi/2)
            self.use('read',L+.874,end*(start-2.98))
        if free>2.49:
            depth=min(span-1.32,3.67)
            self.m.box(((E+L)/2,end*(start-depth*.5-.024),.005),(free-.16,depth,.01),STRAW)
            for j in (-1,0,1):
                self.m.box(((E+L)/2+j*(free-.227)*.494,end*(start-depth*.5-.024),.012),(.021,depth,.006),AIZOME)
        if self.level:
            # Join the partition to the window lining. Terrace doors run
            # along the facade, so the room ends in a shoji return here.
            if end<0 and self.h['terrace']:
                self.m.box(((E+L)/2,end*start,1.445),(free+.08,.052,2.89),ECRU,False)
                for z in (.106,1.096,2.15,2.768):
                    self.m.box(((E+L)/2,end*start,z),(free+.08,.076,.05),TIMBER)
            else:
                gap=self.b-start-.086*self.sy
                self.wall(E,end*(start+gap/2),.081,gap+.009)
        # Soft reed blind above the headboard.
        self.m.box(((L+E)/2,end*start,1.626),(free,.034,.946),STRAW)
        for z in (1.151,2.102):self.m.box(((L+E)/2,end*start,z),(free,.049,.037),LACQUER)

    @property
    def ceiling(self):
        # Local finished-floor datum. Seat hangers 4 mm into the underside.
        return (2.89 if self.level+1==self.h['levels'] else 2.834)+.004

    def genkan(self,i):
        s=self.sx
        y=-self.b+.94*self.sy
        # Rigid shoes, bags and low seat inside the tile reveal.
        x=1.294*s-.218
        cab=1.437*s
        front=-self.b+.533*self.sy+.117
        self.item('life/door/'+str(i),cab,front,0)
        self.m.box((cab,front,-.047),(.907,.316,.094),LACQUER)
        if self.h['levels']==1:
            for j in (-1,1):
                self.m.post(cab+.388*j,front,2.833,.061,.058,LACQUER)
        self.use('bag',cab,front+.59)
        self.use('umbrella',cab+self.s*.576,front+.59)
        self.use('welcome',0,-2.29*self.sy)
        self.m.box((-x,y,.106),(.361,.646,.396),TIMBER,False)
        self.m.box((-x,y,.315),(.39,.669,.049),STRAW)
        self.use('bench',-x+.501,y)
        if self.p['entry']!='recess':
            cx=-1.304*s
            for j in range(8):
                self.m.box((cx,y+.588+j*.083,.942),(.052,.036,1.884),TIMBER,False)
            if self.p['entry']=='court':
                self.m.box((cx-.257,y+.923,.17),(.37,.649,.334),('988272',STONE),False)
                for j in range(4):
                    self.m.ell((cx-.25,y+.719+j*.129,.461+.054*(j%2)),(.206,.151,.186),'6b945e',1)
        # A downlit wall nook beside the step doubles as the shoe-changing seat.
        self.m.box((-x,y,.351),(.316,.123,.024),AIZOME)
        for j in (-1,1):
            self.m.box((-x+.083,y+j*.123,.032),(.213,.092,.044),('ede5ca',BRUSH))
        if self.p['family']=='平屋':
            edge=-2.818*self.sy
            # Flush infill on the central 82 cm, leaving a sitting step aside.
            reach=min(.932,1.01*self.sy)
            self.m.slab([(-.41,edge-reach,-.091),(.41,edge-reach,-.091),(.41,edge,.002),
                         (-.41,edge,.002)],.031,LIGHTWOOD,nav=True)
        self.m.post(0,y,2.744,self.ceiling-2.744,.026,BRONZE)
        self.m.box((0,y,self.ceiling-.011),(.149,.106,.022),LACQUER)
        self.m.box((0,y,2.714),(.416,.317,.063),('fff5d1',LIGHT))
        self.m.box((0,-self.b-.23,2.539),(.125,.139,.165),TIMBER)
        self.m.box((0,-self.b-.23,2.418),(.339,.274,.126),('ffce97',LIGHT))

    def shop(self,raw,kind,page):
        # A rigid occupation-specific bench and a raised shelf on its rear rail.
        R=self.R
        y=(-1.104 if self.p['galley']=='side' and self.p['level']==0 else -.389)
        x=R-.421
        angle=-pi/2
        key='rooms/'+self.h['work']
        pos=self.pt(x,y)
        raw['instances'].append([key,*pos,round(self.h['yaw']+self.s*angle,6),1.,1.,1.,'furniture',self.id,''])
        raw['stats']['instances']+=1
        raw['stats']['triangles']+=raw['meshes'][key][3]
        self.p['objects'].append([key,0,x,y,angle,0])
        self.use('work',R-1.241,y)
        # The exhibit and its adjacent caption form one asymmetric asset.
        # The workbench rotates with the flight, so its local X maps to -sY.
        # Keep both plinths inside the rear shelf, including on mirrored lots.
        display='life/object/'+kind
        lo,_,_,hi,_,_=self.w.meshes[display][4]
        along=-(lo+hi)/2
        if self.h['work']=='angler':
            # Clear the rods in depth and align the miniature on their open side.
            along=.831-.026-hi
        shelf=R-.205
        self.m.box((shelf,y,1.661),(.304,1.662,.045),LIGHTWOOD)
        self.m.box((R-.034,y,2.036),(.041,1.655,.776),TIMBER)
        obj=shelf,y-self.s*along
        self.item(display,*obj,angle,1.684)
        self.item('life/memory/'+str(page),R-.082,y,angle,2.581)
        self.h['shelf']={'position':self.feet(R-1.372,y),'target':self.feet(*obj,1.937)}
        self.use('keepsake',R-1.372,y)
        return self.pt(*obj,1.918)

    def kitchen(self):
        R=self.R
        side=self.p['galley']=='side'
        wide=(R>=2.92 if not side else self.sy>=1.135)
        size=2.52 if wide else 2.04
        x,y,rot=(R-.337,1.162 if not self.level else .212,-pi/2) if side else (max(R-size/2,.29+size/2),self.b-max(.437,.234+.192*self.sy,.365+.09*self.sy),0)
        self.item('fitting/galley'+str(int(wide)),x,y,rot)
        for k,j in [('sink',.348),('cook',size-.909),('cold',size-.284)]:
            u,v,_=rotpt(((j-size/2)*self.s,-.798,0),rot,(x,y,0))
            self.use(k,u,v)

    def dining(self,end,limit,k):
        large=k>=3
        if self.h['levels']==1:
            x,y=self.R-2.467,-.287
        elif self.level:
            x,y=-1.587,end*(self.b-1.468)
        else:
            x,y=self.L+(.973 if large else .886),end*((self.b-.539-limit)*.5)
            if self.p['screen']!='open':
                # A waist-high sideboard with a kumiko screen belongs to
                # the dining group. It no longer divides the empty hall.
                xx=x+1.104
                for q in ([1,-1] if self.p['screen']=='through' else [1]):
                    with self.m.at((xx,y+q*.924,0)):
                        self.m.box((0,0,.348),(.334,.945,.696),TIMBER,False)
                        self.m.box((0,0,.052),(.341,.95,.085),LACQUER)
                        self.m.box((0,0,.713),(.364,.971,.047),LIGHTWOOD)
                        for sign in (-1,1):
                            self.m.box((.17,.226*sign,.372),(.025,.433,.511),STRAW)
                            self.m.box((.19,.082*sign,.403),(.02,.035,.088),IRON)
                            self.m.box((.111,.451*sign,1.04),(.048,.043,.688),TIMBER)
                        for j in range(9):
                            self.m.box((.111,(j-4)*.092,1.048),(.022,.021,.626),CEDAR)
                        self.m.box((.111,0,1.375),(.069,.951,.044),LACQUER)
                        if q>0:vase(self.m,(-.058,.177,.737),TEAL,rng('iris',self.id))
        turn=pi/2 if self.level else 0
        self.item('life/kitchen/'+str(k),x,y,turn)
        with self.m.at((x,y,.004),turn):self.m.box((0,0,0),((1.58 if large else 1.15),1.974,.008),STRAW)
        self.m.rod((x,y,2.636),(x,y,self.ceiling),.018,BRONZE)
        self.m.box((x,y,2.588),(.437,.397,.106),('ffeab7',LIGHT))
        for sign in (-1,1):
            self.use('meal',x-sin(turn)*sign*1.224,y+cos(turn)*sign*1.263)
            for j in ((-.328,.328) if large else (0,)):
                self.p.setdefault('pulled',[]).append([self.level,self.pt(x+j*cos(turn)-.972*sign*sin(turn),y+j*sin(turn)+.972*sign*cos(turn))])
        self.use('serve',x,y-end*.733) if self.level else self.use('serve',x+(.962 if large else .774),y)

    def balcony(self):
        for sign in (-1,1):
            self.item('panel/veranda',sign*.377*self.sx,-self.b+.242*self.sy,0,actor='partition#'+str(.771*sign*self.s*self.sx),scale=(self.sx,self.sy,1))
        self.use('terrace',0,-self.b-.578*self.sy)
        k=int(self.h['kit'].split('/')[-1])
        if k%3==2:self.use('dry',self.s*(-2.37 if k%2 else 2.37)*self.sx,-self.b-.56*self.sy)

    def build(self,raw,kind,page,door,kitchen):
        m=self.m
        p=self.p
        total=self.h['levels']
        for level in range(total):
            self.level=level
            end=p['bath_end'] if not level or p['level']==level else 1
            with m.at((0,0,SILL+level*LEVEL)):
                limit=self.wet(end,not level)
                bed=level or total==1
                if bed:self.sleep(-end,limit)
                if not level:
                    self.genkan(door)
                    obj=self.shop(raw,kind,page)
                if level==p['level']:
                    self.kitchen()
                    self.dining(-end if not level else end,limit,kitchen)
                if level and self.h['terrace']:self.balcony()
                if level and level!=p['level']:
                    self.item('fitting/chest' if level==total-1 else 'fitting/storage',self.R-.218,.976,-pi/2)
                    self.use('closet',self.R-1.17,.976)
                if level==0 and not any(u[0]=='wash-clothes' for u in p['uses']):
                    assert p['galley']=='rear' or p['level'] or total>1
                    if p['galley']=='rear' or p['level']:
                        self.item('water/washer',self.R-.351,1.113,-pi/2)
                        self.use('wash-clothes',self.R-1.218,1.113)
                if level==1 and not any(u[0]=='wash-clothes' for u in p['uses']):
                    self.item('water/washer',self.R-.348,-1.104,-pi/2)
                    self.use('wash-clothes',self.R-1.218,-1.104)
                if not level and p['level']:
                    x,y=self.L+.912,-end*.492
                    self.side_storage(y)
                    self.use('studio',x+.254,y)
                    table(m,(x+.537,y+1.196,0),1.412,.653,.38,LIGHTWOOD)
                    m.box((x+.537,y+1.196,.389),(1.301,.587,.012),AIZOME)
                    vase(m,(x+.857,y+1.237,.402),DRINKS[1],rng('studio',self.id))
                if self.id==BRIDGE and level==0:
                    gallery(m,self.L,self.b)
                    self.use('gallery',self.L+1.469,-3.17)
                    self.use('guest',self.L+2.573,-1.326)
                    p['title']='橋のたもとの家'
                if not level and not p['level'] and total>1:
                    # The long blind side of the wet core doubles as the
                    # living room's picture wall. Keep the meal aisle clear.
                    at=self.L+1.031
                    self.item('fitting/alcove'+str(list(TYPES).index(p['family'])),at,end*(limit-.141),0 if end>0 else pi)
                    self.use('display',at,end*(limit-.736))
                if level>0:
                    lamp(m,(self.L+1.923,-.256,self.ceiling),1)
                elif p['family']=='縁側の家':
                    mat_area(m,self.L+1.034,-self.b+1.15,1.833,1.011,'ded1a4')
        if self.s<0:
            part=m
            m=Mesh()
            m.embed(part,s=(-1,1,1))
            m.tris=[(a,c,b) for a,b,c in m.tris]
        self.w.put('dwelling/'+self.id,m,'furniture',self.id,'homes',4,self.h['origin'],self.h['yaw'])
        return obj


def gallery(m,L,b):
    # Bridge house. A painter receives sitters here, before the private stair.
    # The watermill study, sketch folios and rolled washi stay with this lot.
    r=rng('bridge',BRIDGE)
    with m.at((L+.272,-3.219,0),pi/2):
        m.box((0,0,.386),(3.07,.459,.764),TIMBER,False,top=LIGHTWOOD)
        for j in range(6):
            m.box(((j-2.5)*.494,-.254,.384),(.472,.038,.671),STRAW)
            m.box(((j-2.5)*.494,-.291,.61),(.112,.044,.031),BRASS)
        for j,(w,h) in enumerate(((.69,.94),(.784,1.21),(.659,.82))):
            x=(j-1)*.908
            m.box((x,.014,1.768),(w+.073,.088,h+.073),LACQUER)
            m.box((x,-.039,1.768),(w,.031,h),ECRU)
            print_at(m,(x,-.064,1.768),w-.091,h-.111,('水車','風待','海辺')[j],INDIGO,'faf0d4',
                     'brush',mode='woodcut/'+('bough','beacon','boat')[j])
        books(m,-1.43,.012,.769,.782,8,r)
        vase(m,(1.067,.021,.77),RUSSET,r)
        for j in range(3):
            m.rod((-.427,-.176,.824+j*.041),(.496,-.133,.824+j*.041),.039,SEASALT,9)
        m.rod((-1.52,0,2.642),(1.52,0,2.642),.022,BRONZE,9)
        for j in (-1,0,1):
            m.rod((.91*j,0,2.637),(.91*j,-.24,2.527),.038,IRON,9,.086)
    mat_area(m,L+2.013,-1.618,2.496,1.659,'d8cca5')
    for j in (-1,1):m.box((L+1.804+j*.527,-1.589,.082),(.82,.62,.13),AIZOME)
    with m.at((L+1.014,-b+.726,0),pi):
        m.box((0,0,.211),(1.633,.475,.422),LIGHTWOOD,False)
        m.box((0,0,.444),(1.611,.459,.043),STRAW)
        cup(m,-.611,-.043,.469,TEAL)
        for j in range(3):m.box((.504,0,.476+.041*j),(.376,.302,.038),SPINES[j])


def side_bays(w,raw,h,cache):
    from kit import VERT, GLASS, SCREEN
    ident=h['kit']+'/shell'
    if ident not in cache:
        src,offset,count,_,_=raw['meshes'][ident]
        with (w.dir/(src+'.kz')).open('rb') as f:
            f.seek(offset)
            v=np.fromfile(f,VERT,count)
        side=h['flight'][0]
        pos=v['p']
        panes=pos[np.isin(v['c'][:,3],(GLASS,SCREEN))&(abs(pos[:,0]+side*A)<.001)]
        cache[ident]=[(int(t[:,2].min()/LEVEL),float(t[:,1].min()),float(t[:,1].max()))
                      for t in panes.reshape(-1,4,3)]
    sy=h['dims'][1]/(2*D)
    return [(f,a*sy,b*sy) for f,a,b in cache[ident]]


def build(w,raw):
    houses={h['id']:h for h in raw['houses'] if h['use']=='home'}
    records=[]
    for v in raw['instances']:
        if v[9] in houses and v[0].startswith('rooms/'):
            raw['stats']['triangles']-=raw['meshes'][v[0]][3]
            raw['stats']['instances']-=1
        else:records.append(v)
    raw['instances']=records
    memories={}
    plans=raw['plans']={}
    home_kit(w)
    shells={}
    observed=[]
    seen=set()
    for address,h in sorted(houses.items(),key=lambda item:item[0]!=BRIDGE):
        plan=plans[address]=solve(h,observed)
        r=rng('remember',address)
        for _ in range(1500):
            kind=r.choice(PREFER[h['work']].split())
            page,door,kitchen=r.randrange(12),r.randrange(6),r.randrange(3)+(3 if plan['members']>2 else 0)
            if (kind,page,door,kitchen) not in seen:
                seen.add((kind,page,door,kitchen))
                break
        else:raise ValueError(address)
        house=House(w,h,plan)
        house.windows=side_bays(w,raw,h,shells)
        at=house.build(raw,kind,page,door,kitchen)
        title,label,note,goal=STORIES[kind]
        memories[address]=dict(kind=kind,title=title,label=label,note=note,at=at,
                               destination=nearest_sites(raw,h,goal))
    return memories
