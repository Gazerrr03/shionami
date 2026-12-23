"""创建真正的Actor蓝图执行图：JSON文件轮询、构件重建、无碰撞框架、完成回执。无项目C++运行逻辑。"""
import json
from pathlib import Path
import unreal as u

ROOT = Path(__file__).resolve().parents[2] / "Saved/LiveLayout/NewMap"
# 仅在开发副本中显式重建，避免覆盖已有蓝图图表。
import os
if os.environ.get("LIVELAYOUT_REBUILD_GRAPH") != "1":
    raise RuntimeError("此脚本将重建执行图。请先备份，在开发副本设置 LIVELAYOUT_REBUILD_GRAPH=1。")
if not hasattr(u, "BlueprintGraphEditor"):
    raise RuntimeError("此引擎未启用 BlueprintGraphEditor，保留随包蓝图即可。")
ROOT.mkdir(parents=True, exist_ok=True)
PATH = "/Game/ST/LiveLayout/BP_LiveLayoutExecutor"
L = u.BlueprintEditorLibrary
A = u.get_editor_subsystem(u.EditorAssetSubsystem)
T = u.AssetToolsHelpers.get_asset_tools()
if not A.does_asset_exist("/Game/ST/LiveLayout/M_LiveFrame"):
    mat = T.create_asset("M_LiveFrame", "/Game/ST/LiveLayout", u.Material, u.MaterialFactoryNew())
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    expr = u.MaterialEditingLibrary.create_material_expression(mat, u.MaterialExpressionConstant3Vector)
    expr.set_editor_property("constant", u.LinearColor(0.02, 0.8, 1.0))
    u.MaterialEditingLibrary.connect_material_property(expr, "", u.MaterialProperty.MP_EMISSIVE_COLOR)
    u.MaterialEditingLibrary.recompile_material(mat)
    A.save_loaded_asset(mat, False)
BP = L.create_blueprint_asset_with_parent(PATH, u.Actor) if not A.does_asset_exist(PATH) else A.load_asset(PATH)
for graph in list(L.list_graphs(BP)):
    if graph.get_name().startswith(("ApplyPart", "PollLayout", "DestroyParts")):
        L.remove_function_graph(BP, graph.get_name())
for graph in L.list_graphs(BP):
    ed = u.BlueprintGraphEditor.get_graph_editor(graph)
    ed.remove_nodes(ed.list_all_nodes())


def inp(n, name):
    p = L.find_input_pin(n, name)
    if not p.is_valid():
        raise RuntimeError(f"输入引脚缺失 {n.get_name()} {name}: {[str(p.get_pin_name()) for p in L.list_input_pins(n)]}")
    return p


def out(n, name="ReturnValue"):
    p = L.find_output_pin(n, name)
    if not p.is_valid():
        raise RuntimeError(f"输出引脚缺失 {n.get_name()} {name}: {[str(p.get_pin_name()) for p in L.list_output_pins(n)]}")
    return p


def link(a, b):
    if not a.try_create_connection(b):
        raise RuntimeError(f"不能连接 {a.get_pin_name()} -> {b.get_pin_name()}")


def val(n, name, value):
    if not inp(n, name).set_pin_value(str(value)):
        raise RuntimeError(f"不能设置 {name}={value}")


def call(ed, path):
    n = ed.add_call_function_node(path)
    if not n:
        raise RuntimeError("函数节点创建失败 " + path)
    return n


def named(ed, suffix, context=[]):
    names = [str(n) for n in ed.list_available_nodes(context) if str(n).endswith(suffix)]
    if len(names) != 1:
        raise RuntimeError(f"节点匹配{suffix}: {names}")
    return ed.create_node_from_name(names[0], u.Vector2D(), context)


def chain(*nodes):
    for a, b in zip(nodes, nodes[1:]):
        link(L.find_then_pin(a), L.find_execute_pin(b))


