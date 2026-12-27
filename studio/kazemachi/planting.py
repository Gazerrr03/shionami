"""Final planting pass, after the houses, service wings and gardens are installed.

All clearances use the occupied parcel, including its rotation, and every
visible level of the same plant. Distances are in physical metres.
"""
from collections import defaultdict, Counter
from math import sin, cos, hypot, floor, pi
from pathlib import Path
import json
import subprocess

import numpy as np
from scipy.spatial import ConvexHull

from kit import VERT, rotpt, rnd
from canopy import windows
from packing import TRIANGLE


# Local walls, roof overhangs and ridge/soffit limits for annexes outside the main hall.
BUILDINGS={
    'estate': [
        (-12.94,12.94,1.68,12.94,8.3), (-11.06,-5.26,-1.99,1.82,4.9),
        (-24.92,-15.12,-9.54,5.92,6.76), (16.22,23.8,3.48,11.08,5.7),
        (12.74,16.38,7.28,9.1,3.72), (-25.02,-16.62,7.19,13.95,5.88),
        (-27.32,-26.68,-15.46,16.02,2.1),(26.68,27.32,-15.46,16.02,2.1),
        (-27.,27.,15.55,16.21,2.1),(-27.,27.,-15.64,-14.98,2.1)],
    'clinic':[(13.99,21.6,-.11,8.6,5.16),(17.15,21.6,8.44,13.5,5.16)],
    'boatworks':[(-11.25,1.25,-7.34,13.7,6.38)],
    'shrine':[(-8.18,8.18,2.28,13.95,7.5)]}


# Overhangs start above knee-high planting. Keep azaleas under the eaves.
CANOPIES={'estate':[(14.99,25.05,2.48,12.08,6.16)]}


def envelopes(world):
    yield from windows(world)
    # Eave setbacks have already been solved against the neighbouring roof.
    # Use each finished roof, including asymmetric clipping and lot scale.
    for key,x,y,z,a,sx,sy,sz,layer,tag,_ in world['instances']:
        if layer!='ridge' or not key.startswith('house/'):continue
        l,b,base,u,v,high=world['meshes'][key][4]
        origin=rotpt(((l+u)*sx*.5,(b+v)*sy*.5,base*sz),a,(x,y,z))
        yield 'roof/'+tag,origin,a,(u-l)*sx,(v-b)*sy,(high-base)*sz
    for site in world['precincts']:
        tag,kind,origin,a=site['id'],site['kind'],site['center'],site['yaw']
        if kind=='shrine' and tag.endswith('_-100'):continue  # detached garden, see sacred.shrine
        for x0,x1,y0,y1,h in BUILDINGS.get(kind,()):
            yield tag,rotpt(((x0+x1)/2,(y0+y1)/2,0),a,origin),a,x1-x0,y1-y0,h
        for x0,x1,y0,y1,h in CANOPIES.get(kind,()):
            yield tag,rotpt(((x0+x1)/2,(y0+y1)/2,3.02),a,origin),a,x1-x0,y1-y0,h-3.02
        if kind in ('orchard','farm'):
            # Same market pavilion as gardens.orchard, in its parcel frame.
            cx=-16.296 if site.get('marketWidth',0)>28 else -10.267
            if 'marketWidth' not in site:
                offerings=[r for r in world['instances'] if r[0]=='goods/market' and r[9]==tag]
                if offerings:
                    cx=np.mean([(r[1]-origin[0])*cos(a)+(r[2]-origin[1])*sin(a) for r in offerings])-.2005
            yield tag,rotpt((cx,7.943,0),a,origin),a,10.368,7.272,4.35
        if site.get('elevator'):
            e=site['elevator']
            yield tag,rotpt((1.75,0,0),a,e['door']),a,3.65,3.10,e['rise']*e['count']+.5


def read(folder,spec):
    name,offset,n,t,_=spec
    with (folder/(name+'.kz')).open('rb') as stream:
        stream.seek(offset)
        return np.fromfile(stream,VERT,n),np.fromfile(stream,TRIANGLE,t)


def wall_index(shapes):
    cell=22
    index=defaultdict(list)
    for tag,(x,y,z),a,w,d,h in shapes:
        radius=hypot(w,d)*.5+13
        for i in range(floor((x-radius)/cell),floor((x+radius)/cell)+1):
            for j in range(floor((y-radius)/cell),floor((y+radius)/cell)+1):
                index[i,j].append((x,y,z,cos(a),sin(a),w*.5,d*.5,h,not tag.startswith(('site-','roof/')),tag.startswith('roof/')))
    return cell,index


