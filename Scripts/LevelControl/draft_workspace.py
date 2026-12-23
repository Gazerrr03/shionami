"""按当前 UE 地图隔离的工作区。对象版本包含删除墓碑，撤回、取消和重开不会复活迟到的笔画。"""
import uuid
import base64
import json
import zlib

import kit_registry
import layout_state as state
import live_layout as ll
import placement_review
import street_rules
import site_terrain
import unified_layout
from wall_system import WALLS


def by_id(items):
    result = {c["id"]: c for c in items}
    if len(result) != len(items):
        raise ValueError("构件 ID 重复")
    return result


def new_draft(root=None):
    root = root or ll.ROOT
    plan = placement_review.planning_context(root)
    rules = plan["scene"].get("street")
    terrain = plan["scene"].get("terrain")
    review = site_terrain.solve(rules, plan["scene"]["components"], terrain) if rules else {}
    review.pop("components", None)
    return dict(draftId=uuid.uuid4().hex, revision=0, base=state.revisions(root),
                objects=by_id(plan["scene"]["components"]), versions={}, operations=[],
                undo=[], redo=[], selected=[], preview=None, street=rules, streetReview=review,terrain=terrain)


def validate(items):
    solids = []
    for item in items:
        if "terrainShiftCm" in item and not site_terrain.finite(item["terrainShiftCm"]):
            raise ValueError("地形高差无效")
        if item.get("kind") == "line":
            if not isinstance(item["id"], str) or not 1 <= len(item["id"]) <= 96:
                raise ValueError("无效墙线 ID")
            if ll.vector(item["a"], "起点")[:2] == ll.vector(item["b"], "终点")[:2]:
                raise ValueError("线段两端相同")
        else:
            solids.append(item)
    if solids:
        ll.compile_scene({"components": solids})


