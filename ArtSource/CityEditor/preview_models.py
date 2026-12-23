"""从 UE 5.9 的已验收 RUV1 缓冲生成建筑浏览器预览。仅读取模型与样例。

py -3 -B ArtSource/CityEditor/preview_models.py [--buffers <UV/Final>] [--verify]
依赖 Python 3.11+、NumPy、Pillow。每个网格独立压缩，网页只解码当前楼栋。
"""
from __future__ import annotations

import argparse
import base64
from collections import defaultdict
import gzip
import json
import math
from pathlib import Path
import struct
import sys

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "ArtSource/RainCrossing"
SAMPLE = ROOT / "Examples/RainCrossing.json"
OUTPUT = ROOT / "Scripts/LevelControl/Web/city_original.js"
QA_ROOT = ROOT.parent if ROOT.parent.name == "QA" else ROOT.parent / "LiveLayout59_Local/QA"
DEFAULT_BUFFERS = QA_ROOT / "LL59_RainReview/Saved/RainReview/UV/Final"
sys.path[:0] = [str(ART / "Checks"), str(ART)]
import render_uv as uv
from architecture import PALETTE


def check(ok, message):
    if not ok:
        raise ValueError(message)


# 标记 0 固定，1 墙面，2 玻璃，3 灯箱与明窗。保持幕墙和金属构件之间的明暗对比。
GLASS = {"glass", "ocean", "frost", "mist", "mirror", "smoke", "shadow", "umber", "glazing", "guard"}
LIGHT = {"warm", "ivory", "office", "strip", "led", "amber", "tail", "aqua", "indigo", "linen", "sand"}
WALL = {"base", "ash", "slate", "steel", "alloy", "carbon", "grout", "wall"}
RAIN = "/Game/AI_layout/RainCrossing/"
MAT = RAIN + "Materials/"
TILE = MAT + "MI_Rain_Tile_ar_"
PROTECTED = tuple(RAIN + "Modules/SM_Rain_architecture_" + k + "_"
                  for k in ("arcliner", "foyer", "clock", "video"))
PAINTABLE = {MAT + "MI_Rain_Wall", MAT + "MI_Rain_Exterior", "/Game/AI_layout/City/MI_City_Surface"}
WINDOWS = {TILE + k for k in ("smoke", "mist", "fog", "onyx")}
FIXED = {
    "MI_City_Surface": ("#667e90", 0),
    "M_City_Glass": ("#24526e", 2),
    "M_Rain_Glazing": ("#345a74", 2),
    "M_Rain_Guard": ("#4b748f", 2),
    "M_Rain_Horizon": ("#7c92b4", 3),
    "M_Rain_WatchA": ("#2d3742", 3),
    "M_Rain_WatchB": ("#456581", 3),
}


def rgb(hex_color):
    return np.frombuffer(bytes.fromhex(hex_color[1:]), dtype=np.uint8)


def daylight(c):
    """保留原作 sRGB 色相。提亮背光墙板，灯箱和亮窗保留发光色。"""
    if c in LIGHT:
        return rgb(PALETTE[c][0])
    color = rgb("#455361" if c == "wall" else PALETTE[c][0])
    if c in GLASS:
        color = color * 1.18 + [5, 8, 12]
    elif c in WALL:
        color = color * 1.31 + [22, 23, 23]
    else:
        color = color * 1.09 + 7
    return np.uint8(np.clip(np.rint(color), 0, 255))


def sign_palette():
    """每块灯箱只保留一份背景色，不向网页分发图集或文字。"""
    atlas = uv.read(ART / "Signs/manifest.json")
    with Image.open(ART / "Signs" / atlas["image"]) as img:
        check(img.size == tuple(atlas["size"]), "灯箱图集尺寸与清单不一致")
        pixels = np.asarray(img)
        colors = []
        for region in atlas["regions"].values():
            x, y, w, h = region["rect"]
            sample = pixels[y:y+h:4, x:x+w:4, :3].reshape(-1, 3)
            colors.append((region["uv"], np.uint8(np.median(sample, axis=0))))
    return colors


