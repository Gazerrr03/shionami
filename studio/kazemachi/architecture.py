"""Timber and concrete construction. All façades and layouts share the same bays.

Front edge -D, front steps at Z0. The open stairwell is cut out of each floor.
The door slider is a separate mesh referenced to the portal by the walk runtime.
"""
from kit import *
from atelier import print_at

A,D=4.32,4.68
LEVEL=3.04
SILL=.12
PORT=.79
STAIR_X=3.35
STAIR_W=1.52
STAIR_Y=2.5
TREADS=18
TIMBER=('865444',PLANK)
CEDAR=('966e51',PLANK)
BLACKWOOD=('5a4340',PLANK)
DARK='3b3440'
LIGHTWOOD=('ddb580',PLANK)
BRONZE='615253'
BRASS='d29a52'
CONCRETE=('c5c2b9',LIME)
MORTAR=('c4bcae',BRICK)
WHITE=('fff7e8',LIME)
IRON='354356'
PANEL='647989'
SILVER='a5b4bc'
BAMBOO='a49b63'
MINT='6ca999'
RED='ce4e32'
CREAM='fff4d8'
NAVY='214765'
WARM=('ffb366',LIGHT)
GLAZED=('78b8ce',GLASS)
ROOFS='42516c 50647c 455672 394c67 526077 445968 3a6566 4f6273 536d83 3c465a 4b5464 495979 ba5842 b96849 b6523f 867063 566476 576c74'.split()
WALLS='fff5e4 ffdcaa f3e7ce f7eee3 f2dbbb fff9e6 fce9ce b4d9d5 e8ddcf fce7c2 f8e9e3 f1d1bc f6ecdc fff2dd cfded6 ecd4bf f3e0b9 f7f2e6'.split()
JOINERY='543932 503630 4c3835 685047 7c5040 704639 443e40 80543d 675048 7f5538 634837 3d3431'.split()
LOWER='90533d 594744 795747 4f6166 785348 874c31 98674e 664940 3b5360 7f6958 966456 584c47'.split()
CIVIL={'clinic','medical','police','post','care','fire','pharmacy','townhall','bank','vet','dental','radio','garage','laundry','convenience','sports','nursery'}


def house_type(lot):
    special=lot.use in CIVIL
    use='home' if lot.use=='home' else ('civic' if special else 'shop')
    index=lot.style
    if lot.use=='wind':
        index=1
    if lot.use=='hotel':
        index=22
    if lot.use=='bath':
        index=9
    if lot.use=='townhall':
        index=14
    return use,index


def look(use,k):
    r=rng('roof language',k,use)
    timber=(r.choice(JOINERY),PLANK)
    wash=(r.choice(WALLS),LIME)
    base=(r.choice(LOWER),BOARD)
    roof=(r.choice(ROOFS),SLATE)
    roof_shape=('gable','cross','hip','hip','gable','gable','irimoya','gable','flat','mono','cross','hip')[k%12]
    storeys=2 if k not in (0,6,11,26,32) else 1
    if k in (8,14,20,22,28,31): storeys=3
    if k in (4,7,19,28,33):
        roof=(r.choice(('668c90','577589','a74c41','5b8988')),METAL)
    if use=='civic' or k in (8,20,32):
        wash=(r.choice(('e3e6d8','ffe6be','e7ece5','f9f2d5','dedbd2','e6ded2','f2ddd4')),LIME)
        timber=r.choice(('617483','e4e2d4','4a706d','70889a','6a737a'))
        base=(r.choice(('9eaeb3','adc6c0','a09a92','eee1cd','ccb8ab')),TILE)
        roof_shape='flat' if k%4!=1 else 'mono'
        storeys=2+(k%3==2)
        if k==14: storeys=3
    elif k%6 in (0,3,5):
        base=wash
    if k in (31,27,35):
        wash=(r.choice(('99715b','7b5948','5b7471','a67457')),BOARD)
    return wash,base,timber,roof,roof_shape,storeys


def sash(m, x,z,w,h,frame_mat,bar=2,slats=False,split=True):
    for j in range(bar+1):
        xx=x+w*(j/bar-.5)
        m.box((xx,-.012,z),(.048,.13,h+.08),frame_mat,bottom=False)
    for s in (-1,1):
        m.box((x,-.025,z+s*h*.5),(w+.13,.147,.07),frame_mat)
    if split:
        m.box((x,-.056,z+h*.14),(w,.066,.042),frame_mat)
    if slats:
        for i in range(1,8):
            m.box((x+w*(i/8-.5),-.115,z),(.022,.043,h),frame_mat,bottom=False)


