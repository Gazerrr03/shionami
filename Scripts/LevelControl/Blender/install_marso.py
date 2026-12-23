"""在指定的 Blender 5.3 portable 中启用已校验的 Marso 插件和凭据适配器。"""
import hashlib
import importlib
from pathlib import Path
import shutil
import sys
import tomllib
import bpy

EXPECTED = "92f23dfed63c8cfa5eaae79eff3765f19a0fe423f87ac3fc75345cc45a4f84d1"
MODULE = "bl_ext.user_default.marso"
base = Path(bpy.app.binary_path).resolve().parent
portable = base / "portable"
if bpy.app.version[:2] != (5, 3) or Path(bpy.utils.user_resource("CONFIG")).resolve() != portable / "config":
    raise RuntimeError("请使用本工作流独立的 Blender 5.3 portable")
archive = Path(sys.argv[sys.argv.index("--") + 1]).resolve(strict=True)
if hashlib.sha256(archive.read_bytes()).hexdigest() != EXPECTED:
    raise RuntimeError("Marso 1.22.8 插件包校验失败")
repo = "user_default"
prefs = bpy.context.preferences
prefs.filepaths.temporary_directory = str(portable / "temp")
(portable / "temp").mkdir(exist_ok=True)
prefs.system.use_online_access = True
extension = portable / "extensions" / repo / "marso"
if not extension.exists():
    result = bpy.ops.extensions.package_install_files(
        filepath=str(archive), repo=repo, enable_on_install=True)
    if "FINISHED" not in result:
        raise RuntimeError("Marso 安装未完成")
manifest = tomllib.loads((extension / "blender_manifest.toml").read_text(encoding="utf-8"))
if manifest["version"] != "1.22.8" or manifest["id"] != "marso":
    raise RuntimeError("Marso 插件版本不匹配")
if MODULE not in prefs.addons:
    bpy.ops.preferences.addon_enable(module=MODULE)
options = prefs.addons[MODULE].preferences
if options.api_key:
    raise RuntimeError("已配置其他凭据，保留原设置")
for field, name in (("cache_dir", "Cache"), ("downloads_dir", "Downloads")):
    folder = base.parent / "Marso" / name
    folder.mkdir(parents=True, exist_ok=True)
    setattr(options, field, str(folder))
src = Path(__file__).resolve().parent / "ll59_marso"
dst = portable / "scripts" / "addons" / src.name
dst.mkdir(parents=True, exist_ok=True)
if src.name in prefs.addons:
    bpy.ops.preferences.addon_disable(module=src.name)
for name in ("__init__.py", "winvault.py"):
    shutil.copy2(src / name, dst / name)
bpy.utils.refresh_script_paths()
importlib.invalidate_caches()
if "FINISHED" not in bpy.ops.preferences.addon_enable(module=src.name):
    raise RuntimeError("LiveLayout 连接插件启用失败")
if not all(m in prefs.addons for m in (MODULE, src.name)):
    raise RuntimeError("插件注册不完整")
if "FINISHED" not in bpy.ops.wm.save_userpref():
    raise RuntimeError("无法保存 portable 偏好")
print("LL59_INSTALLED", bpy.app.version_string, manifest["version"], dst,
      "credential_in_preferences", bool(options.api_key), "relay", options.relay_enabled,
      "listener", options.bridge_enabled)
