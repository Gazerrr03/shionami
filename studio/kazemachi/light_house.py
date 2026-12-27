"""Walk inside the white daymark on 沖の島.

Two turns of a cast stair around an iron spine. Each tread is the collision
surface. The landing opens through the shell into a continuous gallery.
"""
from strait import *

FLOOR = 72*.17
HALO = 5.049
STEP = pi/18
POPPY = ('d94832',METAL)
CLAY = ('ab372b',METAL)
IVORY = ('fff9e8',LIME)
PEWTER = ('2a4353',METAL)
LEAD = ('354755',SLATE)
FIRTREE = ('45776f',METAL)
BRONZE = ('bb924c',METAL)


def pol(a,r,h):
    return r*sin(a),r*cos(a),h


def arc(u,v,inner,outer,h):
    # Positive angle is clockwise from true north.
    return [pol(u,inner,h),pol(v,inner,h),pol(v,outer,h),pol(u,outer,h)]


def casing(m,u,v,r0,r1,z0,z1,thick,paint,inside=None,nav=False):
    foot=arc(u,v,r0-thick,r0,z0)
    top=arc(u,v,r1-thick,r1,z1)
    m.face(foot[::-1],paint)
    m.face(top,paint)
    for i in range(4):
        m.face([foot[i-1],foot[i],top[i],top[i-1]],inside if i==1 and inside else paint)
    if nav:
        m.surface(top,z0,0)


def climb():
    path=[(0,5.113,0),(0,3.177,0),pol(0,1.91,0),pol(STEP,1.91,0),pol(2*STEP,1.91,0)]
    path+=[pol((i+3.5)*STEP,1.91,(i+1)*.17) for i in range(72)]
    path.extend(pol(a*STEP,1.91,FLOOR) for a in (3.5,4.5,5.25))
    path.append(pol(5.25*STEP,3.111,FLOOR))
    path.extend(pol(a*STEP,4.166,FLOOR) for a in (5.25,4.,3.,2.,1.,0.))
    return path


def crown():
    return [pol(a*STEP,4.166,FLOOR) for a in range(37)]


def staircase(t):
    m,d=Mesh(),Mesh()
    m.post(0,0,-.1,FLOOR+.472,.643,PEWTER,36)
    meshwall=[pol(STEP*k,.697,FLOOR) for k in range(36)]
    m.surface(meshwall[::-1],0.,0)
    for i in range(72):
        u=(3+i)*STEP
        v=u+STEP
        h=(i+1)*.17
        p=arc(u,v,.623,2.674,h)
        m.slab(p,.176,('bd8e56',PLANK),('384a4c',METAL),True)
        m.rod(pol(u,.871,h-.004),pol(u,2.633,h-.004),.019,BRONZE,6)
        m.beam(pol((u+v)*.5,.64,h-.423),pol((u+v)*.5,2.578,h-.142),.088,.117,PEWTER)
        # Two handrails and a row of countersunk brass heads.
        for R in (.945,2.562):
            m.post(*pol(u,R,h-.076),1.073,.03,FIRTREE,8)
            d.post(*pol(u,R,h),.079,.058,BRONZE,8)
            for height in (.42,.958):
                m.rod(pol(u,R,h+height),pol(v,R,h+height+.17),.025 if height<.6 else .042,
                      FIRTREE if height<.6 else BRONZE,8)
            for dh in (.045,.094):
                d.post(*pol(u+dh,R+.056,h-.005),.012,.018,PEWTER,6)
        if i%6==0:
            m.post(0,0,h-.131,.127,.71,BRONZE,24)
            m.post(*pol(u,.945,h+.962),.079,.047,('ffdd8a',LIGHT),8)
        if i%9==3:
            t.light(pol(u,1.582,h+1.817),'ffd9a3',54,.293)
    for R in (.945,2.562):
        m.post(*pol(3*STEP,R,FLOOR),1.186,.042,FIRTREE,8)
    # Leave the last three quarters of a turn open below the lantern.
    for i in range(3,14):
        u=i*STEP
        m.slab(arc(u,u+STEP,.655,2.803,FLOOR),.205,LEAD,PEWTER,True)
    parapet(m,[pol(STEP*14,a,FLOOR) for a in (.701,1.656,2.673)],1.068,FIRTREE)
    parapet(m,[pol(STEP*a,.945,FLOOR) for a in range(3,15)],1.052,FIRTREE)
    t.fix('helix',m,layer='craft')
    t.fix('hobnails',d,layer='detail',ao=False)


