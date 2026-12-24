from model import read,out,np
old,bo=read(out/'Silver-DRESS-Z7-F07A.glb')
new,bn=read(out/'Silver-DRESS-Z7-F08B.glb')
def vec(g,b,i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']]
 assert a['componentType']==5126 and not v.get('byteStride')
 return np.frombuffer(b,'<f4', a['count']*{'SCALAR':1,'VEC4':4,'VEC3':3}[a['type']],v.get('byteOffset',0)+a.get('byteOffset',0))
def mapclip(g,b,c):
 d={}
 for ch in c['channels']:
  i=ch['target']['node'];k=ch['target']['path'];s=c['samplers'][ch['sampler']];t=vec(g,b,s['input']);o=vec(g,b,s['output'])
  d[i,k,'time']=t
  if k=='weights':
   names=g['meshes'][g['nodes'][i]['mesh']]['extras']['targetNames']
   for name,col in zip(names,o.reshape(len(t),len(names)).T):d[i,k,name]=col
  else:d[i,k,'data']=o
 return d
for c,r in zip(old['animations'],new['animations']):
 assert c['name']==r['name']
 a=mapclip(old,bo,c);b=mapclip(new,bn,r)
 for k in a:assert np.array_equal(a[k],b[k]),(k,c['name'])
 for k in b.keys()-a.keys():assert not np.any(b[k]),k
 print(c['name'],len(a),'equal')
assert len(old['animations'])+4==len(new['animations'])
from pathlib import Path
import json
for c,clip in zip(json.loads(Path('score.json').read_text()),new['animations'][-4:]):
 a=mapclip(new,bn,clip);N=len(c['states'])
 assert clip['name']=='08B '+c['name']
 for k,v in a.items():
  assert np.isfinite(v).all()
  if k[-1]=='time':assert np.allclose(v,np.arange(N)/30)
  else:
   v=v.reshape(N,-1);assert np.allclose(v[0],v[-1])
   if k[1]=='weights':assert v.min()>=0 and v.max()<=1
   if k[1]=='rotation':assert np.allclose(np.linalg.norm(v,axis=1),1,atol=1e-5)
 for idx,s in enumerate(c['states']):
  if not any(start-.05<=idx/30<=end+.05 for num,start,end in c['spans']):
   assert s['VoiceOpen']==s['VoiceRound']==0
 for i,n in enumerate(new['nodes']):
  if n.get('name')!='Lip | rest':continue
  m=new['meshes'][n['mesh']];p=m['primitives'][0]
  x=vec(new,bn,p['attributes']['POSITION']).reshape(-1,3)*4240
  keys=m['extras']['targetNames']
  weights=np.stack([a[i,'weights',key] for key in keys],axis=-1)
  assert np.allclose(weights[:,keys.index('VoiceOpen')],[s['VoiceOpen'] for s in c['states']])
  delta=np.array([vec(new,bn,h['POSITION']) for h in p['targets']])
  y=(x.reshape(1,-1)+weights@delta*4240).reshape(N,61,18,3)
  gap=y[:,:,0,1]-y[:,:,8,1]
  assert np.min(gap)>0
  print(clip['name'],N,'frames, lip min, max',float(gap.min()),float(gap.max()))
print('All checks OK')
