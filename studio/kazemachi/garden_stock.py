"""Low-fork Saplings for planted beds, kept separate from roadside stock."""
from collections import defaultdict, Counter
from math import cos, floor, hypot, pi, sin

import numpy as np
from scipy.spatial import ConvexHull

from kit import rnd, rotpt
from saplings import VIEWS, garden_form


def hull(points):
    return points[ConvexHull(points[:, :2]).vertices, :2]


def clip(tri, height):
    """Horizontal projection up to a height, including cut edges at the plane."""
    under = tri[:, :, 2] <= height
    other = np.roll(tri, -1, axis=1)
    crosses = under != np.roll(under, -1, axis=1)
    a = tri[crosses]
    d = other[crosses] - a
    return np.vstack([tri[under], a + d*((height-a[:,2:])/d[:,2:])])


def branch_blocks(tri):
    # Split the occupied part by branch neighbourhood, so the open space
    # between drooping sprays stays walkable. No disk across the crown.
    low = tri[tri[:,:,2].min(1) < 1.94]
    cells = np.floor(low.mean(1) / (.34, .34, .52)).astype(int)
    _, groups = np.unique(cells, axis=0, return_inverse=True)
    blocks = []
    for i in range(groups.max()+1):
        p = clip(low[groups == i], 1.94)
        xy = p[:, :2]
        if np.linalg.matrix_rank(xy-xy[0]) < 2:
            xy = np.vstack([xy, xy + [.006,0], xy + [0,.006]])
        base, top = float(p[:,2].min()), float(p[:,2].max())
        blocks.append([0., round(base,5), *rnd((v for x,y in hull(xy) for v in (x,y,top)), 5)])
    return blocks


class GardenCrown:
    def __init__(self, key, folder, meshes, read):
        self.key = key
        parts = [read(folder, meshes[key+lod]) for lod in VIEWS]
        tri = np.concatenate([v['p'][t] for v,t in parts])
        p = tri.reshape(-1, 3)
        self.full = hull(p)
        self.wall = hull(clip(tri, 2.32))
        self.path = hull(clip(tri, 2.07))
        self.reach = float(np.linalg.norm(self.full, axis=1).max())
        self.blocks = branch_blocks(tri)

    def fit(self, x, y, z, a, nursery, paths):
        # Test whole-tree bearings, allowing an overhang above a low fence.
        # The axes of the box and the nearest corner are valid separators.
        angles = a + np.arange(360)*pi/180
        c, s = np.cos(angles), np.sin(angles)
        score = np.full(len(c), .32)
        cell = floor(x/nursery.cell), floor(y/nursery.cell)
        for X,Y,Z,C,S,A,B,H,trim,roof in nursery.index.get(cell, []):
            if Z+H < z-.06:
                continue
            u, v = (x-X)*C+(y-Y)*S, (y-Y)*C-(x-X)*S
            if trim:
                A += .186
                B += .186
            du,dv = min(A,max(-A,u))-u, min(B,max(-B,v))-v
            d = hypot(du,dv)
            if d > self.reach+.14:
                continue
            if d < .14:
                return
            outline = self.wall if Z+H-z < 2.18 else self.full
            U, V = C*c+S*s, S*c-C*s
            best = d - (outline @ np.array([du*U-dv*V, du*V+dv*U])/d).max(0)
            for distance,axis in ((abs(u)-A,-np.sign(u)*np.array([U,V])),
                                  (abs(v)-B,-np.sign(v)*np.array([-V,U]))):
                if distance > .13:
                    best = np.maximum(best, distance-(outline @ axis).max(0))
            score = np.minimum(score, best)
        for A,B,radius in paths:
            dx,dy = B[0]-A[0], B[1]-A[1]
            t = min(1,max(0,((x-A[0])*dx+(y-A[1])*dy)/(dx*dx+dy*dy)))
            dx,dy = A[0]+t*dx-x, A[1]+t*dy-y
            d = hypot(dx,dy)
            if d <= radius:
                return
            if d < radius+self.reach+.14:
                toward = np.array([dx*c+dy*s,dy*c-dx*s])/d
                score = np.minimum(score, d-radius-(self.path @ toward).max(0))
        if score.max() >= .12:
            return round(float(angles[score.argmax()] % (2*pi)),6)


