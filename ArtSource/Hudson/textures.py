"""以毫米计算周期性表面。pbr-material 生成切线空间法线和环境遮蔽，打包 UE 数据。"""
import os, sys, subprocess, json, shutil, time, argparse
import numpy as np
from PIL import Image
from hudson import ROOT,TEMP,HERE,TRIMS
SKILL=ROOT/'Saved/Aurelle/ReferencePBR/eish-skills/pbr-material/scripts'
DEST=HERE/'Textures'
N=2048
rng=None
def write(path,data):
    path.write_text(json.dumps(data,indent=2,ensure_ascii=False),encoding='utf8')
def run(*args):
    subprocess.run(['node',str(SKILL/args[0]),*map(str,args[1:])],check=True)
def sat(x): return np.clip(x,0,1)
def smooth(x):
    t=sat(x)
    return t*t*(3-2*t)
def coords(n):return (np.arange(n,dtype='f')+.5)/n
def noise(nx,ny=None,h=N):
    """双轴环绕的平滑格点噪声。"""
    ny=ny or nx
    m=rng.normal(0,1,(ny,nx)).astype('f')
    def idx(n,d):
        f=coords(d)*n
        a=f.astype('i')
        return a,(a+1)%n,smooth(f-a.astype('f'))
    a,b,t=idx(nx,N)
    m=m[:,a]*(1-t)+m[:,b]*t
    a,b,t=idx(ny,h)
    return m[a]*(1-t[:,None])+m[b]*t[:,None]
def albedo(rgb,val):
    return np.array(rgb,dtype='f')+val[...,None]
def blend(a,b,c): return a+(b-a)*c[...,None]
def color(path,data):
    Image.fromarray(np.clip(data+.5,0,255).astype('uint8')).save(path,compress_level=2)
def gray(path,data):
    Image.fromarray((sat(data)*65535+.5).astype('uint16')).save(path,compress_level=2)
def tile(folder,brick):
    global rng
    rng=np.random.default_rng(62033 if brick else 62034)
    nx,ny=(16,48) if brick else (5,10)
    a,b=4000/nx,3600/ny
    fine=rng.standard_normal((N,N),dtype='f')
    grit=noise(900)
    pits=smooth((-grit-.88+fine*.28)*1.55)
    middle=noise(136)
    dry=noise(8)+noise(37)*.6
    patch=noise(19,5)+.42*noise(62,18)
    grain=noise(177,602)
    flecks=noise(414)
    warpf=(1 if brick else .44)
    y=coords(N)[:,None]*3600+(0 if brick else b*.57)+warpf*(noise(12,43)*1.12+.64*middle+.45*flecks)
    row=np.floor(y/b).astype('i')
    x=coords(N)*4000+(0 if brick else a*.33)+warpf*(.89*noise(69,29)+.62*noise(346))+(row%2)*(a*.5)
    col=np.floor(x/a).astype('i')
    dx=np.minimum(x%a,a-x%a)
    dy=np.minimum(y%b,b-y%b)
    def varied():return rng.normal(0,1,(ny,nx)).astype('f')[row%ny,col%nx]
    r=3.7 if brick else 1.9
    d=np.minimum(dx,dy)-r-(.65 if brick else .24)*grit
    d-=smooth((-middle-1.18-.35*flecks)*1.4)*(5.4 if brick else 2.2)
    mask=smooth(d/2+.55)
    edge=smooth((d+1)/(6.4 if brick else 4.2))
    shade=varied()
    if brick:
        kiln=varied()
        clay=albedo([149,82,57],shade*13.7+dry*6+middle*5+grain*7+flecks*6+fine*5-14*pits)
        clay[:,:,0]+=kiln*8
        clay[:,:,1]-=kiln*3.8
        clay[:,:,2]-=kiln*6
        salt=smooth((.47*flecks+.65*middle+.66*dry+.72*patch-1.39)*.85)
        clay=blend(clay,albedo([196,165,138],grit*6),salt*.59)
        joint=albedo([163,149,129],dry*6+fine*9+grit*7)
        z=12.2+np.clip(varied(),-2.6,2.6)*1.04+.52*middle+.30*grain+.24*flecks+.14*fine-.95*pits
        rough=.74+.044*shade+.034*dry+.041*flecks+.04*grit-.056*salt
    else:
        fossil=smooth((noise(83,231)+.65*flecks+.52*fine-1.55)*1.9)
        veins=noise(14,52)+.4*grain
        clay=albedo([190,178,157],shade*6+dry*4+middle*2+grit*4+fine*3+veins*4-12*fossil-11*pits)
        joint=albedo([132,123,108],dry*5+fine*6)
        z=10.7+np.clip(varied(),-2.4,2.4)*.47+.24*middle+.07*grain+.12*grit+.06*fine-.59*pits-.28*fossil
        rough=.67+.027*shade+.02*dry+.038*flecks+.04*grit
    bc=blend(joint,clay,mask)
    soot=smooth(-patch*.56+.18*noise(81,7)-.16)
    bc*=1-.179*soot[...,None]
    bed=5.6+.41*grit+.47*middle+.25*fine
    height=bed+edge*(z-bed)
    rough=rough*mask+(.89+.032*grit)*(1-mask)
    color(folder/'BaseColor.png',bc)
    gray(folder/'Displacement.png',height/20)
    gray(folder/'Surface.png',np.clip(rough,.39,.979))
    gray(folder/'Joint.png',1-mask)

