"""Shared landing, service and clearance rules for the schools and the clinic.

The elevator dimensions also define the shaft for walking tests, the in-game
car and the landing controls. Static support exists at each landing so the same
walk pack can measure routes at every possible stop.
"""
from precinct import *
from rooms import bed

ENAMEL='f6f3ed'
GLAZE=('a6dbd8',SCREEN)
OAK=('bf925e',PLANK)
AQUA=('438588',TILE)


def service_lift(t,x,y,rise,count):
    m=t.m
    height=count*rise
    t.viewpoints['elevator']=dict(door=rnd(t.pt(x,y,.121)),rise=rise,count=count,
                                  depth=3.48,width=3.04)
    # The ambulatory entrance is on the last east bay of the pavilion.
    with m.at((x,y,0)):
        m.box((3.58,0,height*.5),(.2,3.45,height),PLASTER,False)
        for s in (-1,1):
            m.box((1.75,1.62*s,height*.5),(3.56,.2,height),AQUA,False)
            m.box((.11,1.46*s,height*.5),(.19,.32,height),SILVER,False)
        m.box((1.85,0,height+.06),(4.11,3.77,.238),TEAL)
        for i in range(count):
            z=.121+i*rise
            m.block((1.786,0,z-.079),(3.492,3.04,.158),True)
            m.box((.019,0,z-.033),(.157,2.328,.066),SILVER,True)
            with m.at((-.18,0,z),-pi/2):
                m.box((0,0,2.769),(2.884,.156,.526),TEAL)
                print_at(m,(0,-.082,2.757),2.262,.368,
                         ('搬送用 ' if t.kind=='clinic' else '昇降機 ')+str(i+1)+' F',ENAMEL,TEAL,'sign',lit=True)
                for sign in (-1,1):
                    m.box((1.232*sign,0,1.243),(.219,.125,2.487),SILVER,False)
                    m.box((1.232*sign,-.083,1.072),(.161,.047,.447),PANEL)
                    m.box((1.232*sign,-.117,1.11),(.068,.024,.068),LANTERN)
            for sign in (-1,1):
                key='elevator/gate'
                if not t.w.has(key):
                    door=Mesh()
                    door.box((0,0,1.25),(.075,1.125,2.499),SILVER)
                    door.box((-.044,0,1.54),(.023,.3,.813),PANEL)
                    door.box((-.059,0,1.54),(.011,.227,.738),GLAZE)
                    door.box((-.044,0,.338),(.022,1.103,.128),AQUA)
                    t.w.add(key,door,'public')
                t.place(key,-0.037+x,y+.562*sign,z,0,1,'doors',f'landing#{i}#{sign}')
    key='elevator/car'
    if not t.w.has(key):
        car=Mesh()
        car.box((1.774,0,-.058),(3.482,3.05,.116),('ead3ac',TILE))
        car.box((1.774,0,2.574),(3.482,3.05,.116),ENAMEL)
        car.box((1.774,0,2.506),(2.771,1.64,.027),LANTERN)
        car.box((3.39,0,1.26),(.091,3.04,2.52),SILVER)
        car.box((3.33,0,1.571),(.046,2.401,1.222),('afcfd1',METAL))
        for side in (-1,1):
            car.box((1.78,1.477*side,1.267),(3.38,.08,2.551),ENAMEL)
            car.box((1.78,1.415*side,1.098),(3.356,.045,.774),AQUA)
            car.rod((.237,1.337*side,1.011),(3.229,1.337*side,1.011),.036,BRASS,10)
            car.box((.584,1.372*side,1.247),(.458,.055,.38),PANEL)
            for j in range(4):car.box((.443+j*.092,1.336*side,1.258),(.052,.018,.061),LANTERN)
        t.w.add(key,car,'public')
    t.place(key,x,y,.121,0,1,'doors','liftcar')


