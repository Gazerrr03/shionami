from model import *
def data(a,ty,bounds=False,attr=False):
 a=np.array(a,dtype='<f',order='C')
 assert np.isfinite(a).all()
 i=len(g['accessors']);v=len(g['bufferViews'])
 view=dict(buffer=0,byteLength=a.nbytes,byteOffset=len(buf))
 if attr:view['target']=34962
 g['bufferViews'].append(view);buf.extend(a.tobytes())
 ac=dict(componentType=5126,bufferView=v,count=len(a),type=ty)
 if bounds:ac.update(min=np.atleast_1d(a.min(axis=0)).tolist(),max=np.atleast_1d(a.max(axis=0)).tolist())
 g['accessors'].append(ac);return i
def step(t):
 t=min(1.,max(0.,t))
 return t*t*(3-2*t)
def weights(n,s):
 m=g['meshes'][n['mesh']];names=m['extras']['targetNames']
 w=np.array(m['weights'],float)
 for i,a in enumerate(names):
  if a in s:w[i]=s[a]
  if a=='Warmth':w[i]=s.get('warmth',0)
  if a=='Down':w[i]=step(s['pitch']/19)
  if n['name'].startswith('08 · '):
   yaw=-s['yaw']; u=abs(yaw)
   if a=='Profile':w[i]=step((u-51)/39)*(1-step((u-100)/45))
   if a in ('TurnPlus','TurnMinus'):w[i]=step((u-27)/22)*(1-step((u-49)/33)) if (yaw>=0)==(a=='TurnPlus') else 0.
   if a in ('YawPlus','YawMinus'):w[i]=step(u/30)*(1-step((u-30)/42)) if (yaw>=0)==(a=='YawPlus') else 0.
   continue
  if a=='YawMinus':w[i]=step(s['yaw']/30)
  if a=='YawPlus':w[i]=step(-s['yaw']/30)
 return w
from inspectrig import data as source,joints,B
from scipy.spatial.transform import Rotation as R
parents={i:k for k,n in enumerate(g['nodes']) for i in n.get('children',[])}
rest={j:R.from_matrix(b[:3,:3]) for j,b in zip(joints,B)}
def append_keys(index,n,m,p,ns,keys):
 for clip in g['animations']:
  for ch in clip['channels']:
   if ch['target']!=dict(node=index,path='weights'):continue
   a=clip['samplers'][ch['sampler']]
   v=source(a['output']).reshape(-1,len(ns)).copy()
   a['output']=data(np.pad(v,((0,0),(0,len(keys)))).ravel(),'SCALAR')
 for k,delta in keys.items():
  ns.append(k);m['weights'].append(0.)
  if 'weights' in n:n['weights'].append(0.)
  zero=p['targets'][0]['COLOR_0']
  assert np.max(abs(source(zero)))<1e-7
  color=p['targets'][ns.index('Shy09')]['COLOR_0'] if k=='VoiceOpen' and 'Exhale' in ns else zero
  p['targets'].append(dict(POSITION=data(delta.reshape(-1,3)/4240,'VEC3',True,True),COLOR_0=color))
for i,n in enumerate(g['nodes']):
 if 'mesh' not in n:continue
 m=g['meshes'][n['mesh']];p=m['primitives'][0];ns=m.get('extras',{}).get('targetNames',[])
 if n['name']=='Lip | rest':
  assert g['accessors'][p['attributes']['POSITION']]['count']==1098
  u=np.linspace(-1,1,61)[:,None]
  v=np.r_[np.linspace(1,-1,9),np.linspace(-1,1,9)][None,:]
  gap=np.maximum(0,1-u*u)**1.65
  a=np.zeros((61,18,3));b=a.copy()
  a[:,:,0]=-2.9*u
  a[:,:,1]=gap*(9.65*v-4.35)-.4
  a[:,:,2]=gap*(5.4-1.1*v)+2.4
  b[:,:,0]=-13.1*u;b[:,:,1]=1.76*gap*v;b[:,:,2]=2.55*gap
  append_keys(i,n,m,p,ns,{'VoiceOpen':a,'VoiceRound':b,'VoiceBreath':arr(p['targets'][ns.index('Exhale')]['POSITION']).copy()*4240})
 elif n['name']=='Head | integrated nose and lips':
  x,y,z=arr(p['attributes']['POSITION']).copy().T*4240
  f=np.clip((3801-y)/36,0,1);f=f*f*(3-2*f)*np.clip((z-5)/106,0,1)*np.exp(-((x-4)/108)**4)
  lip=np.exp(-((y-3783)/11)**2-((x-4)/36)**4)*np.clip((z-100)/37,0,1)
  append_keys(i,n,m,p,ns,{'VoiceOpen':np.stack([np.zeros_like(x),-4.45*f-3.11*lip,-.87*f+1.24*lip],1)})
def frac(q,v):return R.from_rotvec(q.as_rotvec()*v)
def rotations(s):
 head=R.from_euler('ZXY',[s['roll'],s['pitch'],s['yaw']],degrees=True)
 b=R.from_euler('xyz',[s['chest'],s['yaw']*.21,s['roll']*.15],degrees=True)
 q={41:frac(b,.36),40:b,39:b*frac(b.inv()*head,.35),38:head}
 for j,sign in [(18,1),(37,-1)]:
  q[j]=b*R.from_euler('z',s['shrug']*sign,degrees=True)
  q[j-1]=frac(q[j],.42)
 return q
for c in json.loads(Path('score.json').read_text()):
 states=c['states']
 for s in states:s['VoiceBreath']=s.pop('Exhale')
 times=data(np.arange(len(states))/30,'SCALAR',True)
 clip=dict(name='08B '+c['name'],channels=[],samplers=[])
 def emit(i,path,v,ty):
  assert np.allclose(v[0],v[-1])
  if np.ptp(v,axis=0).max()<1e-6:return
  clip['channels'].append(dict(sampler=len(clip['samplers']),target=dict(node=i,path=path)))
  clip['samplers'].append(dict(input=times,output=data(v.ravel() if path=='weights' else v,ty),interpolation='LINEAR'))
 qs=[rotations(s) for s in states]
 for j in qs[0]:
  qr=R.from_quat(g['nodes'][j]['rotation'])
  vals=np.stack([(qr*rest[j].inv()*q.get(parents[j],R.identity()).inv()*q[j]*rest[j]).as_quat() for q in qs])
  assert (np.sum(vals[1:]*vals[:-1],axis=1)>.99).all()
  emit(j,'rotation',vals,'VEC4')
 for i,n in enumerate(g['nodes']):
  if 'mesh' not in n:continue
  m=g['meshes'][n['mesh']]
  if not m.get('weights'):continue
  w=np.array([weights(n,s) for s in states])
  assert w.min()>=0 and w.max()<=1.001
  emit(i,'weights',w,'SCALAR')
 g['animations'].append(clip)
 print(clip['name'],len(clip['channels']))
file=out/'Silver-DRESS-Z7-F08B.glb'
g['buffers'][0]['byteLength']=len(buf)
header=json.dumps(g,separators=(',',':'),ensure_ascii=False).encode()
header+=b' '*(-len(header)%4)
with file.open('wb') as f:
 f.write(struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(buf),len(header),b'JSON'))
 f.write(header);f.write(struct.pack('<I4s',len(buf),b'BIN\0'));f.write(buf)
