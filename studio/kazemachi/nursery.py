"""Run in background Blender. Grow reusable street and garden stock with Sapling Tree Gen.

The model and Blender builders receive exactly the same settings and seed. Do not
use bpy.ops.curve.tree_add(preset=..., ...) here: loading a preset resets options.
"""
import ast
import math
import importlib.util
import json
import random
import sys
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2] / '.work/kaze'
ADDON = ROOT / 'addons/sapling_tree_gen'
OUT = ROOT / 'dev/saplings'
spec = importlib.util.spec_from_file_location('bl_ext.user_default.sapling_tree_gen', ADDON / '__init__.py')
sapling = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = sapling
spec.loader.exec_module(sapling)
sapling.register()

from bl_ext.user_default.sapling_tree_gen.generator import (CurveData, LeafGenerator, SettingValues,
                                                            TreeGenerator, TreeGrower, TreeParams, TreeSettings)
from bl_ext.user_default.sapling_tree_gen.ui.properties import TreeProperties

DEFAULTS = TreeSettings.defaults_from_rna(bpy.ops.curve.tree_add.get_rna_type().properties,
                                          TreeProperties.stored_names()).values


def settings(preset, height, width, base, seed, fork, angle, ratio):
    raw = ast.literal_eval((ADDON / 'presets' / (preset + '.py')).read_text())
    values = {**DEFAULTS, **TreeSettings(raw).migrate().values}
    needle = preset in ('small_pine', 'monterey_pine')
    bloom = preset == 'hill_cherry'
    young = height < 2
    values.update(
        scale=height, scaleV=0., seed=seed, levels=3, showLeaves=True, makeMesh=False,
        bevelRes=1, resU=1, useRig=False, windAnim=False, fastPreview=False, leafFlutter=False,
        length=(1., min(.47, .96*width), .59 if not needle else .43, .1),
        lengthV=(0., .06, .11, 0.), curveRes=(12, 5, 3, 1),
        baseSize=base/height, baseSplits=0, splitHeight=max(.17, (math.ceil((base-.28)*12/height)-.4)/11),
        segSplits=(fork*.62, .09, 0., 0.), splitAngle=(24., 20., 0., 0.),
        splitAngleV=(6., 5., 0., 0.), splitByLen=False,
        ratio=ratio, ratioPower=1.18, rootFlare=1.52, scale0=1., scaleV0=0.,
        autoTaper=True, minRadius=.002, radiusTweak=(1., 1., 1., 1.),
        curve=(3. if needle else 9., -21., -23., 0.),
        curveBack=(-3. if needle else -16., 24., 0., 0.),
        curveV=(22. if needle else 43., 60., 85., 0.), bendV=(16. if needle else 42., 64., 124., 0.),
        downAngle=(0., angle, 48., 45.), downAngleV=(0., 9., 20., 0.),
        branches=(0, 15 if young else 24, 7 if young else 10, 0),
        leaves=14 if young else (38 if bloom else 81 if needle else 58),
        blossomRate=1. if bloom else 0., blossomScale=min(.17,.062+.011*height) if not young else min(.052,.09*height),
        leafShape='hex', leafScaleX=.67 if needle else .82, leafScaleV=.29,
        leafScale=min(.285,.124+.015*height) if not young else min(.078, .11*height),
        prune=True, pruneBase=.12, pruneRatio=.33, pruneWidth=width,
        prunePowerHigh=.52, prunePowerLow=.24, pruneWidthPeak=.48)
    if needle and not young and height>5:
        values.update(downAngle=(0., 76., 51., 45.), branches=(0, 31, 12, 0),
                      length=(1., 1.19*width, .51, .1))
    return TreeSettings(values)


def grow(stored):
    p = TreeParams(SettingValues(stored))
    rng = random.Random(p.seed)
    size = p.scale + rng.uniform(-p.scale_v, p.scale_v)
    curve = CurveData()
    grown = TreeGrower(p, rng).grow(curve, size)
    flat = curve.flatten()
    foliage = LeafGenerator(p, rng).generate(grown.sprouts)
    leaves = foliage.blossoms if foliage.blossoms is not None else foliage.leaves
    return dict(p=flat.co, left=flat.left, right=flat.right, radius=flat.radius,
                start=flat.start, ends=grown.level_ends, anchor=leaves.sprout_co,
                vertices=leaves.vertices.reshape(-1, leaves.verts_per_leaf, 3))