def garden_beds(world, nav):
    from tachibana_garden import GARDEN_PATHS
    for site in world['precincts']:
        key,kind,origin,a = site['id'],site['kind'],site['center'],site['yaw']
        if kind not in ('estate','garden','tea','shrine'):
            continue
        paths = []
        if kind == 'estate':
            # Unpaved service strip along the west wings. Cover both edges
            # of the walking line plus the player's radius and wind margin.
            paths.append((rotpt((-24.9,-8.,0),a,origin), rotpt((-24.9,13.,0),a,origin), .39))
            for _,points,width in GARDEN_PATHS:
                line = [rotpt((x,y,0), a, origin) for x,y in points]
                paths.extend((p,q,width*.5+.19) for p,q in zip(line,line[1:]))
        else:
            # Keep the edges of the paved walks, decks and approaches clear.
            for ring in nav.get(key, []):
                if not ring[0]:
                    continue
                corners = [rotpt(ring[i:i+3],a,origin) for i in range(2,len(ring),3)]
                paths.extend((p,q,.19) for p,q in zip(corners,corners[1:]+corners[:1]) if p[:2]!=q[:2])
        yield key, (kind,origin,a,paths)


def plant_gardens(nursery, folder, world, nav, read):
    beds = dict(garden_beds(world, nav))
    stock = defaultdict(list)
    for key in world['meshes']:
        if key.startswith('tree/') and garden_form(key.rsplit('/',1)[-1]):
            tree = GardenCrown(key, folder, world['meshes'], read)
            stock[key.rsplit('/',1)[0]].append(tree)
            for suffix in ('','/mid','/far'):
                nav[key+suffix] = tree.blocks
    groups = defaultdict(dict)
    for r in world['instances']:
        if r[9] in beds and r[8] in ('trees','medium','treeFar'):
            groups[tuple(r[1:5])][r[8]] = r
    counts = Counter()
    moved = []
    selected = defaultdict(list)
    # Fit sites with the least freedom first. Reserve their successful
    # silhouettes before choosing a form for the more spacious beds.
    def free_space(entry):
        (x,y,z,_),group = entry
        return min((d for d,_,_,_,top in nursery.nearby(x,y,z) if top > 2.3), default=12.)
    for (x,y,z,a), group in sorted(groups.items(), key=free_space):
        old = group['trees']
        base = '/'.join(old[0].split('/')[:2])
        if base not in stock:
            continue
        kind, (ox,oy,oz), facing, paths = beds[old[9]]
        u = (x-ox)*cos(facing)+(y-oy)*sin(facing)
        v = (y-oy)*cos(facing)-(x-ox)*sin(facing)
        # Exclude public verges and perimeter rows even if tagged to the site.
        limits = {'estate': (26.6,14.85), 'tea': (24,12), 'shrine': (18,13), 'garden': (25,13)}
        w,d = limits[kind]
        if abs(u)>w or abs(v)>d or abs(z-oz)>.12:
            continue
        # Use the fan in tight groups. Only try a small shift within a
        # walled soil bed if turning the whole plant on the spot fails.
        crowded = any(0 < hypot(x-X,y-Y) < 3.65 for X,Y,_,_ in groups)
        def preference(t):
            # Keep the site constraints first. Within each family alternate
            # silhouettes locally and then prefer the least used seed.
            history = selected[t.key]
            near = sum(hypot(x-X,y-Y) < 14. for X,Y in history)
            return ('/tsubo' in t.key) != crowded, near, len(history), t.key
        for tree in sorted(stock[base], key=preference):
            X,Y = x,y
            yaw = tree.fit(x,y,z,a,nursery,paths)
            if yaw is None and kind == 'estate' and '/tsubo' in tree.key:
                # Search along the normal to the closest low garden wall.
                fences = [(d,dx,dy) for d,dx,dy,_,top in nursery.nearby(x,y,z)
                          if 0 < d < 2.5 and 1.9 < top < 2.18]
                if fences:
                    _,dx,dy = min(fences)
                    for offset in np.arange(.08,.49,.01):
                        X,Y = rnd((x+dx*offset,y+dy*offset))
                        yaw = tree.fit(X,Y,z,a,nursery,paths)
                        if yaw is not None:
                            moved.append([X,Y,z])
                            break
            if yaw is None:
                continue
            for layer,suffix in [('trees',''),('medium','/mid'),('treeFar','/far')]:
                group[layer][0] = tree.key+suffix
                group[layer][1:3] = X,Y
                group[layer][4] = yaw
            selected[tree.key].append((X,Y))
            counts[kind,tree.key] += 1
            break
    if moved:
        from plant_roots import _supports
        samples = np.array(moved)
        soil, above = _supports(folder, world, samples)
        if np.any(np.minimum(samples[:,2]-soil, above-samples[:,2]) > .025):
            raise ValueError(('Garden bed lacks support', moved))
    return counts
