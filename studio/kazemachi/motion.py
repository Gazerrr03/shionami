"""Shared movement curves. The runtime and the movie read identical distance keys.

Keys are [seconds, x, y, z, heading, signed metres]. Position is in town space.
A track may have several actors with different departure times. Motion along the
road uses length, not UV progress. No key is tied to the frame rate of playback.
"""
from bisect import bisect_right
from math import pi, cos, sin, dist, hypot, sqrt, atan2, acos
from kit import rotpt, vadd, vsub, unit, clamp, lerp, rnd, steps, along, pairs, seed


def unwrap(a,b):
    return (b-a+pi)%(2*pi)+a-pi


def norm_route(values):
    prev=None
    result=[]
    for row in values:
        t,x,y,z,a,l=row
        if prev is not None:a=unwrap(prev,a)
        prev=a
        result.append([round(t,5),round(x,5),round(y,5),round(z,5),round(a,6),round(l,5)])
    return result


def road_route(w,name,center,knots,speed=6.5,accel=1.28,turn=False,legacy_heading=False):
    # Each knot is (road parameter, dwell duration). A velocity-limited, symmetric
    # triangular/trapezoidal profile brings vehicles to a standstill at each stop.
    rows=[]
    travel=0
    now=0
    for j,((a,pause),(b,after)) in enumerate(pairs(knots)):
        forward=b>a
        pts=[center(u) for u in steps(a,b,.731)]
        sums=[0]
        for p,q in pairs(pts):sums.append(sums[-1]+dist(p,q))
        L=sums[-1]
        v=min(speed,sqrt(max(0,accel*L)))
        ramp=v/accel
        d=.5*v*ramp
        T=2*ramp+(L-2*d)/v
        for i,p in enumerate(pts):
            u=lerp(a,b,i/(len(pts)-1))
            p0,p1=center(u-.517),center(u+.517)
            rot=atan2(p1[1]-p0[1],p1[0]-p0[0])+(0 if forward or legacy_heading else pi)
            s=sums[i]
            t=sqrt(2*s/accel) if s<d else T-sqrt(2*max(0,L-s)/accel) if s>L-d else ramp+(s-d)/v
            if rows and i==0:continue
            rows.append([now+t,*p,rot,travel+(s if forward else -s)])
        travel=rows[-1][-1]
        now+=T+after
        if after>0:
            rows.append([now,*rows[-1][1:]])
    w.routes[name]=norm_route(rows)
    return w.routes[name]


def timeline(w,name,route,offset=0,kind='road',score=1):
    path=w.routes[route]
    p=sample(path,offset)
    a=dict(id=name,path=route,offset=round(offset,4),kind=kind,score=round(score,5),
           base=rnd(p[:4],6))
    w.actors.append(a)
    return a


def mount(w,a,key,point=(0,0,0),yaw=0,s=1,joint='',layer='motion',zone=''):
    x,y,z,turn=a['base']
    p=rotpt(point,turn,(x,y,z))
    w.place(key,p,turn+yaw,s,layer,zone,a['id']+('#'+joint if joint else ''))


def sample(path,seconds):
    t=seconds%path[-1][0]
    k=bisect_right(path,t,key=lambda v:v[0])-1
    k=max(0,min(len(path)-2,k))
    a,b=path[k:k+2]
    u=(t-a[0])/max(.000001,b[0]-a[0])
    return tuple(lerp(p,q,u) for p,q in zip(a[1:],b[1:]))


def nearest_time(path,p,after=0):
    return min((pt for pt in path if pt[0]>after),key=lambda a:dist(a[1:4],p))[0]