def stock(preset, mature):
    needle = preset in ('small_pine', 'monterey_pine')
    willow = preset == 'weeping_willow'
    gap = .45 if willow else .14 if preset == "hill_cherry" else 0.
    wide = .328 if needle else .504
    yield 'park', mature, wide, max(3.04, mature*.395)+gap, 0. if needle else .155, 64 if needle else 55, .024
    yield 'avenue', max(5.4, mature*.78), .321 if needle else .39, 2.93+gap, 0. if needle else .18, 55, .028
    yield 'court', 4.56, .286, 2.72+gap, .108, 54, .03
    yield 'lane', 4.12, .38 if willow else .211, 2.62+gap, .14, 68 if willow else 51, .0315
    yield 'sapling', .91, .447, .29, .16, 56, .022
    yield 'ridge', mature*1.58, wide*.86, max(4.6, mature*.65), 0. if needle else .1, 58, .019
    yield 'seedling', .375, .42, .108, .09, 48, .027
    yield 'bank', 5.65, .32 if willow else .234, 3.53+gap, .135, 56, .029


def garden_maple(preset, seed):
    cfg = settings(preset, 4.32, .70, 2.16, seed, .22, 56., .042)
    cfg.values.update(
        curveRes=(8, 6, 4, 1), splitHeight=.267, splitAngle=(36., 22., 0., 0.),
        splitAngleV=(9., 7., 0., 0.), curve=(38., -25., -42., 0.),
        curveBack=(-64., 38., 0., 0.), curveV=(130., 88., 90., 0.),
        bendV=(133., 85., 120., 0.), length=(1., .485, .55, .1),
        rotate=(0., 140., 137., 77.), branches=(0, 18, 9, 0),
        attractUp=(0., .60, -.44, 0.), pruneRatio=.73)
    return cfg


def garden_cherry(seed, height, bare, curve, back, form):
    """One curved leader with staggered laterals and subdivided flowering tips."""
    wall = form != 'open'
    short = form == 'sweep'
    angle = 60. if form == 'cascade' else 59. if short else 56. if wall else 58.
    cfg = settings('hill_cherry', height, .82, bare, seed, 0., angle, .037 if wall and not short else .038)
    # A nonzero trunk segment split forces a pair of equal leaders at the
    # split height. Give only the laterals and the twigs extra divisions.
    cfg.values.update(
        splitHeight=0., segSplits=(0., .23 if short else .29 if wall else .38, .05 if wall else .06, 0.),
        curve=(curve, -26., -32., 0.), curveBack=(back, 42., 0., 0.),
        curveRes=(8 if wall and not short else 9, 6, 5, 1),
        curveV=(266.,242.,158.,0.) if wall and not short else (212.,215.,153.,0.),
        length=(1., .665 if wall else .61, .295 if wall else .52, .1),
        lengthV=(0., .19, .058 if wall else .10, 0.),
        rotate=(0., 180. if wall else 137., 136., 77.),
        ratioPower=1.56 if wall else 1.54, radiusTweak=(1.,1.13 if wall else 1.02,.78,1.),
        leaves=85, downAngleV=(0.,17.,23.,0.), splitAngle=(0.,23. if wall else 29.,16.,0.),
        useParentAngle=False, blossomScale=.134 if wall and not short else .137, blossomRate=1.,
        attractUp=(0.,.68,-.82,0.) if wall else (0.,.57,-.87,0.), prune=False)
    if form == 'cascade':
        # Staggered blossom sprays under a returning leader, against a wall.
        cfg.values.update(bendV=(80.,58.,138.,0.), length=(1.,.665,.33,.1),
                          rotate=(0.,179.,136.,77.), branches=(0,9,29,0), leaves=59,
                          branchDist=1.32, attractUp=(0.,.68,-1.08,0.))
    elif short:
        cfg.values.update(bendV=(71.,64.,122.,0.), branches=(0,10,26,0), branchDist=1.12,
                          length=(1.,.665,.23,.1), lengthV=(0.,.19,.042,0.),
                          leaves=67, blossomScale=.140, attractUp=(0.,.68,-1.04,0.))
    elif wall:
        cfg.values.update(bendV=(80.,58.,137.,0.), branches=(0,8,19,0), branchDist=1.16)
    else:
        cfg.values.update(bendV=(92.,91.,156.,0.), branches=(0,9,17,0), branchDist=1.21)
    return cfg


# Sapling dimensions in metres and native forward / return curvature in degrees.
CHERRIES = [
    ('sakura', 'tsubo2', 53, 3.82, .96, 83., -98., 'cascade'),
    ('sakura', 'tsubo', 30, 3.72, .87, 99., -114., 'sweep'),
    ('somei', 'tsubo', 16, 3.90, .99, -95., 104., 'bow'),
    ('somei', 'tsubo2', 104, 3.82, .98, 83., -98., 'bow'),
    ('somei', 'tsubo3', 103, 3.90, .99, -95., 104., 'bow'),
    ('sakura', 'niwa', 51, 4.40, 1.03, -85., -74., 'open'),
    ('sakura', 'niwa2', 22, 4.17, 1.10, 58., 79., 'open'),
    ('somei', 'niwa', 29, 4.55, 1.20, 87., -89., 'open'),
    ('somei', 'niwa2', 53, 4.55, 1.20, 87., -89., 'open'),
    ('somei', 'niwa3', 21, 4.40, 1.03, -85., -74., 'open'),
    ('somei', 'niwa4', 9, 4.40, 1.03, -85., -74., 'open'),
]