def edit(draft, request):
    op = request["opId"]
    if not isinstance(op, str) or not 1 <= len(op) <= 96 or op in draft["operations"]:
        raise ValueError("无效或重复的操作 ID")
    mode = request.get("action", "patch")
    if mode in ("undo", "redo"):
        if request["revision"] != draft["revision"] or not draft[mode]:
            raise ValueError("没有可用历史或版本已更新")
        changes = draft[mode][-1]
        if "terrainUndo" in changes:
            changes=dict(changes, terrain=json.loads(zlib.decompress(base64.b64decode(changes["terrainUndo"]))))
    elif mode == "patch":
        changes = request
    else:
        raise ValueError("未知编辑操作")
    before = draft["objects"]
    put = by_id(changes.get("put", []))
    remove = set(changes.get("remove", []))
    if remove & put.keys() or remove-before.keys():
        raise ValueError("删除 ID 不存在或与更新重复")
    # 单栋编辑、复制、AI 改色和室内修改都必须保留。只读选择、锁定本身不算手改。
    if mode=="patch" and "street" not in changes:
        for key,c in list(put.items()):
            old=before.get(key,{})
            if not old.get("blockHouse") or not c.get("blockHouse"):
                continue
            if any(c.get(k)!=old.get(k) for k in (old.keys()|c.keys())-{"locked","roofMesh"}):
                flags=dict(c["blockHouse"],manual=True)
                if old.get("pitchRoof")!=c.get("pitchRoof"):
                    flags["manualRoof"]=True
                put[key]=dict(c,blockHouse=flags)
    affected = remove | put.keys()
    if not affected and "street" not in changes and "terrain" not in changes:
        raise ValueError("没有修改")
    packages = kit_registry.registry()
    for key in affected:
        if mode == "patch" and request["versions"].get(key) != draft["versions"].get(key, 0):
            raise ValueError("对象已被修改，请保留手工版本并重新读取 "+key)
        if mode == "patch" and before.get(key, {}).get("locked") and before[key] != put.get(key):
            if request.get("unlock") != key or put.get(key) != dict(before[key], locked=False):
                raise ValueError("锁定对象须先手工解锁 "+key)
        if mode == "patch" and "street" not in changes and any(
                c.get("generatedBy") == "street" for c in (before.get(key, {}), put.get(key, {}))):
            raise ValueError("街段派生件请通过道路与地块规则调整")
        if key in put and mode == "patch":
            kit_registry.validate_change(before.get(key), put[key], packages)
    validate(put.values())
    after = {k: v for k, v in before.items() if k not in remove}
    after.update(put)
    ll.city_building.check_ownership(after.values())
    # 建筑增删、套件替换和历史回放也要刷新占地。移除路网只移除派生件，保留手工建筑。
    rules = changes.get("street", draft.get("street"))
    if mode == "patch" and ("street" in changes or "terrain" in changes) and request.get("revision") != draft["revision"]:
        raise ValueError("道路或地形输入已改变，请重新读取草案")
    previous_terrain = draft.get("terrain")
    terrain = changes.get("terrain",previous_terrain)
    if mode == "patch" and (terrain is not None or "terrain" in changes or any(
            "terrainShiftCm" in c and not c.get("generatedBy") for c in put.values())):
        terrain=site_terrain.normalize(terrain)
        updates,_=site_terrain.place(terrain,after.values(),before,draft.get("streetReview",{}).get("lots",[]))
        after.update(updates)
        validate(c for k,c in updates.items() if c!=before.get(k))
    terrain_changed=terrain!=previous_terrain
    street_changed = terrain_changed or "street" in changes or any(
        street_rules.affects_street(c) for k in affected for c in (before.get(k, {}), put.get(k, {})))
    if not street_changed and rules and rules.get("spaces"):
        import urban_spaces
        street_changed = any(c.get("kind") in urban_spaces.EXTRA_SOLIDS
                             for k in affected for c in (before.get(k, {}), put.get(k, {})))
    review = draft.get("streetReview", {})
    if street_changed and (rules is not None or "street" in changes):
        result = site_terrain.solve(rules, after.values(),terrain,bake=mode=='patch') if rules is not None else {}
        if mode=='patch' and result.get('terraces'):
            seated=site_terrain.seat(after.values(),result['lots'])
            validate(c for k,c in seated.items() if c!=before.get(k))
            after.update(seated)
            terrain_changed=terrain!=previous_terrain
        if mode == "patch" and result.get("issues"):
            raise ValueError("街段冲突 "+str(result["issues"][:4]))
        review = {k:v for k,v in result.items() if k != "components"}
    if mode == "patch" and street_changed and (rules is not None or "street" in changes):
        after = {k: v for k, v in after.items() if v.get("generatedBy") != "street"}
        generated = by_id(result.get("components", []))
        if after.keys() & generated.keys():
            raise ValueError("街段派生 ID 与手工构件冲突")
        if any(c.get("locked") and c.get("generatedBy")=="street" and c!=generated.get(k)
               for k,c in before.items()):
            raise ValueError("道路修改影响锁定构件，请先解除锁定")
        validate(generated.values())
        after.update(generated)
    if mode=="patch":
        import block_roof
        roof_changed=block_roof.refresh(before,after,affected)
        if roof_changed:
            validate(c for k,c in after.items() if c.get("roofMesh") and c!=before.get(k))
    else:
        roof_changed=False
    import rain_library
    signage=rain_library.reconcile(before,after,affected,transformed=bool(previous_terrain or terrain))
    if signage:
        validate(c for c in signage.values() if c)
        for key,value in signage.items():
            if value is None:
                after.pop(key,None)
            else:
                after[key]=value
    if signage or roof_changed or mode=="patch" and (street_changed and (rules is not None or "street" in changes) or previous_terrain or terrain):
        diff = state.delta(before, after)
        put, remove = by_id(diff["put"]), set(diff["remove"])
        affected = remove | put.keys()
    ll.check_component_count(after.values())
    inverse = state.delta(after, before)
    if "street" in changes:
        inverse["street"], draft["street"] = draft.get("street"), changes["street"]
    if terrain_changed:
        # 当前场景保留可读的厘米高程，历史栈压缩，避免重复解析四十份网格。
        raw=json.dumps(previous_terrain,ensure_ascii=False,separators=(',',':')).encode()
        inverse["terrainUndo"]=base64.b64encode(zlib.compress(raw,2)).decode()
        draft["terrain"]=terrain
    draft["streetReview"] = review
    if mode == "patch":
        draft["redo"].clear()
    else:
        draft[mode].pop()
    stack = draft["redo" if mode == "undo" else "undo"]
    stack.append(inverse)
    del stack[:-40]
    draft["revision"] += 1
    draft["objects"] = after
    draft["operations"] = [*draft["operations"][-511:], op]
    draft["preview"] = None
    versions = {k: draft["revision"] for k in affected}
    draft["versions"].update(versions)
    draft["selected"] = [k for k in draft["selected"] if k in after]
    return dict(put=list(put.values()), remove=sorted(remove), versions=versions,
                revision=draft["revision"], draftId=draft["draftId"], opId=op,
                undo=bool(draft["undo"]), redo=bool(draft["redo"]), street=draft.get("street"),
                streetReview=draft.get("streetReview", {}),**({"terrain":terrain} if terrain_changed else {}))


