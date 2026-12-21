"""Guide rings, keep the UV frame and colour attributes. Distances are in the drawing scale."""
def comb(name,n,waypoints,first,scale=1.):
    o=cloth(name)
    o['unit']='locks' if 'Nape' not in name else 'nape'
    a=points(name)
    rings=a[:-2].reshape(-1,n,3)
    old=rings.mean(axis=1)
    marks=np.array(waypoints,float)
    nr=len(rings)
    t=old[:,2].copy()
    i=int(np.searchsorted(t,first))
    # Only downstream stations change. Smooth the tip spacing independently
    # of the small wiggles inherited from the high-frequency surface.
    if name.endswith('ear.R'):
        t[i:]=curve([t[i],159,180,197,214,234,255],np.linspace(0,1,nr-i))
    new=curve(marks[:,1:],t,marks[:,0]);new=np.column_stack((new,t))
    weight=ease((old[:,2]-first)/(marks[1][0]-first))[:,None]
    dst=old*(1-weight)+new*weight
    rel=(rings-old[:,None,:])
    # Reorient the cross-section with the centreline to preserve the taper.
    def basis(q):
        f=np.gradient(q,axis=0)
        f/=np.linalg.norm(f,axis=1,keepdims=True)
        u=np.cross(f,[0,-1,0])
        u/=np.maximum(1.e-10,np.linalg.norm(u,axis=1,keepdims=True))
        return np.stack((u,np.cross(f,u),f),axis=-2)
    f,g=basis(old),basis(dst)
    raw=rel@f.transpose(0,2,1)
    # Fair along the length only. Avoid spinning the station contours.
    for _ in range(3):raw[1:-1]=(raw[:-2]+raw[1:-1]*2+raw[2:])*.25
    section=raw@g
    corrected=rel+(section*scale-rel)*weight[:,None,:]
    rings[:]=dst[:,None,:]+corrected
    a[-1]+=dst[-1]-old[-1]
    write(o,a)
comb('08 · 34 · Combed behind ear.R',96,[(116,-32,20),(140,-34,4),(153,-36,-15),(166,-41,-31),(182,-54,-40),(198,-72,-38),(215,-89,-29),(235,-101,-15),(255,-109,-4)],116,.97)
comb('08 · 34 · Combed behind ear.L',96,[(121,34,19),(144,37,1),(160,39,-26),(174,40,-42),(191,39,-55),(211,38,-66),(230,36.6,-74),(258,34,-74.5),(304,33.5,-73),(331,38,-74),(350,46,-72),(371,58,-67)],121,.96)
comb('B | Lapel silk',24,[(110,29,18),(135,31,10),(150,33,-12),(165,34,-38),(184,33,-58),(203,32,-71),(224,31,-80.5),(240,29,-81),(268,27,-77),(294,27,-77),(321,30,-77),(343,39,-77),(365,60,-70)],110,.87)
comb('B | Lapel thread',10,[(159,31,-12),(172,30,-49),(186,29,-65),(205,26,-77),(225,24,-84),(247,23,-82),(283,21,-79),(314,24,-80),(340,32,-80),(366,47,-77),(382,58,-73)],151,1.)
def free_nape(x,d,t):
    d+=ease((t-102)/25)*ease((183-t)/19)*8.2
tailor('08 · 37 · Nape crescent.L',free_nape)
clearcache()