def clear_walls(folder,world):
    cell,index=wall_index(envelopes(world))
    meshes=world['meshes']
    profiles={}
    def profile(key):
        if key not in profiles:
            points=read(folder,meshes[key])[0]['p'][:,:2]
            profiles[key]=points[ConvexHull(points).vertices]
        return profiles[key]

    counts=Counter()
    for r in world['instances']:
        if not r[0].startswith(('pot/','bush/','ivy/')):continue
        key,px,py,pz,a,sx,sy,sz,layer=r[:9]
        root=key
        l,b,low,u,v,high=meshes[root][-1]
        reach=max(-l,-b,u,v)*max(sx,sy)*1.56+.4
        # Reserve horizontal room for the wind animation, too.
        pad=.067+.104*max(sx,sy)
        walls=[]
        for x,y,z,c,s,A,B,H,trim,roof in index.get((floor(px/cell),floor(py/cell)),()):
            if trim and key.startswith('bush/'):
                # The rear sill, splash apron and stone plinth project beyond
                # the structural footprint, particularly on deep lots.
                A+=.186
                B+=.186
            if pz+low*sz>z+H+.2 or pz+high*sz<z-.06:continue
            if abs((px-x)*c+(py-y)*s)>A+reach or abs((py-y)*c-(px-x)*s)>B+reach:continue
            walls.append((x,y,c,s,A,B))
        if not walls:continue
        hull=profile(root)
        def fit(X,Y):
            scale=1.
            for x,y,c,s,A,B in walls:
                U,V=(X-x)*c+(Y-y)*s,(Y-y)*c-(X-x)*s
                du,dv=min(A,max(-A,U))-U,min(B,max(-B,V))-V
                d=hypot(du,dv)
                if d<=pad:return 0.
                if d>reach:continue
                dx,dy=(c*du-s*dv)/d,(s*du+c*dv)/d
                length=(hull@[(dx*cos(a)+dy*sin(a))*sx,(dy*cos(a)-dx*sin(a))*sy]).max()
                if length>0:scale=min(scale,(d-pad)/length)
            return float(scale)
        k=fit(px,py)
        if k>=1:continue
        score,X,Y=k,px,py
        # Only re-seat narrow or embedded specimens. Stay on the original
        # strip of soil and prefer preserving the root over tiny improvements.
        if k<.53:
            for offset in (.16,.32,.48,.68,.89,1.08):
                if k>=.36 and offset>.49:break
                for theta in range(16):
                    u,v=px+offset*cos(theta*pi/8),py+offset*sin(theta*pi/8)
                    f=fit(u,v)
                    if f-.22*offset>score or (not k and f>0):
                        score,k,X,Y=f-.22*offset,f,u,v
        if k<=0:raise ValueError(('No exterior planting pocket',r))
        r[1:3]=rnd((X,Y))
        r[5:8]=rnd((sx*k,sy*k,sz*k),5)
        counts[root.split('/')[0]]+=1
        if (X,Y)!=(px,py):counts['reseated']+=1
    return counts

def grades(world,nav,radii):
    # Include terrain that may be temporarily blocked by the previous stock.
    terrain={k:v for k,v in nav.items() if not k.startswith('tree/')}
    data=dict(world={k:world[k] for k in ('instances','houses','meshes')},nav=terrain,radii=radii)
    output=subprocess.run(['node',str(Path(__file__).with_name('plant_ground.mjs'))],
                          input=json.dumps(data,separators=(',',':')).encode(),
                          stdout=subprocess.PIPE,check=True)
    return {int(k):v for k,v in json.loads(output.stdout).items()}


def settle(folder,world,nav):
    from plant_roots import ground_roots
    from saplings import install
    from canopy import Nursery
    from garden_stock import plant_gardens
    counts=clear_walls(folder,world)
    print('Planting bed setbacks',dict(counts))
    meshes=world['meshes']
    records=world['instances']
    # Placement recipes include legacy scales from the film. Height is a
    # preference for choosing stock, never a transform in the finished town.
    target={i:meshes[r[0]][4][5]*r[7] for i,r in enumerate(records)
            if r[8] in ('trees','woods') and r[0].startswith('tree/')}
    forms=install(folder,world,nav)
    trees=Nursery(forms,folder,world,nav,read,envelopes(world))
    trees.plan(records)
    print('Root adjustments',ground_roots(folder,world,nav))
    grade=grades(world,nav,trees.radii)
    counts=trees.choose(records,target,grade)
    print('Garden stock',dict(plant_gardens(trees,folder,world,nav,read)))
    unplanted=set()
    for i,profiles in grade.items():
        breadth,low,high,_=profiles[0]
        r=records[i]
        key=r[0]
        if key.startswith('tree/'):continue
        z0,z1=meshes[key][4][2::3]
        scale=r[7]
        if key.startswith('ivy/'):
            # Trailing shoots on the outside of terrace coping.
            scale=min(scale,(high+2.035)/z0)
            if scale<.26:
                # A rail at head height has no room for a suspended vine.
                unplanted.add(i)
                counts['tight rail']+=1
                continue
        else:
            # Raised beds and road verges: use the lowest adjacent pavement,
            # including the lower end of a slope, not the centre of the tile.
            proposals=[]
            for width,l,_,_ in profiles:
                h=scale if l is None else min(scale,(1.29+l)/z1)
                if h>.26:proposals.append((width*h,width,h))
            if not proposals:
                # Avoid scattering over the unsupported edge of a stair.
                unplanted.add(i)
                counts['exposed lip']+=1
                continue
            _,width,scale=max(proposals)
            scale=min(scale,width*r[7])
        if scale<r[7]:
            counts[key.split('/')[0]]+=1
            r[5:8]=rnd([v*scale/r[7] for v in r[5:8]],5)
    records[:]=[r for i,r in enumerate(records) if i not in unplanted]
    world['stats'].update(parts=len(meshes),instances=len(records),
                          unique_triangles=sum(v[3] for v in meshes.values()),
                          triangles=sum(meshes[r[0]][3] for r in records))
    print('Crown and verge clearance',dict(counts))