def candidate(draft):
    state.verify(draft["base"])
    scene, moves = ll.apply_placement_edits(ll.read_json(ll.SCENE, {"components": []}))
    if any(m["status"] == "conflict" for m in moves):
        raise ValueError("手工位移冲突，请先检查 planning")
    old = by_id(scene["components"])
    diff = state.delta(old, draft["objects"])
    if any(c.get("kind") == "line" for c in diff["put"]):
        raise ValueError("草案含未确定尺寸的墙线，请先升墙")
    packages = kit_registry.registry()
    for item in diff["put"]:
        kit_registry.validate_change(old.get(item["id"]), item, packages)
    merged = {**scene, "components": list(draft["objects"].values())}
    if draft.get("street") is not None:
        merged["street"] = draft["street"]
    else:
        merged.pop("street", None)
    if draft.get('terrain'):
        merged['terrain']=draft['terrain']
    else:
        merged.pop('terrain',None)
    # 手工位移已合入，后续有意再次移动同一对象时不得重复套用。
    for move in moves:
        key = move["id"]
        if move.get("editedAt") and old.get(key) != draft["objects"].get(key):
            merged.setdefault("layoutMoveResolved", {})[key] = move["editedAt"]
    return scene, merged, diff


def metrics(items):
    from layout_audit import inspect
    return inspect(items)


