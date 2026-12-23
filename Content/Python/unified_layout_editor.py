"""NewMap 的关卡协作菜单，负责预览、确认建造和场景恢复。"""

import ctypes
from ctypes import wintypes
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import subprocess
import sys
import time

import unreal as u

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "Scripts/LevelControl"))
import unified_layout as layout
import city_runtime
import live_export_editor
import level_follow


def prepare_editor():
    """在 PIE 复制关卡前重绑文件通道，避免引用原工作区的绝对路径。"""
    actor_system = u.get_editor_subsystem(u.EditorActorSubsystem)
    actors = [actor for actor in actor_system.get_all_level_actors()
              if actor.get_class().get_name() == "BP_NewMapLayoutExecutor_C"]
    if len(actors) != 1:
        raise RuntimeError("NewMap 需要且只能有一个蓝图执行器")
    if not u.STLayoutProjectLibrary.bind_executor_files(
            actors[0], str(layout.live_layout.COMMAND), str(layout.live_layout.RECEIPT)):
        raise RuntimeError("无法为蓝图执行器绑定当前工程的文件路径")
    return layout.prepare_editor()


class OpenFileName(ctypes.Structure):
    """Windows 原生单文件选择器的参数。"""

    _fields_ = [
        ("size", wintypes.DWORD), ("owner", wintypes.HWND), ("instance", wintypes.HINSTANCE),
        ("filter", wintypes.LPCWSTR), ("custom_filter", wintypes.LPWSTR), ("max_custom_filter", wintypes.DWORD),
        ("filter_index", wintypes.DWORD), ("file", wintypes.LPWSTR), ("max_file", wintypes.DWORD),
        ("file_title", wintypes.LPWSTR), ("max_file_title", wintypes.DWORD), ("initial_dir", wintypes.LPCWSTR),
        ("title", wintypes.LPCWSTR), ("flags", wintypes.DWORD), ("file_offset", wintypes.WORD),
        ("extension_offset", wintypes.WORD), ("default_extension", wintypes.LPCWSTR), ("custom_data", wintypes.LPARAM),
        ("hook", ctypes.c_void_p), ("template", wintypes.LPCWSTR), ("reserved", ctypes.c_void_p),
        ("reserved_value", wintypes.DWORD), ("extended_flags", wintypes.DWORD),
    ]


def select_design():
    path = ctypes.create_unicode_buffer(32768)
    active_window = ctypes.windll.user32.GetActiveWindow
    active_window.restype = wintypes.HWND
    dialog = OpenFileName(size=ctypes.sizeof(OpenFileName), owner=active_window(),
                          filter="LGG 与蓝图 JSON\0*.json\0\0", filter_index=1,
                          file=ctypes.cast(path, wintypes.LPWSTR), max_file=len(path),
                          title="导入 LGG 或蓝图构件 JSON", flags=0x800 | 0x1000 | 0x8 | 0x80000)
    picker = ctypes.windll.comdlg32.GetOpenFileNameW
    picker.argtypes = (ctypes.POINTER(OpenFileName),)
    picker.restype = wintypes.BOOL
    if picker(ctypes.byref(dialog)):
        return json.loads(Path(path.value).read_text(encoding="utf-8-sig"))
    if ctypes.windll.comdlg32.CommDlgExtendedError():
        raise RuntimeError("Windows 无法打开文件选择器")
    return None