def window(shell,detail,x,z,w,h,joint,side,style,r):
    pane=r.choice(('83c1d0','a5c8ce','6da8ba','85adb7','91b8c6','b7d0d3','6c99ad'))
    if r.random()<.32:
        pane=('ffdfac' if r.random()>.2 else 'fccf90',SCREEN)
    else: pane=(pane,GLASS)
    # A real opening, with the reveal continuing into the occupied room.
    shell.face([(x-w/2,0,z-h/2),(x+w/2,0,z-h/2),(x+w/2,0,z+h/2),(x-w/2,0,z+h/2)],pane,
               [(0,0),(1,0),(1,1),(0,1)])
    shell.block((x,0,z),(w,.12,h))
    # Give each punched opening an interior reveal. The outside drip
    # cap alone reads as a hole when approached from an occupied room.
    for sign in (-1,1):
        detail.box((x+sign*w/2,.085,z),(.061,.046,h+.078),joint)
        detail.box((x,.084,z+sign*h/2),(w+.123,.049,.057),joint)
    if h>.65:
        detail.box((x,.075,z-h/2-.043),(w+.159,.068,.047),LIGHTWOOD)
    sash(detail,x,z,w,h,joint,bar=max(2,round(w/.95)),slats=side==0 and style%7==3,split=style%3!=0)
    if style%4==0 or side==0:
        detail.box((x,-.151,z-h*.5-.09),(w+.28,.39,.087),shade(joint,1.21))
    if side in (0,1) and style%3==1:
        detail.box((x,-.238,z+h*.5+.16),(w+.26,.48,.086),('5d6f76',METAL))
    if side==0 and style%6 in (2,4):
        for dx in (-1,1):
            detail.box((x+dx*(w*.5+.21),-.095,z),(.336,.1,h*.983),shade(joint,1.3))
            for j in range(6):
                detail.box((x+dx*(w*.5+.21),-.152,z-h*.36+j*h*.145),(.335,.043,.035),joint,bottom=False)


def hand(use,k):
    # A reflected stair keeps the same tread depth and headroom. The paired
    # floor opening, landings, furniture and the walking graph share these signs.
    return ((-1 if k%2 else 1),(-1 if k%4>=2 else 1)) if use=='home' else (1,1)


def terrace(use,k):
    return k%5 in (0,2,3) or use=='civic'