def surface_palette():
    bands = uv.read(ART / "Surfaces/bands.json")
    return {k[3:]: limits for k, limits in bands.items() if k.startswith("ar_")}


def can_paint(path, material):
    """与 Content/Python/city_finishes.py 的 CityPalette._wall_slots 同步。

    UE 给整槽调色。即使 B 层含金属压条或暗窗色带，这个槽也只能整体处理。
    """
    base = material.split(".")[0]
    return not path.startswith(PROTECTED) and (
        base in PAINTABLE or base.startswith(TILE) and base not in WINDOWS
    )


def colors_for(slot, mesh, t, bands, signs):
    rgba = np.empty((len(t), 4), dtype=np.uint8)
    if slot in FIXED:
        color, role = FIXED[slot]
        rgba[:] = [*rgb(color), role]
        return rgba
    vc = mesh.colors[t]
    if slot == "M_InteriorGlass":
        # 原视差窗的 R 通道选室内变体，G 通道控制亮度。
        shades = np.array([[243, 200, 133], [151, 183, 202], [234, 181, 126], [169, 202, 226]])
        tint = shades[np.rint(vc[:, 0, 0] / 85).astype(int)]
        glow = vc[:, 0, 1] / 255
        rgba[:, :3] = np.rint(tint * (.48 + glow[:, None] * .52))
        rgba[:, 3] = np.where(glow >= .55, 3, 2)
        return rgba
    if slot == "M_Rain_Signs":
        seen = np.zeros(len(t), dtype=bool)
        u, v = mesh.texcoords[t, 0].mean(axis=1).T
        for (x0, y0, x1, y1), color in signs:
            inside = (x0 <= u) & (u <= x1) & (y0 <= v) & (v <= y1)
            check(not (inside & seen).any(), "灯箱 UV 同时命中多个色块")
            rgba[inside] = [*color, 3]
            seen |= inside
        check(seen.all(), "未知的灯箱 UV")
        return rgba

    red = vc[:, :, 0]
    tile = (red == 0).all(axis=1)
    trim = (red == 255).all(axis=1)
    check((tile | trim).all(), "出现混合材质面 " + slot)
    # M_BlendMaster 的 A 层按槽名辨色，B 层使用 Trim Sheet 的条带位置。
    if tile.any():
        name = "wall" if slot == "MI_Rain_Wall" else slot.removeprefix("MI_Rain_Tile_ar_")
        check(name == "wall" or name in PALETTE, "未知平铺材质 " + slot)
    else:
        name = ""
    groups = {name: tile} if name else {}
    if trim.any():
        check(slot == "MI_Rain_Exterior" or slot.startswith("MI_Rain_Tile_ar_"), "未知条带材质 " + slot)
        v = mesh.texcoords[t, 0, 1].mean(axis=1)
        found = np.zeros(len(t), dtype=bool)
        for key, (lo, hi) in bands.items():
            mask = trim & (lo <= v) & (v <= hi)
            if mask.any():
                groups[key] = groups.get(key, False) | mask
                check(not (mask & found).any(), "条带重叠 " + slot)
                found |= mask
        check((found == trim).all(), "条带表面未匹配 " + slot)
    for key, mask in groups.items():
        role = 2 if key in GLASS else 3 if key in LIGHT else 0
        rgba[mask] = [*daylight(key), role]
    return rgba


def verify_pose(part, c, native, centered):
    """逐顶点与执行器回执比对。非等比缩放、旋转及异形主体的原点偏移均参与。"""
    check(c["assetPath"] == part["meshPath"], c["id"] + " 网格与回执不符")
    size = np.array(c["sizeCm"])
    scale = size / c["sourceSizeCm"]
    if c.get("mirrorX"):
        scale[0] *= -1
    yaw = math.radians(c.get("yawDegrees", 0))
    co, si = math.cos(yaw), math.sin(yaw)
    rot = np.array([[co, si, 0], [-si, co, 0], [0, 0, 1]])
    rendered = (centered * scale) @ rot + c["positionCm"] + [0, 0, size[2] / 2]
    error = float(np.max(np.abs(rendered - uv.physical(native, part))))
    check(error <= .001, f"{c['id']} 世界坐标偏差 {error} cm")
    return error


