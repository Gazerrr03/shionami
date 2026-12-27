"""Transient effects at the point of exposure, in metre-space."""
from pathlib import Path
import json, subprocess
from math import cos, sin, pi, tau
import numpy as np
import bpy
from mathutils import Vector
from kit import rotpt
from summer_location import playback, cards
from film import keys
from kit import Mesh, PLANK, METAL
from blender_city import mesh_from_buffers, art
from framing import axes


def gloved_hand(m):
    """A right-hand power grip. The thumb closes in front of the shaft."""
    ivory='ede3cc'
    shadow='cfc5b6'
    stitch='b6ada4'
    cuff='214355'
    piping='cc943a'
    # Palm, thenar and the curved bridge to the cuff. The wrist exits the
    # right edge of the frame during contact. Dimensions are in metres.
    for p,r,axis in (
        ((.037,.008,.083),(.026,.042,.043),(.322,.033,1)),
        ((.033,-.009,.084),(.021,.025,.033),(.616,.342,1)),
        ((.018,.023,.081),(.017,.025,.041),(.061,.296,1)),
        ((.067,.011,.093),(.027,.029,.046),(1.,-.134,.271)),
    ):
        m.ell(p,r,ivory,3,axis=axis)

    def finger(positions,radii):
        for a,b,r1,r2 in zip(positions,positions[1:],radii,radii[1:]):
            m.rod(a,b,r1,ivory,13,r2)
        for a,r in zip(positions,radii):m.ell(a,(r,r,r),ivory,2)

    # From the index finger down to the little finger. Each proximal
    # phalanx folds across the back of the handle before curling inward.
    finger([(.032,.019,.108),(.007,.018,.121),(-.013,.014,.12),(-.029,.005,.108),(-.027,-.013,.095)],
           [.012,.0128,.0119,.011,.0103])
    finger([(.022,.029,.089),(-.007,.027,.095),(-.027,.014,.084),(-.026,-.004,.076),(-.016,-.016,.072)],
           [.0126,.0121,.0112,.0103,.0099])
    finger([(.02,.028,.067),(-.009,.022,.067),(-.022,.011,.062),(-.023,-.006,.055),(-.014,-.015,.053)],
           [.0115,.0113,.0103,.0097,.009])
    finger([(.019,.027,.049),(-.004,.021,.048),(-.019,.009,.043),(-.019,-.005,.039),(-.009,-.015,.038)],
           [.0092,.0093,.0088,.0086,.0081])
    finger([(.045,-.011,.076),(.028,-.026,.086),(.004,-.03,.098),(-.019,-.022,.1)],
           [.0182,.0152,.0135,.0118])
    m.line([(.055,-.026,.092),(.043,-.028,.098),(.027,-.035,.097),(.011,-.039,.103),
            (-.004,-.037,.109),(-.014,-.031,.111)],.00063,stitch,5)
    for j in range(3):
        d=j*.011
        m.line([(.067,.029-d,.116),(.044,.027-d,.119),(.025,.022-d,.118)],
               .00076,shadow,6)
    def pt(x):return (x,.011-.112*(x-.074),.096+.29*(x-.074))
    def band(a,b,r,s,c):m.rod(pt(a),pt(b),r,c,24,s)
    band(.068,.089,.031,.033,'fcf4de')
    band(.073,.075,.0319,.0321,shadow)
    band(.089,.126,.041,.04,cuff)
    band(.092,.095,.0417,.0416,piping)
    band(.099,.1,.0412,.0411,piping)
    band(.125,.442,.049,.073,'20394c')
    m.ell((.108,.003,.148),(.0059,.0059,.0019),piping,2,axis=(-.292,0.,1.))


