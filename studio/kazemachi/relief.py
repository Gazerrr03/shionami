# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5", "pillow==13.0.0"]
# ///
"""Make an orthographic relief and section cuts straight from the walkable data.

The atlas and meshes share east/north axes and metres. Orthographic views
stream through bounded tiles. The small C++ triangle pass requires clang++
or g++, and the output is an offline companion, independent of Blender.
"""
from argparse import ArgumentParser
from collections import Counter
from ctypes import CDLL, c_float, c_int, c_void_p
from functools import lru_cache
from hashlib import sha256
from math import ceil, cos, sin
from pathlib import Path
from subprocess import run
from time import monotonic
import json
import os
import sys

import numpy as np
from PIL import Image
from edition import location
from kit import WORK, VERT

FOLDER = WORK / 'fieldbook'
# (west, north, east, south) and (west clip along Y, top Z, end Y,
# bottom Z, section plane X, visible depth behind plane).
BOUNDS = (-776., 604., 520., -740.)
LINES = dict(
    machi=(-166.,129.,496.,-4.,-122.,77.),
    nishi=(-148.,66.,166.,-4.,-602.,67.),
    shima=(-694.,51.,-520.,-4.,33.,44.),
)
LAYERS = set(('shell covers trim ridge treeFar woods garden terrain water roads coast '
              'street boats landmark tram transit transport backdrop props craft flags').split())


def library():
    path=Path(__file__).with_suffix('.cpp')
    digest=sha256(path.read_bytes()).hexdigest()[:15]
    binary=FOLDER/('relief-'+digest+('.dylib' if sys.platform=='darwin' else '.so'))
    if not binary.exists():
        tmp=binary.with_suffix('.pending'+str(os.getpid()))
        run([os.environ.get('CXX','c++'),'-std=c++17','-O3','-fPIC',
             '-dynamiclib' if sys.platform=='darwin' else '-shared', str(path), '-o', str(tmp)],check=True)
        tmp.replace(binary)
    lib=CDLL(str(binary))
    lib.field.argtypes=[c_int,c_int]+[c_float]*5
    lib.field.restype=c_void_p
    lib.render.argtypes=[c_void_p,c_void_p,c_int,c_int,c_void_p,c_int]
    lib.sheet.argtypes=[c_void_p,c_void_p]+[c_int]*5
    lib.contour.argtypes=[c_void_p,c_void_p,c_int,c_int]
    lib.drop.argtypes=[c_void_p]
    for name in ['render','sheet','drop','contour']: getattr(lib,name).restype=None
    return lib


