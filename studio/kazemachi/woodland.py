"""Low-detail silhouettes for distant ground-cover patches."""
from kit import *


def coast_canopy(w,world,folder):
    """Retain seven crowns, their varied silhouettes and their side lighting.

    Each distant mass is grown from the vertices of a single tree in the
    high-detail patch. The padded support radius includes the little sprays
    at the perimeter. Every patch drops from 1,120 to 140 triangles.
    """
    shape,tris=sphere_shape(0)
    for name,(pack,off,n,t,box) in world['meshes'].items():
        if not name.startswith('copse/'):continue
        verts=np.memmap(folder/(pack+'.kz'),dtype=VERT,shape=(n,),mode='r',offset=off)
        size=3*(80+4*20)
        if n%size or t*3!=n:raise ValueError('Unexpected crown structure: '+name)
        m=Mesh()
        for crown in verts.reshape(-1,size):
            core=crown['p'][:240]
            center=np.mean(core,axis=0)
            delta=crown['p']-center
            mark=ink(tuple(map(int,crown['c'][0,:3])),LEAF)
            colors=[]
            tips=[]
            for d in np.array(shape):
                axis=delta@d
                q=delta[axis.argmax()]
                tip=center+1.078*(d*axis.max()*.81+q*.19)
                tips.append(tuple(map(float,tip)))
                colors.append(shade(mark,1.017+.142*d[2]))
            for i,j,k in tris:
                m.face((tips[i],tips[j],tips[k]),mark,colors=(colors[i],colors[j],colors[k]))
        w.add(name+'/outline',m,'arcades')
