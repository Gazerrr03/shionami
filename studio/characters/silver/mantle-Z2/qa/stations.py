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
 def dist(p,x,y):
    h=p[ConvexHull(p).vertices]
    return np.linalg.norm(np.stack([x,y],axis=1)[:,None]-h[None],axis=-1).min(1)
 def error(v):
    t=lift(a,*v)
    wrist=lift(hand,*v)
    fi=lift(fore,*v)
    arm=lift(base,*v)
    return np.r_[(t[-1,0]-[647,692])*.85,(lift(np.array([61,53,186]),*v)-[623,128])*.42,
                 (wrist.min(0)-[236,437])*.4,(fi.min(0)-[208,623])*.38,
                 (t[5:,:,0].min()-275)*.4,
                 dist(wrist,[304,282,257,423,386,330],[491,540,585,580,606,659])*.5,
                 dist(fi,[210,222,281,315,334],[753,679,795,697,656])*.3,
                 dist(t.reshape(-1,2),[291,313,352,361,469,434,471,582,619],[155,130,118,112,565,466,589,650,664])*.3]
 fit=least_squares(error,[158,-53,3.1,489,366],max_nfev=45,x_scale=[5,5,.1,10,10],loss='soft_l1',f_scale=3.)
 print(fit.x, np.round(fit.fun,1))
 print(lift(a[-1,0],*fit.x))
 np.save("work/camera.npy",fit.x)
 for o in obs:
    if re.search('elbow|Gauntlet|Cuff|Palm|Glove_|Sleeve',o['name']):print(o['name'],np.round(o['pos'].min(0)),np.round(o['pos'].max(0)))
