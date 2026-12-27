"""Camera blocking for the original short film 『風待町』.

A point can live in the measured frame of an address, vehicle or prop. Interpolate
in that frame, then ride the moving rig. Eyes, focus, camera roll and object
clocks are continuous within a shot. Editorial time is always 60 Hz.
"""
from argparse import ArgumentParser
from math import dist, radians
from scipy.interpolate import CubicSpline
from kit import *
from motion import sample

FPS=60
OUT=WORK/'reel'


class Director:
    def __init__(self,folder=DATA):
        self.world=json.loads((folder/'world.json').read_text())
        self.actors={a['id']:a for a in self.world['actors']}
        self.homes={h['id']:h for h in self.world['houses']}
        self.parts={r[0]:r for r in self.world['instances']}
        self.cuts=[]
        self.cursor=1

    def rig(self,key,t,offsets=None):
        if key in self.actors:
            act=self.actors[key]
            offset=act['offset']+(offsets or {}).get(key,0.)
            x,y,z,turn,*_=sample(self.world['routes'][act['path']],t+offset)
            return (x,y,z),turn,(1,1,1)
        if key in self.homes:
            h=self.homes[key]
            x,y=h['dims']
            return h['origin'],h['yaw'],(x/8.64,y/9.36,1)
        if key in self.parts:
            _,x,y,z,yaw,sx,sy,sz,*_=self.parts[key]
            return (x,y,z),yaw,(sx,sy,sz)
        if key=='nagi':
            h=self.homes['west-316']
            return h['door'],h['yaw'],(1,1,1)
        p=next(v for v in self.world['precincts'] if key in (v['kind'],v['id']))
        return p['center'],p['yaw'],(1,1,1)

    def to(self,key,v,t,offsets=None):
        if not key:return v
        origin,yaw,scale=self.rig(key,t,offsets)
        return rotpt(v,yaw,origin,scale)

    def cut(self,slug,end,waypoints,*,frame=None,sky='azur',spin=.475,clock=0.,rate=1.,iris=0.,
            shutter=.369,bulbs=0.,radius=63.,rooms=0.,samples=24,ease=.19,exposure=0.,offsets=None,reach=0.):
        last=round(end*FPS)
        count=last+1-self.cursor
        assert count>=2 and not any(s['slug']==slug for s in self.cuts)
        knots=[]
        for p,q,l,*extra in waypoints:
            focus=extra[0] if extra else 0.
            roll=radians(extra[1]) if len(extra)>1 else 0.
            knots.append((*p,*q,l,focus,roll))
        # A low amount of ease preserves velocity for cutting on action.
        spl=CubicSpline(np.linspace(0,1,len(knots)),np.asarray(knots),bc_type='natural')
        tracks=[]
        for i,u in enumerate(np.linspace(0,1,count)):
            at=round(clock+rate*i/FPS,7)
            u=lerp(u,u*u*(3.-2.*u),ease)
            v=spl(u)
            a,b=frame if isinstance(frame,tuple) else (frame,frame)
            p=self.to(a,v[:3],at,offsets)
            q=self.to(b,v[3:6],at,offsets)
            f,d,r=v[6:]
            tracks.append((rnd(p,6),rnd(q,6),round(f,5),round(d or dist(p,q),5),at,round(r,7)))
        self.cuts.append(dict(slug=slug,first=self.cursor,last=last,tracks=tracks,sky=sky,spin=spin,iris=iris,
              shutter=shutter,bulbs=bulbs,radius=radius,rooms=rooms,samples=samples,exposure=exposure,offsets=offsets or {},reach=reach))
        self.cursor=last+1

    def save(self,folder=OUT):
        folder.mkdir(parents=True,exist_ok=True)
        expected=0
        summary=[]
        for cut in self.cuts:
            assert cut['first']==expected+1
            expected=cut['last']
            json_dump(folder/(cut['slug']+'.json'),cut)
            summary.append({k:v for k,v in cut.items() if k!='tracks'})
        json_dump(folder/'edit.json',summary)
        print(len(summary),'takes,',expected,'frames,',expected/FPS,'s')


