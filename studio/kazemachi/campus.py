"""School routes, cultural festivals and neighbourhood sport."""
from civic import *


def gate(t,x1,x2,y,x,gap,name,mat=MORTAR):
    m=t.m
    for s in (-1,1):
        a=x+s*gap*.5
        m.box((a,y,1.043),(.785,.722,2.086),mat,False)
        m.box((a,y,2.131),(.903,.834,.154),GRANITE)
        b=x1 if s<0 else x2
        m.box(((a+b)/2,y,.26),(abs(a-b),.275,.51),mat,False)
        railing(m,min(a,b),max(a,b),y,.493,.976,'3c675d')
        if s==1:print_at(t.d,(a,y-.372,1.167),.491,1.574,name,GOLD,'313a34','brush',vert=True)
        else:
            m.post(a,y,2.223,.068,.177,TEAL)
            m.ell((a,y,2.441),(.227,.227,.284),('ffeecf',LIGHT))
            t.light(a,y,2.501,'ffdc86',94,.347)


def slides(t,x,y,a=0):
    with t.d.at((x,y,0),a):
        m=t.d
        m.box((0,0,1.77),(1.194,1.214,.138),('438a98',METAL),True)
        for s in (-1,1):
            for side in (-1,1):
                m.post(.532*s,.513*side,0,2.416,.054,'cc7b34')
                m.block((s*.534,side*.514,.98),(.106,.112,1.96))
            m.rod((.532*s,-.513,2.364),(.532*s,.514,2.364),.051,RED)
            m.rod((.525*s,.529,2.415),(.525*s,1.652,.039),.053,RED)
        for k in range(7):
            z=.239+k*.252
            yk=1.666-z*.469
            m.box((0,yk,z),(.966,.247,.059),TEAL)
        profile=((-4.653,.293),(-3.99,.303),(-3.465,.422),(-.743,1.778),(-.556,1.834))
        for (u,z),(v,k) in pairs(profile):
            m.slab([(-.46,u,z),(.46,u,z),(.46,v,k),(-.46,v,k)],.065,'f4bd49',TEAL,True)
            for s in (-1,1):
                m.beam((s*.49,u,z+.092),(s*.49,v,k+.092),.111,.244,'dd5839')
        for s in (-1,1):m.post(.328*s,-4.1,0,.241,.056,TEAL)


def swings(t,x,y,a=0):
    with t.d.at((x,y,0),a):
        m=t.d
        for s in (-1,1):
            for dx in (-1.131,1.131):
                m.rod((2.416*s,dx,0),(2.257*s,0,2.617),.066,TEAL)
                m.block((2.416*s,dx,.865),(.161,.178,1.73))
        m.rod((-2.496,0,2.59),(2.496,0,2.59),.079,'d76537')
        for i in range(3):
            for s in (-1,1):
                xx=(i-1)*1.374+.31*s
                m.rod((xx,.04,.474),(xx,0,2.589),.017,BRONZE)
            m.box(((i-1)*1.374,.04,.466),(.738,.38,.119),('e0ad37','389c96','d56a4e')[i],False)


def playground(t,x,y):
    with t.d.at((x,y,0)):
        d=t.d
        for s in (-1,1):
            d.box((s*2.973,0,.118),(.231,4.299,.236),BOARDWALK,True)
            d.box((0,s*2.066,.118),(6.195,.233,.236),BOARDWALK,True)
        d.box((0,0,.031),(5.811,4.037,.121),('ecc78b',SAND),True)
        for j in range(4):
            d.post(.897*t.r.uniform(-1.791,1.791),t.r.uniform(-1.3,1.419),.097,.264,.179,t.r.choice((SAKURA,GOLD,RED,TEAL)),10,.135)
        d.post(0,0,.092,2.712,.077,BRONZE)
        for j,(a,b) in enumerate(circle(12)):
            c,e=circle(12)[j-1]
            d.face([(a*2.28,b*2.28,2.291),(0,0,2.805),(c*2.28,e*2.28,2.291)],TEAL if j%2 else ENAMEL)