def execpin(node):
    pin = L.find_execute_pin(node)
    if pin.is_valid():
        return pin
    return next(p for p in L.list_input_pins(node) if json.loads(p.get_pin_type_as_json_schema()).get("type") == "exec")


def get(ed, name):
    n = ed.add_get_member_variable_node(name)
    return out(n, name)


def setv(ed, name):
    return ed.add_set_member_variable_node(name)


def member(name, typ):
    if name not in [str(v) for v in L.list_member_variable_names(BP, False)]:
        if not L.add_member_variable(BP, name, typ):
            raise RuntimeError("不能创建变量 " + name)


JSON = L.get_struct_type(u.JsonObjectWrapper.static_struct())
INT = L.get_basic_type_by_name("int")
BOOL = L.get_basic_type_by_name("bool")
for name, typ in (("Payload", JSON), ("Parts", L.get_array_type(JSON)), ("Sequence", INT), ("LastSequence", INT),
                  ("CommandFile", L.get_struct_type(u.FilePath.static_struct())), ("ReceiptFile", L.get_struct_type(u.FilePath.static_struct())),
                  ("ScreenshotCommand", L.get_basic_type_by_name("string")),
                  ("Preview", BOOL), *[(name, L.get_array_type(L.get_object_reference_type(u.ActorComponent.static_class()))) for name in ("Built", "SolidBuilt", "FrameBuilt")]):
    member(name, typ)


def field(ed, source, key, variable, local=False):
    n = named(ed, "Json|GetField")
    link(source, inp(n, "JsonObject"))
    val(n, "FieldName", key)
    setter = ed.add_set_local_variable_node(variable) if local else setv(ed, variable)
    link(out(n, "OutValue"), inp(setter, variable))
    success = ed.add_branch_node()
    link(out(n), L.find_condition_pin(success))
    chain(n, success, setter)
    return n, setter


def function(name):
    ed = u.BlueprintGraphEditor.create_and_edit_function_graph(BP, name)
    ed.set_function_is_public()
    return ed


spawn = function("ApplyPart")
spawn.add_graph_input_parameter("Part", JSON)
arg = out(spawn.find_graph_entry_pin().get_owning_node(), "Part")
for name, struct in (("Position", u.Vector), ("Rotation", u.Rotator), ("Scale", u.Vector)):
    spawn.add_local_variable(name, L.get_struct_type(struct.static_struct()))
spawn.add_local_variable("Collidable", BOOL)
spawn.add_local_variable("MeshPath", L.get_basic_type_by_name("string"))
reads = [field(spawn, arg, key, var, True) for key, var in (("position", "Position"), ("rotation", "Rotation"), ("scale", "Scale"), ("collidable", "Collidable"))]
link(spawn.find_graph_entry_pin(), L.find_execute_pin(reads[0][0]))
for before, after in zip(reads, reads[1:]):
    link(L.find_then_pin(before[1]), L.find_execute_pin(after[0]))
