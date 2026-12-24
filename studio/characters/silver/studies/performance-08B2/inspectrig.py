from model import *
def data(i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']]
 return np.frombuffer(buf,dtype={5126:'f',5121:'B',5123:'H',5125:'I'}[a['componentType']],count=a['count']*dict(SCALAR=1,VEC3=3,VEC4=4,MAT4=16)[a['type']],offset=a.get('byteOffset',0)+v.get('byteOffset',0)).reshape(a['count'],-1)
sk=g['skins'][0];joints=sk['joints'];B=np.linalg.inv(data(sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype(float))
