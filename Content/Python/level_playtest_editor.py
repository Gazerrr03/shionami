"""在 UE 主线程采集当前本地 Character 的足底轨迹。无请求时不接管输入、不生成演员。"""
import re
import time

import unreal as u
import level_follow
import live_layout as ll
from playtest import _paths, Run, MAX_SECONDS


class Recorder:
    def __init__(self):
        self.next_poll = self.next_sample = 0
        self.run = self.world = None
        self.last_id = self.character = None
        self.local_mark = False
        self.key = u.Key()
        self.key.import_text('(KeyName="F7")')
        self.pressed = False
        self.speech = None
        self.voice_key = u.Key()
        self.voice_key.import_text('(KeyName="V")')

    def finish(self, hint):
        if self.speech:
            self.speech.close()
            self.speech = None
        if self.run:
            self.run.finish(hint)
        self.run = self.world = self.character = None
        self.local_mark = False

    def tick(self, menu):
        now = time.monotonic()
        if now >= self.next_poll:
            self.next_poll = now + (.25 if self.run else .75)
            info = level_follow.current()
            root = level_follow.root(info["key"])
            req = ll.read_json(_paths(root)[0], {})
            if self.run and (self.run.req["scope"] != info["scope"] or req.get("id") != self.last_id):
                self.finish("已切换关卡或跑测任务")
            if self.run:
                if req.get("stop") or time.time()-req["created"] > MAX_SECONDS:
                    self.finish("已结束记录")
                    return
                self.run.req = req
            elif (req.get("id") and req["id"] != self.last_id and req.get("scope") == info["scope"]
                  and req.get("package") == menu.last_package == info["package"] and not req.get("stop")
                  and 0 <= time.time()-req["created"] < 25):
                self.last_id = req["id"]
                self.run = Run(req, root)
                if menu.pending or menu.preview or menu.ticket:
                    self.finish("请先完成 UE 预览或同步")
                    return
                if not menu.level.is_in_play_in_editor():
                    menu.level.editor_request_begin_play()
                    return
        run = self.run
        if not run:
            return
        world = menu.editor.get_game_world()
        if not world:
            if self.world:
                self.finish("PIE 已结束")
            elif time.time()-run.req["created"] > 45:
                self.finish("未能进入 PIE")
            else:
                run.report("waiting", "等待 UE 进入播放")
            return
        name = world.get_path_name()
        if re.sub(r"/UEDPIE_\d+_", "/", name.split(".", 1)[0]) != run.req["package"] or self.world not in (None, name):
            self.finish("播放世界已改变")
            return
        self.world = name
        pc = u.GameplayStatics.get_player_controller(world, 0)
        pressed = bool(pc and pc.is_input_key_down(self.key))
        if pressed and not self.pressed:
            self.local_mark = True
        self.pressed = pressed
        if self.speech:
            actor = self.executor
            if not pc or not u.SystemLibrary.is_valid(actor) or not isinstance(u.GameplayStatics.get_player_pawn(world, 0),u.Character):
                self.speech.close()
                self.speech = None
            else:
                import level_play_edit
                self.speech.update(pc.is_input_key_down(self.voice_key),u.STLayoutProjectLibrary.play_input_focused(actor),
                    lambda:level_play_edit.anchor(actor,u.GameplayStatics.get_player_pawn(world, 0),pc,run),run,
                    lambda msg:u.SystemLibrary.print_string(actor,"Level Agent · "+msg,True,False,duration=2.0))
        if now < self.next_sample:
            return
        self.next_sample = now + .1
        pawn = u.GameplayStatics.get_player_pawn(world, 0)
        executor = None
        if menu.is_new_map(world):
            cls = u.load_class(None, "/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C")
            actors = u.GameplayStatics.get_all_actors_of_class(world, cls)
            if len(actors) != 1:
                self.finish("NewMap 需要唯一的 BP_NewMapLayoutExecutor")
                return
            executor = actors[0]
        if not pc or not isinstance(pawn, u.Character):
            run.last = None
            self.character = None
            self.local_mark = False
            hint = "请在 PIE 中控制可步行的 Character，飞行视角不计入轨迹"
            if executor and isinstance(pawn, u.DefaultPawn) and u.CityLiftWalkComponent.enable_walking(executor):
                hint = "移到空地上方 8 米内，按 F6 进入步行角色"
            run.report("waiting", hint)
            return
        capsule = pawn.capsule_component
        half = capsule.get_scaled_capsule_half_height()
        movement = pawn.character_movement
        if not movement:
            return
        who = pawn.get_path_name()
        if who != self.character:
            self.character = who
            run.data.update(character=pawn.get_class().get_name(), radiusCm=round(capsule.get_scaled_capsule_radius(), 1),
                            heightCm=round(half*2, 1), maxStepCm=round(movement.max_step_height, 1))
        pos = pawn.get_actor_location()
        intent = pawn.get_last_movement_input_vector()
        mark = run.req["mark"]
        run.sample(u.GameplayStatics.get_time_seconds(world), [pos.x, pos.y, pos.z-half],
                   intent.x**2 + intent.y**2 > .04, movement.is_falling(), who,
                   self.local_mark or mark != run.mark)
        self.local_mark = False
        run.mark = mark
        if run.req.get("live") and executor:
            import level_play_edit
            level_play_edit.tick(executor,pawn,pc,run)
            if not self.speech:
                import play_voice
                self.executor=executor
                self.speech=play_voice.Hold()


_recorder = None
_retry = 0


def poll(menu):
    global _recorder, _retry
    if time.monotonic() < _retry:
        return
    try:
        if _recorder is None:
            _recorder = Recorder()
        _recorder.tick(menu)
    except Exception as error:
        _retry = time.monotonic()+5
        u.log_warning(f"LiveLayout 跑测回传异常 {error}")
        if _recorder and _recorder.run:
            _recorder.finish("跑测回传异常，请检查编辑器日志")