def nursery(t):
    m,d=t.m,t.d
    pavilion(t,-2.77,8.617,32.526,13.987,1,3.902,('ffe4bd',BOARD),ENAMEL,('cb6551',SLATE),False,sills=.384,rise=3.177)
    for i in range(5):
        x=-15.826+i*6.493
        awning(d,5.472,(x,1.54,2.964),('43858e','d88548','cd5958','688f48','da735a')[i])
        for j in range(3):
            d.box((x-1.455+1.472*j,11.871,.587),(1.179,1.059,.946),('e4b870',PLANK),False)
            for k in range(6):
                d.box((x-1.455+1.472*j+(k%3-1)*.347,11.314,.437+.379*(k//3)),(.316,.103,.303),t.r.choice((TEAL,SAKURA,GOLD,ENAMEL)))
        table(d,(x,7.36,.122),2.632,1.285,.543,RATTAN)
        for j in range(5):
            d.ell((x+t.r.uniform(-1.,1.),7.251+t.r.random()*.413,.746),(.113,.11,.106),t.r.choice((RED,TEAL,GOLD,CREAM)),1)
    print_at(m,(-2.77,1.413,3.572),6.27,.82,'み か ん 保 育 園',RED,ENAMEL,'round')
    gate(t,-18.894,21.228,-15.958,2.48,5.248,t.name)
    slides(t,-13.781,-4.606,-.376)
    swings(t,-6.545,-5.412,.133)
    playground(t,10.528,-6.982)
    for x in (-12.443,-6.47,10.53):
        t.place('prop/bench',x,-13.395,0,pi)
        t.plant(x-1.842,-13.81,'somei',.796,True)
    t.person(-6.942,-8.901,2.411,'care')
    pennants(d,(-18.39,1.914,3.343),(-18.502,-15.921,2.712),24)
    m.post(-18.502,-15.921,0,2.768,.048,TEAL)
    t.border(('lemon','keyaki','somei'),4.69)


def sports_net(m,a,b,h,bottom=.029):
    for k in range(9):
        u=bottom+(h-bottom)*k/8
        m.rod((*a,u),(*b,u),.006 if k!=8 else .028,TEAL if k!=8 else ENAMEL,4)
    n=ceil(dist(a,b)/.174)
    for i in range(n+1):
        k=i/n
        m.post(*along(a,b,k),bottom,h-bottom,.006 if i%n else .067,TEAL,4)


def court(t):
    m,d=t.m,t.d
    # Doubles court in regulation metres with run-out. Batting cages to the east.
    cx=-4.632; cy=-.16
    m.box((cx,cy,.016),(34.864,17.654,.095),('528977',ROAD),True)
    m.box((cx,cy,.071),(23.77,10.97,.009),('5583a5',ROAD))
    for y in (-5.485,-4.115,0,4.115,5.485):
        d.box((cx,y+cy,.084),(23.814 if y!=0 else 12.837,.075,.016),MARKS)
    for x in (-11.885,-6.4,6.4,11.885):
        d.box((cx+x,cy,.084),(.073,11.031 if abs(x)>7 else 8.214,.015),MARKS)
    sports_net(d,(cx,cy-6.33),(cx,cy+6.33),1.094,.082)
    for s in (-1,1):
        for y in steps(-8.832,8.832,3.21):m.post(cx+s*17.353,y+cy,0,4.71,.062,TEAL)
        sports_net(d,(cx+s*17.353,cy-8.832),(cx+s*17.353,cy+8.832),4.62)
        m.block((cx+s*17.353,cy,2.141),(.113,17.64,4.283))
        t.place('prop/bench',cx+s*3.693,-10.642,0,pi,1.4)
        t.person(cx+s*10.4,s*2.427,-s*pi/2,'sports',.082)
    for j in range(3):
        x=16.422+j*3.662
        for s in (-1,1):
            m.post(x,s*8.726,0,4.186,.077,IRON)
            m.rod((x,-8.726,4.183),(x,8.726,4.183),.072,TEAL)
        sports_net(d,(x,-8.726),(x,8.726),4.12)
    for x in (-16.182,-6.973,3.624,10.188):
        t.plant(x,11.014,'keyaki',1.212)
        t.place('prop/bench',x,10.13,0,0,1.2)
    t.marker(12.761,-11.438)
    t.border(('keyaki','pine','somei'),5.629)


def field(t):
    m,d=t.m,t.d
    # A multipurpose all-weather field shared with the neighbourhood after classes.
    m.box((0,-1.014,.004),(36.857,28.783,.045),('d0a873',DIRT),True)
    for s in (-1,1):
        d.box((0,-1.014+s*10.269,.041),(30.467,.114,.027),MARKS)
        d.box((s*15.191,-1.014,.041),(.087,20.534,.031),MARKS)
        for y in (-2.184,2.184):
            m.post(s*15.191,-1.014+y,0,2.236,.077,CREAM)
            m.post(s*16.418,-1.014+y,0,1.839,.037,IRON)
            m.rod((s*15.191,-1.014+y,2.212),(s*16.418,-1.014+y,1.839),.043,IRON)
            d.box((s*12.371,-1.014+y*2.387,.041),(5.648,.112,.025),MARKS)
        d.box((s*9.61,-1.014,.049),(.101,10.522,.019),MARKS)
        m.rod((s*15.191,-3.225,2.231),(s*15.191,1.182,2.231),.074,CREAM)
        sports_net(d,(s*16.418,-3.186),(s*16.418,1.17),1.84)
        for y in (-11.78,11.78):
            m.post(s*17.677,y,0,9.221,.122,TEAL,8,.083)
            m.box((s*17.677,y,9.221),(2.501,.174,.875),TEAL)
            for k in range(5):
                d.box((s*17.677+(k-2)*.476,y-.118,9.221),(.431,.122,.761),('e6f5ef',LIGHT))
        sports_net(d,(s*18.466,-12.093),(s*18.466,12.009),4.743)
    d.box((0,-1.014,.042),(.108,20.532,.022),MARKS)
    d.loop((0,-1.014,.044),3.023,.046,MARKS,44)
    d.ell((2.978,-4.135,.158),(.124,)*3,CREAM,2)
    for j in range(3):
        m.box((0,10.772+.913*j,.208*(j+1)),(24.413,.92,.417*(j+1)),QUAY,False,top=BOARDWALK)
    for x in (-5.12,3.38,8.974):
        t.person(x,10.663,0,'daily',.432,'seated')
    t.person(2.719,-3.883,-.21,'sports',.031)
    t.person(-5.847,-1.524,1.82,'sports',.031)
    t.person(12.194,.179,-1.33,'sports',.032)
    t.border(('keyaki','somei','lemon'),6.3)


def class_set(w):
    m=Mesh()
    m.box((0,0,.727),(.659,.493,.052),RATTAN)
    for s in (-1,1):
        for k in (-1,1):
            m.post(s*.264,k*.173,0,.702,.019,TEAL,5)
        m.box((s*.266,0,.083),(.051,.534,.056),PANEL)
    m.box((0,0,.646),(.572,.401,.134),TEAL)
    m.box((.058,-.031,.761),(.221,.297,.019),CREAM)
    m.box((.058,-.027,.773),(.222,.296,.011),'81adab')
    chair(m,(0,-.678,0),pi,c=RATTAN)
    m.block((0,0,.371),(.641,.448,.741))
    w.add('school/desk',m,'craft',6)
    m=Mesh()
    for i in range(4):
        m.box((0,0,.417+i*.421),(.844,.488,.406),('abbaaf',METAL))
        for s in (-1,1):
            m.box((.206*s,-.251,.417+i*.421),(.389,.061,.378),IVORY)
            m.box((.206*s+.112,-.29,.451+i*.421),(.132,.038,.059),TEAL)
    m.box((0,0,.111),(.847,.463,.223),TEAL)
    m.block((0,0,.942),(.842,.506,1.884))
    w.add('school/shoes',m,'craft',6)


def school(t):
    m,d=t.m,t.d
    if not t.w.has('school/desk'):class_set(t.w)
    older=t.kind=='school'
    x=2.71 if older else -.452
    y=7.627
    W=42.633 if older else 39.348
    h=3.731
    n=4 if older else 3
    H=pavilion(t,x,y,W,14.214,n,h,('fff1d4',LIME),'61827e',('89a4a2',METAL),shape='flat',bay=4.938,sills=.895,service=True)
    y1=y-7.107
    gallery(m,x,y1,.052,12.423,4.297,3.012,TEAL,JASPER,3.206)
    m.box((x,y1-.42,(H+3.39)*.5),(6.272,.771,H-3.39),('d6aa7a',BRICK))
    # Keep the main portal open below the brick clock bay.
    for k in range(1,n):
        lightwell(m,x,y1-.86,k*h+.917,4.361,2.361,ENAMEL,5)
    m.box((x,y1-.425,H+.468),(6.382,.98,1.872),IVORY)
    clockface(m,x,y1-.938,H+.311,1.662,TEAL,clock=(t.w,t.o,t.a,t.id))
    m.box((x,y1-4.361,3.271),(8.17,.341,.761),TEAL)
    print_at(m,(x,y1-4.552,3.271),8.003,.665,t.name,ENAMEL,TEAL,'sign',lit=True)
    from circulation import school_services
    school_services(t,x,W,n,h)
    for k in range(n):
        z=.129+k*h
        for s in (-1,1):
            if k:
                m.box((x+s*W*.298,y1-.376,z+.028),(W*.439,.817,.243),PLASTER)
            for j in range(2):
                cx=x+s*(W*.154+j*W*.215)
                # Natural light from the sea to the left of the rows of desks.
                # Open the teaching wall away from the outside corner. Keep
                # the chalkboard, rail, prints and collider on the same jamb.
                opening=1.38
                u=cx+s*opening/2
                width=W*.201-opening
                m.box((u,8.761,z+1.453),(width,.126,2.894),IVORY,False)
                m.box((u,8.656,z+1.548),(W*.154,.127,1.488),RATTAN)
                m.box((u,8.589,z+1.548),(W*.15,.029,1.383),TEAL)
                d.box((u,8.482,z+.857),(W*.15,.188,.073),CREAM)
                m.box((u-s*(width+opening)/2,8.761,z+2.647),(opening,.155,.492),TEAL)
                d.box((u-s*(width+opening)/2,8.767,z+.002),(opening,.22,.009),RATTAN)
                d.box((u-s*(width/2),8.761,z+1.217),(.08,.188,2.435),RATTAN)
                for col in range(7):
                    d.box((u-1.727+col*.257,8.471,z+.94),(.132,.053,.042),ENAMEL)
                print_at(d,(u+1.776,8.556,z+1.71),.285,.949,'日直','d6e5d3',TEAL,'thin',vert=True,mode='bare')
                table(d,(cx,7.44,z),1.678,.614,.985,RATTAN)
                for row in range(4):
                    for col in range(5):
                        ox=cx+(col-2)*1.149
                        t.place('school/desk',ox,2.174+row*1.359,z,0,1. if older else .921,'craft')
                m.box((cx+s*W*.104,4.763,z+1.655),(.164,7.954,3.31),IVORY,False)
                if j==0:
                    m.box((cx-s*W*.099,4.627,z+1.735),(.135,5.762,3.471),IVORY,False)
                print_at(d,(cx-s*W*.109,8.324,z+2.569),.414,.237,f'{k+1} – {j+1 if s<0 else j+3}',TEAL,ENAMEL,'sign')
            if k==0:
                for j in range(4):
                    t.place('school/shoes',x+s*1.184,3.878+j*.84,z,-pi/2*s,1.,'craft')
    for s in (-1,1):
        with m.at((x,y,H)):
            railing(m,-W*.497,W*.497,s*7.073,.328,.926,'619489')
        with m.at((x+W*.487*s,y,H),s*pi/2):
            railing(m,-7.03,7.03,0,.334,.932,'619489')
    m.box((x-6.119,11.145,H+1.923),(6.991,5.409,3.876),IVORY)
    m.box((x-6.117,11.144,H+3.945),(7.312,5.692,.221),TEAL)
    lightwell(m,x-6.117,8.414,H+1.466,5.117,1.632,TEAL,5)
    for k in (-1,1):
        m.post(x+10.068+k*1.887,10.297,H,1.813,.347,SILVER)
    m.post(x+10.068,10.297,H+1.553,3.784,2.849,('d3e0db',METAL),24)
    for k in range(4):d.loop((x+10.068,10.297,H+1.621+k*1.218),2.871,.059,PALE,24)
    for s in (-1,1):d.post(x+9.98+s*.291,7.314,H,6.009,.031,TEAL)
    for j in range(16):
        d.rod((x+9.686,7.314,H+.392+j*.349),(x+10.269,7.314,H+.392+j*.349),.026,TEAL,5)
    for xx in (-17.659,-12.535,12.734,17.915):
        t.plant(xx,-11.977,'somei',1.332,True)
        t.place('prop/bench',xx,-10.096,0,pi,1.478)
        for dx in (-1.482,1.516):t.bush(xx+dx,-12.44,1.485)
    if older:
        bicycle_row(t,-14.561,-2.239,11)
        bicycle_row(t,15.841,-2.568,9)
    else:
        swings(t,-12.93,-4.391)
        slides(t,15.802,-2.691)
    gate(t,-21.272,18.813,-15.916,-5.154 if older else 2.731,6.119,t.name,('ba8666',BRICK))
    for xx in (-7.714,8.741):
        m.post(xx,-5.831,0,10.642,.076,TEAL)
        d.ell((xx,-5.831,10.711),(.143,)*3,BRASS)
        m.post(xx,-5.831,0,.38,.337,GRANITE)
    pennants(d,(-7.714,-5.831,6.753),(8.741,-5.831,6.753),29,1.176)
    t.person(x+3.56,-2.268,-1.276,'teacher')
    t.person(-9.578,-1.237,-.167,'daily')
    t.person(x+6.28,7.972,0,'teacher',.13)
    t.border(('keyaki','somei','cypress'),6.839)
    if older:t.view('school','花見坂高校 · 文化祭',(-4.241,-16.668,.041),(4.541,3.131,6.594))
