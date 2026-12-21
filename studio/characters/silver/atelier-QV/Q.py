"""Q. Shape the lid silhouette in the existing angular keys. Pigments stay in eye space."""
for ob in meshes():
    n=ob.name
    if not inFace(ob) or not eye(n):continue
    sg=1 if n.endswith('.L') else -1
    upper=n.startswith(('Upper','Lash | corner','Lash | taper','Lash | raven'))
    lower=n.startswith(('Lower','Lash | silk'))
    def qform(P,key):
        x,d,t=P.T
        yaw=key in ('YawPlus','YawMinus')
        far=(sg<0)==(key=='YawPlus')
        if key=='Profile':
            if not n.startswith('Brow'):d+=1.42
            u=d.copy(); y=35+(t-25)*509/524
            if n.startswith('Brow'):
                z=P.reshape(-1,18,3)
                h=z[:,:,2]
                h-=.31*(h-h.mean(axis=1)[:,None])
                d+=3.5*gauss(u,96,18); t+=.7; x+=sg*1.9;return
            # Relax the tight inside corner. Carry the sclera and eyelid together.
            # Fold the upper rim down gently at the inner canthus.
            a=gauss(u,106,11)
            t+=(-3.4*a+2.25*gauss(u,119,10)-1.38*gauss(u,146,14))*(1-ease((y-329)/13))
            t+=(-1.65*gauss(u,148,14)+2.4*gauss(u,121,9))*ease((y-332)/12)
            if iris(n):
                d+=-1.75-.205*(y-336)
                t-=1.15*ease((y-338)/9);x+=sg*.27
            if n.startswith('Palpebral'):
                d+=2.5;t+=1.5;x+=sg*1.1
            if n.startswith('Lower'):
                t+=3.2*gauss(u,113,10);d+=1.95*gauss(u,114,6)
            if n.startswith('Upper'):
                z=P.reshape(61,18,3)
                z[:,:,2]+=(z[:,:,2]-z[:,:,2].mean(axis=1)[:,None])*(-.57*gauss(z[:,:,1],108,8))
                for i in range(32):z[1:-1]+=.21*(z[2:]+z[:-2]-2*z[1:-1])
            return
        a=sg*(x-1)
        if n.startswith('Brow'):
            t+=.95*gauss(a,46,20)-1.2*gauss(a,113,32)
            if yaw:t+=.21 if far else .95
            return
        if n.startswith('Palpebral'):
            t+=1.12 if not yaw else .7
        if upper:
            t+=(-.83 if far else .31) if yaw else 2.22*gauss(a,96,26)-1.75*gauss(a,52,14)
            if n.startswith('Upper'):
                z=P.reshape(61,18,3)
                z[:,:,2]+=(z[:,:,2]-z[:,:,2].mean(axis=1)[:,None])*(-.12+.125*gauss(abs(z[:,:,0]),72,19))
                x+=sg*2.25*ease((a-107)/17)
        if lower:t-=.64*gauss(a,76,33) if not yaw else .46
        if n.startswith('Eye | almond'):t-=.44*ease((t-339)/8)
        if iris(n):
            x-=sg*.38 if not yaw else (.23 if far else .28)*sg
            t+=(-.1 if not yaw else (-.54 if far else .36))-1.2*ease((t-343)/9)
            if yaw and not far:
                x+=.86+.082*(x-73);d-=.21
            if 'core' in n:
                t+=.12*(t-t.mean());x+=.09*(x-x.mean())
        if yaw and far:
            t-=.36*gauss(a,78,25)*(1-ease((t-337)/14))
    def qcolor(c,mix,x,d,t):
        dx=x-(73.05 if sg>0 else -70.6);dy=t-(337.5 if sg>0 else 339.2)
        r=np.hypot(dx,dy)
        if 'stroma' in n:
            mix(.275,[93,79,143]);mix(.42*ease((dy+1)/12),[183,185,244])
            mix(.28*gauss(r,12,3)*gauss(dy,8,6),[225,217,250])
            mix(.48*gauss(dy,-6,5),[49,38,79]);mix(.25*gauss(r,5,1.7),[64,51,99])
            mix(.4*gauss(dx,10,3.5)*gauss(dy,2,1.9),[251,248,255])
        if 'limbus' in n:mix(.31,[65,47,101])
        if 'core' in n:mix(.38,[41,26,65]);mix(.4*gauss(dx,1.,1.6)*gauss(dy,1.1,1.9),[143,131,173])
        if 'light' in n:mix(.58,[255,254,255])
        if 'almond' in n:mix(.16,[245,237,250]);mix(.28*gauss(dy,-7,5),[122,101,149])
        if n.startswith('Brow'):mix(.31,[93,81,116])
        if upper:mix(.35,[51,27,47])
        if n.startswith('Palpebral'):mix(.36,[178,132,129])
        if lower:mix(.25,[148,81,71])
    def conform(P,key):
        if key not in ('YawPlus','YawMinus'):qform(P,key);return
        distant=(sg<0)==(key=='YawPlus')
        if n.startswith('Brow'):
            x,d,t=P.T
            u=abs(x)
            x-=sg*(-1 if distant else 1)*((3.26 if distant else .95)*gauss(u,74,46))
            t-=.88 if distant else .15
            return
        # Keep the pre-existing 30° near-eye proportions. Lateral correction to the distant eye.
        ref=P.copy();qform(P,key)
        P[:]=ref+(P-ref)*(.22 if distant else .07)
        if distant:
            P[:,0]-=sg*1.02;P[:,1]-=.18
    solid(ob,conform);glaze(ob,qcolor)

