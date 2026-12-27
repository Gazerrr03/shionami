"""Pool identical corners per part. Clean same-facing overlaps, then pool exact corner data.

The modeller writes 24 bytes for every corner of a face and Blender can
reuse loop indices directly. Join only bit-identical vertices, after AO,
window orientation, tinting and final UV remapping. Keep the boundaries of
glass panes separate for the game's local facade pass.
"""
from collections import defaultdict
import os

import numpy as np

from kit import VERT, GLASS, SCREEN, CRYSTAL
from greetings import measure, seams, index_rig

CORNER=np.dtype(('V',VERT.itemsize))
TRIANGLE=np.dtype(('<u4',(3,)))


def coalesce(vertices,triangles,rig=None):
    if len(vertices)<36:return vertices,triangles
    # View the complete record as one key. In particular, two coincident
    # edges with different normals in the procedural tile UV still split.
    _,first,back=np.unique(vertices.view(CORNER),return_index=True,return_inverse=True)
    if len(first)==len(vertices):return vertices,triangles
    ids=first[back.reshape(-1)]
    if rig:
        gates=seams(rig,len(vertices))
        edges=np.flatnonzero(gates[ids]!=gates)
        ids[edges]=edges
    panes=np.isin(vertices['c'][:,3],[GLASS,SCREEN,CRYSTAL])
    ids[panes]=np.flatnonzero(panes)
    corners=ids[triangles]
    repeated=((corners[:,0]==corners[:,1])|(corners[:,1]==corners[:,2])|(corners[:,0]==corners[:,2]))
    if repeated.any():
        # A few decorative fans taper to one point. Preserve their original
        # edge indices so a Blender edge always has two distinct endpoints.
        keep=triangles[repeated].ravel()
        ids[keep]=keep
    order=np.zeros(len(vertices),dtype=bool)
    order[ids]=True
    lookup=np.cumsum(order,dtype='<u4')-1
    if rig:index_rig(rig,order)
    output=vertices[order]
    remap=lookup[ids][triangles]
    # Check each source vertex (including unused boundary points), and
    # each loop's path into the new table before handing it to either renderer.
    assert np.array_equal(output[lookup[ids]].view(CORNER),vertices.view(CORNER))
    assert np.array_equal(np.flatnonzero(order)[remap],ids[triangles])
    return output,remap


def clean(v,t):
    # Canonicalise only cyclic permutations. Keep the reverse side, and
    # never compare across objects or mutually exclusive levels of detail.
    p=v['p'].astype('f8')
    a,b,c=p[t].transpose((1,0,2))
    area=np.linalg.norm(np.cross(b-a,c-a),axis=1)*.5
    valid=area>1.e-10
    pos=np.round(p,6)
    pos[pos==0.]=0.
    _,idx=np.unique(pos.view('V24').ravel(),return_inverse=True)
    q=idx.reshape(-1)[t[valid]]
    key=np.take_along_axis(q,(np.argmin(q,axis=1)[:,None]+np.arange(3))%3,axis=1)
    _,first=np.unique(np.ascontiguousarray(key,dtype='<u4').view('V12'),return_index=True)
    return t[valid][np.sort(first)],int((~valid).sum()),len(q)-len(first)


def pack(source,world,target=None):
    meshes=world['meshes']
    rigs=world['expressionRigs']={}
    target=target or source
    target.mkdir(exist_ok=True,parents=True)
    groups=defaultdict(list)
    for key,spec in meshes.items():
        groups[spec[0]].append((key,spec))
    before=after=old=new=0
    removed=world['cleaned']={}
    for pack,specs in sorted(groups.items()):
        name=pack+'.kz'
        path=target/(name+'.corners')
        with (source/name).open('rb') as f,path.open('wb') as g:
            for key,spec in sorted(specs,key=lambda r:r[1][1]):
                _,offset,n,faces,_=spec
                f.seek(offset)
                v=np.fromfile(f,VERT,n)
                t=np.fromfile(f,TRIANGLE,faces)
                assert len(t)==faces and len(v)==n and t.max()<n,(pack,offset,n,faces)
                rig=measure(v,key)
                t,small,duplicate=clean(v,t)
                if small or duplicate:
                    assert len(t)>0,key
                    removed[key]=[small,duplicate]
                spec[3]=len(t)
                corners,indices=coalesce(v,t,rig)
                if rig:rigs[key]=rig
                spec[1]=g.tell()
                spec[2]=len(corners)
                corners.tofile(g)
                indices.tofile(g)
                old+=n
                new+=len(corners)
            before+=os.fstat(f.fileno()).st_size
            after+=g.tell()
        path.replace(target/name)
    print(f'Corner pooling {old:,} to {new:,}. Packed {before:,} to {after:,} bytes ({100*(1.-after/before):.1f}% smaller).')
    world['stats']['unique_triangles']=sum(v[3] for v in meshes.values())
    world['stats']['triangles']=sum(meshes[r[0]][3] for r in world['instances'])
    heads=sum(r[0] in rigs for r in world['instances'])
    print(f'Neck and eyelid measurements for {heads} townsfolk, {len(rigs)} rigs.')
    return old,new


if __name__=='__main__':
    import argparse,json
    from edition import location,digest
    from kit import json_dump
    import shutil
    from pathlib import Path
    cli=argparse.ArgumentParser(description='Verify packed corner indices in a separate copy')
    cli.add_argument('dest',type=Path)
    args=cli.parse_args()
    folder=location()
    args.dest.mkdir(exist_ok=False,parents=True)
    for path in folder.iterdir():
        if path.suffix in ('.json','.png'):shutil.copyfile(path,args.dest/path.name)
    world=json.loads((folder/'world.json').read_text())
    pack(folder,world,args.dest)
    json_dump(args.dest/'world.json',world)
    sheet=json.loads((folder/'map.json').read_text())
    sheet['revision']=digest(args.dest)
    json_dump(args.dest/'map.json',sheet)