def elevation(shell,detail,L,level,side,look_data,use,style,r):
    wash,base,joint,roof,shape,count=look_data
    ground=level==0
    store=use!='home'
    wallmat=(base if ground else wash)
    hi=SILL+(level+1)*LEVEL-.05
    lo=SILL+level*LEVEL
    def wall(x1,x2,z1,z2,material=wallmat):
        if x2-x1<=.004 or z2-z1<=.002:return
        shell.box(((x1+x2)/2,0,(z1+z2)/2),(x2-x1,.18,z2-z1),material,False,bottom=False)
    if ground and side==0:
        # Shared 1580 mm portal, laid out from both sides of the threshold.
        spans=[(-L+.1,-PORT),(-PORT,PORT),(PORT,L-.1)]
    elif side==0: spans=[(-L+.1,-1.19),(-1.19,1.19),(1.19,L-.1)]
    else:
        spans=[(-L+.1,-.06),(.06,L-.1)]
        wall(-.06,.06,lo,hi)
    for index,(a,b) in enumerate(spans):
        x=(a+b)*.5
        if side==0 and ground and index==1:
            wall(a,b,lo+2.31,hi)
            detail.box((0,-.058,lo+2.29),(PORT*2+.21,.185,.135),joint)
            for dx in (-1,1):
                detail.box((dx*PORT,-.01,lo+1.15),(.094,.22,2.31),joint)
            continue
        if side==0 and index==1 and level and terrace(use,style):
            wall(a,-.766,lo,hi)
            wall(.766,b,lo,hi)
            wall(-.766,.766,lo+2.265,hi)
            for sign in (-1,1):
                detail.box((sign*.766,.003,lo+1.126),(.071,.206,2.25),joint)
                detail.box((sign*.971,.016,lo+1.123),(.341,.118,2.234),joint)
            detail.box((0,.19,lo+2.295),(3.345,.14,.083),joint)
            continue
        if side==1 and index==0 and style%3!=0:
            wall(a,b,lo,hi)
            continue
        if side!=0 and r.random()<.19:
            wall(a,b,lo,hi)
            continue
        width=(b-a)*(.78 if store and side==0 and ground else r.choice((.46,.57,.66,.695)))
        bottom=lo+(.41 if store and ground and side==0 else (.69 if side==0 else .92))
        head=lo+(2.15 if ground else 2.23)
        if side!=0 and style%4==1: bottom=lo+1.44
        if use=='home':
            if ground and side==0:
                # Keep the right and left genkan returns on opaque wall.
                # The whole sash, not just the centre, must clear the pier.
                width=min(width,1.985)
                x=(-1 if x<0 else 1)*max(abs(x),1.645+width/2)
            # Raise service windows above a wet wall or overhead cabinets.
            # Stair and habitable side bays keep their ordinary eye line.
            if (side==2 and level<2 and (ground or count>1)) or (ground and count==1 and
                    side==(1 if hand(use,style)[0]>0 else 3)):
                bottom,head=lo+2.391,lo+2.711
        aa,bb=x-width/2,x+width/2
        wall(a,aa,lo,hi)
        wall(bb,b,lo,hi)
        wall(aa,bb,lo,bottom)
        wall(aa,bb,head,hi)
        window(shell,detail,x,(head+bottom)*.5,width,head-bottom,joint,side,style,r)
    # Each side owns its leading post. The next side owns the trailing post.
    for xx in (-L,):
        shell.box((xx,0,(hi+lo)*.5),(.21,.21,hi-lo+.05),joint,False,bottom=False)
    if side==0 and use!='civic':
        for x in (-1.17,1.17):
            if ground:x=PORT*(1 if x>0 else -1)
            detail.box((x,-.089,(hi+lo)*.5),(.097,.132,hi-lo),joint)
    if style%4!=0 or ground:
        detail.box((0,-.05,hi-.032),(L*2+.17,.231,.135),joint)
    if ground:
        for s in (-1,1):
            a=(PORT if side==0 else 0)
            shell.box((s*(L+a)*.5,0,.145),(L-a,.264,.29),MORTAR,bottom=False)
    if style%6==1 and side==0:
        for i in range(13):
            detail.box(((i-6)*.61,-.105,hi-.42),(.04,.06,.66),joint,bottom=False)


def stair(shell,detail,level,last):
    z=SILL+level*LEVEL
    # Repeated flights are parallel. Reversing the upper flight in the
    # same shaft would close off all headroom near the back landing.
    direction=1
    b=-direction*STAIR_Y
    rise=LEVEL/TREADS
    tread=2*STAIR_Y/TREADS
    x=STAIR_X
    for k in range(TREADS):
        y=b+direction*tread*(k+.5)
        high=z+rise*(k+1)
        shell.box((x,y,high-rise*.5),(STAIR_W,tread+.003,rise),CEDAR,True,top=LIGHTWOOD)
        detail.box((x,y-direction*tread*.46,high-.012),(STAIR_W+.018,.049,.026),BLACKWOOD)
        if k%3==0:
            detail.post(x-STAIR_W*.5+.015,y,high,.89,.031,TIMBER,5)
    for side in (-1,1):
        xx=x+side*(STAIR_W*.5-.04)
        detail.beam((xx,b,z-.065),(xx,-b,z+LEVEL-.065),.114,.27,BLACKWOOD)
        detail.rod((xx,b,z+.89),(xx,-b,z+LEVEL+.89),.046,CEDAR,7)
    # Guard along the void, no collider over the stair or its landings.
    wall=x-STAIR_W*.5-.047
    shell.box((wall,0,z+LEVEL*.5),(.092,2*STAIR_Y,LEVEL),('ede0c7',LIME),False)
    if last:
        detail.box((wall,0,z+LEVEL+.455),(.092,2*STAIR_Y,.91),LIGHTWOOD,False)
        detail.box((wall,0,z+LEVEL+.95),(.121,2*STAIR_Y+.03,.08),BLACKWOOD)