def catalog():
    # Read the same species table as the exporter, without importing its scipy stack.
    sys.path.insert(0, str(Path(__file__).parent))
    from plants import SPECIES
    for number, (species, (preset, _, size)) in enumerate(SPECIES.items()):
        for i, (name, h, width, base, fork, angle, ratio) in enumerate(stock(preset, max(6.25, size*1.17))):
            for attempt in range(16):
                seed = 301*number+31*i+attempt+21
                config = settings(preset, h, width, base, seed, fork, angle, ratio)
                data = grow(config)
                a, p, r = data['anchor'], data['p'], data['radius']
                if len(a) < 75:
                    continue
                lo, hi = a.min(0), a.max(0)
                bole = p[:data['start'][1]]
                first = p[data['start'][1:-1], 2].min()
                sway = np.linalg.norm(bole[bole[:,2]<2.1,:2],axis=1).max()
                if h < 2 or (lo[2] > 2.28 and first > 2.07 and sway < .199
                             and data['vertices'][:,:,2].min() > 2.1
                             and hi[2] < 2.81*max(hi[:2]-lo[:2])):
                    break
            else:
                raise ValueError(('No viable seed',species,name))
            print(species,name,seed,attempt,'crown',np.round([hi[2],lo[2],first,sway,max(hi[:2]-lo[:2])],2),
                  'buds',len(a), 'splines', data['ends'], flush=True)
            yield species, name, config, data

    # Separate from street stock, whose hanging tips must clear pedestrians.
    for species, seed in [('maple',8), ('aoba',5)]:
        config = garden_maple(SPECIES[species][0], seed)
        yield species, 'niwa', config, grow(config)
    for species, name, *params in CHERRIES:
        config = garden_cherry(*params)
        data = grow(config)
        laterals = data['p'][data['start'][1:data['ends'][1]]]
        assert data['ends'][0] == 1 and np.ptp(laterals[:,2]) > .75
        assert len(data['anchor']) >= 8000
        yield species, name, config, data


def triangles(mesh):
    mesh.calc_loop_triangles()
    points = np.empty(3 * len(mesh.vertices), dtype='f4')
    faces = np.empty(3 * len(mesh.loop_triangles), dtype='i4')
    mesh.vertices.foreach_get('co', points)
    mesh.loop_triangles.foreach_get('vertices', faces)
    return points.reshape(-1, 3), faces.reshape(-1, 3)


def main():
    OUT.mkdir(exist_ok=True, parents=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    scene = bpy.context.scene
    settings_by_tree = {}
    for species, name, config, data in catalog():
        label = species+'-'+name
        group = bpy.data.collections.get(species)
        if not group:
            group = bpy.data.collections.new(species)
            scene.collection.children.link(group)
        tree = TreeGenerator(SettingValues(config), bpy.context, [group]).generate(config)
        root = tree.root
        root.name = label
        root.location = (dict(ridge=-28, park=-10, avenue=1, court=9, lane=14, sapling=18, seedling=20, bank=24, tsubo=31, niwa=40,
                              tsubo2=49, tsubo3=57, niwa2=65, niwa3=73, niwa4=81)[name],
                         16*(len(scene.collection.children)-5), 0.)
        obj = root.evaluated_get(bpy.context.evaluated_depsgraph_get())
        bark, faces = triangles(obj.data)
        petals, indices = triangles((tree.role('blossoms') or tree.role('leaves')).data)
        count, n = data['vertices'].shape[:2]
        assert np.allclose(data.pop('vertices').reshape(-1,3), petals)
        assert (indices//n == indices[:,0:1]//n).all()
        # Keep the native node sweep in metres and one topology for all blooms.
        np.savez(OUT / (label+'.npz'), **data, bark=bark, faces=faces,
                 petals=petals.reshape(count,n,3), tile=indices[indices[:,0] < n])
        print('    Native mesh', len(bark), len(faces), count, n, flush=True)
        settings_by_tree[label] = config.values
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'Kazemachi-Sapling.blend'), compress=True)
    (OUT/'settings.json').write_text(json.dumps(settings_by_tree, indent=2))


if __name__ == '__main__':
    main()
