"""Operable privacy doors shared by specialised tenants and their visits."""
from service_frame import *


def casing(m,x,y,swing,offset):
    # Recessed jambs continue behind the upper track, without projecting
    # into the path of a pull. Office and WC tracks face opposite rooms.
    side=1 if offset>0 else -1
    for sign in (-1,1):
        m.box((x+.009*side,y+sign*.467,1.036),(.112,.091,2.072),OAK)
    m.box((x,y,2.091),(.119,.964,.124),OAK)
    m.box((x+offset+side*.06,y+swing*.48,2.078),(.021,1.963,.108),ROSEWOOD)
    m.box((x+offset,y-swing*.498,1.042),(.12,.039,2.084),ROSEWOOD)


def opening(b,level,x,y0,y1,door,side=1,material='bed',height=2.87):
    m=b.room
    z=level*LEVEL+SILL
    with m.at((x,0,z)):
        for left,right in ((y0,door-.458),(door+.458,y1)):
            if right>left:
                m.box((0,(left+right)/2,height/2),(.084,right-left,height),IVORY,False)
                for h in (.067,height-.042):m.box((0,(left+right)/2,h),(.107,right-left,.078),OAK)
        casing(m,0,door,side,.126)
        m.box((0,door,2.464),(.085,.916,.684),IVORY,False)
        m.box((.046,door+.46*side,2.104),(.205,1.918,.044),OAK)
    b.w.place('panel/'+material,b.point(x+.126,door,z),b.yaw+pi/2,(b.scale[1],b.scale[0],1),
              'furniture',b.zone,'partition#'+str(.964*b.scale[1]*side))


def business(b):
    use=b.use
    if use=='hotel':
        for i in (1,2):
            opening(b,i,-.682,-4.53,.14,-1.825,-1)
            opening(b,i,-2.511,.68,1.633,1.155,1,'wc')
            opening(b,i,-.626,.173,4.528,1.279,1,'wash')
    if use in ('vet','clinic','dental'):
        m=b.room
        gate={'vet':-1.514,'clinic':-2.664,'dental':-2.856}[use]
        x={'vet':-.878,'clinic':-1.021,'dental':-.823}[use]
        opening(b,0,x,-4.504,.642,gate,1,'wash')
        with m.at((0,0,SILL)):
            m.box(((x-4.14)/2,.651,1.15),(4.14+x,.099,2.3),IVORY,False)
            m.box(((x-4.14)/2,-4.492,1.505),(4.14+x,.04,1.447),('d9e6dc',BRUSH))
    if use in ('vet','clinic','dental','care'):
        opening(b,1,-.702,-4.485,4.529,-.265,1,'wash')
    if use=='nursery':
        # Child-scale bowls, low hand basin and sight screen at the cot room.
        m=b.room
        with m.at((0,0,LEVEL+SILL)):
            m.box((1.006,-3.896,.953),(.096,1.301,1.906),('ffecba',BOARD),False)
            for x in (1.692,2.984):
                m.box((x,-4.081,.216),(.333,.594,.426),IVORY,False)
                m.ell((x,-3.981,.303),(.187,.268,.08),WHITE,1)
                m.box((x,-4.288,.408),(.341,.127,.69),WHITE)
                m.box((x+.598,-3.84,.653),(.066,1.371,1.303),('93bcaf',BOARD),False)
            m.box((2.039,-1.989,.267),(.773,.428,.534),HINOKI,False)
            m.ell((2.019,-1.989,.524),(.325,.217,.054),WHITE,1)
            m.line([(2.16,-2.145,.541),(2.16,-2.145,.829),(2.033,-2.014,.829)],.019,SILVER)


