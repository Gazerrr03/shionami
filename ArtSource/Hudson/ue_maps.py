"""将已完成的 Hudson PBR 图层打包为 UE 用 BC、切线空间 DirectX 法线与 ORM。"""
from pathlib import Path
from PIL import Image,ImageChops
import hashlib,json,shutil
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
OUT=HERE/'UETextures'
TMP=ROOT/'Saved/Temp/Hudson/MapPack'
LAYOUT={'BC':'sRGB','N':'DirectX','ORM':'Occlusion,Roughness,Metallic'}

def digest(path):return hashlib.sha256(path.read_bytes()).hexdigest()

def pack():
    OUT.mkdir(exist_ok=True)
    TMP.mkdir(exist_ok=True,parents=True)
    report={}
    def channel(key,tag,data):
        stem=f'T_HD_{key}_{tag}'
        path=OUT/(stem+'.png')
        tmp=TMP/path.name
        if isinstance(data,Path):shutil.copyfile(data,tmp)
        else:data.save(tmp,compress_level=2)
        with Image.open(tmp) as img:
            size=img.size
            assert img.mode in ('RGB','RGBA')
            img.verify()
        tmp.replace(path)
        report[stem]=dict(role=tag,size=size,layout=LAYOUT[tag],sha256=digest(path),
                          source=path.relative_to(ROOT).as_posix())
    for key in ('Brick','Stone','Trim'):
        for tag in LAYOUT:channel(key,tag,HERE/'Textures'/(key+'_'+tag+'.png'))
    for source in sorted((HERE/'Tripo/Maps').iterdir()):
        if not source.is_dir():continue
        name=source.name
        def read(tag):
            with Image.open(source/f'T_HD_{name}_{tag}.jpg') as im:return im.convert('RGB')
        bc=read('basecolor')
        channel(name,'BC',bc)
        normal=read('normal')
        r,g,b=normal.split()
        channel(name,'N',Image.merge('RGB',(r,ImageChops.invert(g),b)))
        rough=read('roughness').getchannel('R')
        metal=read('metallic').getchannel('R')
        assert bc.size==normal.size==rough.size==metal.size
        channel(name,'ORM',Image.merge('RGB',(Image.new('L',bc.size,255),rough,metal)))
        del bc,normal,r,g,b,rough,metal
        print('PBR',name,flush=True)
    assert len(report)==36
    f=TMP/'channels.json'
    f.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
    f.replace(OUT/f.name)

if __name__=='__main__':pack()
