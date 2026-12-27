"""Occupied volumes used when matching Sapling crowns to their beds."""
from collections import Counter, defaultdict
from math import cos, floor, hypot, pi, sin

import numpy as np
from scipy.spatial import ConvexHull

from kit import LEAF, rnd, rotpt
from saplings import VIEWS


# Front wall, side walls and roof measured in the local public parcel frame.
# The units below are cx, cy, width, depth, eave in metres.
HALL = dict(mill=(0,0,5.76,7.04,4.53),ashiyu=(0.,0.,15.37,10.402,4.89),kobo=(0.,0.,6.71,7.204,4.55),
            library=(1.8,5.46,41.418,19.907,10.4),station=(-3.95,3.46,32.92,11.78,6.1),
            clinic=(-3.418,6.036,34.118,14.967,11.72),
            nursery=(-2.77,8.617,32.526,13.987,4.42),
            school=(2.71,7.627,42.633,14.214,15.2),
            elementary=(-.452,7.627,39.348,14.214,11.63),
            observatory=(-1.926,4.958,29.837,16.651,8.51),
            tea=(-4.068,7.137,20.464,10.317,4.22),onsen=(-1.52,6.72,32.273,17.716,6.51),
            beach=(0,4.907,24.386,10.719,4.58),cinema=(1,5.445,31.71,29.523,11.39))


def windows(world):
    for site in world['precincts']:
        if site['kind'] in HALL:
            u,v,w,d,h=HALL[site['kind']]
            yield site['id'],rotpt((u,v,0),site['yaw'],site['center']),site['yaw'],w,d,h
    for house in world['houses']:
        yield house['id'],house['origin'],house['yaw'],*house['dims'],house['levels']*3.04+.67

class Crown:
    """Support of every displayed mesh, in the tree's undistorted frame."""

    def __init__(self, folder, meshes, key, read):
        self.key = key
        parts = [read(folder, meshes[key+s]) for s in VIEWS]
        views = [v for v,_ in parts]
        p = np.concatenate([v['p'] for v in views])
        leaf = np.concatenate([v['c'][:, 3] == LEAF for v in views])
        self.hull = p[ConvexHull(p[:, :2]).vertices, :2]
        self.reach = float(np.linalg.norm(self.hull, axis=1).max())
        self.top = float(p[:,2].max())
        self.young = self.top < 1.36
        # Only lower wood belongs to the collision trunk. A fork outside
        # that section sets an upper limit on head clearance, as do leaves.
        wood = p[~leaf]
        if self.young:
            radius = min(.055, self.top*.064)
            self.clear = self.top
            footprint = [(radius*cos(i*pi/4),radius*sin(i*pi/4)) for i in range(8)]
        else:
            base = wood[(wood[:,2] <= 2.01) & (wood[:,2] >= .02), :2]
            radius = max(.075, float(np.abs(base).max()) + .006)
            branch = wood[(wood[:,2] >= .02) & (np.abs(wood[:,:2]).max(axis=1) > radius), 2]
            self.clear = min(float(p[leaf,2].min()), float(branch.min(initial=10.)))
            if self.clear < 2.001:
                raise ValueError(('Low branch', key, self.clear))
            # Keep the actual lean. A triangle can cross the head plane
            # between two widely spaced rings of a Bézier stem. Include its
            # section in the footprint even if the next ring is above it.
            sections = [base]
            for v,t in parts:
                trunk = v['p'][t[v['c'][t[:,0],3] != LEAF]]
                for height in (.185, 2.01):
                    edges = trunk[(trunk[:,:,2].min(1) < height) &
                                  (trunk[:,:,2].max(1) >= height)]
                    other = np.roll(edges, -1, axis=1)
                    crossing = (edges[:,:,2] < height) != (other[:,:,2] < height)
                    u, d = edges[crossing], other[crossing]-edges[crossing]
                    sections.append(u[:,:2]+d[:,:2]*((height-u[:,2:])/d[:,2:]))
            stem = np.concatenate(sections)
            footprint = stem[ConvexHull(stem).vertices]
        self.radius = float(np.linalg.norm(footprint,axis=1).max())
        self.block = [[0., 0., *rnd((v for x,y in footprint for v in (x,y,self.clear)), 5)]]

    def overhead(self, ground):
        _,low,high,levels = ground
        if self.young:
            return low is None or self.top-low < 1.32
        return not any(self.clear < h+1.96 and self.top > h+1.06 for h in levels)

    def rotation(self, bearing, walls):
        turns = None
        for d,dx,dy,low,high in walls:
            if self.top+.095 < low or high < -.06 or d > self.reach+.15:
                continue
            if d < self.radius+.045:
                return None
            if high+.055 < self.clear and not self.young:
                continue
            # Project the full support onto the outward separating axis of
            # the nearest wall, including the arc of the shader's leaf sway.
            if turns is None:
                angles = np.array([bearing+j*pi/12 for j in range(24)])
                c,s = np.cos(angles),np.sin(angles)
                turns = np.full(len(angles), np.inf)
            n = np.array([dx*c+dy*s, dy*c-dx*s])
            clearance = d - (self.hull @ n).max(axis=0)
            turns = np.minimum(turns, clearance)
            if turns.max() < .115:
                return None
        if turns is None or turns[0] > .17:
            return bearing
        return round(float(angles[turns.argmax()] % (2*pi)),6)


