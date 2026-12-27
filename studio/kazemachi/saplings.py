"""Convert Sapling node output to the four views of each playable tree.

All geometry is in metres. All views use the same growth, including the trunk
curves and branch junctions. Only sampling density changes with distance.
"""
from contextlib import ExitStack
from hashlib import sha256
import json
import os
import subprocess

import numpy as np
from scipy.cluster.vq import kmeans2

from kit import WORK, SRC, ROOT, LEAF, VERT, Mesh, pigment, rnd, seed, sphere_shape
from packing import clean, coalesce
from plants import BARK, SPECIES

SOURCE = WORK/'dev/saplings'
VIEWS = ('', '/mid', '/far', '/outline')


def garden_form(shape):
    return shape.rstrip('0123456789') in ('niwa', 'tsubo')


def nursery(check=False):
    from prepare import extension, ADDONS, blender
    extension('sapling_tree_gen', ADDONS['sapling_tree_gen'], offline=check, check=check)
    script = SRC/'nursery.py'
    recipe = sha256(script.read_bytes() + repr((SPECIES, ADDONS['sapling_tree_gen'])).encode()).hexdigest()
    marker = SOURCE/'recipe.txt'
    options = SOURCE/'settings.json'
    def ready():
        return (marker.exists() and marker.read_text() == recipe and options.is_file()
                and (SOURCE/'Kazemachi-Sapling.blend').is_file()
                and all((SOURCE/(k+'.npz')).is_file() for k in json.loads(options.read_text())))
    if not ready():
        if check:
            raise ValueError('Rebuild playable Sapling sources with prepare.py --detail')
        env = dict(os.environ, MallocNanoZone='0', MallocXzone='0')
        subprocess.run([blender(), '-b', '--factory-startup', '-t', '3', '--python-exit-code', '2',
                        '-P', script], check=True, cwd=ROOT, env=env)
        marker.write_text(recipe)
        assert ready()
    return json.loads(options.read_text())


def vertices(points, colour, material=0):
    v = np.zeros(len(points), dtype=VERT)
    v['p'] = points
    v['c'][:, :3] = np.clip(colour, 0, 255)
    v['c'][:, 3] = material
    return v


def timber(data, colour, lod, garden):
    if not lod:
        return vertices(data['bark'], pigment(colour)[:3]), data['faces']
    # Only the distant meshes need a simplified sweep. Retain the actual
    # stem positions, primary forks and radii from Sapling's curve builder.
    mesh = Mesh()
    start, ends, p, r = (data[k] for k in ('start', 'ends', 'p', 'radius'))
    count = (0, ends[1], ends[0], 1)[lod]
    if garden and lod >= 2:
        count = ends[1]  # keep the laterals connecting the separate flower masses
    for i in range(count):
        step = (0, 1 if i < ends[0] else 2, 3, 6)[lod]
        if garden and i < ends[0]:
            step = 1  # Preserve low fork positions and the bend of the leaders.
        ring = [*range(start[i], start[i+1]-1, step), start[i+1]-1]
        for a, b in zip(ring, ring[1:]):
            mesh.rod(p[a], p[b], r[a], colour, 6 if lod == 1 and i < ends[0] else 4,
                     r[b], caps=False)
    return mesh.arrays()


def colourise(points, palette, rng, low, height):
    y = (points[:, 2]-low) / max(.1, height-low)
    tone = np.clip(np.rint(1.36 + 2.55*y + rng.normal(0, .51, size=len(y))), 0, 5)
    return palette[tone.astype(int)]