class Print:
    def __init__(self):
        self.data=location()
        self.api=library()
        self.world=w=json.loads((self.data/'world.json').read_text())
        self.rev=json.loads((self.data/'map.json').read_text())['revision']
        self.tiles=[]
        corners=[]
        self.count=Counter()
        files={}
        for r in w['instances']:
            key,x,y,z,a,sx,sy,sz,layer,_,joint=r
            if layer not in LAYERS and layer not in ('doors','furniture'): continue
            if layer=='woods' and key.startswith('copse/') and key+'/outline' in w['meshes']:
                key+='/outline'
            if layer=='garden' and (key.startswith(('tide/hamayu/','tide/dune/','pot/')) or max(sx,sy,sz)<.54):
                continue
            if layer=='craft' and key.startswith(('roji/','facade/','life/','case/')):continue
            if layer=='props' and key.startswith(('arcade/','tide/oki/submerged-','stair/')):continue
            if joint.endswith('#wake'):continue
            name,start,num,count,box=w['meshes'][key]
            file=self.data/(name+'.kz')
            if name not in files:files[name]=file.stat().st_size
            assert start+num*VERT.itemsize+count*12<=files[name] and start%4==0
            c,s=cos(a),sin(a)
            u,v,h,p,q,g=box
            mx=(p+u)*.5*sx
            my=(q+v)*.5*sy
            a0,b0=x+c*mx-s*my,y+c*my+s*mx
            dx,dy=abs(sx*(p-u))*.5,abs(sy*(q-v))*.5
            extent=(abs(c)*dx+abs(s)*dy,abs(s)*dx+abs(c)*dy)
            corners.append((a0-extent[0],b0-extent[1],z+min(h*sz,g*sz),a0+extent[0],b0+extent[1],z+max(h*sz,g*sz)))
            self.count[layer]+=count
            code=1 if layer in ('treeFar','woods','garden') else 2 if layer=='covers' else 3 if layer in ('roads','terrain','coast') or key.startswith('ridge/') else 4 if layer in ('doors','furniture') else 5 if layer=='boats' else 0
            self.tiles.append((name,start,num,count,(c_float*7)(x,y,z,a,sx,sy,sz),code))
        self.box=np.array(corners,dtype='f').T
        print(len(self.tiles),'instances',sum(self.count.values()),'triangles',flush=True)

    @lru_cache(None)
    def blob(self,name):
        return np.memmap(self.data/(name+'.kz'),mode='r',dtype='u1')

    def crop(self,x0,y0,x1,y1,plane,depth):
        x,y,z,u,v,w=self.box
        if depth>0:
            return np.flatnonzero((x<=plane+.01)&(u>=plane-depth-.01)&(y<=x1)&(v>=x0)&(z<=y0)&(w>=y1))
        return np.flatnonzero((x<=x1)&(u>=x0)&(y<=y0)&(v>=y1))

    def plate(self,bounds,scale=4,samples=2,tile=1056):
        x1,y1,x2,y2,*view=bounds
        plane,depth=view or [0,0]
        width,height=round((x2-x1)*scale),round((y1-y2)*scale)
        pic=Image.new('RGB',(width,height))
        contour=np.empty(width,dtype='f') if depth else None
        margin=0 if depth else ceil(24*scale)
        tile=min(tile,ceil(2200/samples))
        for y in range(0,height,tile):
            for x in range(0,width,tile):
                w,h=min(tile,width-x),min(tile,height-y)
                left,top=x1+(x-margin)/scale,y1-(y-margin)/scale
                right,bottom=x1+(x+w+margin)/scale,y1-(y+h+margin)/scale
                z=self.api.field((w+2*margin)*samples,(h+2*margin)*samples,left,top,scale*samples,plane,depth)
                try:
                    for i in self.crop(left,top,right,bottom,plane,depth):
                        name,start,n,f,matrix,kind=self.tiles[i]
                        if not depth and kind==4: continue
                        self.api.render(z,self.blob(name).ctypes.data+start,n,f,matrix,kind)
                    out=np.empty((h,w,3),dtype='u1')
                    self.api.sheet(z,out.ctypes.data,margin*samples,margin*samples,w,h,samples)
                    pic.paste(Image.fromarray(out),(x,y))
                    if depth and not y:
                        assert h==height
                        self.api.contour(z,contour[x:].ctypes.data,w,samples)
                finally:
                    self.api.drop(z)
            if not depth:print('Plan',y+h,'/',height,flush=True)
        if depth: pic.info['section']=[round(float(z),2) for z in contour]
        return pic


def export(name,pic,folder):
    tmp=folder/(name+'.tmp')
    pic.save(tmp,'WEBP',quality=94,method=5)
    dest=folder/(name+'.webp')
    tmp.replace(dest)
    print(name,pic.size,round(dest.stat().st_size/1e6,3),'MB',flush=True)


if __name__=='__main__':
    parser=ArgumentParser()
    parser.add_argument('--sketch',action='store_true')
    parser.add_argument('--plates',nargs='+',default=['map',*LINES],choices=['map',*LINES])
    args=parser.parse_args()
    FOLDER.mkdir(exist_ok=True,parents=True)
    start=monotonic()
    printer=Print()
    folder=FOLDER/('sketch' if args.sketch else printer.rev[:16])
    folder.mkdir(exist_ok=True)
    records={}
    for name in args.plates:
        if name=='map':
            pic=printer.plate(BOUNDS,1 if args.sketch else 4,1 if args.sketch else 2)
        else:
            pic=printer.plate(LINES[name],2 if args.sketch else (12 if name=='shima' else 7),2)
        if name in LINES:records[name]=pic.info['section']
        export(name,pic,folder)
        del pic
    manifest=folder/'plates.json'
    old=json.loads(manifest.read_text()) if manifest.exists() else {}
    if old.get('revision')==printer.rev:records={**old.get('contours',{}),**records}
    manifest.write_text(json.dumps(dict(revision=printer.rev,bounds=BOUNDS,sections=LINES,contours=records)))
    print(folder,round(monotonic()-start,2),'s')
