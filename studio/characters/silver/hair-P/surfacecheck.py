from rings import *
from pathlib import Path
arr=np.load('work/P.npz')
out={}
def integrity(p):
  c=p.mean(axis=1); u=p-c[:,None]
  w=np.roll(p,-1,axis=1)-p;t=np.diff(p,axis=0)
  normals=np.cross(w[:-1],t)
  nxt=np.cross(w[1:],np.roll(t,-1,axis=1))
  a=np.linalg.norm(normals,axis=-1)
  b=np.linalg.norm(nxt,axis=-1)
  cosine=(normals*nxt).sum(axis=-1)/np.maximum(a*b,1e-18)
  v=np.cross(u,np.roll(u,-1,axis=1)).mean(axis=1)
  l=np.gradient(c,axis=0)
  orientation=(l*v).sum(axis=1)
  return np.mean(orientation>0),np.where(orientation*np.sign(orientation.sum())<0)[0].tolist(),int((cosine<0).sum()),float(min(a.min(),b.min()))
for k in arr.files:
 if k not in m:continue
 p=get(k,arr)
 z=out[k]={}
 poses={key[len(k)+1:]:get(k,{k:arr[key]}) for key in arr if key.startswith(k+'.')}
 # Evaluate the exact mix used by the turn control.
 def ease(x):
    w=np.clip(x,0,1)
    return w*w*(3-2*w)
 def sample(a):
    side='Plus' if a>0 else 'Minus'
    a=abs(a)
    return p+poses.get('Yaw'+side,0)*ease(a/30)*(1-ease((a-30)/42))+poses.get('Profile',0)*ease((a-51)/39)*(1-ease((a-100)/45))+poses.get('Turn'+side,0)*ease((a-27)/22)*(1-ease((a-49)/33))
 for name,q in [('O',get(k)),('Basis',p)]+[(name,p+u) for name,u in poses.items()]+[(str(a),sample(a)) for a in range(-145,146,5) if poses]:
    s,b,c,a=integrity(q);z[name]=[s,b,c,a]
    if b or c or a<1.e-8 or (s>.5)!=(z['O'][0]>.5):print(k,name,round(s,2),b,c,round(a,7))
assert all(not b and c==0 and a>1e-8 and (s>.5)==(z['O'][0]>.5) for k,z in out.items() for n,(s,b,c,a) in z.items() if n!='O')
Path('review/surface.json').write_text(json.dumps(out))
print(len(out),'locks;',sum(len(z)-1 for z in out.values()),'shape and pose checks passed')