def floor_plate(m,level,mat,genkan=False):
    z=SILL+level*LEVEL
    if level==0:
        if not genkan:
            m.box((0,0,z-.098),(A*2+.06,D*2+.06,.196),CONCRETE,True,top=mat)
            m.box((0,-D-.295,.042),(1.96,.56,.084),('bfb9ae',STONE),True)
        else:
            back=-2.818
            edge=1.294
            # A sunken tiled doma meets the veranda at 28mm. The timber
            # sill and indoor boards are 92mm higher, never laid on top.
            m.box((0,(D+back)/2,.022),(2*A+.06,D-back,.196),CONCRETE,True,top=mat)
            for side in (-1,1):
                if side>0:
                    m.box(((A+edge)/2,(back-D)/2,.022),(A-edge,D+back,.196),CONCRETE,True,top=mat)
                else:
                    # A continuous tile run under the entire sliding leaf.
                    for x1,x2,y1,y2 in ((-A,-2.395,-D,back),(-2.395,-edge,-D+.437,back)):
                        m.box(((x1+x2)/2,(y1+y2)/2,.022),(x2-x1,y2-y1,.196),CONCRETE,True,top=mat)
                    m.box((-(2.395+edge)/2,-D+.2185,-.03),(2.395-edge,.437,.116),
                          CONCRETE,True,top=('bbb6a5',TILE))
            m.box((0,(back-D)/2,-.03),(2*edge,D+back,.116),CONCRETE,True,top=('bbb6a5',TILE))
            m.box((0,-D-.325,-.03),(2.13,.649,.116),('bfb9ae',STONE),True)
            m.box((0,back+.012,.069),(2*edge,.125,.103),TIMBER)
            for j in (-1,1):
                front=-D+(.437 if j<0 else 0)
                m.box((edge*j,(front+back)/2,.069),(.093,back-front,.103),TIMBER)
        return
    left,right=STAIR_X-STAIR_W*.5,STAIR_X+STAIR_W*.5
    for x1,x2,y1,y2 in ((-A,left,-D,D),(right,A,-D,D),(left,right,-D,-STAIR_Y),(left,right,STAIR_Y,D)):
        m.box(((x1+x2)/2,(y1+y2)/2,z-.103),(x2-x1,y2-y1,.206),WHITE,True,top=mat)


def tile_slope(m,face,roof,thick=.147):
    edge=shade(roof,.74)
    if roof[1] in (SLATE,METAL):
        scale=REPEAT[roof[1]]
        # Downslope vertical courses, eave caps at the foot of the tiles.
        uv=[((y if len(face)==4 else x)/scale,(z-face[0][2])/(scale*.36)) for x,y,z in face]
        m.face(face,roof,uv)
    else:m.face(face,roof)
    bottom=[(x,y,z-thick) for x,y,z in face]
    m.face(bottom[::-1],edge)
    for j,p in enumerate(face):
        m.face([bottom[j-1],bottom[j],p,face[j-1]],edge)


def gabled(m,d,w,depth,h,rise,roof,wall,joint,hip=0.,over=.5,clay=True):
    x=w+over
    y=depth+over
    slope=rise/w
    z=h-over*slope
    H=h+rise
    r=y-hip
    ridge=shade(roof,1.19)
    if hip<y-.03:
        d.rod((0,-r-.099,H+.097),(0,r+.099,H+.097),.116,ridge,9)
        d.box((0,0,H-.008),(.22,r*2+.23,.158),roof)
    for s in (-1,1):
        outer=s*x
        face=[(0,-r,H),(outer,-y,z),(outer,y,z),(0,r,H)]
        if s<0:face.reverse()
        tile_slope(m,face,roof)
        d.box((outer,0,z-.125),(.15,y*2+.02,.198),joint)
        d.rod((outer,-y-.02,z+.028),(outer,y+.02,z+.028),.059,ridge,6)
        d.rod((outer-s*.09,-y+.08,z-.236),(outer-s*.09,y-.08,z-.236),.055,IRON,6)
        if clay:
            for j in steps(-y+.11,y-.11,.3):
                d.rod((outer-s*.14,j,z+.064),(outer+s*.095,j,z+.026),.061,ridge,6)
        if hip>.01:
            a,b,c=(-x,s*y,z),(x,s*y,z),(0,s*r,H)
            tile_slope(m,[a,b,c] if s<0 else [b,a,c],roof,.145)
            d.box((0,s*y,z-.14),(x*2,.14,.16),joint)
            for k in (-x,x):
                d.rod((k,s*y,z+.085),(0,s*r,H+.085),.093,ridge,8)
            if hip<depth*.85:
                bottom=z+slope*hip
                half=(H-bottom)/slope
                m.face([(-half,s*r,bottom),(half,s*r,bottom),(0,s*r,H)],wall)
                d.beam((-half,s*r,bottom),(half,s*r,bottom),.138,.13,joint)
                d.beam((0,s*r,bottom),(0,s*r,H),.132,.144,joint)
        else:
            m.face([(-w,s*depth,h-.04),(w,s*depth,h-.04),(0,s*depth,H-.06)],wall)
            d.box((0,s*depth,h+.46*rise),(.196,.19,.92*rise),joint)
            d.box((0,s*depth,h+.052),(w*2,.21,.196),joint)
            for side in (-1,1):
                d.beam((0,s*y,H-.098),(x*side,s*y,z-.098),.179,.188,CREAM)
                d.beam((0,s*y,H+.008),(x*side,s*y,z+.008),.225,.087,roof)
                for k in (.32,.63):
                    z1=h+.07
                    z2=h+rise*(1.-k)
                    d.box((side*w*k,s*depth,(z1+z2)*.5),(.119,.15,z2-z1),joint)


