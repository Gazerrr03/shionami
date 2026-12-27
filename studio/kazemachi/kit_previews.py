# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5", "pillow==13.0.0", "embreex==4.4.0.post1"]
# ///
"""Orthographic proof sheets for native collection assets.

Walk geometry once for each reusable assembly, then sample two actual UV
atlases in an offline Embree turntable. No live viewport or GPU is needed.
The transparent proof images become Blender asset previews. Film frames
always use the separate Cycles path.
"""
from argparse import ArgumentParser
from functools import lru_cache
from hashlib import sha256
from pathlib import Path
from os import replace
import json
import time
import numpy as np
from PIL import Image
from embreex.rtcore_scene import EmbreeScene
from embreex.mesh_construction import TriangleMesh
from kit import VERT
from kit_index import catalogue, rot, PREVIEWS, DATA


@lru_cache(None)
def blob(name):
    return np.memmap(DATA/(name+'.kz'), mode='r', dtype='u1')


@lru_cache(2)
def image(name):
    with Image.open(DATA/(name+'.png')) as im:
        return np.asarray(im)


def sample(name, uv):
    tex = image(name)
    h,w = tex.shape[:2]
    x = np.clip((uv[:,0]*w).astype('i'),0,w-1)
    y = np.clip(((1-uv[:,1])*h).astype('i'),0,h-1)
    return tex[y,x].astype('f')*(1/255.)


def geometry(kit, meshes):
    points, uv, colors, indices = [], [], [], []
    offset=0
    for key,x,y,z,a,sx,sy,sz,layer,tag in kit['parts']:
        name,start,n,f,_=meshes[key]
        v=np.frombuffer(blob(name),dtype=VERT,count=n,offset=start)
        p=np.asarray(v['p'] @ (rot(a)*[sx,sy,sz]).T + [x,y,z],dtype='f')
        points.append(p)
        uv.append(v['uv'])
        colors.append(v['c'])
        tri=np.frombuffer(blob(name),dtype='<i4',count=f*3,offset=start+n*VERT.itemsize).reshape(-1,3)
        indices.append(tri+offset)
        offset+=n
    return [np.concatenate(a) for a in (points,uv,colors,indices)]


def unit(x):
    v=np.asarray(x,dtype='f')
    return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1.e-8)


