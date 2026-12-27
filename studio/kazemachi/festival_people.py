"""The people of the matsuri are drawn from the address book.

Move people with explicit home associations. Keep the public library,
shop assistants, commuters and the nearby station open for normal use.
"""
from hama import *
from residents import outfit, standing
from natsukashi import fox, balloon, ASA, HONEY
from tanzaku import paper_flower


def invite(w,world,address,key,model,p,yaw,s=1.):
    chosen=[rec for rec in world['instances'] if rec[9]==address and rec[8]=='people'
            and rec[0].endswith('/standing') and not rec[10]]
    assert len(chosen)==1,(key,chosen)
    person=chosen[0]
    world['instances'].remove(person)
    world['stats']['instances']-=1
    world['stats']['triangles']-=world['meshes'][person[0]][3]
    w.put(key,model,'people',address,'matsuri',7,p,yaw,s)


def staff(w,world,i,address,p,yaw,base):
    c=outfit('market',74+i)
    c['apron']=base
    c['hat']='wrap' if i in (0,3,4,5) else ''
    m=standing(c,'standing')
    # A cotton apron, sash and small stitched wave.
    m.box((0.,-.164,.921),(.189,.021,.009),EGG)
    for j in range(3):
        x=(j-1)*.048
        for i0 in range(3):
            rad=.021-.006*i0
            m.line([(x+rad*cos(a),-.163,.997+rad*sin(a)) for a in steps(0,pi,.51)],.0013,HANA)
    invite(w,world,address,f'person/market{74+i}/standing',m,p,yaw,.994+.028*cos(i*1.38))


def summer_kimono(k):
    r=rng('かざぐるま',k)
    c=outfit('yukata',211+k)
    colour,obi,pattern=[
        ('304465','f3ad56','ffdfa7'),('437877','f0b867','cfedda'),('934e66','ffffac','ffc399'),
        ('eed5ba','c0434e','8f5263'),('466093','df753e','c2eaef'),('b7d6c3','ce5a57','4869a6'),
        ('583854','ebbb61','faa6a3')][k]
    c.update(shirt=colour,lower=colour,tie=obi)
    m=standing(c,'standing')
    # The bell sleeves fall from the elbow. Folds continue to the hem.
    for s in (-1,1):
        x=.218*s
        a=1.218
        t=.627+(s<0)*.051
        v=.074*s
        for i in range(12):
            b=v+1.18+i*tau/12
            def pt(f,h,x0,u,z):return x+x0*sin(f)+.016*s,-.05+u*cos(f)+.018,h+z
            def high(f):return pt(f,a,.069,.079,.074*cos(f))
            def mid(f):return pt(f,.848,.083,.147,.016*sin(f))
            def low(f):return pt(f,t,.056,.157,.047*sin(f))
            n=b+tau/12
            dye=ink(shade(colour,.91+.073*(i%2)),BRUSH)
            m.face([high(b),high(n),mid(n),mid(b)],dye)
            m.face([mid(b),mid(n),low(n),low(b)],dye)
            m.rod(low(b),low(n),.007,obi,5)
        for j in range(5):
            m.ell((s*(.312-.002*j),-.026+.053*sin(j*1.777),.827+.054*j),
                  (.004,.014,.015),pattern,1)
    # Morning glories or a confetti motif on the bias of the long cloth.
    for j in range(13):
        a=-.213+j*2.4191
        z=r.uniform(.31,.839)
        f=(z-.254)/.663
        x=lerp(.248,.173,f)
        y=lerp(.217,.13,f)
        def at0(t,d):return x*cos(t),y*sin(t),z+d
        for i in range(5):
            b=tau*i/5
            m.ell(at0(a+.079*cos(b),.017*sin(b)),(.009,.009,.011),pattern,0)
        m.ell(at0(a,0),(.007,.007,.006),HONEY,1)
    for j in range(2):
        z=.978+j*.023
        for i in range(18):
            a=tau*i/18
            b=a+tau/18
            m.rod((.181*cos(a),.132*sin(a),z),(.181*cos(b),.132*sin(b),z),.006,AI,4)
    # Behind the obi, a summer fan with individual bamboo ribs.
    if k%3!=1:
        x=.124
        m.rod((x*.38,.17,.969),(x,.182,1.187),.011,PALE_WOOD,6)
        m.rod((x,.175,1.202),(x,.18,1.202),.11,pattern,26)
        m.loop((x,.179,1.202),.111,.005,EGG,24,'y')
        for j in range(11):
            a=pi*(.142+.0691*j)
            m.rod((x,.184,1.118),(x+.115*cos(a),.186,1.18+.112*sin(a)),.0021,obi,4)
        m.ell((x,.184,1.209),(.043,.003,.043),SEAL,1)
    if k%2==0:
        paper_flower(m,(.097,-.061,1.592),(.735,-.68,.169),.061,pattern,r)
        m.ell((.108,-.075,1.601),(.017,.013,.018),GOLD,1)
        m.ell((.127,-.053,1.552),(.014,.014,.014),ASA,1)
    if k==1:
        with m.at((-.134,-.047,1.58),-1.215):fox(m,(0.,0.,0.),1,.084)
    if k in (2,6):
        m.rod((.231,-.142,.687),(.282,-.17,.433),.0024,EGG)
        balloon(m,m,(.282,-.17,.375),k)
    return m


def evening_out(w,world):
    for k,(address,x,y,angle,size) in enumerate([
        ('05N856-2',1.97,-8.713,1.455,1.008),('04S742-1',2.183,-9.61,1.94,1.019),
        ('02N461-2',-2.149,-13.774,-1.724,.968),('07S861-2',-2.37,-8.143,-1.119,.985),
        ('04N856-4',2.036,-16.921,1.321,.992),('03S565-1',-.097,-31.686,-.466,1.029),
        ('00N565-4',.739,-31.597,-.67,.994)]):
        invite(w,world,address,f'person/yukata{211+k}/standing',summer_kimono(k),at(x,y,.005),angle,size)
