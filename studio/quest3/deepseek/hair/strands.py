"""Layered, tapered strands on the existing assembly. All guide points are mm, Y up, Z forward."""
import bpy
import json
import math
import sys
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree
from pathlib import Path

out = Path(sys.argv[-1])
scene = bpy.context.scene
scene.frame_set(1)
rig, hair, outline, gleam = (scene.objects[n] for n in ('DeepSeek', 'Hair', 'Hair | Line', 'Hair | Gleam'))
assert len(rig.data.bones) == 98 and len(hair.data.vertices) == len(outline.data.vertices)
frames = json.loads((out / 'angles.json').read_text())
names = list(frames[0])

def co(p):
    x, y, z = p
    return Vector((x, -z, y)) * .001

def smooth(a, b, t):
    u = min(1, max(0, (t-a)/(b-a)))
    return u*u*(3-2*u)

bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bones = rig.data.edit_bones
def bone(name, parent, start, end):
    b = bones.new(name)
    b.head, b.tail = co(start), co(end)
    b.parent = bones[parent]
    b.use_deform = True

for n in range(1, 6):
    x = (n-3)*75
    bone('Wake'+str(n), 'HairTip', (x,1280,-183), (x,1130+abs(x)*.24,-201))
for n in range(1, 4):
    s = n-2
    mid = (s*61,1540,139-abs(s)*31)
    bone('Bang'+str(n), 'Head', (s*35,1590,115-abs(s)*11), mid)
    bone('BangEnd'+str(n), 'Bang'+str(n), mid, (s*78,1493,138-abs(s)*49))
for s, label in [(-1,'R'),(1,'L')]:
    bone('Wisp'+label, 'LockTip.'+label, (s*67,1358,110), (s*69,1292,153))
bpy.ops.object.mode_set(mode='OBJECT')
assert all(name in rig.pose.bones for name in names)
for obj in (hair, outline, gleam):
    for name in names:
        obj.vertex_groups.new(name=name)

def fringe(x, y, z):
    amount = smooth(1600,1532,y) * smooth(64,108,z) * smooth(99,68,abs(x)) * smooth(1456,1495,y)
    outer = smooth(19,43,abs(x))
    end = smooth(1550,1494,y)
    weights = {'Head':1-amount}
    for n, t in [(2, 1-outer), (3 if x>0 else 1, outer)]:
        weights['Bang'+str(n)] = amount*t*(1-end)
        weights['BangEnd'+str(n)] = amount*t*end
    return weights

def fan(x, amount):
    u = max(0, min(4, 2 + x/75))
    i = min(3, int(u))
    f = smooth(0,1,u-i)
    return {'Wake'+str(i+1): (1-f)*amount, 'Wake'+str(i+2): f*amount}

def assign(obj, index, values):
    selected = sorted(((w, k) for k,w in values.items() if w>.00001), reverse=True)[:4]
    total = sum(w for w,k in selected)
    assert total > 0
    for w,k in selected:
        obj.vertex_groups[k].add([index], w/total, 'REPLACE')

# Same values on identical vertex indices prevent outlines slipping off the tips.
for v in hair.data.vertices:
    x,z,y = v.co*1000
    prev = {hair.vertex_groups[g.group].name:g.weight for g in v.groups}
    if 'HairTip' in prev:
        prev.update(fan(x, prev.pop('HairTip')))
    elif set(prev)=={'Head'} and z < -64 and y>1456:
        prev = fringe(x, y, -z)
    else:
        continue
    for obj in (hair, outline):
        for g in list(obj.data.vertices[v.index].groups):
            obj.vertex_groups[g.group].remove([v.index])
        assign(obj, v.index, prev)
for v in gleam.data.vertices:
    x,z,y = v.co*1000
    gleam.vertex_groups['Head'].remove([v.index])
    assign(gleam, v.index, fringe(x,y,-z))