def photograph(kit, meshes, pixels):
    xyz, st, pigment, tri = geometry(kit,meshes)
    scene=EmbreeScene()
    mesh=TriangleMesh(scene, xyz, tri)
    shelf=kit['category']
    if shelf=='H':
        look=unit([1.,1.528,.828])
    elif shelf=='E':
        look=unit([-.61,-1.,1.33])
    elif shelf=='V':
        look=unit([.621,-.822,.97])
    elif kit['source'].endswith('/inlay'):
        look=unit([.13,-.26,1.])
    elif shelf=='D':
        look=unit([.493,-1.,.806])
    elif shelf in ('J','K','L','M'):
        look=unit([.526,-1.,.343])
    else:
        look=unit([.527,-1.,.512])
    right=unit(np.cross([0.,0.,1.],look))
    up=unit(np.cross(look,right))
    basis=np.stack([right,up,look])
    camera=xyz @ basis.T
    lo,hi=camera.min(0),camera.max(0)
    span=float(max(hi[:2]-lo[:2]))*1.163
    center=[.5*(lo[0]+hi[0]),.5*(lo[1]+hi[1])-.028*span,hi[2]+span]
    origin=np.asarray(center,dtype='f') @ basis
    floor=float(xyz[:,2].min())
    eps=span*.000043
    size=pixels*2
    result=np.zeros((size,size,4),dtype='u1')
    sun=unit([-1.,-1.64,3.21] if shelf!='H' else [.15,1.4,2.53])
    lamps=[sun,unit([*sun[:2],.711]),unit(sun+[.116,.009,0]),
           unit(sun+[-.024,.138,0]),unit(sun+[-.126,-.039,0])]
    axis=(np.arange(size,dtype='f')+.5)/size-.5
    # Sparse strips keep the memory cost independent of a large proof size.
    for start in range(0,size,80):
        x,y=np.meshgrid(axis,-axis[start:start+80])
        p=origin+(x.reshape(-1,1)*right + y.reshape(-1,1)*up)*span
        d=np.broadcast_to(-look,p.shape).copy()
        hit=scene.run(p,d,query='INTERSECT',output=1)
        fg=hit['primID']>=0
        rgba=result[start:start+80].reshape(-1,4)
        if np.any(~fg):
            foot=p[~fg]
            foot-=(foot[:,2:]-floor-eps)/look[2]*look
            shade=np.zeros(len(foot),dtype='f')
            for ray in lamps:
                dist=scene.run(foot,np.broadcast_to(ray,foot.shape).copy(),query='DISTANCE')
                shade+=np.clip(1.-dist/span,0,1)
            edge=np.maximum(np.abs(x.ravel()[~fg]),np.abs(y.ravel()[~fg]))
            fade=np.minimum(1,(.5-edge)*12)
            rgba[~fg,:3]=[40,68,82]
            rgba[~fg,3]=np.minimum(111,shade*21*fade)
        if not np.any(fg):continue
        f=tri[hit['primID'][fg]]
        bary=np.stack([hit['u'][fg],hit['v'][fg]],axis=1)
        bary=np.column_stack([1.-bary.sum(axis=1),bary])
        weights=bary[...,None]
        col=(pigment[f,:3].astype('f')*weights).sum(axis=1)*(1/255.)
        uv=(st[f]*weights).sum(axis=1)
        tag=pigment[f[:,0],3]
        n=unit(hit['Ng'][fg])
        n[(n@look)<0]*=-1.
        point=p[fg]-look*hit['tfar'][fg,None]
        ray=np.broadcast_to(sun,point.shape).copy()
        shadow=scene.run(point+eps*n,ray,query='DISTANCE')
        facing=np.clip(n@sun,0,1)
        lit=facing*np.where(shadow>span*4,1.,.099)
        tilt=np.clip(n[:,2]+.047,0.,1.)
        fill=np.array([.462,.534,.718],'f')+tilt[:,None]*np.array([.231,.233,.218],'f')
        lighting=fill+lit[:,None]*np.array([.872,.738,.542],'f')
        texture=tag<16
        if np.any(texture):
            j=tag[texture]
            xy=np.column_stack([j%4,3-j//4])
            col[texture]*=sample('surfaces',.25*(xy+.003+.994*(uv[texture]%1)))*1.069
        signs=(tag==16)|(tag==20)
        if np.any(signs):
            col[signs]*=sample('lettering',uv[signs])
            lighting[signs]*=1.41
        col*=np.sqrt(lighting)
        col[(tag==17)|(tag==22)]*=1.235
        col[tag==21]*=1.12
        panes=(tag==18)|(tag==23)
        col[panes]=col[panes]*.559+[.112,.175,.239]+np.clip(uv[panes,1:],0,1)*.134
        col[tag==25]=[.536,.77,.865]
        rgba[fg,:3]=np.clip(col*255.,0,255.)
        rgba[fg,3]=255
    assert mesh is not None and np.any(result[:,:,3]==255)
    return Image.fromarray(result).resize((pixels,pixels),Image.Resampling.LANCZOS)


if __name__=='__main__':
    parser=ArgumentParser()
    parser.add_argument('codes',nargs='*')
    parser.add_argument('--size',type=int,default=384)
    parser.add_argument('--folder',type=Path,default=PREVIEWS)
    args=parser.parse_args()
    rev=json.loads((DATA/'map.json').read_text())['revision']
    w=json.loads((DATA/'world.json').read_text())
    book=catalogue(w,rev)
    folder=args.folder
    folder.mkdir(parents=True,exist_ok=True)
    key=sha256((rev+str(args.size)+json.dumps(book,sort_keys=True)).encode())
    key.update(Path(__file__).read_bytes())
    ticket=folder/'revision'
    if ticket.exists() and ticket.read_text()!=key.hexdigest():
        raise SystemExit('The recipe changed. Start a new proof folder.')
    ticket.write_text(key.hexdigest())
    then=time.monotonic()
    for a in book['assets']:
        code=a['code']
        if args.codes and code not in args.codes:continue
        out=folder/(code+'.png')
        if out.exists():continue
        im=photograph(a,w['meshes'],args.size)
        tmp=out.with_suffix('.part')
        im.save(tmp,format='PNG')
        replace(tmp,out)
        print(code,a['title'],a['faces'],round(time.monotonic()-then,1),flush=True)