def encode(path, mesh, slots, origin, bands, signs):
    # 仅合并坐标相同的点。颜色和用途逐面带出，渲染时重新计算面法线。
    points = np.asarray(mesh.positions - origin, dtype="<f4")
    _, first, inverse = np.unique(points, axis=0, return_index=True, return_inverse=True)
    order = np.argsort(first)
    vertex = points[first[order]]
    index = np.argsort(order)[inverse.reshape(-1)]
    check(len(vertex) < 65536, "单网格超过 Uint16 索引容量")
    faces, shades, emissive = [], [], []
    for section in mesh.sections:
        slot = slots[section.slot].split(".")[-1]
        t = section.triangles
        ids = index[t]
        if slot == "M_Rain_Lumina":
            # export_fbx 逐面叠加一层同位发光片。平面色预览不重复绘制，避免深度闪烁。
            emissive.append(ids)
            continue
        p = points[t].astype(float)
        normal = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        winding = np.einsum("ij,ij->i", normal, mesh.normals[t].mean(axis=1))
        check((np.abs(winding) > 1.e-7).all(), "法向不可判定")
        # UE 导出的面序与网页叉积相反，统一成叉积与原法向同向。
        flip = winding < 0
        ids[flip] = ids[flip, ::-1]
        faces.append(ids)
        paint = colors_for(slot, mesh, t, bands, signs)
        if can_paint(path, slots[section.slot]):
            # 低位标记可换色槽。高位区分同槽的 B 层，换墙材质时保留原 Trim 细节。
            trim = (mesh.colors[t, 0] == 255).all(axis=1)
            paint[:, 3] = np.where(trim, 0x81, 1)
        shades.append(paint)
    faces = np.asarray(np.concatenate(faces), dtype="<u2")
    if emissive:
        def key(rows):
            a, b, c = np.sort(np.int64(rows), axis=1).T
            return (a << 32) | (b << 16) | c
        check(np.isin(key(np.concatenate(emissive)), key(faces)).all(), "发光片没有对应的实体")
    shades = np.concatenate(shades)
    chunk = (struct.pack("<4sII", b"CB01", len(vertex), len(faces))
             + vertex.tobytes() + faces.tobytes() + shades.tobytes())
    return base64.b64encode(gzip.compress(chunk, compresslevel=9, mtime=0)).decode("ascii"), points, len(faces)


JS = r"""/* 由 ArtSource/CityEditor/preview_models.py 生成。每个包仅存一份静态网格。
 * 原点是 sourceOriginCm（原生包围盒中心）。坐标为局部 XYZ 厘米，三角形叉积朝外。
 * 先按 sizeCm/sourceSizeCm 缩放、镜像局部 X，再绕 Z 旋转，最后平移到底面中心加半高。
 * 三角面颜色为 sRGB。角色 0 固定色、1 墙面、2 玻璃、3 灯箱及明窗。
 * trim[i]=1 标记可调色墙槽内的 B 层，换材质时仍保留原有条带色。
 */
(function () {
  'use strict';
  const packed = __PACKED__;
  const cache = new Map();
  const has = key => Object.prototype.hasOwnProperty.call(packed, key);

  async function decode(key) {
    if (typeof DecompressionStream !== 'function') throw new Error('当前浏览器缺少 gzip 解码功能');
    const raw = atob(packed[key]);
    const bytes = new Uint8Array(raw.length);
    for (let i=0; i<raw.length; i++) bytes[i]=raw.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const buf = await new Response(stream).arrayBuffer();
    const header = new DataView(buf);
    const nv = header.getUint32(4,true), n = header.getUint32(8,true);
    if (header.getUint32(0,false)!==0x43423031 || !n || !nv || buf.byteLength!==12+12*nv+10*n) {
      throw new Error('楼体预览数据损坏 '+key);
    }
    const vertex = new Float32Array(buf,12,3*nv);
    const index = new Uint16Array(buf,12+12*nv,3*n);
    const paint = new Uint8Array(buf,12+12*nv+6*n);
    const positions = new Float32Array(9*n), colors = new Uint8Array(3*n), roles = new Uint8Array(n);
    const trim = new Uint8Array(n);
    for (let i=0; i<index.length; i++) {
      const v=index[i]*3, k=i*3;
      if (v>=vertex.length) throw new Error('楼体预览索引越界 '+key);
      positions[k]=vertex[v];
      positions[k+1]=vertex[v+1];
      positions[k+2]=vertex[v+2];
    }
    for (let i=0; i<n; i++) {
      colors[3*i]=paint[4*i];
      colors[3*i+1]=paint[4*i+1];
      colors[3*i+2]=paint[4*i+2];
      roles[i]=paint[4*i+3]&127;
      trim[i]=paint[4*i+3]>>>7;
    }
    return Object.freeze({positions,colors,roles,trim});
  }

  // 异步解码也按路径复用。多个实例共用返回的数组，请在渲染阶段另存世界坐标。
  async function load(components) {
    const items = [];
    for (const item of components || []) {
      const key=item?.assetPath || item?.meshPath;
      if (typeof item?.id!=='string' || item.kind==='city_building' || !has(key)) continue;
      if (!cache.has(key)) {
        cache.set(key,decode(key).catch(err=>{cache.delete(key); throw err;}));
      }
      items.push(cache.get(key).then(mesh=>[item.id,mesh]));
    }
    return new Map(await Promise.all(items));
  }
  const api = Object.freeze({load,has});
  if (typeof window!=='undefined') window.CityOriginal=api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})();
"""