def shoot(d):
    take=d.cut
    # I. A sound in glass. The sun rises over the inland sea.
    take('furin',3.7167,[
        ((-1.864,-2.572,1.694),(-2.158,-1.277,1.873),53,1.318),
        ((-2.355,-2.616,1.776),(-2.484,-1.291,1.861),51,1.325),
        ((-2.866,-2.669,1.877),(-2.98,-1.237,1.841),49,1.406)],
        frame='nagi',sky='hikari',iris=3.32,clock=4.342,samples=14,shutter=0.,ease=.48,rooms=.713,reach=58.)
    take('harbour',7.55,[
        ((-156.741,-135.594,5.078),(-100.83,-179.21,10.761),46),
        ((-151.22,-127.46,14.226),(-90.137,-175.18,11.744),43),
        ((-139.787,-119.197,21.42),(-86.69,-173.36,11.292),41)],
        sky='morning',spin=.441,clock=1.882,ease=.276,samples=8,shutter=0.)
    take('regatta',11.4833,[
        ((-24,34.6,2.31),(.68,.17,6.201),43),
        ((-10.31,39.544,3.597),(2.91,.15,6.175),42),
        ((4.832,42.6,6.116),(3.612,.29,5.961),41)],
        frame='race-0-0',sky='morning',clock=.618,spin=.451,ease=.178,samples=12,shutter=0.)
    take('seaside',14.95,[
        ((18.26,8.613,4.419),(2.33,-.227,1.878),43),
        ((14.611,8.417,3.252),(2.381,-.236,2.04),41),
        ((11.289,8.368,2.048),(1.844,-.173,2.133),37)],
        frame='shiosai-106',sky='azur',clock=-3.157,spin=.463,samples=10)
    take('crossing',18.7833,[
        ((-2.928,-.973,.986),(0.,-.031,.907),28),
        ((-2.994,-.076,.926),(0.,0.,.887),27.5),
        ((-3.298,.953,1.182),(0.,.039,.915),27)],
        frame='p-04S087-3',iris=4.59,sky='azur',clock=-1.985,spin=.457,
        offsets={'shiosai-106':23.121},shutter=.443,samples=11,reach=144.)
    take('eki',23.2667,[
        ((-50.321,-21.408,5.856),(-64.166,-17.602,7.965),24),
        ((-53.546,-22.412,7.706),(-65.544,-16.472,9.117),24),
        ((-57.896,-22.981,10.661),(-66.841,-14.559,12.061),24.5)],
        sky='azur',clock=11.227,reach=114.,shutter=0.,samples=15)
    take('kazemachi',29.65,[
        ((-155.924,-356.42,112.01),(-69.317,47.715,19.44),35,-0.,-.91),
        ((-120.451,-352.367,142.875),(-51.314,53.438,15.266),35,0.,-.36),
        ((-81.371,-344.417,171.68),(-34.011,62.316,9.47),34,0.,.03)],
        sky='morning',spin=.452,clock=33.367,samples=16,shutter=0.,ease=.267)
    take('post',33.7333,[
        ((-.987,-2.903,.243),(.506,0,.084),50,3.028),
        ((-.417,-2.548,.199),(.267,0,.127),50,2.548),
        ((.443,-1.806,.375),(.026,0,.155),50,1.824)],
        frame='neko-1',sky='azur',clock=3.454,iris=3.375,ease=.391,samples=21,shutter=0.,reach=51.)

    # II. A trip to the market. Quick phrases on the woodwinds.
    take('asa',36.8,[
        ((-255.423,.661,3.882),(-260.147,13.749,5.837),23,0.,-.728),
        ((-257.631,1.143,4.21),(-260.823,12.443,6.082),22,0.,-.438),
        ((-259.966,1.836,4.401),(-261.219,11.088,5.976),20,0.,.047)],
        sky='hikari',clock=10.421,ease=.177,reach=108.,shutter=.321)
    take('shirasu',38.7833,[
        ((-257.056,10.393,4.334),(-256.147,11.266,3.567),43),
        ((-256.443,10.567,4.196),(-255.846,11.355,3.564),40),
        ((-255.784,10.593,4.115),(-255.711,11.498,3.527),40)],
        sky='morning',clock=3.252,iris=4.2,reach=60.,samples=24)
    take('donburi',40.7833,[
        ((-1.935,1.733,1.537),(-1.535,2.256,1.203),47),
        ((-1.773,1.679,1.615),(-1.511,2.257,1.197),48),
        ((-1.521,1.669,1.729),(-1.506,2.261,1.19),50)],
        frame='05S222-4',sky='morning',clock=12.322,rooms=1.257,iris=6.5,reach=46.,samples=28,shutter=0.)
    take('kissaten',43.05,[
        ((-3.443,-3.578,1.156),(-3.069,-2.656,.99),63),
        ((-3.254,-3.533,1.248),(-3.053,-2.664,.981),61),
        ((-3.036,-3.513,1.348),(-3.034,-2.681,.975),58)],
        frame='00N498-2',sky='morning',iris=4.347,reach=53.,rooms=1.157,samples=28,shutter=0.)
    take('brick',46.0333,[
        ((-44.683,117.377,10.337),(-64.227,125.613,14.164),24),
        ((-47.751,116.514,9.756),(-65.615,124.323,13.954),24),
        ((-50.884,115.066,9.111),(-67.325,123.257,13.334),25)],
        sky='azur',clock=14.036,ease=.164,reach=160.,shutter=0.)
    take('bell',49.55,[
        ((141.033,251.511,17.916),(151.264,275.208,24.627),26,0.,.621),
        ((145.343,252.767,19.281),(152.224,275.263,25.197),26,0.,.23),
        ((151.009,252.998,20.637),(153.016,275.999,25.244),25,0.,-.036)],
        sky='azur',spin=.431,clock=19.932,reach=185.)
    take('bench',54.0333,[
        ((141.876,79.462,4.61),(137.377,77.893,4.108),36),
        ((140.417,79.678,4.315),(137.624,77.942,4.137),38),
        ((138.561,80.072,4.238),(137.658,77.955,4.209),39)],
        sky='hikari',spin=.47,iris=4.648,clock=6.617,reach=119.,ease=.537,samples=27)

    # III. Across the river, up to the shrine, then above the hills.
    take('satsuki',58.0667,[
        ((54.639,77.671,5.183),(55.983,98.817,9.017),31,0.,-.68),
        ((56.192,79.056,6.246),(56.904,97.106,10.037),31,0.,-.203),
        ((57.289,81.033,7.737),(57.023,95.274,10.388),30,0.,.107)],
        sky='azur',spin=.448,clock=7.102,samples=23,shutter=.271,ease=.271)
    take('sakamichi',61.9333,[
        ((-4.18,309.211,32.288),(-4.381,293.752,28.918),35,0.,.79),
        ((-3.585,306.448,31.853),(-4.671,293.355,29.287),32,0.,.279),
        ((-3.287,303.381,30.944),(-5.115,291.272,28.837),31,0.,-.149)],
        sky='hikari',spin=.457,clock=8.174,shutter=0.,samples=24)
    take('suzu',65.0167,[
        ((-143.993,294.842,31.637),(-136.437,312.339,34.561),26),
        ((-141.048,295.762,32.04),(-136.817,312.561,34.727),25),
        ((-137.654,297.105,32.576),(-136.911,312.044,35.114),24)],
        sky='hikari',spin=.45,clock=23.427,reach=157.,shutter=0.)
    take('petals',69.0167,[
        ((152.855,305.441,23.298),(154.531,326.751,24.573),27,0.,-.356),
        ((153.868,311.158,24.261),(156.982,329.169,26.254),25,0.,-.719),
        ((154.827,315.707,25.315),(157.116,328.946,28.224),23,0.,-1.312)],
        sky='hikari',spin=.45,clock=4.128,reach=158.,shutter=.291,samples=25,ease=.121)
    take('kumoji',73.95,[
        ((-14.362,10.689,1.414),(.723,-3.041,.86),44,0.,.414),
        ((-12.821,8.433,2.712),(1.336,-3.227,.431),43,0.,-.254),
        ((-10.127,6.242,4.845),(.684,-1.456,.935),41,0.,-.677)],
        frame='ropeway-sea',sky='hikari',spin=.484,clock=54.415,shutter=.268,samples=23,ease=.29)
    take('umi',78.0333,[
        ((79.041,412.909,130.233),(-48.162,-107.751,6.342),32,0.,-.82),
        ((49.614,411.166,141.715),(-88.347,-105.444,-2.671),32,0.,-.429),
        ((19.267,405.779,152.623),(-116.642,-107.326,-12.326),32,0.,-.114)],
        sky='apricot',spin=.489,clock=81.511,shutter=0.,samples=27)

    # IV. Last run for the cape. Keep the bus on a single continuous clock.
    take('observatory',81.0167,[
        ((-32.653,228.719,30.65),(-33.724,209.719,28.365),31),
        ((-33.108,226.942,30.661),(-34.335,207.248,28.602),32),
        ((-33.456,225.073,30.874),(-35.187,205.142,28.863),33)],
        sky='apricot',spin=.489,clock=85.721,bulbs=.51,radius=89.,samples=25,shutter=0.)
    take('ginza',85.5,[
        ((-157.368,.919,5.131),(-129.681,-5.234,6.55),41),
        ((-152.947,-.225,4.843),(-124.11,-6.778,5.828),41),
        ((-148.528,-1.382,4.711),(-120.697,-7.541,5.624),42)],
        sky='indigo',spin=.456,clock=3.727,offsets={'p-08S461-2':-4.112},bulbs=1.15,rooms=.744,radius=89.,reach=194.,
        samples=30,shutter=.302,exposure=.136)
    take('afterrain',90.05,[
        ((-626.484,-5.278,35.728),(-601.903,-41.219,21.653),34,0.,-.444),
        ((-622.747,2.754,35.445),(-598.046,-29.991,22.637),34,0.,-.287),
        ((-619.779,10.841,34.961),(-595.024,-16.877,23.637),34,0.,-.108)],
        sky='indigo',spin=.471,clock=-6.153,offsets={'windpass-1-1':7.384},bulbs=1.33,radius=92.,samples=30,shutter=.33,exposure=.143)
    take('lastbus',94.55,[
        ((-606.151,15.638,27.031),(-600.827,-3.715,25.158),34),
        ((-605.189,15.676,26.627),(-600.763,.158,25.097),32),
        ((-604.472,15.714,26.446),(-601.416,5.859,26.028),29)],
        sky='indigo',spin=.471,clock=-1.603,offsets={'windpass-1-1':7.384},bulbs=1.32,rooms=.82,radius=81.,samples=31,shutter=.396,exposure=.14)
    take('tanzaku',100.,[
        ((-603.514,16.418,26.357),(-602.974,14.221,26.419),42,6.012),
        ((-603.486,16.248,26.402),(-602.956,14.517,26.458),45,1.956),
        ((-603.409,16.077,26.44),(-602.933,14.822,26.495),49,1.261),
        ((-603.341,15.969,26.489),(-602.887,14.863,26.505),51,1.147)],
        sky='indigo',spin=.471,clock=2.897,offsets={'windpass-1-1':7.384},bulbs=1.18,rooms=1.,iris=3.31,
        radius=61.,samples=34,shutter=.29,ease=.692,exposure=.029)


if __name__=='__main__':
    parser=ArgumentParser()
    parser.add_argument('--out',type=Path,default=OUT)
    opt=parser.parse_args()
    director=Director()
    shoot(director)
    director.save(opt.out)
