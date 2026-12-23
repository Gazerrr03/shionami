"""Blender 无界面只读验证。诊断仅输出白名单布尔状态及版本。"""
import json
from pathlib import Path
import sys
import tomllib
import bpy

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
result = {"ok": False, "blender": bpy.app.version_string, "online": bool(bpy.app.online_access)}
try:
    import ll59_marso as link
    from bl_ext.user_default.marso import preferences
    from bl_ext.user_default.marso.services import projects
    from bl_ext.user_default.marso.ui.components import setup
    opt = preferences.get_addon_preferences(bpy.context)
    manifest = Path(preferences.__file__).with_name("blender_manifest.toml")
    result.update(addon=tomllib.loads(manifest.read_text(encoding="utf-8"))["version"],
                  installed=link.__name__ in bpy.context.preferences.addons,
                  credential=bool(link.winvault.read()), preference_empty=not opt.api_key,
                  listener=opt.bridge_enabled, relay=opt.relay_enabled,
                  folders=all(Path(p).is_dir() for p in (opt.cache_dir, opt.downloads_dir)))
    if not result["installed"] or not result["preference_empty"]:
        raise RuntimeError("SETUP")
    if args and (len(args) != 2 or args[0] != "--bind"):
        raise ValueError("INVALID_ARGS")
    selected = link.verify(args[1] if args else None)
    result["project_found"] = True
    link.link_project()
    target = projects.target()
    result["project_bound"] = bool(target and target.project_id == selected.project_id and
                                   target.graph_id == selected.graph_id)
    result["ui_ready"] = setup.setup_blocker(bpy.context) is None
    key = link.winvault.read()
    home = Path(bpy.utils.user_resource("CONFIG"))
    result["private"] = all(key.encode(encoding) not in f.read_bytes()
                             for f in [*home.glob("userpref.blend*"), link.profile()]
                             for encoding in ("utf-8", "utf-16-le"))
    result["ok"] = all(result[k] for k in ("project_bound", "ui_ready", "private", "folders",
                                            "credential", "online"))
except Exception as exc:
    result["error"] = type(exc).__name__
    if getattr(exc, "args", ()) and exc.args[0] in ("PROJECT_NOT_FOUND", "NO_PROJECT", "NO_CREDENTIAL",
                                                  "SETUP", "STORED_PREFERENCE", "PROJECT_BIND", "PROJECT_MISMATCH"):
        result["reason"] = exc.args[0]
    code = getattr(exc, "status_code", getattr(exc, "code", None))
    if isinstance(code, int):
        result["status"] = code
print("LL59_MARSO " + json.dumps(result, ensure_ascii=True))
if not result["ok"]:
    raise SystemExit(1)
