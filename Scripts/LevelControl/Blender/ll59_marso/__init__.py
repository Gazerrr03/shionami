"""为 Blender 5.3 独立版接入 Marso 的内存配置和已验证的工作区。"""
bl_info = {"name": "LiveLayout · Marso", "author": "LiveLayout59",
           "version": (1, 0, 0), "blender": (5, 3, 0), "category": "3D View",
           "location": "3D View > Sidebar > Marso",
           "description": "从 Windows 凭据管理器连接 Marso，不在 Blender 偏好中保存密钥"}

from importlib import import_module
from pathlib import Path
import json
import uuid

import bpy
from bpy.app.handlers import persistent
from . import winvault

MARSO = "bl_ext.user_default.marso"
ENDPOINT = "https://virtuoso-api.prod.marso.ai/api/public/v1"
_links = {}
_ready = False
_state = ""


def profile():
    return Path(bpy.utils.user_resource("CONFIG")) / "ll59_marso.json"


def project():
    try:
        data = json.loads(profile().read_text(encoding="utf-8"))
        return {k: str(data[k]) for k in ("name", "project_id", "graph_id")}
    except (OSError, KeyError, ValueError, TypeError):
        return None


def _restore_ui():
    for module, original in _links.items():
        module.get_addon_preferences = original
    _links.clear()


def connect():
    """官方服务读 effective_preferences。1.22.8 的三个 UI 模块仍直接读取落盘字段。"""
    global _ready, _state
    _ready = False
    _restore_ui()
    if MARSO not in bpy.context.preferences.addons:
        _state = "请启用 Marso 插件"
        return False
    prefs = import_module(MARSO + ".preferences")
    prefs.set_runtime_overrides(api_key="", api_endpoint="")
    if prefs.DEFAULT_API_ENDPOINT != ENDPOINT:
        _state = "请核对 Marso 服务地址"
        return False
    try:
        key = winvault.read()
    except (OSError, ValueError):
        _state = "本机凭据读取失败"
        return False
    if not key:
        _state = "未在 Windows 登记凭据"
        return False
    prefs.set_runtime_overrides(api_key=key, api_endpoint=ENDPOINT)
    for suffix in ("ui.components.setup", "ui.components.lazy", "ui.panels.library"):
        module = import_module(MARSO + "." + suffix)
        if getattr(module, "get_addon_preferences", None) is prefs.get_addon_preferences:
            _links[module] = module.get_addon_preferences
            module.get_addon_preferences = prefs.effective_preferences
    _ready = True
    _state = "已载入 Windows 凭据"
    return True


def link_project(*, force=False):
    """只给空白启动场景预选项目，不覆盖既有 .blend 的工作区。"""
    if not _ready or (not force and bpy.data.filepath):
        return False
    data = project()
    scene = bpy.context.scene
    if not data or not scene or not hasattr(scene, "marso_save_project_id"):
        return False
    if scene.marso_save_project_id and not force:
        return scene.marso_save_project_id == data["project_id"]
    api = import_module(MARSO + ".core.mcp_api")
    targets = import_module(MARSO + ".services.projects")
    # 不伪造远程项目列表，保留插件按需刷新行为。
    targets._apply(scene, api.StudioProject(**data))
    return targets.target(scene).project_id == data["project_id"]


def verify(target=None):
    """通过官方插件的 GET 项目列表验证。只接受指定 URL 中的 UUID。"""
    if not connect():
        raise RuntimeError("NO_CREDENTIAL")
    prefs = import_module(MARSO + ".preferences")
    api = import_module(MARSO + ".core.mcp_api")
    account = import_module(MARSO + ".services.account")
    setup = import_module(MARSO + ".ui.components.setup")
    session = account.open_session()
    if session.base_url != ENDPOINT or setup.setup_blocker(bpy.context):
        raise RuntimeError("SETUP")
    if prefs.get_addon_preferences(bpy.context).api_key:
        raise RuntimeError("STORED_PREFERENCE")
    current = project()
    lookup = str(uuid.UUID(target)) if target else (current or {}).get("project_id")
    if not lookup:
        raise RuntimeError("NO_PROJECT")
    matches = [p for p in api.list_projects(session.api_key, session.base_url)
               if lookup in (p.project_id, p.graph_id)]
    if len(matches) != 1:
        raise LookupError("PROJECT_NOT_FOUND")
    selected = matches[0]
    data = dict(project_id=selected.project_id, graph_id=selected.graph_id, name=selected.name)
    if target:
        tmp = profile().with_suffix(".new")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(profile())
        if not link_project(force=True):
            raise RuntimeError("PROJECT_BIND")
    elif not current or current["project_id"] != selected.project_id:
        raise RuntimeError("PROJECT_MISMATCH")
    return selected


@persistent
def _loaded(_unused):
    if _ready:
        link_project()


def _startup():
    if not _ready:
        connect()
    link_project()
    return None


class LL59_OT_connect(bpy.types.Operator):
    bl_idname = "ll59.connect_marso"
    bl_label = "重新载入本机凭据"
    bl_description = "仅从 Windows 凭据管理器载入到内存，不请求生成或上传"
    def execute(self, context):
        ok = connect()
        self.report({"INFO" if ok else "WARNING"}, _state)
        return {"FINISHED" if ok else "CANCELLED"}


class LL59_OT_project(bpy.types.Operator):
    bl_idname = "ll59.marso_project"
    bl_label = "选用已验证的项目"
    bl_description = "将已核对的 Marso 项目设为当前场景目标，操作仅限本地"
    def execute(self, context):
        if not link_project(force=True):
            self.report({"WARNING"}, "请先通过工作区验证 Marso 项目")
            return {"CANCELLED"}
        return {"FINISHED"}


class LL59_PT_marso(bpy.types.Panel):
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Marso"
    bl_label = "LiveLayout · 本机连接"
    bl_order = 1

    def draw(self, context):
        ui = self.layout
        ui.label(text=_state or "检查插件状态", icon="LOCKED" if _ready else "INFO")
        if not bpy.app.online_access:
            ui.label(text="Blender 在线访问已关闭", icon="ERROR")
        data = project()
        if data:
            selected = getattr(context.scene, "marso_save_project_id", "") == data["project_id"]
            ui.label(text=data["name"], icon="CHECKMARK" if selected else "FILE_FOLDER")
            if not selected and _ready:
                ui.operator("ll59.marso_project")
        ui.operator("ll59.connect_marso", icon="FILE_REFRESH")


_CLASSES = (LL59_OT_connect, LL59_OT_project, LL59_PT_marso)


def register():
    for cls in _CLASSES:
        bpy.utils.register_class(cls)
    bpy.app.handlers.load_post.append(_loaded)
    connect()
    if not bpy.app.background:
        bpy.app.timers.register(_startup, first_interval=0.35, persistent=True)


def unregister():
    global _ready
    if bpy.app.timers.is_registered(_startup):
        bpy.app.timers.unregister(_startup)
    if _loaded in bpy.app.handlers.load_post:
        bpy.app.handlers.load_post.remove(_loaded)
    _restore_ui()
    if _ready and MARSO in bpy.context.preferences.addons:
        import_module(MARSO + ".preferences").set_runtime_overrides(api_key="", api_endpoint="")
    _ready = False
    for cls in reversed(_CLASSES):
        bpy.utils.unregister_class(cls)
