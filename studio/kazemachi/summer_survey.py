"""Sweep a small array of lens rays through every camera position at 60 Hz.

Work in instance space. A single BVH for a component covers all its positions,
including the ship and the cable car. Field of view and roll follow the take.
"""
import json
import subprocess
import sys
import numpy as np
from scipy.spatial.transform import Rotation
from embreex.rtcore_scene import EmbreeScene
from embreex.mesh_construction import TriangleMesh

import framing
from framing import axes, Stage
from kit import WORK
from summer_location import location, playback


def poses(world,take,records):
    moving=[i for i,r in enumerate(records) if r[-1]]
    if not moving:return {}
    request=dict(pose=[records[i] for i in moving],world=str(world/'world.json'),sky=take['sky'],
                 tracks=take['tracks'],eye=take.get('eye'),offsets=take['offsets'])
    raw=subprocess.check_output(['node',str(playback()/'kazemachi/summer_bake.mjs')],input=json.dumps(request).encode())
    n=int(np.frombuffer(raw,dtype='<i4',count=1)[0])
    indices=np.frombuffer(raw,dtype='<i4',count=n,offset=4)
    frames=np.frombuffer(raw,dtype='<f4',offset=4*(n+1)).reshape(len(take['tracks']),n,6)
    return {moving[j]:frames[:,k] for k,j in enumerate(indices)}


def glass(shot):
    points=[]
    directions=[]
    u=np.array([-1.,-.5,0.,.5,1.])
    for p,q,l,f,t,roll in shot['tracks']:
        points.append(p)
        c,s=np.cos(roll),np.sin(roll)
        coordinates=np.array([(x*17.5/l,y*9.95/l,1) for x in u for y in u])
        directions.append(coordinates@[[c,s,0],[-s,c,0],[0,0,1]]@axes(p,q))
    return np.array(points),np.array(directions)


def survey(stage,folder,take):
    eyes,rays=glass(take)
    for a in stage.world['actors']:a['offset']+=take['offsets'].get(a['id'],0)
    sample=take['tracks'][::14]+[take['tracks'][-1]]
    cast=stage.cast([(p,q,l,t) for p,q,l,f,t,r in sample],take['reach'])
    for a in stage.world['actors']:a['offset']-=take['offsets'].get(a['id'],0)
    movers=poses(folder,take,cast)
    near=.45
    centre=eyes.mean(axis=0)
    sphere=np.linalg.norm(eyes-centre,axis=1).max()+near
    best=np.full(rays.shape[:2],1.e7)
    obstacle=np.full(best.shape,-1,dtype='i')
    shapes=0
    for i,rec in enumerate(cast):
        k,x,y,z,a,sx,sy,sz,layer,zone,actor=rec
        if actor=='liner#wake':continue
        bounds=stage.spec[k][4]
        if i in movers:
            track=movers[i]
            loc=track[:,:3]
            angles=track[:,3:]
            if (np.linalg.norm(loc-centre,axis=1).min()>sphere+max(sx,sy,sz)*max(map(abs,bounds))*1.74):
                continue
        else:
            loc=(x,y,z)
            px,py,pz,r=framing.sphere(rec,bounds)
            if np.linalg.norm(centre-[px,py,pz])>sphere+r:continue
            angles=np.tile((0.,0.,a),(len(eyes),1))
        rot=Rotation.from_euler('xyz',angles).as_matrix()/np.array([sx,sy,sz])
        origin=np.einsum('ij,ijk->ik',eyes-loc,rot)
        padding=near/np.array([sx,sy,sz])
        keep=np.flatnonzero(((origin>bounds[:3]-padding)&(origin<bounds[3:]+padding)).all(axis=1))
        if not len(keep):continue
        v,faces=stage.mesh(k)
        scene=EmbreeScene()
        mesh=TriangleMesh(scene,v['p'].copy(),faces.astype('i'))
        starts=np.repeat(origin[keep],rays.shape[1],axis=0)
        dirs=(rays[keep]@rot[keep]).reshape(-1,3)
        hits=scene.run(starts.astype('f'),dirs.astype('f'),query='DISTANCE').reshape(len(keep),-1)
        closer=hits<best[keep]
        obstacle[keep]=np.where(closer,i,obstacle[keep])
        best[keep]=np.where(closer,hits,best[keep])
        shapes+=1
    bad=[]
    for q in range(len(eyes)):
        centre=best[q,12]
        minimum=best[q].min()
        if centre<.14 or minimum<.088 or (best[q]<.20).sum()>=9:
            which=obstacle[q,best[q].argmin()]
            if not bad or bad[-1][1]!=q-1 or bad[-1][2]!=cast[which][0]:
                bad.append([q,q,cast[which][0],1.,1.,0])
            row=bad[-1]
            row[1]=q
            row[3]=round(min(row[3],minimum),4)
            row[4]=round(min(row[4],centre),4)
            row[5]=max(row[5],int((best[q]<.2).sum()))
    print(take['slug'],len(eyes),shapes,round(float(best.min()),4),
          round(float(best[:,12].min()),4),bad,flush=True)
    return len(bad)


if __name__=='__main__':
    framing.DATA=location()
    stage=Stage(framing.read())
    folder=WORK/'summer/reel'
    selected=sys.argv[1:] or [x['slug'] for x in json.loads((folder/'edit.json').read_text())]
    count=sum(survey(stage,framing.DATA,json.loads((folder/(key+'.json')).read_text())) for key in selected)
    if count:sys.exit(str(count)+' close approaches')
