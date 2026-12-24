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
# Fade only the two small reflections and part of the iris during vacant stares.
# Extend the existing time samples with a zero column to preserve old performances.
for i,n in enumerate(g['nodes']):
 if not n.get('name','').startswith(('Eye | pin light.','Eye | bounce.','Iris | stroma.')):continue
 m=g['meshes'][n['mesh']];p=m['primitives'][0];ns=m['extras']['targetNames']
 for clip in g['animations']:
  for ch in clip['channels']:
   if ch['target']!=dict(node=i,path='weights'):continue
   a=clip['samplers'][ch['sampler']]
   v=source(a['output']).reshape(-1,len(ns)).copy()
   a['output']=data(np.pad(v,((0,0),(0,1))).ravel(),'SCALAR')
 ns.append('FadeGlint');m['weights'].append(0.)
 if 'weights' in n:n['weights'].append(0.)
 x=arr(p['attributes']['POSITION']).copy()
 if n['name'].startswith('Iris'):
  c=source(p['attributes']['COLOR_0']).copy()
  key=dict(POSITION=data(np.zeros_like(x),'VEC3',True,True),COLOR_0=data(-.31*c,'VEC3',False,True))
 else:
  key=dict(POSITION=data((x.mean(0)-x)*.68,'VEC3',True,True))
 p['targets'].append(key)
g['animations'][18]['extras']={'label':'难过 · 原版三次问话','source':'08B Question'}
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
 clip=dict(name='08B2 '+c['name']+' · '+c['label'],extras={'label':c['label']},channels=[],samplers=[])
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
file=out/'Silver-DRESS-Z7-F08B2.glb'
g['buffers'][0]['byteLength']=len(buf)
header=json.dumps(g,separators=(',',':'),ensure_ascii=False).encode()
header+=b' '*(-len(header)%4)
with file.open('wb') as f:
 f.write(struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(buf),len(header),b'JSON'))
 f.write(header);f.write(struct.pack('<I4s',len(buf),b'BIN\0'));f.write(buf)