# The accent layer is one opaque, closed-section mesh. A dark underside,
# two shaded planes and a slim lit ridge give it volume from oblique views.
verts, faces, tones, owners = [], [], [], []
def rgb(hexcode):
    return Vector([((int(hexcode[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4)])
def curve(points, t):
    a = t*(len(points)-1)
    j = min(int(a),len(points)-2)
    f = a-j
    p,q,r,s = (points[max(0,min(len(points)-1,j+i))] for i in (-1,0,1,2))
    return q + .5*f*(r-p + f*(2*p-5*q+4*r-s + f*(3*q-p-3*r+s)))
def strand(guide, width, kind, side=1, cool=False):
    pts = [co((side*x,y,z)) for x,y,z in guide]
    if side < 0 and kind in ('back','lock'):
        for j,p in enumerate(pts):
            phase = j/(len(pts)-1)
            p.x += (.006 if kind=='back' else .002)*phase*math.sin(phase*5+width)
            p.z -= (.008 if kind=='back' else .003)*phase*phase
    n = (len(pts)-1)*5
    back = kind=='back'
    bright = kind=='lock'
    normal = Vector((.13*side,1 if back else -1,.03))
    label = 'L' if side==1 else 'R'
    base = len(verts)
    for i in range(n+1):
        t = i/n
        p = curve(pts,t)
        tangent = (curve(pts,min(1,t+.002))-curve(pts,max(0,t-.002))).normalized()
        across = normal.cross(tangent).normalized()
        facing = tangent.cross(across).normalized()
        x,z,y = p*1000
        if back:
            a = smooth(1440,1340,y)
            b = smooth(1280,1190,y)
            groups = {'Head':1-a, 'Hair':a*(1-b), **fan(x,b)}
        elif bright:
            a = smooth(1435,1364,y)
            b = smooth(1365,1312,y)
            groups = {'Lock.'+label:1-a, 'LockTip.'+label:a*(1-b),'Wisp'+label:b}
        elif kind=='fringe':
            groups = fringe(x,y,-z)
        else:
            groups = {'Head':1.}
        tip = smooth(1410,1315,y) if bright else smooth(1348,1150,y)
        tone = rgb('889ee0' if not cool else '7388c6').lerp(rgb('aeebff' if not cool else '8fd5f8'),tip)
        if bright: tone = tone.lerp(rgb('b4edff'), .29)
        shine = math.exp(-((t-.39)/.13)**2)
        tone *= .97+.03*smooth(0,.38,t)
        radius = width*.0005*(.016+math.sin(math.pi*t)**.86)*(1.03-.24*t)
        # Winding runs across the flattened section, then down the strand.
        for j,(u,v,k) in enumerate([(1,0,.52),(.76,.44,.91),(.36,.65,1.33),(.08,.71,1.11),
                                     (-.77,.42,.94),(-1,0,.55),(-.65,-.46,.78),(.65,-.46,.84)]):
            verts.append(p+radius*(across*u+facing*v*.75))
            color = tone*k
            if j in (2,3): color = color.lerp(rgb('d4f5ff'),shine*(.34 if j==2 else .14))
            tones.append((*color,1))
            owners.append(groups)
        if i:
            for j in range(8):
                a = base+(i-1)*8+j
                b = base+(i-1)*8+(j+1)%8
                faces.append((a,b,b+8,a+8))
    faces.extend([tuple(base+j for j in reversed(range(8))),tuple(base+n*8+j for j in range(8))])

# Framers taper above or beyond the outer corners. The centre cleft stays open.
strand([(-10,1588,119),(-16,1564,140),(-14,1534,143),(-4,1508,144),(9,1491,135)],3.35,'fringe')
strand([(15,1581,123),(24,1554,137),(28,1528,133),(24,1509,131),(17,1499,129)],2.45,'fringe',cool=True)
for s in [-1,1]:
    strand([(34,1572,112),(45,1551,126),(52,1533,118),(62,1519,109),(69,1514,102)],2.65,'fringe',s)
    strand([(91,1524,64),(101,1490,68),(98,1456,76),(82,1434,86),(62,1423,86)],3.6,'temple',s)
    strand([(108,1506,49),(114,1470,54),(110,1445,48),(98,1420,47),(80,1411,41)],2.4,'temple',s,True)
    # A pair of shorter loose ends alongside the pale S locks.
    strand([(75,1415,35),(78,1387,72),(61,1357,112),(61,1336,127),(78,1312,143),
            (78,1293,158),(62,1281,161)],5.2,'lock',s)
    strand([(83,1403,32),(87,1377,72),(78,1353,106),(92,1327,129),
            (96,1310,140),(88,1297,144)],2.95,'lock',s,True)
    strand([(99,1440,-64),(125,1395,-100),(167,1352,-136),(192,1318,-153),
            (190,1289,-156),(173,1262,-156)],5.5,'back',s,True)
    strand([(149,1325,-137),(193,1284,-142),(212,1247,-156),(207,1202,-159),
            (179,1166,-147)],6.5,'back',s)
    strand([(141,1301,-166),(180,1267,-188),(188,1228,-188),(163,1188,-173),
            (154,1154,-163),(167,1137,-158)],4.7,'back',s,True)
    strand([(65,1401,-129),(88,1352,-183),(101,1314,-211),(126,1270,-245),
            (124,1225,-272),(102,1184,-254),(94,1149,-216),(108,1123,-196)],8.8,'back',s)
    strand([(112,1369,-111),(134,1323,-170),(139,1289,-207),(149,1250,-238),
            (144,1217,-240),(128,1188,-205)],3.45,'back',s,True)
    strand([(12,1430,-131),(25,1396,-160),(35,1351,-197),(52,1304,-255),
            (59,1262,-287),(62,1228,-286),(46,1198,-261)],5.1,'back',s)
    strand([(39,1301,-250),(48,1269,-284),(38,1241,-295),(21,1204,-275),
            (16,1160,-244),(32,1122,-210),(23,1100+8*s,-189)],6.05,'back',s,True)
# Broken cel-shine following the crown. Cast against the actual scalp to
# keep each short stroke flush in profile, including across the parting.
scalp = BVHTree.FromPolygons([v.co for v in hair.data.vertices],[p.vertices[:] for p in hair.data.polygons])
def glint(start, end, width, height, skew):
    steps = int(abs(end-start))+2
    for j in range(steps+1):
        t = j/steps
        x = start+t*(end-start)
        y = height-.0031*x*x+skew*t
        radius = .06+width*(math.sin(math.pi*t)**.74)*(.8+.2*math.sin(8*t))
        for sign in (-1,1):
            hit, normal, _, _ = scalp.ray_cast(co((x+sign*radius*.2,y+sign*radius,-300)),(0,-1,0))
            assert hit and hit.y > 0
            verts.append(hit+normal*.00039)
            owners.append({'Head':1})
            tones.append((*rgb('8396d7').lerp(rgb('c4ddff'), .23+.44*math.sin(t*math.pi)),1))
        if j:
            k=len(verts)
            faces.append((k-4,k-3,k-1,k-2))
for spec in [(-94,-69,2.3,1576,1),(-73,-38,4.4,1573,1),(-46,-41,6.6,1577,1),
             (-38,-31,2.5,1574,0),(-28,8,4.6,1573,-2),(-15,-10,7.3,1574,-2),
             (10,19,4.2,1574,1),(21,58,3.7,1575,-1),(27,35,6.9,1577,-2),
             (59,63,5.2,1574,-1),(63,92,2.2,1576,-3)]:
    glint(*spec)
mesh = bpy.data.meshes.new('DeepSeek | Silk')
mesh.from_pydata(verts, [], faces)
mesh.update()
obj = bpy.data.objects.new('Hair | Silk',mesh)
hair.users_collection[0].objects.link(obj)
obj.parent = rig
obj.modifiers.new('DeepSeek | Silk','ARMATURE').object = rig
for key in sorted(set().union(*owners)):
    obj.vertex_groups.new(name=key)
layer = mesh.color_attributes.new(name='Silk',type='FLOAT_COLOR',domain='POINT')
for i,groups in enumerate(owners):
    assign(obj,i,groups)
    layer.data[i].color = tones[i]
for p in mesh.polygons: p.use_smooth=True
mat = bpy.data.materials.new('Silk | Blue ice')
mat.use_nodes = True
mesh.materials.append(mat)
tree = mat.node_tree
tree.nodes.clear()
color = tree.nodes.new('ShaderNodeVertexColor')
color.layer_name = 'Silk'
emission = tree.nodes.new('ShaderNodeEmission')
tree.links.new(color.outputs[0],emission.inputs[0])
tree.links.new(emission.outputs[0],tree.nodes.new('ShaderNodeOutputMaterial').inputs[0])

for name in names:
    b = rig.pose.bones[name]
    b.rotation_mode = 'QUATERNION'
    inv = b.bone.matrix_local.to_quaternion().inverted()
    x,z = inv@Vector((1,0,0)), inv@Vector((0,-1,0))
    for index,row in enumerate(frames,1):
        pitch,roll = row[name]
        b.rotation_quaternion = Quaternion(x,pitch) @ Quaternion(z,roll)
        b.keyframe_insert(data_path='rotation_quaternion',frame=index,group=name)
scene.frame_set(1)
bpy.context.preferences.filepaths.save_version=0
print('Hair',len(names),'bones',len(verts),'new vertices', len(mesh.loop_triangles),'new triangles')
bpy.ops.wm.save_as_mainfile(filepath=str(out/'DeepSeek-Body-V5.blend'),compress=True)