def roofline(roofmesh,detail,look_data,k,r):
    wash,base,joint,roof,shape,count=look_data
    h=SILL+count*LEVEL
    m,d=roofmesh,detail
    m.box((0,0,h-.058),(A*2+.23,D*2+.23,.184),wash,top=CONCRETE)
    if shape=='flat':
        for s in (-1,1):
            m.box((s*A,0,h+.24),(.18,2*D,.48),wash)
            m.box((0,s*D,h+.24),(2*A+.18,.18,.48),wash)
            d.box((s*A,0,h+.509),(.22,2*D,.062),SILVER)
            d.box((0,s*D,h+.509),(2*A+.22,.22,.062),SILVER)
        m.box((2.74,1.95,h+1.057),(2.31,3.35,2.114),wash)
        d.box((2.74,1.95,h+2.12),(2.58,3.53,.14),SILVER)
        d.box((2.43,.241,h+.914),(.98,.065,1.83),PANEL)
        for j in range(2):
            d.box((-2.4,j*1.5+1.12,h+.44),(1.49,1.15,.82),CONCRETE)
            d.post(-2.4,j*1.5+1.12,h+.839,.076,.481,IRON,12)
            d.post(-2.4,j*1.5+1.12,h+.915,.04,.115,SILVER,9)
        if k%3:
            d.post(-1.82,-1.82,h,.94,.11,IRON)
            d.post(-1.82,-1.82,h+.81,1.53,.746,'e7e4d1',14)
            for f in (.85,1.55,2.295): d.post(-1.82,-1.82,h+f,.103,.762,SILVER,14)
    elif shape=='mono':
        for s in (-1,1):
            m.face([(s*A,-D,h),(s*A,D,h),(s*A,D,h+1.91),(s*A,-D,h+.25)],wash)
        m.box((0,D,h+.955),(2*A,.22,1.91),wash)
        m.box((0,-D,h+.115),(2*A,.22,.23),wash)
        m.slab([(-A-.466,-D-.47,h+.174),(A+.466,-D-.47,h+.174),(A+.466,D+.47,h+2.),(-A-.466,D+.47,h+2.)],.19,roof,joint)
        for x in steps(-A-.45,A+.45,.65):
            d.beam((x,-D-.47,h+.204),(x,D+.47,h+2.03),.036,.052,shade(roof,1.27))
    else:
        rot=pi/2 if shape in ('cross','hip') or shape=='gable' and k%2 else 0.
        with m.at(yaw=rot),d.at(yaw=rot):
            w,dep=(D,A) if rot else (A,D)
            hip=dep*.8 if shape=='hip' else 1.33 if shape=='irimoya' else 0.
            gabled(m,d,w,dep,h,r.uniform(1.17,2.37),roof,wash,joint,hip,.48,roof[1]==SLATE)
        if shape=='cross':
            with m.at((-.97,-D+.86,0)),d.at((-.97,-D+.86,0)):
                # The cross-gable projects above a finished room. Allow for
                # its whole down-slope, fascia and gutter, then close the
                # triangular porch down to the front soffit.
                rise=.995
                bearing=h+.22*rise/2.15+.155
                gabled(m,d,2.15,1.28,bearing,rise,roof,wash,joint,0.,.22,False)
                m.box((0,-1.28,(h+bearing)/2-.027),(4.30,.145,bearing-h+.019),wash)
                for side in (-1,1):
                    m.box((side*2.064,-1.063,(h+bearing)/2-.016),
                          (.132,.597,bearing-h+.049),joint)
    if k%5 not in (0,3):
        x,y=1.2,2.16
        d.post(x,y,h+.34,3.88,.032,IRON,5)
        with d.at((x,y,h+4.12),r.uniform(0,pi)):
            d.rod((-.87,0,0),(.66,0,0),.023,PANEL,5)
            for j in range(7):
                xx=-.83+.24*j
                s=.41-.024*j
                d.rod((xx,-s,0),(xx,s,0),.011,SILVER,4)


