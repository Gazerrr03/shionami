from pathlib import Path
import json,struct,numpy as np
import os
out=Path(os.getenv('SILVER_OUTPUT_DIR','../../outputs'))
src=out/'Silver-DRESS-Z7-F07A.glb'
def read(file):
 b=file.read_bytes();k=20+struct.unpack_from('<I',b,12)[0]
 return json.loads(b[20:k]),bytearray(b[k+8:])
def arr(i):
 a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];assert not v.get('byteStride')
 return np.frombuffer(buf,dtype='<f',count=a['count']*3,offset=a.get('byteOffset',0)+v.get('byteOffset',0)).reshape(-1,3)
g,buf=read(src)