def stonework(t):
    m,d=Mesh(),Mesh()
    def radius(h):
        return 3.519-.035*min(h,FLOOR)
    for i in range(72):
        u=STEP*.5*i
        v=u+STEP*.5
        center=(u+v)*.5
        door=i in (68,69,70,71,0,1,2,3)
        balcony=6<=i<15
        # Fixed lights line up with the stair. Reveal depth and the sill vary
        # as the rubble wall thins from a metre to its ring girder.
        ranges=[0,.247,2.71,FLOOR,FLOOR+2.479,FLOOR+2.899]
        window=None
        for column,step in enumerate((9,18,27,36,45,54,63)):
            if i in ((6+2*step+j)%72 for j in range(-2,2)) and window is None:
                base=.17*step+.893
                if 2.71<base<FLOOR-1.49 or base<2.153:
                    ranges.extend([base,base+1.183])
                    window=base
        for a,b in pairs(sorted(set(ranges))):
            z=(a+b)*.5
            if (z<2.71 and door) or (balcony and FLOOR<=z<FLOOR+2.479):continue
            if window and window<z<window+1.183:
                if a!=window:continue
                r=radius(a)-.193
                m.face([pol(v,r,a),pol(u,r,a),pol(u,r,a+1.183),pol(v,r,a+1.183)],
                       ('86b8c6',GLASS),[(0,0),(1,0),(1,1),(0,1)])
                for h in (a,a+.631,a+1.159):
                    m.beam(pol(u,r,h),pol(v,r,h),.072,.049,PEWTER)
                m.post(*pol(u,r,a),1.203,.034,PEWTER,6)
                casing(m,u,v,radius(a)+.079,radius(a)+.078,a-.063,a+.016,.367,GRANITE)
                m.surface(arc(u,v,2.701,r+.131,a+1.183),a,0)
                continue
            col=IVORY if a>=.247 else STONEWALL
            casing(m,u,v,radius(a),radius(b),a,b,radius(b)-2.733,col,
                   ('f7e9cb',LIME) if b>1.44 else FIRTREE,True)
        for h,height,r,mat in ((.224,.154,3.696,GRANITE),(.387,.071,3.586,GRANITE),
                              (4.174,.089,3.469,IVORY),(8.58,.076,3.369,IVORY),
                              (FLOOR-.815,.331,3.391,CLAY),(FLOOR+2.515,.363,3.272,PEWTER)):
            if not door or h>1.:
                casing(m,u,v,r,r-.028,h,h+height,.318,mat)
        # The open observation balcony is braced back to the masonry.
        m.slab(arc(u,v,2.72,HALO,FLOOR),.274,('f2e4cd',SLATE),IVORY,True)
        casing(m,u,v,HALO+.031,HALO+.025,FLOOR-.273,FLOOR-.147,.101,POPPY)
        if i%3==0:
            m.beam(pol(u,3.116,FLOOR-1.8),pol(u,4.845,FLOOR-.236),.193,.236,PEWTER)
            m.beam(pol(u,3.109,FLOOR-.41),pol(u,4.714,FLOOR-.29),.128,.179,PEWTER)
            m.post(*pol(u,HALO-.088,FLOOR),.134,.103,CLAY,8)
            m.post(*pol(u,HALO-.088,FLOOR),1.139,.054,PEWTER,8)
        if i%4==0 and not door and i!=4:
            m.beam(pol(u,3.52,.19),pol(u,3.143,10.84),.106,.127,IVORY)
        d.post(*pol(u,HALO-.088,FLOOR),1.081,.024,PEWTER,7)
    path=[pol(i*STEP*.5,HALO-.088,FLOOR) for i in range(73)]
    parapet(m,path,1.117,PEWTER,.56,.066,True,False)
    for h in (.193,.861):
        d.line([vadd(p,(0,0,h)) for p in path],.022,PEWTER,7)
    d.line([vadd(p,(0,0,1.153)) for p in path],.034,BRONZE,8)
    # Recessed steel jambs, cantilevered porch and its cast name plate.
    for p in (-1,1):
        x=1.116*p
        m.box((x,3.294,1.396),(.238,.458,2.792),FIRTREE,False)
        m.box((x,3.414,.254),(.34,.472,.508),PEWTER)
        m.beam((x,3.513,2.126),(x,4.363,2.827),.118,.131,PEWTER)
        m.post(x,3.659,1.749,.419,.094,WARM,9)
        for z in (1.711,2.187):m.post(x,3.659,z,.107,.146,PEWTER)
    m.box((0,3.797,2.822),(3.189,1.465,.193),PEWTER)
    m.box((0,3.812,2.955),(3.236,1.509,.077),FIRTREE)
    for x in (-1.421,-.71,0.,.71,1.421):
        d.box((x,3.877,3.019),(.043,1.348,.055),BRONZE)
    with m.at((0,4.256,0),pi):
        m.box((0,0,3.341),(2.153,.123,.709),PEWTER)
        print_at(m,(0,-.069,3.341),2.031,.61,'沖の島灯台',ICE,PETROL,'sign','O K I N O S H I M A',mode='bare')
    t.light((0,4.06,2.363),'ffd09a',113,.374)
    t.fix('daymark',m,layer='landmark',ao=10)
    t.fix('baluster',d,layer='craft')