add = call(spawn, "/Script/Engine.Actor.AddComponentByClass")
val(add, "Class", "/Script/Engine.StaticMeshComponent")
val(add, "bManualAttachment", "true")
default_mesh = spawn.add_set_local_variable_node("MeshPath")
val(default_mesh, "MeshPath", "/Engine/BasicShapes/Cube.Cube")
chain(reads[-1][1], default_mesh)
read_mesh = named(spawn, "Json|GetField")
link(arg, inp(read_mesh, "JsonObject")); val(read_mesh, "FieldName", "meshPath")
mesh_path_set = spawn.add_set_local_variable_node("MeshPath")
link(out(read_mesh, "OutValue"), inp(mesh_path_set, "MeshPath"))
has_mesh = spawn.add_branch_node(); link(out(read_mesh), L.find_condition_pin(has_mesh))
chain(default_mesh, read_mesh, has_mesh, mesh_path_set, add)
link(L.find_else_pin(has_mesh), L.find_execute_pin(add))
cast = named(spawn, "CastToStaticMeshComponent", [out(add)])
link(out(add), inp(cast, "Object"))
chain(add, cast)
comp = out(cast, "AsStatic Mesh Component")
mob = call(spawn, "/Script/Engine.SceneComponent.SetMobility")
link(comp, L.find_self_pin(mob)); val(mob, "NewMobility", "Movable")
mesh = call(spawn, "/Script/Engine.StaticMeshComponent.SetStaticMesh")
link(comp, L.find_self_pin(mesh))
soft_path = call(spawn, "/Script/Engine.KismetSystemLibrary.MakeSoftObjectPath")
link(out(spawn.add_get_local_variable_node("MeshPath"), "MeshPath"), inp(soft_path, "PathString"))
soft_ref = call(spawn, "/Script/Engine.KismetSystemLibrary.Conv_SoftObjPathToSoftObjRef")
link(out(soft_path), inp(soft_ref, "SoftObjectPath"))
load_mesh = call(spawn, "/Script/Engine.KismetSystemLibrary.LoadAsset_Blocking")
link(out(soft_ref), inp(load_mesh, "Asset"))
mesh_cast = named(spawn, "CastToStaticMesh", [out(load_mesh)])
link(out(load_mesh), inp(mesh_cast, "Object")); link(out(mesh_cast, "AsStatic Mesh"), inp(mesh, "NewMesh"))
transform = call(spawn, "/Script/Engine.KismetMathLibrary.MakeTransform")
for var, pinname in (("Position", "Location"), ("Rotation", "Rotation"), ("Scale", "Scale")):
    link(out(spawn.add_get_local_variable_node(var), var), inp(transform, pinname))
link(out(transform), inp(add, "RelativeTransform"))
world = call(spawn, "/Script/Engine.SceneComponent.K2_SetWorldTransform")
link(comp, L.find_self_pin(world)); link(out(transform), inp(world, "NewTransform"))
profile = call(spawn, "/Script/Engine.PrimitiveComponent.SetCollisionProfileName")
link(comp, L.find_self_pin(profile)); val(profile, "InCollisionProfileName", "BlockAll")
gate = spawn.add_branch_node()
link(out(spawn.add_get_local_variable_node("Collidable"), "Collidable"), L.find_condition_pin(gate))
yes = call(spawn, "/Script/Engine.PrimitiveComponent.SetCollisionEnabled")
no = call(spawn, "/Script/Engine.PrimitiveComponent.SetCollisionEnabled")
for n, mode in ((yes, "QueryAndPhysics"), (no, "NoCollision")):
    link(comp, L.find_self_pin(n)); val(n, "NewType", mode)
chain(cast, mob, load_mesh, mesh_cast, mesh, world, profile, gate)
link(L.find_then_pin(gate), L.find_execute_pin(yes)); link(L.find_else_pin(gate), L.find_execute_pin(no))
material_gate = spawn.add_branch_node()
link(get(spawn, "Preview"), L.find_condition_pin(material_gate))
for n in (yes, no):
    link(L.find_then_pin(n), L.find_execute_pin(material_gate))
materials = []
for path in ("/Game/ST/LiveLayout/M_LiveFrame.M_LiveFrame", "/Game/LevelPrototyping/Materials/MI_PrototypeGrid_Gray.MI_PrototypeGrid_Gray"):
    n = call(spawn, "/Script/Engine.PrimitiveComponent.SetMaterial")
    link(comp, L.find_self_pin(n)); val(n, "Material", path)
    materials.append(n)
link(L.find_then_pin(material_gate), L.find_execute_pin(materials[0])); link(L.find_else_pin(material_gate), L.find_execute_pin(materials[1]))
store = call(spawn, "/Script/Engine.KismetArrayLibrary.Array_Add")
link(get(spawn, "Built"), inp(store, "TargetArray")); link(out(add), inp(store, "NewItem"))
for n in materials:
    link(L.find_then_pin(n), L.find_execute_pin(store))

