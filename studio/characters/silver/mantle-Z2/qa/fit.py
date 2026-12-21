import numpy as np, json, re
from pathlib import Path
exec(open("qa/front.py").read().split("a,b=setup")[0])
def actor(tag='Z'):
 folder=Path('work/motion-'+tag)
 obs=json.loads((folder/'objects.json').read_text())
 for o in obs:
    o['pos']=np.fromfile(folder/('p'+str(o['id'])),dtype='<f4').reshape(-1,3)[:,[0,2,1]]*[971,-971,-971]+[0,0,985]
    o['tri']=np.fromfile(folder/('f'+str(o['id'])),dtype='<u4').reshape(-1,3)
 return obs
def proj(q,ya,pi,sc=3,dx=468,dy=394.5):
 y,p=np.deg2rad([ya,pi]);a,b,c,d=np.cos(y),np.sin(y),np.cos(p),np.sin(p)
 R=np.array([[a,b,0],[d*b,-d*a,c],[b*c,-a*c,-d]])
 return (q-[107,66,351])@R.T*sc+[dx,dy,0]
if __name__=='__main__':
 from scipy.optimize import least_squares
 from scipy.spatial import ConvexHull
 obs=actor()
 names=['Gauntlet_|_forearmL','Glove_|_palmL','Sleeve_|_deltoidL']
 hand,fore,base=[next(o['pos']for o in obs if n==o['name']) for n in names]
 a=setup('qa/Z.py')['silhouette']
 def lift(p,*args):return proj(p,*args)[...,:2]
 def curveError(p,samples,loop=False):
    if loop:
        p=p[ConvexHull(p).vertices];p=np.vstack([p,p[0]])
    dr=np.diff(p,axis=0)
    d=np.array(samples)[:,None]-p[None,:-1]
    ratio=np.clip((d*dr).sum(2)/((dr**2).sum(1)+1e-8),0.,1.)
    return np.linalg.norm(d-dr*ratio[...,None],axis=-1).min(1)
 def error(v):
    t=lift(a,*v)
    wrist=lift(hand,*v)
    fi=lift(fore,*v)
    return np.r_[t[-1,0]-[645,691],(lift(np.array([61,53,186]),*v)-[623,128])*.7,
                 (wrist.min(0)-[235,437])*.45,(fi.min(0)-[208,623])*.42,
                 (t[5:,:,0].min()-275)*.6,
                 curveError(wrist,[[303,491],[283,539],[257,586],[422,580],[386,606],[330,659]],True)*.8,
                 curveError(fi,[[210,753],[222,679],[282,793],[313,704],[334,656]],True)*.48,
                 curveError(t[39:,-1],[[313,130],[350,132],[385,137],[453,150],[514,168],[562,188],[638,229],[365,166],[374,182]]),
                 curveError(t[-1],[[375,182],[355,229],[355,280],[382,303],[421,301],[472,293],[504,299],[530,330],[509,368],[461,413],[435,451],[451,541],[484,575],[550,624],[625,676]])]
 fit=least_squares(error,[153,-60,3.55,492,314],max_nfev=50,x_scale=[5,5,.1,10,10],loss='soft_l1',f_scale=2.)
 print(fit.x,np.round(fit.fun,1))
 np.save('work/camera2.npy',fit.x)