def generate(folder):
    db = uv.read(folder / "buffers.json")
    check(db["ok"] and not db["offline"] and db["engine"].startswith("5.9."), "需要 UE 5.9 的实测缓冲")
    check(db["recipeHash"] == uv.sha(SAMPLE), "样例已变更，需重新导出 RUV1")
    parts = {p["id"]: p for p in db["parts"]}
    groups = defaultdict(list)
    for c in uv.read(SAMPLE)["components"]:
        if c["id"].startswith("rain/architecture/") and not c["id"].startswith("rain/architecture/site/"):
            groups[c["assetPath"]].append(c)
    count = sum(map(len, groups.values()))
    check(count == 220, "建筑清单变化，请复核归属")
    bands, signs = surface_palette(), sign_palette()
    payload = {}
    total = triangles = 0
    error = 0.
    for path, instances in sorted(groups.items()):
        row = db["meshes"][path]
        asset = ROOT / "Content" / (path.split(".")[0].removeprefix("/Game/") + ".uasset")
        check(uv.sha(asset) == row["sourceHash"], "本地资产与 RUV1 不符 " + path)
        mesh = uv.load(folder / row["file"], row["sha256"])[0]
        origin = instances[0]["sourceOriginCm"]
        payload[path], centered, faces = encode(path, mesh, row["slots"], origin, bands, signs)
        triangles += faces
        total += sum(len(s.triangles) for s in mesh.sections)
        for c in instances:
            check(c["sourceOriginCm"] == origin, "同网格原点不一致 " + c["id"])
            check(np.allclose(c["sourceSizeCm"], np.ptp(centered, axis=0), rtol=0, atol=.001),
                  "原生尺寸改变 " + c["id"])
            error = max(error, verify_pose(parts[c["id"]], c, mesh.positions, centered))
    script = JS.replace("__PACKED__", json.dumps(payload, indent=2)).encode("utf-8")
    check(len(script) < 7_000_000, "浏览器预览包超过 7 MB")
    print(f"{count} 件 / {len(groups)} 网格，{triangles} 面，合并 {total-triangles} 个同位发光面。"
          f"最大坐标偏差 {error:.7f} cm，预览包 {len(script):,} 字节。")
    return script


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--buffers", type=Path, default=DEFAULT_BUFFERS)
    parser.add_argument("--verify", action="store_true", help="与已提交的预览文件逐字节比对，不写入")
    args = parser.parse_args()
    data = generate(args.buffers)
    if args.verify:
        check(OUTPUT.read_bytes().replace(b"\r\n", b"\n") == data, "city_original.js 已过期")
    else:
        OUTPUT.write_bytes(data)


if __name__ == "__main__":
    main()