class LayoutMenu:
    """在主线程管理 PIE 和菜单，在工作线程等待蓝图回执，避免阻塞 UE。"""

    def __init__(self):
        self.editor = u.get_editor_subsystem(u.UnrealEditorSubsystem)
        self.level = u.get_editor_subsystem(u.LevelEditorSubsystem)
        self.executor = ThreadPoolExecutor(max_workers=1)
        self.pending = None
        self.preview = None
        self.ticket = None
        self.next_status = 0
        self.pending_observation = None
        self.registered = False
        self.next_registration = 0
        self.last_package = None
        self.next_map_check = 0
        self.tick_handle = u.register_slate_post_tick_callback(self.tick)

    @staticmethod
    def is_new_map(world):
        if world is None:
            return False
        package = world.get_path_name().split(".", 1)[0]
        return re.fullmatch(r"/Game/AI_layout/level/(?:UEDPIE_\d+_)?NewMap", package) is not None

    def register(self):
        menus = u.ToolMenus.get()
        main = menus.find_menu("LevelEditor.MainMenu")
        if main is None or not self.editor.get_editor_world():
            return
        if self.is_new_map(self.editor.get_editor_world()) and not self.level.is_in_play_in_editor():
            terrain=prepare_editor()
            if terrain:
                import live_landscape_editor
                live_landscape_editor.restore_design(self.editor.get_editor_world(),terrain)
        menu = main.add_sub_menu("STLayout", "", "STLayout", "关卡协作", "LGG 与蓝图共用的关卡工作台")
        for action, label, tip in (
            ("whitebox", "打开白盒编辑器与构件库", "打开本工程的双视图工作台，播放后可预览和确认"),
            ("preview", "导入 JSON 并逐件预览…", "选择 LGG 房间设计或蓝图参数构件，在播放视口查看每个拼接件"),
            ("apply", "应用已预览方案", "合并候选构件，收到蓝图回执后保存"),
            ("cancel", "取消预览", "清除预览框架，保留已应用构件"),
            ("restore", "播放并恢复已保存场景", "在 NewMap 播放视口恢复构件，按 P 打开平面图"),
        ):
            entry = u.ToolMenuEntry(name="STLayout_" + action, type=u.MultiBlockType.MENU_ENTRY)
            entry.set_label(label)
            entry.set_tool_tip(tip)
            entry.set_string_command(u.ToolMenuStringCommandType.PYTHON, "", f"import unified_layout_editor; unified_layout_editor.invoke('{action}')")
            menu.add_menu_entry("STLayoutActions", entry)
        menus.refresh_all_widgets()
        self.registered = True
        u.log("ST_UNIFIED_LAYOUT_MENU_READY " + self.editor.get_editor_world().get_name())

    def queue(self, operation, design=None):
        if self.pending is not None:
            raise RuntimeError("正在等待上一次蓝图回执")
        playing = self.level.is_in_play_in_editor()
        world = self.editor.get_game_world() if playing else self.editor.get_editor_world()
        if not self.is_new_map(world):
            raise RuntimeError("请先打开 NewMap")
        if operation == "preview":
            layout.merge_design(layout.read_scene(), design)
        if operation == "apply" and (not self.ticket or self.preview != design):
            raise RuntimeError("请先预览当前方案")
        if not playing:
            prepare_editor()
            self.level.editor_request_begin_play()
        self.pending = (operation, design, time.monotonic() + 35, None)

    def capture_observation(self):
        """仅在请求到达后的新 PIE 帧截图。Slate 单独刷新时仍由请求端控制超时。"""
        request, world_name, observed_at = self.pending_observation
        world = self.editor.get_game_world()
        if not world or world.get_path_name() != world_name:
            self.pending_observation = None
            return
        game_time = u.GameplayStatics.get_time_seconds(world)
        if game_time == observed_at:
            return
        self.pending_observation = None
        controller = u.GameplayStatics.get_player_controller(world, 0)
        if game_time < observed_at or not controller:
            return
        try:
            request.unlink()
        except FileNotFoundError:
            # 调用方可能已经超时，或请求已被另一进程领取。
            return
        target = request.with_suffix(".png").as_posix()
        u.SystemLibrary.execute_console_command(world, f'HighResShot 1 filename="{target}"', controller)

    def update_status(self):
        if self.pending_observation is not None:
            self.capture_observation()
        if time.monotonic() < self.next_status:
            return
        self.next_status = time.monotonic() + .35
        world = self.editor.get_game_world()
        root = layout.live_layout.ROOT
        if not self.is_new_map(world):
            (root / "editor-status.json").unlink(missing_ok=True)
            return
        cls = u.load_class(None, "/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C")
        actors = u.GameplayStatics.get_all_actors_of_class(world, cls)
        controller = u.GameplayStatics.get_player_controller(world, 0)
        layout.live_layout.atomic(root / "editor-status.json", {
            "map": "NewMap", "at": time.time(), "executors": len(actors),
            "yawDegrees": controller.get_control_rotation().yaw if controller else None})
        if not controller or len(actors) != 1:
            self.pending_observation = None
            return
        if self.pending_observation is not None and self.pending_observation[0].exists():
            return
        self.pending_observation = None
        for request in (root / "Observations").glob("*.json"):
            if re.fullmatch(r"[0-9a-f]{32}", request.stem) and request.is_file():
                self.pending_observation = request, world.get_path_name(), u.GameplayStatics.get_time_seconds(world)
                break

    def follow_level(self):
        """通过编辑器持久世界识别地图。关卡装载的空帧和 PIE 副本不参与切换。"""
        now = time.monotonic()
        if now < self.next_map_check or self.level.is_in_play_in_editor():
            return
        self.next_map_check = now + .25
        world = self.editor.get_editor_world()
        if not world:
            return
        package = world.get_path_name().split(".", 1)[0]
        if package == self.last_package:
            return
        try:
            level_follow.publish(package)
        except (OSError, ValueError) as error:
            u.log_warning(f"LiveLayout 关卡识别失败 {error}")
            self.next_map_check = now + 5
            return
        if self.last_package is not None:
            self.ticket = self.preview = None
            if self.is_new_map(world) and not self.level.is_in_play_in_editor():
                try:
                    prepare_editor()
                except (OSError, RuntimeError, ValueError) as error:
                    u.log_warning(f"LiveLayout 切回原场景时未绑定执行器 {error}")
        self.last_package = package

    def tick(self, _delta):
        self.follow_level()
        if self.registered:
            import level_playtest_editor
            level_playtest_editor.poll(self)
        import live_landscape_editor
        live_landscape_editor.poll(self, layout.live_layout)
        live_export_editor.poll(self, prepare_editor, layout.live_layout)
        if not self.registered:
            if time.monotonic() < self.next_registration:
                return
            try:
                self.register()
            except Exception as error:
                # 大草案在首次连接时仍可能占用写锁，待事务完成再绑定，不能永久停掉回执。
                if isinstance(error, layout.layout_state.LayoutBusy):
                    self.next_registration = time.monotonic() + .5
                    return
                u.unregister_slate_post_tick_callback(self.tick_handle)
                u.log_error(f"ST_UNIFIED_LAYOUT_MENU_ERROR {error}")
            return
        self.update_status()
        city_runtime.tick(self.editor, self.is_new_map)
        if self.pending is None:
            return
        operation, design, deadline, job = self.pending
        if job is None:
            if self.is_new_map(self.editor.get_game_world()):
                ticket = self.ticket if operation in ("apply", "cancel") else None
                self.pending = (operation, design, deadline, self.executor.submit(layout.run, operation, design, ticket=ticket))
            elif time.monotonic() > deadline:
                self.pending = None
                report_error("NewMap 播放未就绪，请检查 UE 视口")
            return
        if not job.done():
            return
        self.pending = None
        try:
            result = job.result()
        except Exception as error:
            report_error(str(error))
            return
        self.preview = design if operation == "preview" else None
        self.ticket = result.get("ticket") if operation == "preview" else None
        u.log(f"ST_UNIFIED_LAYOUT_RECEIPT {operation} {json.dumps(result, ensure_ascii=False)}")


def report_error(message):
    u.log_error(f"ST_UNIFIED_LAYOUT_ERROR {message}")
    u.EditorDialog.show_message("关卡协作", message, u.AppMsgType.OK)


def invoke(operation):
    try:
        if menu.pending is not None:
            raise RuntimeError("正在等待上一次蓝图回执")
        if operation == "whitebox":
            subprocess.Popen(["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
                              str(layout.PROJECT / "Scripts/Workbench.ps1"), "-Action", "Whitebox"],
                             cwd=layout.PROJECT, creationflags=subprocess.CREATE_NO_WINDOW)
        elif operation == "preview":
            design = select_design()
            if design is not None:
                menu.queue(operation, design)
        elif operation == "apply":
            if menu.preview is None:
                raise RuntimeError("请先导入并预览方案")
            menu.queue(operation, menu.preview)
        else:
            menu.queue(operation)
    except (OSError, RuntimeError, ValueError) as error:
        report_error(str(error))


menu = None


def install():
    global menu
    if menu is None:
        menu = LayoutMenu()
