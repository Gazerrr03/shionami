"""为立面详情打包小尺寸材质预览，UV1 顺序与 FBX、UE 验收表一致。"""
from pathlib import Path
import json, hashlib, base64, zlib, sys
from PIL import Image
import numpy as np

root = Path(__file__).resolve().parent
manifest = json.loads((root/'FacadeMeshes.json').read_text(encoding='utf-8-sig'))['assets']
size = 256
def digest(b):
    return hashlib.sha256(b).hexdigest()

def pixels(f,name,meta):
    p=f/(name+'.png')
    assert digest(p.read_bytes())==meta['sha256'][name]
    with Image.open(p) as im:
        assert list(im.size)==meta['size']
        if name!='BC':
            return np.asarray(im.resize((size,size),Image.Resampling.BOX),dtype=np.float32)
        # 线性空间降采样，避免暗色拼缝变宽。
        result=[]
        lut=[x/3294.6 if x<=10 else ((x/255+.055)/1.055)**2.4 for x in range(256)]
        for band in im.split():
            value=np.asarray(band.point(lut,mode='F').resize((size,size),Image.Resampling.BOX))
            result.append(255*np.where(value<.0031308,value*12.92,1.055*value**(1/2.4)-.055))
        return np.stack(result,axis=2)

def rgba(data):
    return np.clip(np.rint(data),0,255).astype('uint8').tobytes()

def build():
    colors,packed,uvs=[],[],[]
    assert len(manifest)==14
    for key,row in manifest.items():
        f=root/'Marso'/key
        meta=json.loads((f/'maps.json').read_text())
        uv=json.loads(zlib.decompress(base64.b64decode(row['marso']['uvZlib64'])))
        assert len(uv)==row['triangles']
        coords=np.array(uv,dtype='<f4')
        assert coords.shape==(len(uv),3,2) and np.all((coords>0)&(coords<1))
        uvs.append(coords.tobytes())
        bc,n,orm=[pixels(f,k,meta) for k in ('BC','N','ORM')]
        n-=127.5
        n=n*127.5/np.maximum(.001,np.linalg.norm(n,axis=2,keepdims=True))+127.5
        colors.append(rgba(np.concatenate((bc,orm[:,:,:1]),axis=2)))
        packed.append(rgba(np.concatenate((n[:,:,:2],orm[:,:,1:]),axis=2)))
    blob=b''.join(colors+packed+uvs)
    data=dict(version=1,layers=len(manifest),tile=size,keys=list(manifest),bytes=len(blob),
              sha256=digest(blob),manifest=digest((root/'FacadeMeshes.json').read_bytes()),
              data=base64.b64encode(zlib.compress(blob,9)).decode('ascii'))
    script='window.LiveLayoutMarsoData='+json.dumps(data,separators=(',',':'))+';\n'
    target=root.parents[1]/'Scripts/LevelControl/Web/city_marso_data.js'
    if '--check' in sys.argv:
        assert target.read_bytes()==script.encode()
    else:
        tmp=target.with_suffix('.pending')
        tmp.write_bytes(script.encode())
        tmp.replace(target)
    print(len(manifest),len(blob),len(script),data['sha256'])
if __name__=='__main__':
    build()