destroy_parts = function("DestroyParts")
destroy_parts.add_graph_input_parameter("Components", L.get_array_type(L.get_object_reference_type(u.ActorComponent.static_class())))
destroy_loop = destroy_parts.add_macro_node("/Engine/EditorBlueprintResources/StandardMacros.StandardMacros:ForEachLoop")
link(out(destroy_parts.find_graph_entry_pin().get_owning_node(), "Components"), inp(destroy_loop, "Array"))
link(destroy_parts.find_graph_entry_pin(), execpin(destroy_loop))
destroy = call(destroy_parts, "/Script/Engine.ActorComponent.K2_DestroyComponent")
link(out(destroy_loop, "Array Element"), L.find_self_pin(destroy)); link(out(destroy_loop, "LoopBody"), L.find_execute_pin(destroy))
L.compile_blueprint(BP)
poll = function("PollLayout")
load = call(poll, "/Script/JsonBlueprintUtilities.JsonBlueprintFunctionLibrary.FromFile")
link(get(poll, "CommandFile"), inp(load, "File"))
link(poll.find_graph_entry_pin(), L.find_execute_pin(load))
loaded = poll.add_branch_node(); link(out(load), L.find_condition_pin(loaded)); chain(load, loaded)
save_payload = setv(poll, "Payload"); link(out(load, "OutJsonObject"), inp(save_payload, "Payload")); chain(loaded, save_payload)
seq, seq_set = field(poll, get(poll, "Payload"), "sequence", "Sequence")
chain(save_payload, seq)
compare = call(poll, "/Script/Engine.KismetMathLibrary.NotEqual_IntInt")
link(get(poll, "Sequence"), inp(compare, "A")); link(get(poll, "LastSequence"), inp(compare, "B"))
changed = poll.add_branch_node(); link(out(compare), L.find_condition_pin(changed)); chain(seq_set, changed)
parts, parts_set = field(poll, get(poll, "Payload"), "parts", "Parts")
preview, preview_set = field(poll, get(poll, "Payload"), "preview", "Preview")
chain(changed, parts); chain(parts_set, preview)
destroy_frames = call(poll, BP.generated_class().get_path_name() + ".DestroyParts")
link(get(poll, "FrameBuilt"), inp(destroy_frames, "Components")); chain(preview_set, destroy_frames)
clear_frames = call(poll, "/Script/Engine.KismetArrayLibrary.Array_Clear")
link(get(poll, "FrameBuilt"), inp(clear_frames, "TargetArray")); chain(destroy_frames, clear_frames)
retain_solids = poll.add_branch_node(); link(get(poll, "Preview"), L.find_condition_pin(retain_solids)); chain(clear_frames, retain_solids)
destroy_solids = call(poll, BP.generated_class().get_path_name() + ".DestroyParts")
link(get(poll, "SolidBuilt"), inp(destroy_solids, "Components")); link(L.find_else_pin(retain_solids), L.find_execute_pin(destroy_solids))
clear_solids = call(poll, "/Script/Engine.KismetArrayLibrary.Array_Clear")
link(get(poll, "SolidBuilt"), inp(clear_solids, "TargetArray")); chain(destroy_solids, clear_solids)
clear = call(poll, "/Script/Engine.KismetArrayLibrary.Array_Clear")
link(get(poll, "Built"), inp(clear, "TargetArray")); link(L.find_then_pin(retain_solids), L.find_execute_pin(clear)); chain(clear_solids, clear)
build_loop = poll.add_macro_node("/Engine/EditorBlueprintResources/StandardMacros.StandardMacros:ForEachLoop")
link(get(poll, "Parts"), inp(build_loop, "Array")); link(L.find_then_pin(clear), execpin(build_loop))
apply = call(poll, BP.generated_class().get_path_name() + ".ApplyPart")
link(out(build_loop, "Array Element"), inp(apply, "Part")); link(out(build_loop, "LoopBody"), L.find_execute_pin(apply))
classify = poll.add_branch_node(); link(get(poll, "Preview"), L.find_condition_pin(classify)); link(out(build_loop, "Completed"), L.find_execute_pin(classify))
set_frame = setv(poll, "FrameBuilt"); link(get(poll, "Built"), inp(set_frame, "FrameBuilt")); chain(classify, set_frame)
set_solid = setv(poll, "SolidBuilt"); link(get(poll, "Built"), inp(set_solid, "SolidBuilt")); link(L.find_else_pin(classify), L.find_execute_pin(set_solid))
last = setv(poll, "LastSequence"); link(get(poll, "Sequence"), inp(last, "LastSequence")); chain(set_frame, last); chain(set_solid, last)
shot, shot_set = field(poll, get(poll, "Payload"), "screenshotCommand", "ScreenshotCommand"); chain(last, shot)
shot_exec = call(poll, "/Script/Engine.KismetSystemLibrary.ExecuteConsoleCommand")
link(get(poll, "ScreenshotCommand"), inp(shot_exec, "Command")); chain(shot_set, shot_exec)
receipt = call(poll, "/Script/JsonBlueprintUtilities.JsonBlueprintFunctionLibrary.ToFile")
link(get(poll, "ReceiptFile"), inp(receipt, "File")); link(get(poll, "Payload"), inp(receipt, "JsonObject")); chain(shot_exec, receipt)

