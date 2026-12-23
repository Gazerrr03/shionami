"""编辑器启动时安装关卡协作菜单，命令行资产处理无需 Slate。"""

import unreal as u

# 白盒专用启动器使用原生插件，避免旧工作台在同一个 PIE 中轮询或装配城市。
if "-livelayoutstudio" not in u.SystemLibrary.get_command_line().lower().split() and u.get_editor_subsystem(u.LevelEditorSubsystem) is not None:
    import unified_layout_editor
    unified_layout_editor.install()