class Action:
    """Transform the linked meshes of one rider, walker, tram or bird.

    A moving part is recorded in its bind pose at t=0, so opening the packed
    master without playing the timeline also shows a fully assembled town.
    """
    def __init__(self,world):
        self.paths=world['routes']
        self.actors={a['id']:a for a in world['actors']}

    def bind(self,rec):
        key,x,y,z,a,sx,sy,sz,layer,zone,tag=rec
        if not tag or tag=='slide':return None
        who,_,joint=tag.partition('#')
        if who not in self.actors:
            if who.startswith('clock-'):
                turn=2*pi/(43200.,3600.,60.)[int(who[-1])]
                return lambda t:((x,y,z),(0.,(36556.+t)*turn,a))
            if who.startswith('sakura-'):
                idx=int(who[7:])
                phase=(idx*.618034)%1
                period=6.46+2.18*sin(idx*6.155)
                def scatter(t):
                    lap=(t/period+phase)%1
                    h=5.17*(1.-lap)
                    u=t*1.47+idx*9.355
                    curl=sin(u*1.262)
                    return ((x+lap*1.926+.319*sin(u),y+.313*cos(u)+.878*lap,z+h-.16+.097*curl),
                            (1.24*curl,1.44*cos(u),a+u*1.211))
                return scatter
            if who=='bibliophile':
                def acknowledge(t):
                    glance=clamp((sin((t-9.473)*.869)+.177)*1.637)
                    v=glance**2*(3.-2.*glance)
                    return ((x,y,z),(.536-.193*v+.019*cos(3.4*t),-.117*v,a+.051*sin(t*1.69)+.957*v))
                return acknowledge
            if who.startswith('neko-'):
                phase=int(who[5:])*1.357
                sway=.171 if who[5:] in ("3","6","7") else .694
                def watch(t):
                    u=t*1.36+phase
                    if joint=='tail':
                        return ((x,y,z),(.073+.072*sin(u*1.19),.152*sin(u+.41),a+sway*sin(u)))
                    if who=='neko-3':
                        glance=clamp((sin((t-8.957)*.869)+.18)*1.626)
                        v=glance**2*(3.-2.*glance)
                        return ((x,y,z),(-.128-.453*v+.058*sin(u),.087*sin(u*.873),a-.977*v+.101*cos(u*.73)))
                    nod=.5+.5*cos(.726*u)
                    return ((x,y,z),(-.108+.048*sin(u),.117*nod*sin(u*.873),a+.314*sin(u*.41)))
                return watch
            if who.startswith('chime-'):
                phase=(seed(who)%575)*.071
                def swing(t):
                    u=t*4.81+phase
                    wind=.46+.26*sin(.72*t)+.18*cos(1.639*t+phase*.113)
                    return ((x,y,z),(-.17*wind+.109*wind*sin(u*.756),.252*wind*cos(u),a+.452*sin(u*.433)))
                return swing
            if who.startswith('koi-'):
                phase=(seed(who)%541)*.095
                def flag(t):
                    u=t*1.786+phase
                    return ((x,y,z),(.141*sin(u*.738),.107*sin(u+.321),a+.114*sin(u*.927)))
                return flag
            if who.startswith('bob-'):
                phase=(seed(who)%257)*.159
                def bob(t):
                    u=t*.84+phase
                    return ((x,y,z+.083*sin(u)+.019*sin(2.461*u+.13)),(.016*sin(u+.67),.014*sin(1.17*u),a+.009*sin(u*.52)))
                return bob
            return None
        obj=self.actors[who]
        path=self.paths[obj['path']]
        ox,oy,oz,oa=obj['base']
        ix,iy,iz=rotpt((x-ox,y-oy,z-oz),-oa)
        kind=obj['kind']
        score=obj['score']
        offset=obj['offset']
        if kind=='walk':
            # Whole number of step cycles closes the loop without a phase jump.
            length=path[-1][5]/max(1,round(path[-1][5]/(1.232*score)))
        def pose(t):
            px,py,pz,turn,travel,*other=sample(path,t+offset)
            dx,dy,dz,rx,ry=ix,iy,iz,0.,0.
            heading=turn+a-oa
            if kind=='walk':
                # Hold a planted shoe in the world for half a stride. The swing
                # returns it over the ground on an arc. Solve both bones in the
                # sagittal plane instead of sliding the planted foot backwards.
                stride=travel/length
                left=joint.endswith('l')
                u=(stride+(.5 if left else 0))%1
                phase=u*2*pi
                grade=other[0] if other else 0
                bounce=.0295-.019*cos(phase*2)-abs(grade)*.173
                dx+=.019*score*sin(stride*2*pi)
                dz+=bounce*score
                if joint.startswith(('thigh','shin','shoe')):
                    y=length/score*((u-.25) if u<.5 else .25*cos((u-.5)*2*pi))
                    h=.096-y*grade+(.084*sin(phase)**2 if u>=.5 else 0)
                    v=.852+bounce-h
                    L=hypot(y,v)
                    A=.426
                    B=.402
                    bend=atan2(y,v)
                    thigh=bend-acos(clamp((L*L+A*A-B*B)/(2*L*A),-1,1))
                    shin=bend+acos(clamp((L*L+B*B-A*A)/(2*L*B),-1,1))
                    if joint.startswith('thigh'):rx=thigh
                    if joint.startswith('shin'):
                        dy+=A*score*sin(thigh)
                        dz+=A*score*(1-cos(thigh))
                        rx=shin
                    if joint.startswith('shoe'):
                        dy+=y*score
                        dz=h*score
                        rx=-grade+(.176*sin(phase*2) if u>.5 else 0)
                if joint=='pleats':
                    rx=-.049+.043*sin(phase*2+.26)
                    ry=.036*sin(phase)
                    heading+=.063*cos(phase)
                if joint.startswith('arm'):rx=.316*cos(phase-.139)+.016
                if joint=='head':
                    heading+=.113*sin(t*.861+offset)
                    rx=.019*sin(phase*2+.3)+.036*sin(.691*t+offset*.397)
                    ry=.019*cos(phase+.5)
            elif kind=='gull':
                dz+=.236*sin(t*1.286+offset*.635)
                if joint:
                    s=-1 if joint=='wingl' else 1
                    rx=s*(.102+.557*sin(t*7.916+offset)*(.55+.45*sin(t*1.852+offset*.441)))
                else:rx=.093*sin(t*.977+offset)
            elif kind in ('road','rail'):
                if kind=='rail':
                    k=other[0]
                    dy+=.5*k*(ix*ix if joint=='wheel' else 4.125**2)
                    if joint=='wheel':heading+=k*ix
                if joint=='wheel':ry=travel/score
                if joint=='step':dz+=.014*sin(travel*1.548)
            elif kind=='incline':
                pitch=other[0]
                dx=ix*cos(pitch)-iz*sin(pitch)
                dz=ix*sin(pitch)+iz*cos(pitch)
                ry=-pitch*cos(a-oa)
                rx=-pitch*sin(a-oa)
                if joint=='wheel':ry+=travel/score
            elif kind=='ship':
                dz+=.077*sin(t*1.543)
                rx=.009*sin(.736*t)
                ry=.008*sin(.973*t)
            return ((px+cos(turn)*dx-sin(turn)*dy,py+sin(turn)*dx+cos(turn)*dy,pz+dz),(rx,ry,heading))
        return pose
