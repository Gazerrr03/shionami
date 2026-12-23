"""仅在隔离 QA 编辑器加载两张现有地图，验证工作台切换与旧请求隔离。"""
import os
import time
import traceback
import unreal as u
import unified_layout_editor as editor
import whitebox_server
import level_follow

ll = editor.layout.live_layout
assert ll.PROJECT.drive == 'E:' and ll.PROJECT.name.startswith('LL59_ExportQA_Block_')
assert os.environ.get('LL59_EXPORT_TEST') == str(ll.PROJECT)
assert '-renderoffscreen' in u.SystemLibrary.get_command_line().lower()
folder = ll.PROJECT/'Saved/Temp'
result = folder/'FollowUE.json'
stop = folder/'ExportQA.done'
start = time.monotonic()
router = level_follow.Router(whitebox_server.Hub())
steps = [level_follow.DEFAULT, '/Engine/Maps/Entry', level_follow.DEFAULT]
seen = []
next_step = start+2


def tick(_):
    global next_step
    if time.monotonic() < next_step:
        return
    try:
        assert time.monotonic()-start < 80, '关卡识别超时'
        expected = steps[len(seen)]
        current = level_follow.current()
        world = u.get_editor_subsystem(u.UnrealEditorSubsystem).get_editor_world()
        if not world or world.get_path_name().split('.', 1)[0] != expected or current['package'] != expected:
            return
        hub = router.resolve(current['scope'])
        if seen:
            try:
                router.resolve(seen[-1]['scope'])
                raise AssertionError('仍允许旧页面提交')
            except ValueError:
                pass
        seen.append(dict(package=expected, scope=current['scope'], draft=hub.workspace.load()['draftId']))
        if len(seen) == len(steps):
            assert len({s['scope'] for s in seen}) == 3
            assert seen[0]['draft'] == seen[2]['draft'] != seen[1]['draft']
            ll.atomic(result, dict(ok=True, steps=seen))
        else:
            next_step = time.monotonic()+2
            u.get_editor_subsystem(u.LevelEditorSubsystem).load_level(steps[len(seen)])
            return
    except Exception:
        ll.atomic(result, dict(ok=False, steps=seen, error=traceback.format_exc()))
    u.unregister_slate_post_tick_callback(handle)
    stop.touch()


handle = u.register_slate_post_tick_callback(tick)