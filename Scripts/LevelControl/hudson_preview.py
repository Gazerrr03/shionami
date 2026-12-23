"""在只读后台 Blender 中生成 Hudson 的浏览器预览缓存。所有实例沿用城市服务的 UE 变换。"""
from hashlib import sha256
import json
from pathlib import Path
import struct
from tempfile import TemporaryDirectory

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
KIT = ROOT / 'library/kits/hudson'
TEXTURES = ROOT / 'ArtSource/Hudson/UETextures'
CACHE = ROOT / 'Saved/Temp/HudsonPreview'


def array(items, key, n, dtype=np.float32):
    values = np.empty((len(items), n), dtype)
    items.foreach_get(key, values.ravel())
    return values


def quantize(values):
    offset = values.min(axis=0)
    span = values.max(axis=0) - offset
    scaled = np.rint((values-offset)/np.maximum(span, 1.e-7)*65535)
    return scaled.astype('<u2'), offset.tolist(), span.tolist()


def geometry(row, add):
    """使用原网格的角点法线、UV、污渍、材质槽，Y 镜像时同步翻面。"""
    mesh = bpy.data.meshes[row['master']]
    mesh.calc_loop_triangles()
    if [m.name for m in mesh.materials] != row['slots'] or len(mesh.loop_triangles) != row['triangles']:
        raise ValueError('母件与发布目录不一致 ' + mesh.name)
    xyz = array(mesh.vertices, 'co', 3)
    xyz *= [100, -100, 100]
    qpos, base, span = quantize(xyz)
    if not np.allclose(span, row['sourceSizeCm'], atol=.01) or not np.allclose(
            np.array(base) + np.array(span)/2, row['sourceOriginCm'], atol=.01):
        raise ValueError('尺寸或原点偏差 ' + mesh.name)
    idx = array(mesh.loops, 'vertex_index', 1, np.int32).ravel()
    quv, uv0, uvspan = quantize(array(mesh.uv_layers.active.data, 'uv', 2))
    normals = array(mesh.corner_normals, 'vector', 3)
    normals *= [127, -127, 127]
    packed = np.zeros((len(idx), 14), np.uint8)
    packed[:, :6] = qpos[idx].view(np.uint8)
    packed[:, 6:10] = quv.view(np.uint8)
    packed[:, 10:13] = np.rint(normals).astype(np.int8).view(np.uint8)
    col = mesh.color_attributes.get('Col')
    if col and col.domain == 'CORNER':
        packed[:, 13] = np.rint(np.clip(array(col.data, 'color', 4)[:, 2], 0, 1)*255)
    verts, remap = np.unique(packed.view('V14').ravel(), return_inverse=True)
    tris = array(mesh.loop_triangles, 'loops', 3, np.int32)
    mats = array(mesh.loop_triangles, 'material_index', 1, np.int32).ravel()
    # 合并同材质的索引。共享母件只写一份，由 WebGL 实例化。
    tris = tris[np.argsort(mats, kind='stable')][:, [0, 2, 1]]
    indices = remap.ravel()[tris].astype('<u2' if len(verts) <= 65535 else '<u4')
    counts = np.bincount(mats, minlength=len(row['slots']))*3
    return dict(vertices=add(verts.tobytes()), indices=add(indices.tobytes()), width=indices.itemsize,
                counts=counts.tolist(), base=base, span=span, uv0=uv0, uvspan=uvspan,
                title=row['title'], group=row['group'], slots=row['slots'], assetPath=row['assetPath'])


def texture(name, channel, target, directory, add):
    """仅缩小预览贴图。保持源图与 UE 包不变，浏览器着色器按通道选择色彩空间。"""
    path = TEXTURES / (name + '.png')
    if path.parent != TEXTURES or sha256(path.read_bytes()).hexdigest() != channel['sha256']:
        raise ValueError('发布贴图校验失败 ' + name)
    image = bpy.data.images.load(str(path))
    try:
        image.scale(target, target)
        preview = directory / (name + '.jpg')
        image.file_format = 'JPEG'
        image.filepath_raw = str(preview)
        image.save()
        return add(preview.read_bytes())
    finally:
        bpy.data.images.remove(image)


def main():
    if Path(bpy.data.filepath).resolve() != (KIT / 'hudson.blend').resolve():
        raise ValueError('需要加载本工程 library/kits/hudson/hudson.blend')
    CACHE.mkdir(parents=True, exist_ok=True)
    catalog = json.loads((KIT / 'catalog.json').read_bytes())
    channels = json.loads((TEXTURES / 'channels.json').read_bytes())
    payload = bytearray()

    def add(blob):
        payload.extend(b'\0' * (-len(payload) % 4))
        start = len(payload)
        payload.extend(blob)
        return [start, len(blob)]

    parts = {key: geometry(row, add) for key, row in catalog['parts'].items()}
    labels = {m for p in parts.values() for m in p['slots'] if m.startswith('MI_HD_')}
    with TemporaryDirectory(dir=CACHE) as tempdir:
        folder = Path(tempdir)
        maps = {}
        for name, channel in channels.items():
            mat = 'MI' + name[1:].rsplit('_', 1)[0]
            if mat not in labels:
                continue
            dim = 2048 if mat in {'MI_HD_Trim','MI_HD_Brick','MI_HD_Stone'} else 512
            maps.setdefault(mat, {})[channel['role']] = texture(name, channel, dim, folder, add)
        if any(set(maps[label]) != {'BC', 'N', 'ORM'} for label in labels):
            raise ValueError('贴图通道不完整')
        head = json.dumps(dict(version=1, parts=parts, maps=maps),
                          ensure_ascii=False, separators=(',', ':')).encode('utf8')
        head += b' ' * (-len(head) % 4)
        path = folder / 'hudson.bin'
        with path.open('wb') as file:
            file.write(struct.pack('<I', len(head)))
            file.write(head)
            file.write(payload)
        print('Hudson', len(parts), 'meshes', len(maps), 'surfaces', path.stat().st_size, 'bytes')
        path.replace(CACHE/'hudson.bin')


if __name__ == '__main__':
    main()