class Practical:
    def __init__(self,city,take,frames):
        self.city=city
        self.take=take
        self.frames=frames
        self.effects=take.get('effects',[])
        self.live=[]
        self.pipe=None

    def __enter__(self):
        for effect in self.effects:
            callback=getattr(self,effect)()
            if callback:self.live.append(callback)
        if self.take['slug'] in ('mizu','tsukiyo'):
            self.aquarium()
            self.flex()
        if self.take['slug']=='sasakazari':
            self.flex()
        return self

    def __exit__(self,exc,value,tb):
        if self.pipe:
            self.pipe.stdout.close()
            if self.pipe.wait() and not exc:raise RuntimeError('Incomplete fireworks')
        return False

    def update(self,i):
        for fn in self.live:fn(i)

    def anchor(self,key):
        _,x,y,z,yaw,s,t,h,*_=next(r for r in self.city.world['instances'] if r[9]==key and r[8]=='shell')
        return (lambda p:rotpt(p,yaw,(x,y,z),(s,t,h))),yaw

    def prop(self,name,mesh,pos,yaw=0.):
        data=mesh_from_buffers(name,*mesh.arrays(),self.city.mats)
        obj=bpy.data.objects.new(name,data)
        obj.location=pos
        obj.rotation_euler[2]=yaw
        self.city.layer('手紙').objects.link(obj)
        return obj

    def exposure(self,name,pos,energy,color,radius=.14):
        bulb=bpy.data.lights.new(name,'POINT')
        bulb.energy=energy
        bulb.color=color
        bulb.shadow_soft_size=radius
        obj=bpy.data.objects.new(name,bulb)
        obj.location=pos
        self.city.layer('補助光').objects.link(obj)
        return obj

    def flex(self):
        # The game bends these in its instanced vertex shader. Copy only the
        # actual swimmers/streamers in this shot. Other kit users stay linked.
        wet=self.take['slug'] in ('mizu','tsukiyo')
        refs=('waterlife/fish','waterlife/jelly') if wet else ('tanabata/streamer',)
        active={mesh:key for key,mesh in self.city.loaded.items() if key.startswith(refs)}
        if not active:return
        original={}
        players=[]
        for obj in self.city.scene.objects:
            if obj.data not in active:continue
            key=active[obj.data]
            if key not in original:
                array=np.empty((len(obj.data.vertices),3),dtype='f')
                obj.data.vertices.foreach_get('co',array.ravel())
                original[key]=array
            p=original[key]
            obj.data=obj.data.copy()
            obj.cycles.use_deform_motion=False
            players.append((key,obj,p))
        def sm(low,high,q):
            u=np.clip((q-low)/(high-low),0,1)
            return u*u*(3-2*u)
        def update(i):
            t=self.take['tracks'][i][4]
            for key,obj,p in players:
                x,y,z=p.T
                a,b,_=obj.location
                pos=p.copy()
                u,v,h=pos.T
                if key.startswith('waterlife/jelly'):
                    beat=2.74*t+a*.82-b*.492
                    l=np.maximum(0.,-z)
                    pulse=np.sin(beat-5.1*l)
                    u*=(1.+.15*pulse)
                    v*=(1.+.15*pulse)
                    h*=1.-.25*pulse
                    h+=.015*sin(beat-.83)
                    u+=l*.119*np.sin(beat-8.3*l)
                    v+=l*.168*np.cos(beat-4.7*l)
                elif key.startswith('waterlife/fish'):
                    beat=np.sin(12.41*t+a*.82-b*.492+x*13.05)
                    v+=(.0032+.053*sm(0,.231,-x))*beat
                    u+=.008*beat**2*sm(.12,.22,-x)
                else:
                    l=np.maximum(0.,-z)
                    wind=1.733*t+a*.131-b*.048
                    shiver=5.88*t+8.61*x+6.14*y-l*5.733
                    u+=l*(l*(.077*np.sin(wind-.57*l)+.069*cos(wind*1.723))+.034*np.sin(shiver))
                    v+=l*(l*(.058*sin(wind*.74+.88)+.067*np.cos(wind*.567-.88*l))+.024*np.cos(shiver*.78))
                    h+=.313*((u-x)**2+(v-y)**2)
                obj.data.vertices.foreach_set('co',pos.ravel())
                obj.data.update()
        self.live.append(update)

    def aquarium(self):
        # A strip of day tubes under the hood, illuminating the actual shoal.
        # A finer moving caustic crosses the silt and grass, not the frame.
        sea=self.take['slug']=='mizu'
        x=75.19 if sea else 93.52
        y=-563.22 if sea else -562.39
        for d in (-2.85,-1.36,0.,1.36,2.85) if sea else (-1.,.26,1.25):
            self.exposure('潮だまり',(x+d,y,9.28 if sea else 9.253),
                          56 if sea else 15,(.781,.932,1.) if sea else (.411,.745,1.),.607)
        if sea:self.exposure('底砂',(74.526,-563.497,7.297),18,(1.,.742,.462),.687)

    def stationery(self,position,yaw,stock,stamp=False):
        # 154 x 103 mm. The upper sheet is the exact Canvas artwork in the game.
        w=.154
        h=w*1366/2048
        p=Mesh()
        p.box((0,0,-.000585),(w,h,.00115),'dbc8ac')
        self.prop('楮紙',p,position,yaw)
        p=Mesh()
        p.face([(-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0)],
               'ffffff',[(0,0),(1,0),(1,1),(0,1)])
        card=self.prop('風景印',p,position,yaw)
        ink=bpy.data.materials.new('木版画')
        ink.use_nodes=True
        ink.cycles.emission_sampling='NONE'
        g=art.Graph(ink)
        folder=cards()
        coord=g.node('TexCoord').outputs['UV']
        paint=g.tex(folder/(stock+'.png'),coord)
        if stamp:
            factor=g.val('消印')
            paint=g.mix(factor,paint,g.tex(folder/'letter.png',coord))
            first=self.take['first']
            at=first+42
            keys(ink.node_tree,factor.path_from_id('default_value'),[first,at-1,at],[0,0,1],constant=True)
        g.finish(g.combine(g.diffuse(paint),g.emit(paint,.256 if stamp else .417)))
        card.data.materials[0]=ink
        return rotpt((w*(1841/2048-.5),h*(.5-1185/1366),0),yaw,position)

    def card(self):
        at,turn=self.anchor('00N565-2')
        self.stationery(at((-2.067,-2.881,6.62121)),turn+pi-.156,'ticket')
        self.exposure('窓の光',at((-2.12,-3.549,7.266)),7.28,(1.,.811,.593),.296)

    def stamp(self):
        at,turn=self.anchor('west-472')
        yaw=turn+pi/2+.113
        strike=self.stationery(at((-3.568,-1.636,.86242)),yaw,'message',True)
        # Crown and fluted handle in hinoki, rolled brass band and a red pad.
        p=Mesh()
        wood=('8b432c',PLANK)
        brass=('edb555',METAL)
        p.post(0,0,0,.0018,.015626,'8d2327',36)
        p.post(0,0,.0018,.0091,.01762,wood,36)
        p.post(0,0,.0038,.0024,.0178,brass,36)
        p.post(0,0,.0109,.0138,.01762,wood,36,.0096)
        p.post(0,0,.0247,.056,.00963,wood,28,.0117)
        p.post(0,0,.0805,.014,.01175,wood,28,.0184)
        p.ell((0,0,.099),(.019,.019,.018),wood,3)
        for h,r in ((.0114,.01754),(.025,.00967),(.0291,.00981),(.0762,.01159),(.0792,.01169)):
            p.loop((0,0,h),r,.00074,brass,32)
        p.box((0,-.0158,.097),(.004,.006,.012),'ffefd3')
        gloved_hand(p)
        handle=self.prop('西岬分室',p,strike,yaw)
        rows=[(0,.102,.031,.228,.158),(16,.078,.026,.187,.133),(29,.026,.011,.091,.062),
              (38,.0031,.0013,.025,.02),(41,0,0,.0001,0),(45,0,0,0.,0),
              (51,.0005,.0003,.0031,.021),(59,.007,.0021,.042,.054),(66,.024,.006,.084,.089),
              (74,.067,.013,.137,.163),(94,.17,.019,.22,.179)]
        start=self.take['first']
        times=np.asarray([start+q[0] for q in rows])
        xyz=[rotpt((x,y,z),yaw,strike) for _,x,y,z,_ in rows]
        keys(handle,'location',times,xyz)
        keys(handle,'rotation_euler',times,[(0,a,yaw) for _,x,y,z,a in rows])
        self.exposure('机の灯',at((-3.836,-1.764,1.326)),2.83,(1.,.816,.522),.156)
        self.exposure('夜の窓',at((-3.671,-1.238,1.21)),1.819,(.483,.689,1.),.291)

    def tea(self):
        at,turn=self.anchor('00N565-2')
        # Two columns of warm air. Each layer advects at its own velocity;
        # the steam has no solid edge, and falls off as the column opens.
        bases=np.asarray([at((-2.072+j*.273,-3.136,6.761)) for j in range(2)])
        cloud=Luminous(self.city,'湯気',sigma=3.19,halo=.0)
        self.city.scene.cycles.transparent_max_bounces=24
        def update(i):
            eye,aim,lens,d,t,_=self.take['tracks'][i]
            p=np.arange(28)
            k=p%2
            u=(p*.61803398875+t*.499)%1.
            a=p*4.311+2.73*t
            x=np.sin(a+u*4.8)*(.006+.011*u)+u*.016
            y=np.cos(a*.773+2.72*u)*.008+.024*np.sin(u*5.88+t)*u
            xyz=bases[k]+np.stack((x,y,.225*u),axis=1)
            radius=.014+.039*u
            power=.066*np.sin(pi*u)**1.19*(1.31-u)
            rgb=np.asarray([.786,.887,.972])*power[:,None]
            cloud.particles(eye,aim,xyz,radius,rgb)
        return update

    def steam(self):
        vapour=Luminous(self.city,'湯の花',sigma=3.6,halo=.0)
        self.city.scene.cycles.transparent_max_bounces=22
        points=[]
        for x,y,z,length in self.city.world['shiomi']['springs']:
            points.extend((x,y+f*length,z) for f in np.linspace(-.478,.478,round(length*11)))
        base=np.asarray(points)
        j=np.arange(len(points))
        phase=j*2.399963
        def update(i):
            eye,aim,_,_,t,_=self.take['tracks'][i]
            u=(j*.707107+.227*t)%1.
            x=.247*np.cos(phase+u*2.84)+u*.089
            y=.209*np.sin(phase-.313*t+u*4.512)
            z=.493*u
            xyz=base+np.stack((x,y,z),axis=1)
            radius=.18+.316*u
            rgb=(.112*np.sin(pi*u)**1.243*(1.13-u))[:,None]*[1.,.928,.866]
            vapour.particles(eye,aim,xyz,radius,rgb)
        return update

    def wake(self):
        # A continuous Kelvin fan, driven by the past ten seconds of the ship
        # spline. Evaluate choppy crests in world space so the froth stays
        # behind when the captain changes heading.
        from motion import sample
        route=self.city.world['routes']['ferry']
        sheet=Luminous(self.city,'引き波',sigma=0.,halo=0.)
        spray=Luminous(self.city,'風待丸の飛沫',sigma=3.,halo=.068)
        self.city.scene.cycles.transparent_max_bounces=10
        height,width=243,174
        age=np.linspace(0,10.63,height)
        u=np.linspace(-1.,1.,width)[None,:]
        n=np.arange(226)
        starboard=(n%2)*2.-1.
        def update(i):
            eye,aim,_,_,t,_=self.take['tracks'][i]
            coords=np.array([sample(route,t-s) for s in age])
            c=np.cos(coords[:,3:4])
            s=np.sin(coords[:,3:4])
            r=coords[:1,4:5]-coords[:,4:5]
            speed=coords[:,5:6]
            v=u*(8.717+.241*r)
            x=coords[:,0:1]-15.12*c-v*s
            y=coords[:,1:2]-15.12*s+v*c
            def smooth(a,b,v):
                f=np.clip((v-a)/(b-a),0,1)
                return f*f*(3-2*f)
            shear=.78*np.sin(.514*x+.288*y+.21*t)+.53*np.sin(1.522*x-.723*y-.6*t)
            roll=.2*np.sin(3.83*y+.867*x)+.18*np.sin(4.124*x+.525*y+.735*t)
            u0=np.abs(v)
            phase=r*.44+.734*t+.668*shear
            edge=u0-3.183-r*.216-.57*np.sin(phase)-.467*shear
            folds=.52+.224*np.sin(1.754*u0-2.32*r+.639*t+.592*shear)+roll
            foam=smooth(.132,.843,folds)
            crest=np.exp(-1.783*edge**2)+.486*np.exp(-1.491*(edge-2.204)**2)
            churn=np.maximum(0,1.-(u0/(3.831+.093*r))**2)
            gain=smooth(.12,3.97,r)*smooth(1.,5.9,speed)*(1.-smooth(.243,1.,age[:,None]/10.63))
            power=(crest*(.119+foam)+churn*(.132+foam*.674))*gain
            pos=np.stack([x,y,.026+power*.057],axis=2)
            rgb=power[:,:,None]*(np.array([.693,1.086,1.334])+foam[:,:,None]*[.519,.223,.057])
            sheet.surface(pos,rgb)
            # Tip spray is ballistic and inherits only part of the bow speed.
            f=(t*(1.136+.373*np.cos(7.77*n))+n*.618034)%1.
            roll=np.cos(n*.91)*.23
            a=np.column_stack((13.07-4.727*f+roll,
                               starboard*(3.521+1.413*f+.317*np.sin(2.4*n)),
                               .085+4.913*f*(1-f)*(.381+.171*np.cos(n*7.136))))
            a[:,:2]=a[:,:2]@np.array([[c[0,0],s[0,0]],[-s[0,0],c[0,0]]])+coords[0,:2]
            spray.particles(eye,aim,a,.081+.093*f,(np.sin(pi*f)**1.112)[:,None]*[.683,.837,.886])
        return update

    def pond(self):
        # A polarising filter lets the camera follow the fish through the sky.
        water=self.city.loaded['suikin/pool-surface']
        for i,material in enumerate(water.materials):
            if material==self.city.mats[art.CRYSTAL]:
                water.materials[i]=self.city.display_pane()
        self.exposure('木漏れ日',(-587.278,32.181,31.861),32.,(1.,.905,.767),.437)

    def fireflies(self):
        self.exposure('石灯籠',(42.582,206.165,11.558),122.,(1.,.486,.218),.887)
        self.exposure('青い月',(41.347,208.053,13.446),75.,(.447,.596,1.),1.115)
        pond=self.city.world['seseragi']
        h=pond['reach'][2]
        hub=np.asarray(pond['wheel'])
        # Same arms, release profile, and river level as city-springs.mjs.
        lights=Luminous(self.city,'蛍',sigma=35.,halo=.269)
        spray=Luminous(self.city,'しぶき',sigma=4.,halo=.0)
        seed=17363
        def rand():
            nonlocal seed
            seed=(seed*1664525+1013904223)&0xffffffff
            return seed/4294967296.
        pts=[]
        for x,y,count,span in [(44.97,205.53,42,2.874),(42.906,209.31,19,2.414),
                     (46.14,200.364,19,2.011),(50.304,207.885,17,2.348),
                     (39.839,204.355,14,1.508),(52.748,206.965,13,1.825),(48.49,212.468,23,2.114)]:
            for k in range(count):
                a=k*2.39996
                r=span*rand()**.5
                pts.append([x+r*cos(a),y-r*sin(a),h+.42+rand()**1.372*2.086+max(0,(y-207.9)*.424),
                            rand(),rand(),rand(),rand()])
        x,y,z,f,g,j,k=np.array(pts).T
        q,r,s,w=np.array([[rand() for _ in range(4)] for i in range(650)]).T
        c=np.stack((.647+.353*k,1.-.172*k,.17+.074*k),axis=1)
        self.city.scene.cycles.transparent_max_bounces=12
        def update(i):
            eye,aim,_,_,t,_=self.take['tracks'][i]
            a=g*tau
            u=a+t*(.384+.337*f)
            centers=np.stack([x+.425*np.sin(2.14*u)+.44*np.cos(.727*u),y-.613*np.cos(1.223*u),
                              z+.292*np.sin(u+j*6.)+.141*np.cos(3*u)],axis=1)
            lamp=.5+.5*np.cos((2.297+.491*j)*t+a+1.566*np.sin(k*7.1+t*.27))
            pulse=lamp**2.786
            distance=np.linalg.norm(centers-eye,axis=1)
            soften=np.clip((distance-.337)/1.203,0,1)
            rgb=(3.733*(.013+pulse)*soften)[:,None]*c
            lights.particles(eye,aim,centers,(.028+.039*j+.022*pulse),rgb)
            age=(t+w*.998)%.463
            level=.27+.73*(.5+.5*np.cos(tau*(t-age)*6.))
            radius=1.568+.121*r
            angle=r*.694-.098
            splash=w>.715
            dx=.719*(q-.5)+age*.314*np.cos(r*tau)
            dy=radius*np.sin(angle)-age*(.925+s*.734)
            dz=-radius*np.cos(angle)-age*(.46+1.12*np.sin(angle))-4.905*age**2
            dz=np.where(splash,h+.013+age*(2.64*s-4.905*age)-hub[2],dz)
            dy+=splash*(.046+.662*w-.637*np.sin(r*tau)*age)
            dx+=splash*age*1.17*np.cos(r*tau)
            pos=hub+np.stack([dx,dy,dz],axis=1)
            keep=pos[:,2]>h
            rgb=(.22*level*(.537+.423*s))[:,None]*[.393,.548,1.]
            spray.particles(eye,aim,pos[keep],.01+.021*s[keep],rgb[keep])
        return update

    def sky(self):
        self.pipe=subprocess.Popen(['node',str(playback()/'kazemachi/summer_bake.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
        clocks=[self.take['tracks'][i][4] for i in self.frames]
        self.pipe.stdin.write(json.dumps({'fireworks':clocks}).encode())
        self.pipe.stdin.close()
        stars=Luminous(self.city,'星',sigma=9.63,halo=.166)
        tails=Luminous(self.city,'光跡',sigma=4.34,halo=.118)
        self.city.scene.cycles.transparent_max_bounces=22
        def read(n,code='<f4'):
            data=self.pipe.stdout.read(4*n)
            if len(data)!=4*n:raise EOFError('Early end of star data')
            return np.frombuffer(data,dtype=code)
        def update(i):
            count,rays=read(2,'<i4')
            dots=read(count*8).reshape(-1,8)
            lines=read(rays*10).reshape(-1,10)
            eye,aim,_,_,t,_=self.take['tracks'][i]
            stars.particles(eye,aim,dots[:,:3],.194+.412*dots[:,7],dots[:,3:6]*dots[:,6:7]*7.41)
            tails.streaks(eye,aim,lines[:,:3],lines[:,3:6],.236,lines[:,6:9]*lines[:,9:10]*6.94)
        return update


class Luminous:
    """Finite luminous particles placed in the physical scene.

    Separate radiance and diameter are retained to keep faint tails in focus.
    The water, props, and silhouettes occlude or reflect the glowing paths.
    """
    def __init__(self,city,name,sigma,halo):
        data=bpy.data.meshes.new(name)
        obj=bpy.data.objects.new(name,data)
        obj.visible_shadow=False
        obj.cycles.use_motion_blur=False
        city.layer('空気').objects.link(obj)
        material=bpy.data.materials.new(name)
        material.use_nodes=True
        material.cycles.emission_sampling='NONE'
        g=art.Graph(material)
        tint=g.node('Attribute')
        tint.attribute_name='Flux'
        coord=g.node('TexCoord').outputs['UV']
        r2=g.vec('DOT_PRODUCT',coord,coord).node.outputs['Value']
        def gaussian(k):return g.math('EXPONENT',g.math('MULTIPLY',r2,-k))
        f=gaussian(sigma)
        if halo:f=g.math('MULTIPLY_ADD',gaussian(4.781),halo,f)
        # A transparent closure carries the incoming light untouched.
        g.finish(g.combine(g.emit(tint.outputs['Color'],f),g.node('BsdfTransparent').outputs[0]))
        data.materials.append(material)
        self.mesh=data

    def replace(self,position,colors,ribbon=False):
        geom=self.mesh
        geom.clear_geometry()
        n=len(colors)
        if not n:return
        # Two triangles per element. Cycles evaluates the soft radial filter
        # in world space as part of the scene rather than after the render.
        ix=np.arange(n,dtype='i')[:,None]*4+np.array([0,1,2,0,2,3],dtype='i')
        geom.vertices.add(4*n)
        geom.vertices.foreach_set('co',np.asarray(position,dtype='f').ravel())
        geom.loops.add(ix.size)
        geom.loops.foreach_set('vertex_index',ix.ravel())
        geom.polygons.add(n*2)
        geom.polygons.foreach_set('loop_start',np.arange(2*n,dtype='i')*3)
        rgb=np.empty((n,4,4),dtype='f')
        rgb[:,:,:3]=colors[:,None,:]
        rgb[:,:,3]=1
        attr=geom.color_attributes.get('Flux') or geom.color_attributes.new('Flux','FLOAT_COLOR','POINT')
        attr.data.foreach_set('color',rgb.ravel())
        layer=geom.uv_layers.active or geom.uv_layers.new(name='Falloff',do_init=False)
        v=0 if ribbon else 1
        coords=np.tile([-1,-v,1,-v,1,v,-1,-v,1,v,-1,v],n).astype('f')
        layer.uv.foreach_set('vector',coords)
        geom.update(calc_edges=True)

    def surface(self,positions,color):
        mesh=self.mesh
        h,w=positions.shape[:2]
        if not len(mesh.vertices):
            a=np.arange(h*w,dtype='i').reshape(h,w)[:-1,:-1].ravel()
            ix=a[:,None]+np.array([0,w,1,1,w,w+1],dtype='i')
            mesh.vertices.add(h*w)
            mesh.loops.add(ix.size)
            mesh.loops.foreach_set('vertex_index',ix.ravel())
            mesh.polygons.add(ix.size//3)
            mesh.polygons.foreach_set('loop_start',np.arange(ix.size//3,dtype='i')*3)
            mesh.color_attributes.new('Flux','FLOAT_COLOR','POINT')
            mesh.update(calc_edges=True)
        rgb=np.empty((h,w,4),dtype='f')
        rgb[:,:,:3]=color
        rgb[:,:,3]=1
        mesh.vertices.foreach_set('co',positions.ravel().astype('f'))
        mesh.color_attributes['Flux'].data.foreach_set('color',rgb.ravel())
        mesh.update()

    def particles(self,eye,aim,positions,radius,rgb):
        right,up,_=axes(eye,aim)
        e=np.stack([-right-up,right-up,right+up,up-right])
        corners=positions[:,None,:]+np.asarray(radius)[:,None,None]*e
        self.replace(corners,rgb)

    def streaks(self,eye,aim,a,b,radius,rgb):
        side=np.cross(b-a,np.asarray(eye)-a)
        side*=radius/np.maximum(.0001,np.linalg.norm(side,axis=1,keepdims=True))
        corners=np.stack([a-side,a+side,b+side,b-side],axis=1)
        self.replace(corners,rgb,True)
