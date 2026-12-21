"""R. Edited in skull coordinates. The lash bed and iris keys remain locked."""
for ob in meshes():
    n=ob.name
    if not inFace(ob) or eye(n): continue
    def rform(P,key):
        x,d,t=P.T
        u=x-mid(t); a=abs(u)
        if n.startswith(('Ear.','Helix.','Antihelix.')):
            sg=1 if n.endswith('.L') else -1
            # Bring the anterior fold out of the cheek. Keep the tragus attached.
            h=gauss(t,384,38);f=gauss(d,203,26)
            x+=sg*(1.15+1.45*f+h*(2.0 if 'helix' in n else 1.16))
            d-=3.1*gauss(t,365,36)+2.0*gauss(t,417,26)
            d+=.074*(d-223.)
            t+=.085*(t-390.)
            if n.startswith('Anti'):x+=sg*1.57;d-=3.44
            return
        if n.startswith('Neck'):
            # Taper beneath the mandibular angle. Blend to zero before the collar.
            x*=1.-.052*gauss(t,529,39)
            d-=2.15*gauss(t,536,24)*gauss(d,194,35)
            return
        if not n.startswith(('Head','Lip','Nostril')):return
        nose=gauss(u,12,22)*.22+.78*gauss(u,0,20)
        front=1.-ease((d-117)/70)
        # Less than one pixel of correction to the bridge. Shallow philtrum and labiomental groove.
        delta=-.84*gauss(t,397,22)+.18*gauss(t,423,5)-.92*gauss(t,448,5)
        delta+=-1.02*gauss(t,463,4.5)+.48*gauss(t,476,2.2)-.89*gauss(t,484,4.1)
        d+=front*(delta*nose-.67*gauss(t,513,20)*gauss(u,0,36))
        if n.startswith('Nostril'):
            d-=.24
            t+=.5; t-=.25*(t-t.mean())
            return
        if n.startswith('Lip'):
            z=P.reshape(61,18,3)
            avg=z.mean(axis=1,keepdims=True)
            z[:,:,2]-=.265*(z[:,:,2]-avg[:,:,2])
            t-=.82+.26*gauss(a,3,6)
            x-=.024*u
            d-=.77*gauss(a,16,18)+1.82*gauss(a,4,12)+.17
            return
        if n.startswith('Head'):
            # Shape changes stay below the eyes and blend out at the posterior skull.
            x+=np.tanh(u/16.)*(.72*gauss(t,506,17)-1.1*gauss(t,458,23))*ease((a-14)/39.)
            if key in ('YawPlus','YawMinus'):
                sg=1 if key=='YawPlus' else -1
                x+=sg*(-1.03*gauss(t,411,12)+1.97*gauss(t,441,13)-1.46*gauss(t,501,18))*ease((-sg*u-19)/49)
            x+=np.tanh(u/13.)*.98*gauss(t,543,6)
            t+=.82*gauss(a,16,13)*gauss(t,546,7)
            d+=.67*gauss(t,477,13)*gauss(a,24,8)
    solid(ob,rform)