class Workspace:
    def __init__(self, root=None):
        self.root = root or ll.ROOT
        self.path = self.root/"draft.json"
        if self.root==ll.ROOT and (self.root/"Playtest/rollback/pending.json").is_file():
            import play_edit
            with state.write_lock(root=self.root):
                play_edit.recover()
        # 草案文件采用原子替换。仅首次创建需写锁，已有大草案在 UE 提交期间也能只读打开。
        if self.path.is_file():
            return
        with state.write_lock(root=self.root):
            if not self.path.exists():
                ll.atomic(self.path, new_draft(self.root))

    def load(self):
        return ll.read_json(self.path, None)

    def snapshot(self, ids=None):
        d = self.load()
        plan = placement_review.planning_context(self.root)
        old = by_id(plan.pop("scene")["components"])
        diff = state.delta(old, d["objects"])
        return dict(draftId=d["draftId"], revision=d["revision"], base=d["base"], current=state.revisions(self.root),
                    versions=d["versions"], undo=bool(d["undo"]), redo=bool(d["redo"]), selected=d["selected"],
                    components=[c for k, c in d["objects"].items() if ids is None or k in ids],
                    terrain=d.get("terrain"),street=d.get("street"), streetReview=d.get("streetReview", {}), preview=d["preview"], removed=diff["remove"],
                    changed=[c["id"] for c in diff["put"]], **plan)

    def agent_check(self, req):
        """在独立的内存草案上走原有校验、地形与路网重算，无保存、预览票据或 UE 命令。"""
        draft = self.load()
        if (draft["draftId"] != req.get("draftId") or draft["revision"] != req.get("revision")
                or draft.get("preview") or draft["base"] != state.revisions(self.root)):
            raise ValueError("草案或外部场景已变化，或存在 UE 预览。请先处理后重试。")
        if req.get("refinement"):
            from agent_refinement import verify
            return verify(draft, req)
        put = req.get("put")
        if not isinstance(put, list) or not 1 <= len(put) <= 256:
            raise ValueError("批量或整栋预览超出 256 个子件。")
        allowed = {"positionCm", "yawDegrees", "sizeCm", "lengthCm", "heightCm", "widthCm",
                   "thicknessCm", "elevationCm", "cityNight", "cityStyle", "cityPaint", "a", "b"}
        for obj in put:
            old = draft["objects"].get(obj["id"])
            if not old or old.get("locked") or old.get("editorHidden") or old.get("generatedBy"):
                raise ValueError("只支持未锁定、可见的独立构件。")
            if any(k not in obj or k not in old or old[k] != obj[k] for k in (obj.keys() | old.keys()) - allowed):
                raise ValueError("包含未开放的参数。")
        # 只取固定字段，调用者不能指定 action、删除、解锁、道路或地形规则。
        result = edit(draft, dict(action="patch", opId=req["opId"], versions=req["versions"],
                                  revision=req["revision"], put=put, remove=[]))
        return dict(draftId=req["draftId"], revision=req["revision"], put=result["put"], remove=result["remove"])

    def perform(self, req):
        with state.write_lock(root=self.root):
            d = self.load()
            if req.get("draftId") != d["draftId"]:
                raise ValueError("草案已取消或已提交，请重新读取")
            if req.get("strictRevision") and req.get("revision") != d["revision"]:
                raise ValueError("草案版本已变化，请重新读取")
            if req.get("agentConfirmed") and (d.get("preview") or d["base"] != state.revisions(self.root)):
                raise ValueError("工作区已变化或存在 UE 预览，请先处理后重新试算。")
            action = req.get("action", "patch")
            if self.root != ll.ROOT and action not in ("patch", "undo", "redo", "select", "reload", "rebaseCatalog", "previous"):
                raise ValueError("此关卡尚未接入蓝图执行器，工作台草案独立保存。")
            if action in ("patch", "undo", "redo"):
                result = edit(d, req)
                ll.atomic(self.path, d)
                return result
            if req.get("revision") != d["revision"]:
                raise ValueError("草案版本已变化，请重新读取")
            result = {}
            if action == "select":
                if not set(req["ids"]) <= d["objects"].keys():
                    raise ValueError("选择包含不存在的构件")
                d["selected"] = req["ids"]
                ll.atomic(self.path, d)
                return {"selected": d["selected"]}
            if action == "reload":
                d = new_draft(self.root)
            elif action == "cancel":
                # 只清理本工作区的候选，不能取消后来由其他入口发起的预览。
                ticket = d.get("ticket")
                if ticket and ll.read_json(ll.COMMAND, {}).get("requestId") == ticket["requestId"]:
                    try:
                        state.heartbeat()
                        result = unified_layout.run("cancel")
                    except (RuntimeError, TimeoutError) as error:
                        result["warning"] = str(error)
                d.update(draftId=uuid.uuid4().hex, ticket=None, preview=None)
            elif action == "rebaseCatalog":
                current = state.revisions(self.root)
                for k in ("scene", "moves"):
                    if current[k] != d["base"][k]:
                        raise ValueError("场景已有改动，请先导出本地草案再重载")
                d.update(base=current, preview=None)
            elif action == "previous":
                history = ll.read_json(self.root/"batch-history.json", {})
                if history.get("after") != state.revisions(self.root):
                    raise ValueError("没有可撤回的整批提交，或场景已更新")
                before = history["before"]
                diff = state.delta(d["objects"], by_id(before["components"]))
                edit(d, dict(**diff, street=before.get("street"), terrain=before.get("terrain"), versions={c["id"]: d["versions"].get(c["id"], 0)
                             for c in [*before["components"], *d["objects"].values()]},
                             revision=d["revision"], opId=uuid.uuid4().hex))
            elif action in ("preview", "apply"):
                state.heartbeat()
                old, merged, diff = candidate(d)
                if action == "preview":
                    summary = metrics(diff["put"])
                    # 过多细杆在下一次切换时销毁代价很高。整批先看轮廓，小范围才逐件显示。
                    detail = summary["parts"] <= 100
                    sample={"components": diff["put"]}
                    if ll.DISTRICT and merged.get('street'):
                        sample['street']=merged['street']
                    result = ll.submit(sample, True, detail=detail, timeout=150 if ll.DISTRICT else 25)
                    result["outline"] = not detail
                    d["ticket"] = result["ticket"]
                    d["preview"] = dict(id=result["requestId"], revision=d["revision"], stats=summary,
                                        remove=diff["remove"], changed=[c["id"] for c in diff["put"]])
                else:
                    if not d["preview"] or req.get("previewId") != d["preview"]["id"]:
                        raise ValueError("请先预览当前版本")
                    state.check_ticket(d["ticket"])
                    result = ll.submit(merged, expected_base=d["base"], honor_placement_edits=False, timeout=180 if ll.DISTRICT else 25)
                    result["mode"] = "full-rebuild"
                    ll.atomic(self.root/"batch-history.json", {"after": state.revisions(self.root), "before": old})
                    ll.atomic(ll.ROOT/"preview-scene.json", {"components": []})
                    selected = d["selected"]
                    d = new_draft(self.root)
                    d["selected"] = selected
            else:
                raise ValueError("未知工作区操作")
            ll.atomic(self.path, d)
            return {"snapshot": self.snapshot(), "result": result}