# 分带材质色、微表面粗糙度、裸金属率。
ROWS=[((189,176,153),.68,0),((177,162,135),.71,0),((53,51,48),.46,0),
      ((189,135,72),.37,1),((94,54,32),.49,0),((42,46,45),.36,0),((176,108,67),.42,1),
      ((100,47,40),.78,0),((164,41,28),.38,0),((211,145,43),.39,0),((37,81,60),.44,0),
      ((29,28,27),.75,0),((89,76,61),.84,0),((73,107,44),.56,0),((126,134,55),.59,0),((40,77,42),.62,0)]
def trims(folder):
    global rng
    rng=np.random.default_rng(8834)
    h=224
    x=coords(N)[None,:]; y=coords(h)[:,None]
    rows=[]; params={}
    aging=np.zeros((4096,N),dtype='f')
    for i,name in enumerate(TRIMS):
        rgb,R,M=ROWS[i]
        target=folder/name
        target.mkdir(exist_ok=True)
        def f(a,b):return noise(a,b,h)
        a=f(20,4); b=f(94,19); c=f(470,69); d=f(1012,124)
        fine=rng.standard_normal((h,N),dtype='f')
        stain=f(94,4)+.36*f(364,11)+.52*b+.24*c
        pitting=smooth((-d-.93+fine*.35)*1.85)
        ox=smooth((stain+.46*d+.25*fine-1.13)*1.34)
        bc=albedo(rgb,a*2.7+b*3.1+c*3+fine*1.9)
        z=.08*c+.048*fine
        if i in (0,1):
            bc+=((4*a+2*d-9*pitting-13*ox)[...,None])
            z+=.21*b+.136*d-.67*pitting
            if i==1:
                # 连续棕叶浮雕带。叶瓣、中心珠和边线共用高程。
                u=(x*24)%1-.5; v=(y-.5)*1.8
                radius=np.hypot(u,v*.69)
                flutes=(.5+.5*np.cos(8*np.arctan2(v*.69,u)))**1.6
                z+=2.2*smooth((.48-radius)*5)*flutes+1.19*np.exp(-(radius/.088)**2)
                z+=1.21*np.exp(-((np.abs(v)-.79)/.031)**2)
        elif i in (2,3,5,6,8,9,10):
            metal=i in (3,6)
            brush=f(6,169)
            z=.02*d+.016*fine+.016*brush+.19*ox-.18*pitting
            # 烤漆面剥离更碎，底漆只在局部露出，避免型材上每条细线都重复同一锈斑。
            if i in (2,5,8,9,10):
                chips=1.06*d+.81*c+.57*fine+.36*b+.2*stain+.31*a
                ox=smooth((chips-(2.47 if i==2 else 2.91))*1.35)
                z=.018*d+.013*fine+.007*brush-.16*ox-.04*pitting
            else:
                ox=smooth((.43*a+.56*stain+d*.36+.26*fine-1.12)*1.39)
            bc+=((2.7 if metal else 1.7)*brush)[...,None]
            oxide=(67,104,89) if i==6 else ((88,67,43) if i==3 else ((94,73,56) if i==2 else (87,79,68)))
            bc=blend(bc,albedo(oxide,fine*7+b*7+c*5),ox)
        elif i==4:
            grain=np.sin(384*y+7*a+2*f(7,12))
            bc+=(grain*7+f(14,130)*8)[...,None]
            z+=grain*.10+.108*f(18,158)
        elif i==7:
            twill=np.sin(2*np.pi*(x*756+y*63))*np.sin(2*np.pi*(y*92-x*384))
            z+=.17*twill
            bc+=(twill*10)[...,None]
        elif i==12:
            furrow=f(18,48)+.42*f(62,93)
            bark=smooth((-furrow+.1*a)*1.8)
            z+=.62*furrow-1.04*bark+.19*d
            bc+=(12*furrow-18*bark+8*fine)[...,None]
        elif i>=13:
            veins=np.cos(2*np.pi*(x*136-np.abs(y-.5)*9+.15*b))
            z=.034*c+.067*veins
            bc+=(6*veins+4*c+6*a)[...,None]
        color(target/'BaseColor.png',bc)
        gray(target/'Displacement.png',.5+z/8)
        rows.append(dict(id=name,dir=name,lengthMm=437.5,repeats=1,rangeMm=8,mid=.5))
        aging[i*256:i*256+256]=np.pad(ox,((16,16),(0,0)),mode='edge')
        params[name]=dict(roughness=R,metallic=M,wear=.095,layers=[dict(mask='aging.png',roughness=min(R+.18,.94),metallic=0)])
    gray(folder/'aging.png',aging)
    write(folder/'sheets.json',dict(size=[N,4096],pxPerMeter=512,gutterPx=16,scaleSource='4000 mm bay, 437.5 mm strips',maps=['BaseColor','Displacement'],rows=rows))
    write(folder/'trims.json',dict(atlas='raw',tier='A',cache='../.trim-cache',rows=params))
