"""只在 LL59_ExportQA_* 的无人值守验收中退出本次相同副本的编辑器。"""
from pathlib import Path
import os
import time
import unreal as u

root = Path(u.Paths.convert_relative_path_to_full(u.Paths.project_dir())).resolve()
if (root.name.startswith(("LL59_ExportQA_","LL59_P1QA_")) and os.environ.get("LL59_EXPORT_TEST")==str(root)
        and root.drive=="E:"):
    stop_request = root/"Saved/Temp/ExportQA.done"
    started = time.monotonic()
    def check(_):
        timeout=1400 if os.environ.get('LL59_STREET_WALK')=='1' else 620
        if stop_request.exists() or time.monotonic()-started>timeout:
            u.unregister_slate_post_tick_callback(handle)
            u.SystemLibrary.quit_editor()
    handle = u.register_slate_post_tick_callback(check)
    if root.name.startswith("LL59_ExportQA_Block_") and os.environ.get("LL59_BLOCK_CHECK")=="1":
        import runpy
        block_probe=runpy.run_path(str(root/"Tests/CityEditor/verify_block_pie.py"))

    if root.name.startswith("LL59_ExportQA_Block_") and os.environ.get("LL59_FOLLOW_CHECK")=="1":
        import runpy
        follow_probe=runpy.run_path(str(root/"Tests/CityEditor/verify_level_follow_ue.py"))
    if root.name.startswith("LL59_ExportQA_Block_") and os.environ.get("LL59_PLAYTEST_CHECK")=="1":
        import runpy
        playtest_probe=runpy.run_path(str(root/"Tests/CityEditor/verify_playtest_pie.py"))

    if root.name.startswith("LL59_ExportQA_Block_") and os.environ.get("LL59_LIVE_CHECK")=="1":
        import runpy
        live_probe=runpy.run_path(str(root/"Tests/CityEditor/verify_live_pie.py"))
