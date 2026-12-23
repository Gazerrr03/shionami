"""仅从本工程的砖材纹理源读取网页预览所需数据，不改源图设置或资产包。"""
import hashlib
import json
from pathlib import Path
import unreal as u

root = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
if root.drive.upper() != "E:" or not (root / "LiveLayout59.uproject").exists():
    raise RuntimeError("需要 LiveLayout59")
out = root / "Saved/CityEditor/PreviewMaps"
out.mkdir(exist_ok=True, parents=True)
path = ("/Game/Fab/Megascans/Surfaces/Industrial_Brick_Ruin_Wall_Brick_Rough_03_vcwhagu/"
        "High/vcwhagu_tier_1/Textures/T_vcwhagu_4k_")
evidence = {}
for suffix in ("B", "N", "ORM"):
    package = root / "Content" / (path[6:] + suffix + ".uasset")
    source = hashlib.sha256(package.read_bytes()).hexdigest()
    tex = u.load_asset(path + suffix)
    if not isinstance(tex, u.Texture2D):
        raise RuntimeError("需要项目内的砖墙纹理")
    file = out / ("Brick_" + suffix + ".png")
    task = u.AssetExportTask()
    task.object = tex
    task.filename = str(file)
    task.automated = True
    task.prompt = False
    task.replace_identical = True
    task.exporter = u.TextureExporterPNG()
    if not u.Exporter.run_asset_export_task(task) or not file.is_file():
        raise RuntimeError("未能读取 " + suffix)
    if hashlib.sha256(package.read_bytes()).hexdigest() != source:
        raise RuntimeError("源纹理发生变化")
    evidence[suffix] = dict(source=path+suffix, asset=source, sha256=hashlib.sha256(file.read_bytes()).hexdigest(),
                            srgb=tex.get_editor_property("srgb"))
(out / "sources.json").write_text(json.dumps(evidence, indent=2), encoding="utf8")
u.log("LL59_WEB_PBR_SOURCE_OK")