def pack(key,folder):
    name=key+'_'
    maps=folder/'Maps'
    if key=='Trim':
        maps=maps/'Atlas'
        shutil.copyfile(maps/'UV.json',DEST/'Trim_UV.json')
    else:
        shutil.copyfile(folder/'Maps/PBR.json',DEST/(key+'_PBR.json'))
    for ch,tag in [('BaseColor','BC'),('Displacement','H')]:
        shutil.copyfile((maps if key=='Trim' else folder)/(ch+'.png'),DEST/(name+tag+'.png'))
    v=np.asarray(Image.open(maps/'Normal_DX.png'),dtype='f')/127.5-1
    if key!='Trim':v[:,:,1]*=4000/3600
    v/=np.maximum(np.linalg.norm(v,axis=2,keepdims=True),.01)
    color(DEST/(name+'N.png'),(v+1)*127.5)
    mask=np.stack([np.asarray(Image.open(maps/(c+'.png')),dtype='f')/65535 for c in ('AO','Roughness','Metallic')],axis=2)
    assert .15<mask[:,:,1].mean()<.96 and mask[:,:,0].mean()>.5
    color(DEST/(name+'ORM.png'),mask*255)
def main(args):
    global SKILL
    if args.skill: SKILL=args.skill.resolve()/'scripts'
    DEST.mkdir(exist_ok=True)
    for bin in ('ffmpeg','ffprobe'):
        p=TEMP/'codec/node_modules'/('@'+bin+'-installer')/'win32-x64'
        if p.is_dir():os.environ['PATH']=str(p)+os.pathsep+os.environ['PATH']
    for key in args.only:
        print(key,flush=True)
        folder=TEMP/args.work/key
        if not args.pack:
            folder.mkdir(parents=True,exist_ok=True)
            if key=='Trim':
                if not (folder/'raw').exists():
                    trims(folder)
                    run('trim-sheet.cjs','pack',folder/'sheets.json',folder/'raw')
                run('trim-pbr.cjs',folder/'trims.json',folder/'Maps')
            else:
                tile(folder,key=='Brick')
                run('pbr.cjs','--color',folder/'BaseColor.png','--height',folder/'Displacement.png','--roughness',folder/'Surface.png',
                    '--tier','A','--profile','brick' if key=='Brick' else 'generic','--scale',.005,'--out',folder/'Maps')
        pack(key,folder)
        print(key,'finished',flush=True)
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--skill',type=type(ROOT))
    parser.add_argument('--only',nargs='+',default=['Brick','Stone','Trim'])
    parser.add_argument('--work',default='pbr-'+str(int(time.time())))
    parser.add_argument('--pack',action='store_true')
    main(parser.parse_args())