def entry_case(w,h):
    """The wall, sliding leaf, head and both stops share one reveal datum."""
    home=h['use']=='home'
    right=h['use'] in ('garage','fire')
    key='joinery/track-'+('doma' if home else 'right' if right else 'shop')
    if not w.has(key):
        m=Mesh()
        wood=ROSEWOOD if home else GUN
        z=.028 if home else SILL
        height=SILL+2.31-z
        for side in (-1,1):
            # The inner lip overlaps the stile in projection, stopping
            # 10 mm in front of the moving pulls. No wall in the pocket.
            m.box((side*.776,.145,z+height/2),(.123,.15,height),wood,False)
            # The street-side post in the shell finishes at SILL-.005.
            # A granite shoe covers the full overhang down to the lower
            # doma, including the exposed corner in front of the plinth.
            if home:
                top=SILL-.005
                m.box((side*.79,-.043,(top+z-.018)/2),(.109,.247,top-z-.018),BLUESTONE)
                m.box((side*.79,-.043,top-.009),(.116,.253,.018),GUN)
            stop=.046 if home else .094
            m.box((side*(.75-stop/2),.189,z+height/2),(stop,.061,height),OAK if home else BLUESTONE)
            m.box((side*.732,.132,z+height/2),(.047,.016,height),wood)
        m.box((0,.131,SILL+2.271),(1.685,.179,.178),wood)
        m.box((0,.106,SILL+2.204),(1.507,.246,.048),wood)
        travel=1 if right else -1
        m.box((-.814*travel,.314,z+height/2),(.06,.211,height),wood)
        m.box((travel*.755,.295,SILL+2.298),(3.184,.181,.092),wood)
        m.box((travel*.755,.378,SILL+2.218),(3.178,.032,.146),wood)
        m.box((travel*.755,.381,SILL+2.183),(3.174,.036,.026),OAK)
        m.box((travel*.755,.295,z+.001),(3.182,.143,.003),GUN)
        for y in (.233,.357):m.box((travel*.755,y,z+.005),(3.146,.012,.01),BRASS)
        w.add(key,m,'homes',5)
    sx,sy=h['dims'][0]/(2*A),h['dims'][1]/(2*D)
    pivot=rotpt((0,-D*sy,0),h['yaw'],h['origin'])
    w.place(key,pivot,h['yaw'],(sx,sy,1),'trim',h['id'])


def veranda_frames(w,h,shop):
    # One family of openings for homes and every shop with the same shell.
    sx,sy=h['dims'][0]/(2*A),h['dims'][1]/(2*D)
    key='joinery/veranda-frame'
    if not w.has(key):
        m=Mesh()
        for sign in (-1,1):
            m.box((.758*sign,.121,1.108),(.132,.171,2.216),ROSEWOOD)
            m.box((.711*sign,.178,1.103),(.051,.067,2.206),OAK)
        m.box((0,.126,2.228),(1.652,.168,.144),ROSEWOOD)
        m.box((0,.295,2.21),(3.189,.037,.137),OAK)
        m.box((0,.243,.002),(3.18,.071,.004),GUN)
        for sign in (-1,1):m.box((0,.243+sign*.043,.007),(3.18,.013,.014),BRASS)
        w.add(key,m,'homes',5)
    for i in range(1,h['levels']):
        def pivot(x,y):
            return rotpt((x*sx,(y-D)*sy,i*LEVEL+SILL),h['yaw'],h['origin'])
        w.place(key,pivot(0,0),h['yaw'],(sx,sy,1),'trim',h['id'])
        if shop:
            for sign in (-1,1):
                w.place('panel/veranda',pivot(.377*sign,.242),h['yaw'],(sx,sy,1),
                        'furniture',h['id'],'partition#'+str(sign*.771*sx))


def backrooms(w,raw):
    """Use the unoccupied stair-side bay, with the WC facing its own lobby."""
    general={v[9] for v in raw['instances'] if v[0].startswith('rooms/store-')}
    for h in raw['houses']:
        entry_case(w,h)
        if h.get('terrace') and (h['use']=='home' or h['id'] in general):
            veranda_frames(w,h,h['id'] in general)
        if h['id'] not in general:continue
        sx,sy=h['dims'][0]/8.64,h['dims'][1]/9.36
        level=int(h['levels']>1)
        x=2.43*sx-1.252 if level else 4.32*sx-1.462
        y=0. if level else 1.981
        key='backroom/lavatory'
        if not w.has(key):
            m=Mesh()
            for a,b in ((-1.162,-1.042),(-.118,1.162)):
                m.box((0,(a+b)/2,1.307),(.084,b-a,2.614),IVORY,False)
            m.box((1.212,0,1.306),(.079,2.321,2.612),IVORY,False)
            for a in (-1.162,1.162):m.box((.606,a,1.301),(1.281,.079,2.602),IVORY,False)
            m.box((0,-.58,2.36),(.081,.928,.489),IVORY,False)
            m.box((.606,0,2.633),(1.283,2.387,.075),WHITE)
            m.box((1.002,-.905,.468),(.306,.316,.923),WHITE,False)
            m.ell((1.002,-.913,.947),(.163,.164,.033),AQUA,1)
            m.rod((1.096,-.949,.918),(1.096,-.949,1.082),.023,IRON)
            casing(m,0,-.58,1,-.109)
            w.add(key,m,'homes',5)
        for name,dx,dy,angle,tag in ((key,0,0,0,''),('water/wc',.593,.666,0,''),
             ('panel/wc',-.109,-.58,pi/2,'partition#0.964')):
            p=rotpt((x+dx,y+dy,SILL+level*LEVEL),h['yaw'],h['origin'])
            w.place(name,p,h['yaw']+angle,1,'furniture',h['id'],tag)
        h['staffWC']=[level,x+.553,y-.434]