def balcony(m,x,z,w,bar,solid=False):
    floor_mat=('ece3d4',LIME) if solid else bar
    m.box((x,-D-.623,z-.07),(w,1.29,.14),floor_mat,True)
    m.box((x,-D-1.224,z+.966),(w+.035,.088,.072),bar)
    if solid:
        m.box((x,-D-1.2,z+.45),(w,.127,.777),floor_mat)
    else:
        for t in steps(-w/2,w/2,.207):
            m.box((x+t,-D-1.224,z+.494),(.036,.042,.91),bar,bottom=False)
    m.block((x,-D-1.224,z+.507),(w,.096,1.015))
    for s in (-1,1):
        m.block((x+s*(w*.5-.045),-D-.634,z+.507),(.104,1.217,1.015))
        m.box((x+s*(w*.5-.035),-D-.604,z+.966),(.064,1.194,.067),bar)
        m.box((x+s*(w*.5-.076),-D-.604,z+.45),(.084,1.194,.87),floor_mat)


def ac_unit(m,p):
    with m.at(p):
        m.box((0,0,0),(.837,.334,.547),('dadbd0',LIME))
        m.rod((-.108,-.172,0),(-.108,-.196,0),.223,'415460',12)
        for j in range(-4,5):
            x=sqrt(.223**2-(j*.045)**2)
            m.box((-.108,-.202,j*.045),(x*2,.011,.014),SILVER,bottom=False)
        for k in (-1,1):
            m.box((k*.30,0,-.294),(.061,.401,.074),PANEL)
        m.box((.234,-.184,.105),(.109,.021,.04),MINT)


def door_panel(m,style,shop=False):
    mat=TIMBER if style%2==0 else IRON
    for x in (-PORT+.05,PORT-.05,0):
        m.box((x,0,1.11),(.075,.07,2.22),mat)
    for z in (.073,.526,2.182):
        m.box((0,0,z),(1.53,.077,.094),mat)
    # Continuous lower shoe between the three vertical stiles. Keep the
    # 1 mm running clearance over the sill even across the glass shopfront.
    if shop:
        for side in (-1,1):
            m.box((side*(PORT-.05)/2,0,.0135),(PORT-.125,.064,.025),IRON)
    m.box((0,.005,.276),(1.51,.045,.46),mat)
    m.box((0,.016,1.363),(1.51,.027,1.61),('80b5c4',GLASS) if shop else ('f4e2bd',SCREEN))
    if not shop:
        for x in (-.54,-.29,.29,.54):
            m.box((x,-.018,1.361),(.029,.053,1.61),mat,bottom=False)
        for z in (1.06,1.53,1.96):
            m.box((0,-.022,z),(1.51,.051,.031),mat,bottom=False)
    for sign in (-1,1):
        m.box((.625,sign*.04,1.06),(.071,.017,.298),BLACKWOOD)
        m.box((.625,sign*.051,1.06),(.048,.008,.232),BRASS)