def sprays(anchor, palette, rng, lod, garden):
    # Gather neighbouring buds into painted masses. These support the original
    # flowers and the silhouettes from a distance without new scaffold limbs.
    count = min(len(anchor)//3, 32 if lod == 2 else 4)
    centres, groups = kmeans2(anchor, count, iter=6, minit='++', rng=rng)
    if garden:
        # A spherical stand-in can protrude through a wall or hang below
        # a trained branch. Keep each distant clump inside its real shoots.
        from scipy.spatial import ConvexHull
        directions = np.asarray(sphere_shape(0)[0])
        points, triangles, tones = [], [], []
        for i in range(count):
            buds = anchor[groups == i]
            if len(buds) < 4:
                continue
            shell = np.unique(buds[(buds @ directions.T).argmax(0)], axis=0)
            if np.linalg.matrix_rank(shell - shell[0]) < 3:
                continue
            hull = ConvexHull(shell)
            surface = hull.simplices.copy()
            a, b, c = shell[surface].transpose(1, 0, 2)
            reverse = (np.cross(b-a,c-a) * hull.equations[:,:3]).sum(1) < 0
            surface[reverse] = surface[reverse, ::-1]
            triangles.extend(surface + len(points))
            points.extend(shell)
            tones.extend(colourise(shell, palette, rng, anchor[:,2].min(), anchor[:,2].max()))
        return vertices(np.asarray(points), tones, LEAF), np.asarray(triangles)
    shape, faces = map(np.asarray, sphere_shape(0))
    dims = np.zeros_like(centres)
    np.maximum.at(dims, groups, np.abs(anchor - centres[groups]))
    extent = np.ptp(anchor, axis=0).max()
    # A few stems carry just one flower. Use a bud-sized brush there.
    width = np.clip(dims, min(.085, extent*.062), extent*(.26 if lod == 2 else .62))
    strokes = shape * rng.uniform(.84, 1.12, (count, len(shape), 1))
    p = centres[:, None] + strokes * width[:, None]
    colour = colourise(centres, palette, rng, anchor[:, 2].min(), anchor[:, 2].max())
    tone = colour[:, None, :] * (.945 + .145 * strokes[:, :, 2:3])
    tri = faces + len(shape)*np.arange(count)[:, None, None]
    return vertices(p.reshape(-1,3), tone.reshape(-1,3), LEAF), tri.reshape(-1,3)


def foliage(data, palette, rng, lod, garden):
    petals, tile = data['petals'], data['tile']
    # Sapling 1.3.4 creates a flower centre and nine control vertices per
    # petal. Keep all five lobes at close range. At street distance keep the
    # five outer tips. These are subsequences of the original blossom mesh.
    flower = petals.shape[1] == 46
    if flower:
        if lod == 0:
            keep = [0, *(9*i+j for i in range(5) for j in (4,8,6))]
            tile = np.array([(0,j,j+1) for i in range(5) for j in (1+3*i,2+3*i)])
        else:
            keep = [8+9*i for i in range(5)]
            tile = np.array([(0,1,2),(0,2,3),(0,3,4)])
    elif lod:
        keep = [0,2,3,5]
        tile = np.array([(0,1,2),(0,2,3)])
    else:
        keep = list(range(6))
    n = len(keep)
    budget = (14000 if lod else 72000)//n
    if garden and flower:
        # The street budget discards more than half of a flowering spray.
        # Give the close garden views their own budget in whole blossoms.
        budget = 6500 if lod else 12500
    picks = rng.choice(len(petals), size=min(len(petals), budget), replace=False)
    centres = data['anchor'][picks]
    colour = colourise(centres, palette, rng, centres[:, 2].min(), centres[:, 2].max())
    v = vertices(petals[picks][:,keep].reshape(-1, 3), np.repeat(colour * 1.069, n, axis=0), LEAF)
    if not lod:
        if flower:
            v['c'][::n,:3] = [238, 138, 125]
        else:
            v['c'][::n,:3] = colour*.77
    return v, (tile + n*np.arange(len(picks))[:, None, None]).reshape(-1, 3)


def meshes(label):
    species = label.split('-')[0]
    palette = np.asarray([pigment(c)[:3] for c in SPECIES[species][1].split()])
    random = np.random.default_rng(seed(label))
    bark = BARK[random.integers(len(BARK))]
    with np.load(SOURCE/(label+'.npz')) as source:
        data = dict(source)
    for lod, suffix in enumerate(VIEWS):
        garden = garden_form(label.split('-')[1])
        pieces = [timber(data, bark, lod, garden)]
        if lod < 2:
            pieces.append(foliage(data, palette, random, lod, garden))
        else:
            pieces.append(sprays(data['anchor'], palette, random, lod, garden))
        corners, faces = [], []
        count = 0
        for v,t in pieces:
            corners.append(v)
            faces.append(t+count)
            count += len(v)
        v = np.concatenate(corners)
        t, small, duplicates = clean(v, np.concatenate(faces).astype('<u4'))
        v,t = coalesce(v,t)
        yield suffix, v, t, small, duplicates


def install(folder, world, nav):
    """Replace the film's tree records in place in the staging pack only."""
    from collections import defaultdict
    stock = nursery()
    records = world['meshes']
    groups = {s: records['tree/sakura'+s][0] for s in VIEWS}
    with ExitStack() as stack:
        streams = {}
        for group in sorted(set(groups.values()) | {'garden'}):
            src = folder/(group+'.kz')
            stream = streams[group] = stack.enter_context(src.with_suffix('.growing').open('wb'))
            with src.open('rb') as old:
                for key,(pack,off,n,t,_) in list(records.items()):
                    if pack != group:
                        continue
                    if key.startswith('tree/'):
                        del records[key]
                        world['cleaned'].pop(key, None)
                    else:
                        old.seek(off)
                        records[key][1] = stream.tell()
                        stream.write(old.read(24*n+12*t))
        forms = defaultdict(list)
        for label in stock:
            species, shape = label.split('-')
            base = 'tree/'+species
            key = base if shape == 'park' else base+'/'+shape
            if not garden_form(shape):
                forms[base].append(key)
            for suffix, v, t, small, duplicates in meshes(label):
                pack = 'garden' if garden_form(shape) else groups[suffix]
                stream = streams[pack]
                p = v['p']
                box = rnd([*p.min(0),*p.max(0)], 5)
                records[key+suffix] = [pack,stream.tell(),len(v),len(t),box]
                if small or duplicates:
                    world['cleaned'][key+suffix] = [small,duplicates]
                v.tofile(stream)
                t.tofile(stream)
    for group in streams:
        (folder/(group+'.growing')).replace(folder/(group+'.kz'))
    return forms

def verify(folder, world):
    """Check packed near geometry against the editable Sapling sources."""
    from planting import read
    stock = nursery(check=True)
    source_keys = set()
    for label in stock:
        species, shape = label.split('-')
        key = 'tree/'+species+('' if shape == 'park' else '/'+shape)
        source_keys.add(key)
        v,t = read(folder, world['meshes'][key])
        def points(a):
            return np.unique(np.ascontiguousarray(a, dtype='<f4').view('V12'))
        with np.load(SOURCE/(label+'.npz')) as data:
            leaf = v['c'][:,3] == LEAF
            native = points(data['bark'])
            wood = points(v['p'][~leaf])
            if not np.array_equal(wood, native):
                raise ValueError(('Changed bark sweep', label))
            tips = points(v['p'][leaf])
            if not len(tips) or not np.isin(tips,points(data['petals'].reshape(-1,3))).all():
                raise ValueError(('Detached leaf or blossom',label))
            if not all(key+s in world['meshes'] for s in VIEWS):
                raise ValueError(('Missing level of detail',label))
    count = 0
    for row in world['instances']:
        key = row[0]
        if not key.startswith('tree/'):
            continue
        if key.removesuffix('/mid').removesuffix('/far') not in source_keys or row[5:8] != [1,1,1]:
            raise ValueError(('Changed Sapling instance',row))
        count += 1
    print(len(source_keys),'native Sapling meshes and',count,'unit-scale placements OK')