event = u.BlueprintGraphEditor.get_graph_editor_by_name(BP, "EventGraph")
begin = L.add_event_override(BP, "ReceiveBeginPlay", u.IntPoint())
timer = call(event, "/Script/Engine.KismetSystemLibrary.K2_SetTimer")
val(timer, "FunctionName", "PollLayout"); val(timer, "Time", "0.1"); val(timer, "bLooping", "true"); chain(begin, timer)

# 框架用固定青色自发光材质，保持不同光照下可辨识。
matpath = "/Game/ST/LiveLayout/M_LiveFrame"
if not A.does_asset_exist(matpath):
    mat = T.create_asset("M_LiveFrame", "/Game/ST/LiveLayout", u.Material, u.MaterialFactoryNew())
    mat.set_editor_property("shading_model", u.MaterialShadingModel.MSM_UNLIT)
    expr = u.MaterialEditingLibrary.create_material_expression(mat, u.MaterialExpressionConstant3Vector)
    expr.set_editor_property("constant", u.LinearColor(0.02, 0.8, 1.0))
    u.MaterialEditingLibrary.connect_material_property(expr, "", u.MaterialProperty.MP_EMISSIVE_COLOR)
    u.MaterialEditingLibrary.recompile_material(mat)
    A.save_loaded_asset(mat, False)

report = {"blueprint": PATH, "graphs": []}
if not L.compile_blueprint(BP):
    raise RuntimeError("执行器蓝图编译失败")
for graph in L.list_graphs(BP):
    ed = u.BlueprintGraphEditor.get_graph_editor(graph)
    for i, n in enumerate(ed.list_all_nodes()):
        L.set_node_pos(n, u.IntPoint((i % 8) * 360, (i // 8) * 320))
    errors = [n.get_name() for n in ed.list_nodes_with_errors()]
    report["graphs"].append({"name": graph.get_name(), "nodes": len(ed.list_all_nodes()), "errors": errors})
    if errors:
        raise RuntimeError(str(report))
A.save_loaded_asset(BP, False)
defaults = u.get_default_object(BP.generated_class())
defaults.set_editor_property("CommandFile", u.FilePath(file_path=""))
defaults.set_editor_property("ReceiptFile", u.FilePath(file_path=""))
A.save_loaded_asset(BP, False)
(ROOT / "build.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print("LIVE_LAYOUT_BUILD_OK " + json.dumps(report))
