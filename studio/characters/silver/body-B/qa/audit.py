import numpy as np,json,struct
p=open('review/Silver-DRESS-B.glb','rb').read()
size=struct.unpack_from('<I',p,12)[0];j=json.loads(p[20:20+size])
print([k['name'] for k in j['images']])
for n in j['nodes']:
 if n.get('extras',{}).get('part') not in ('flow','coif','cape','tails') or 'mesh' not in n:continue
 m=j['meshes'][n['mesh']]['primitives'][0]
 a=j['accessors'][m['attributes']['POSITION']];b=j['bufferViews'][a['bufferView']]
 c=np.frombuffer(p,dtype='<f4',count=3*a['count'],offset=28+size+b['byteOffset']+a.get('byteOffset',0)).reshape(-1,3)[:,[0,2,1]]*[971,-971,-971]+[0,0,985]
 if c[:,2].max()<160 or c[:,2].max()>530 or 'B | ' in n['name']:continue
 print(n['name'],len(c),c.min(0).round(1),c.max(0).round(1))
 if n.get('extras',{}).get('part')=='flow':
    for t in [141,166,192,220,250,280,310,330,350]:
      u=c[abs(c[:,2]-t)<3,:2]
      if len(u):print(t,u.min(0).round(),u.max(0).round())