def school_services(t,x,W,n,h):
    m,d=t.m,t.d
    # Behind the classrooms a continuous corridor at y=10.47 serves both
    # landings, sanitary bays, the teachers' room and rotating activity rooms.
    for f in range(n):
        z=.121+h*f
        with m.at((x,0,z)),d.at((x,0,z)):
            for s in (-1,1):
                for j in range(2):
                    xx=s*(7.31+j*2.073)
                    m.box((xx,13.264,1.483),(2.04,.109,2.97),PLASTER,False)
                    for side in (-1,1):
                        m.box((xx+side*.976,12.446,1.459),(.096,1.703,2.917),PLASTER,False)
                    m.box((xx-.484,11.591,1.051),(.903,.103,2.102),TEAL,False)
                    d.box((xx+.17,12.878,.382),(.442,.654,.482),ENAMEL,False)
                    d.box((xx+.17,13.081,.617),(.455,.209,.734),ENAMEL)
                    print_at(d,(xx-.484,11.527,1.487),.535,.232,'教職員' if s<0 and not j else '手洗',ENAMEL,TEAL,'sign')
                for j in range(3):
                    xx=s*(4.789+j*.588)
                    d.box((xx,11.177,.427),(.558,.522,.763),AQUA,False)
                    d.ell((xx,11.174,.802),(.229,.189,.049),ENAMEL,1)
                    d.line([(xx,11.329,.843),(xx,11.329,1.091),(xx,11.039,1.091)],.022,SILVER)
                for j in range(8):
                    u=s*(6.787+j*.459)
                    d.box((u,14.171,1.017),(.43,.487,1.901),TEAL,False)
                    d.box((u,13.921,1.231),(.208,.027,.076),ENAMEL)
            # The east wing stays clear for the lift.
            for s in (-1,1):
                xx=s*13.893
                purpose=('保健室' if s<0 else '職員室') if not f else ('更衣室' if s<0 else '給食')
                if s>0:xx-=.71
                for sign in (-1,1):
                    m.box((xx+sign*2.335,12.997,1.395),(.123,2.952,2.787),PLASTER,False)
                m.box((xx-.766,11.564,1.363),(3.024,.114,2.726),GLAZE,False)
                print_at(d,(xx-.844,11.489,1.68),1.33,.414,purpose,ENAMEL,TEAL,'sign')
                if purpose=='保健室':
                    bed(d,(xx-1,13.088,0),t.r)
                    d.box((xx-.03,13.145,1.455),(.068,1.991,2.443),('e2f1f1',BRUSH))
                elif purpose=='更衣室':
                    for i in range(6):
                        u=xx-1.891+i*.719
                        d.box((u,14.121,1.),(.703,.613,2),AQUA,False)
                        d.box((u-.29,13.789,1.03),(.039,.051,.286),SILVER)
                    d.box((xx-.8,12.163,.251),(2.68,.437,.49),RATTAN,False)
                else:
                    table(d,(xx-.472,13.135,0),2.421,.823,.738,OAK)
                    for i in range(3):
                        u=xx-1.26+.792*i
                        chair(d,(u,13.982,0))
                        if f:cup(d,u,13.317,.743)
                        else:d.box((u,13.094,.803),(.493,.31,.133),TEAL)


def emergency(t):
    m,d=t.m,t.d
    # Outside the east elevation, a drive-in receiving bay and a screened
    # treatment niche. A straight transfer lane leads to the bed lift.
    m.box((17.667,4.218,.021),(7.897,8.729,.2),PLASTER,True)
    for x in (14.116,21.54):
        if x<17:
            m.box((x,2.116,2.362),(.21,4.396,4.72),PLASTER,False)
            m.box((x,8.071,2.362),(.21,.892,4.72),PLASTER,False)
        else:m.box((x,4.237,2.362),(.21,8.599,4.72),PLASTER,False)
    for x in (14.652,21.008):
        m.box((x,-.106,2.42),(1.046,.254,4.806),PLASTER,False)
    m.box((17.831,-.106,4.263),(5.32,.262,1.008),TEAL,False)
    m.box((17.831,4.218,4.83),(8.271,9.007,.42),AQUA)
    print_at(d,(17.831,-.248,4.277),4.26,.607,'救 急 搬 送 口',ENAMEL,RED,'sign',lit=True)
    for s in (-1,1):
        m.box((17.831+s*1.71,2.481,.128),(.109,5.199,.012),ENAMEL)
        d.box((17.831+s*2.472,3.416,4.578),(.122,5.54,.073),LANTERN)
        m.box((17.831+s*2.195,-.106,3.608),(.414,.34,.084),RED)
    # Extend to a 3.3 m bay beyond the shaft. No high sill or floor break.
    m.box((19.361,10.981,.026),(4.507,5.003,.19),PLASTER,True)
    m.box((19.426,10.964,4.817),(4.714,5.416,.447),AQUA)
    m.box((21.535,10.96,2.355),(.186,5.372,4.712),PLASTER,False)
    m.box((19.376,13.437,2.355),(4.465,.17,4.712),PLASTER,False)
    # A second entrance into the transfer lane cuts across the lift lobby.
    for x in (21.024,):
        d.box((x,6.48,1.4),(.117,2.654,2.433),('b4d4d6',BRUSH),False)
    bed(d,(19.851,10.952,.123),t.r)
    d.box((20.29,9.28,1.551),(2.029,.086,2.567),GLAZE,False)
    table(d,(20.312,6.425,.124),1.008,2.93,.901,ENAMEL)
    d.box((20.339,6.498,1.411),(.23,.612,.628),TEAL)
    print_at(d,(19.645,4.859,2.392),1.52,.442,'処置',TEAL,ENAMEL,'sign')