def house_kit(world,use,k):
    prefix=f'house/{use}/{k:02d}'
    if world.has(prefix+'/shell'):
        return prefix
    shell,detail,cover,cap=Mesh(),Mesh(),Mesh(),Mesh()
    design=look(use,k)
    wall,base,joint,roof,shape,count=design
    r=rng('minka',use,k)
    for level in range(count):
        sign,direction=hand(use,k)
        plan,rails=Mesh(),Mesh()
        floor_plate(plan,level,('e4bc85',PLANK) if level>0 or use=='home' else ('ded2bd',TILE),use=='home')
        if not level:shell.embed(plan)
        else:
            shell.embed(plan,s=(sign,1,1))
            if sign<0:
                i=len(shell.tris)-len(plan.tris)
                shell.tris[i:]=[(a,c,b) for a,b,c in shell.tris[i:]]
        for side,(p,angle,L) in enumerate([((0,-D,0),0,A),((A,0,0),pi/2,D),((0,D,0),pi,A),((-A,0,0),-pi/2,D)]):
            with shell.at(p,angle),detail.at(p,angle):
                elevation(shell,detail,L,level,side,design,use,k,r)
        if level<count-1:
            flight=Mesh()
            stair(flight,rails,level,level==count-2)
            for dest,part in ((shell,flight),(detail,rails)):
                first=len(dest.tris)
                dest.embed(part,s=(sign,direction,1))
                if sign*direction<0:dest.tris[first:]=[(a,c,b) for a,b,c in dest.tris[first:]]
        if level and terrace(use,k):
            full=k%4<2
            x=-2.37 if k%2 else 2.37
            balcony(detail,0 if full else x*.53,level*LEVEL+SILL,7.96 if full else 5.36,joint,use=='civic' or k%5==3)
            if use=='home' and k%3==2:
                detail.rod((x-1.23,-D-1.044,level*LEVEL+1.96),(x+1.23,-D-1.044,level*LEVEL+1.96),.024,PANEL,6)
                for j in range(4):
                    tint=r.choice(['fff0e9','6a9eae','dae3e1','f8bcb8','4f697f'])
                    xx=x-1.06+.58*j
                    zz=level*LEVEL+1.96
                    detail.box((xx,-D-1.035,zz-.34),(.481,.043,.686),tint)
                    detail.box((xx,-D-1.069,zz-.61),(.481,.016,.065),shade(tint,.85))
    if use=='home':
        w=r.choice([2.31,2.8,3.03,6.88,8.89])
        h=2.631
        shell.slab([(-w/2,-D-.855,h-.142),(w/2,-D-.855,h-.142),(w/2,-D,h+.154),(-w/2,-D,h+.154)],.112,roof,joint)
        for x in steps(-w*.46,w*.46,.49):
            detail.beam((x,-D,h-.013),(x,-D-.855,h-.293),.079,.093,joint)
    # Gutter feed, round drop pipes with a small elbow on the wall.
    for x,s in ((A-.16,1),(-A+.16,-1)):
        y=-D-.192 if s<0 else D+.192
        detail.line([(x,y,.064),(x,y,count*LEVEL-.22),(x,y+s*.18,count*LEVEL+.03)],.048,IRON,7)
        for j in range(count*2):
            detail.post(x,y,.32+1.405*j,.076,.059,SILVER,7)
    if k%3:
        ac_unit(detail,(3.34,-D-.283,.386))
        detail.line([(3.68,-D-.31,.484),(3.99,-D-.311,.484),(3.99,-D-.304,2.64),(3.89,-D-.01,2.64)],.026,'e1d8bb',6)
    else:
        with detail.at((-A-.249,1.66,.374),-pi/2): ac_unit(detail,(0,0,0))
    detail.box((1.21,-D-.207,1.34),(.341,.178,.494),SILVER)
    detail.box((1.21,-D-.309,1.428),(.19,.027,.12),IRON)
    detail.post(1.21,-D-.219,.028,1.084,.026,PANEL)
    roofline(cover,cap,design,k,r)
    # Low-cost distant silhouette for the engine's final LOD.
    far=Mesh()
    far.box((0,0,count*LEVEL*.5),(2*A,2*D,count*LEVEL),wall,bottom=False)
    for i in range(count):
        for s in (-1,1):
            far.face([(-3.4,s*(D+.012),i*LEVEL+.891),(3.4,s*(D+.012),i*LEVEL+.891),(3.4,s*(D+.012),i*LEVEL+2.05),(-3.4,s*(D+.012),i*LEVEL+2.05)],('6091a2',GLASS))
    far.embed(cover)
    for key,mesh,bundle,bake in (('shell',shell,'town',True),('trim',detail,'joinery',8),('cover',cover,'town',6),('ridge',cap,'joinery',False),('far',far,'distant',False)):
        world.add(prefix+'/'+key,mesh,bundle,bake)
    return prefix
