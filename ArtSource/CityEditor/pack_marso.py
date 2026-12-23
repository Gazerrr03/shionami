"""把已有的 Marso 结果按母件打包为 UE PBR 输入。只读本机，不发起任务。"""
from pathlib import Path
import json, hashlib
from PIL import Image, ImageOps

ART = Path(__file__).resolve().parent
SOURCE = ART.parents[1]/'Saved/CityV2/Generated'
ROOT = ART/'Marso'

def pack(folder):
    dest = ROOT/folder.name
    dest.mkdir(parents=True,exist_ok=True)
    meta = dest/'maps.json'
    def read(key):
        with Image.open(folder/(key+'.bin')) as image:
            return image.convert('RGB')
    if meta.is_file() and all((dest/(n+'.png')).is_file() for n in ('BC','N','ORM')):
        return
    albedo = read('albedo')
    n = read('normal')
    rough, metal = (read(k).getchannel('R') for k in ('roughness','metallic'))
    assert all(m.size==albedo.size for m in (n,rough,metal))
    x,y,z=n.split()
    normal=Image.merge('RGB',(x,ImageOps.invert(y),z))
    orm=Image.merge('RGB',(Image.new('L',albedo.size,255),rough,metal))
    hashes={}
    for name,img in [('BC',albedo),('N',normal),('ORM',orm)]:
        target=dest/(name+'.png')
        img.save(target,compress_level=2)
        hashes[name]=hashlib.sha256(target.read_bytes()).hexdigest()
    meta.write_text(json.dumps(dict(id=folder.name,size=albedo.size,normal='DirectX',orm=['white','roughness','metallic'],sha256=hashes),indent=2),encoding='utf8')
    print(folder.name,albedo.size,flush=True)

if __name__=='__main__':
    for flag in sorted(SOURCE.glob('*/done.json')):
        pack(flag.parent)