class Nursery:
    def __init__(self, forms, folder, world, nav, read, walls):
        from planting import wall_index
        self.cell, self.index = wall_index(walls)
        self.forms, self.radii = {}, {}
        for base, keys in forms.items():
            trees = [Crown(folder, world['meshes'], key, read) for key in keys]
            self.forms[base] = trees
            self.radii[base] = sorted({tree.reach for tree in trees}, reverse=True)
            for tree in trees:
                nav[tree.key] = tree.block
                # A woodland instance uses a distant mesh even at close range.
                # The walk engine skips the linked medium/far layers.
                for lod in ('/mid','/far'):
                    nav[tree.key+lod] = tree.block

    def nearby(self, px,py,pz):
        for x,y,z,c,s,A,B,H,trim,_ in self.index.get((floor(px/self.cell),floor(py/self.cell)),()):
            if trim:
                A += .186
                B += .186
            u,v = (px-x)*c+(py-y)*s, (py-y)*c-(px-x)*s
            du,dv = min(A,max(-A,u))-u, min(B,max(-B,v))-v
            d = hypot(du,dv)
            if d > 11 or z+H < pz-.1:
                continue
            yield d,(c*du-s*dv)/max(.0001,d),(s*du+c*dv)/max(.0001,d),z-pz,z+H-pz

    def plan(self, records):
        linked = defaultdict(list)
        for r in records:
            if r[0].startswith('tree/'):
                r[5:8] = [1.,1.,1.]
                if r[8] in ('trees','medium','treeFar'):
                    linked[tuple(r[1:5])].append(r)
        reseated = 0
        for group in linked.values():
            key,px,py,pz,a = next(r[:5] for r in group if r[8] == 'trees')
            trees = self.forms[key]
            walls = list(self.nearby(px,py,pz))
            if not walls or any(not t.young and t.rotation(a, walls) is not None for t in trees):
                continue
            # Prefer a small displacement in the original bed over replacing
            # a flowering tree with a seedling. Do this before ground sampling.
            smallest = min((t for t in trees if not t.young), key=lambda t:t.reach)
            best = None
            for offset in (0.,.16,.32,.48,.68,.89,1.08):
                if best and best[0] < offset:
                    break
                for theta in range(16 if offset else 1):
                    x,y = px+offset*cos(theta*pi/8),py+offset*sin(theta*pi/8)
                    barriers = list(self.nearby(x,y,pz))
                    for t in sorted([smallest, *(t for t in trees if t.young)],key=lambda t:-t.top):
                        cost = offset + (1.04 if t.young else 0) + (.42 if t.top < .6 else 0)
                        if best and best[0] <= cost:
                            break
                        if t.rotation(a,barriers) is not None:
                            best = (cost,x,y)
                            break
            if best is None:
                raise ValueError(('No exterior planting bed', group[0]))
            if (px,py) != best[1:]:
                reseated += 1
                for r in group:
                    r[1:3] = rnd(best[1:])
        print('Roots re-seated within bed',reseated)

    def choose(self, records, target, grades):
        counts = Counter()
        empty = [0,None,None,[]]
        # Re-index after the roots have settled on the final ground.
        linked = defaultdict(list)
        for r in records:
            if r[8] in ('trees','medium','treeFar'):
                linked[tuple(r[1:5])].append(r)
        for i,height in target.items():
            r = records[i]
            key,px,py,pz,a,_,_,_,layer = r[:9]
            base = '/'.join(key.split('/')[:2])
            links = linked[tuple(r[1:5])] if layer == 'trees' else [r]
            assert len(links) == (3 if layer == 'trees' else 1)
            walls = list(self.nearby(px,py,pz))
            levels = {p[0]:p for p in grades.get(i, [])}
            # Prefer an adult whenever there is room. Seedlings have their
            # own branch densities, bark, tapers, flowers and crown shapes.
            candidates = sorted(self.forms[base], key=lambda t: (t.young, abs(t.top-height)))
            for tree in candidates:
                if not tree.overhead(levels.get(tree.reach,empty)):
                    continue
                yaw = tree.rotation(a,walls)
                if yaw is not None:
                    break
            else:
                raise ValueError(('No viable stock',r,grades.get(i),walls[:4]))
            for item in links:
                item[0] = tree.key+item[0][len(base):]
                item[4] = yaw
            counts[(layer, tree.key[len(base)+1:] or 'park')] += 1
        return counts