def lantern(t):
    """A glazed, twelve-sided lantern over a copper service gallery.

    Two rings of refracting prisms and four bull's-eye lenses on the turntable.
    The turntable is one actor, the housing is still.
    """
    m,d,lens=Mesh(),Mesh(),Mesh()
    floor=FLOOR+2.907
    m.post(0,0,-.128,.173,3.41,PEWTER,48)
    m.post(0,0,.045,.117,3.445,POPPY,48)
    m.post(0,0,.162,.918,2.176,CLAY,36,2.086)
    m.post(0,0,.164,.236,2.284,PEWTER,48)
    m.post(0,0,.833,.119,2.159,BRONZE,36)
    m.post(0,0,.967,.215,2.274,PEWTER,36)
    # Weather hood and graduated pressed-copper dome.
    for r0,z,r1,h,col in [(2.461,3.441,2.433,.141,PEWTER),(2.392,3.582,2.297,.215,POPPY),
                      (2.217,3.797,2.128,.333,CLAY),(2.128,4.13,1.84,.604,POPPY),
                      (1.84,4.734,1.31,.464,POPPY),(1.31,5.198,.532,.336,POPPY),
                      (.532,5.534,.441,.138,CLAY)]:
        m.post(0,0,z,h+.006,r0,col,36,r1)
        if z>3.696:
            for i in range(12):
                a=i*tau/12
                d.rod(pol(a,r0,z),pol(a,r1,z+h),.033,CLAY,7)
    m.post(0,0,5.582,.45,.314,PEWTER,18)
    m.ell((0,0,6.024),(.347,.347,.381),BRONZE,2)
    m.post(0,0,6.221,1.184,.051,PEWTER,8,.027)
    m.post(0,0,7.396,.183,.079,('ff6347',LIGHT),8)
    # A grated service balcony is only for keepers, not a second public deck.
    lines=[]
    for i in range(24):
        a=i*tau/24
        p=pol(a,3.315,.129)
        m.post(*p,.934,.026,POPPY,7)
        lines.append(p)
    parapet(m,lines+lines[:1],.945,CLAY,.391,.05,False,False)
    for i in range(12):
        a,b=i*pi/6,(i+1)*pi/6
        m.post(*pol(a,2.005,1.09),2.449,.096,PEWTER,8)
        m.face([pol(b,2.,1.168),pol(a,2.,1.168),pol(a,2.,3.454),pol(b,2.,3.454)],
               ('91ced5',GLASS),[(0,0),(1,0),(1,1),(0,1)])
        m.rod(pol(a,2.,2.886),pol(b,2.,2.886),.038,BRONZE,7)
        d.rod(pol(a,2.,1.199),pol(b,2.,3.403),.018,BRONZE,6)
        d.rod(pol(a,2.,3.403),pol(b,2.,1.199),.018,BRONZE,6)
        with m.at(pol(a,2.17,.486),pi-a):
            for j in range(4):
                m.box((0,-.003,.067*j),(.44,.052,.037),PEWTER)
    m.post(0,0,1.143,.218,1.389,PEWTER,32)
    m.post(0,0,1.334,1.923,.128,BRONZE,12)
    m.ell((0,0,2.267),(.51,.51,.867),('ffefa1',GLINT),2)
    for side in range(4):
        a=side*pi/2
        lens.post(*pol(a+pi*.25,1.376,-.849),1.74,.044,BRONZE,8)
        with lens.at(pol(a,1.038,0),-a):
            lens.ell((0,.09,0),(.879,.241,.857),('ffe48b',LIGHT),2)
            for i in range(8):
                col=BRONZE if i==7 else (('fffabe',GLINT) if i%2 else ('ffc65a',LIGHT))
                lens.loop((0,.342-i*i*.0035,0),.242+.086*i,.034,col,32,'y',5)
    for h in (-.967,-.858,.877,.962):
        lens.loop((0,0,h),1.388,.057,BRONZE,32)
    t.fix('lantern',m,(0,0,floor),layer='landmark')
    t.fix('copper',d,(0,0,floor),layer='craft')
    t.w.put('tide/beacon/fresnel',lens,'landmark',t.code,'ocean',False,t.pt((0,0,floor+2.316)),actor='fresnel')
    t.light((0,0,floor+2.33),'ffdf91',867,1.063)
    return floor+2.33


def keeper(t):
    staircase(t)
    stonework(t)
    lamp=lantern(t)
    t.w.view('lens','沖の島灯台 · 展望回廊',t.pt(climb()[-1]),(-32,37,21.4))
    return lamp
