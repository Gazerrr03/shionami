"""原城市工作台与 CityFrontage 的窄接口。构件仅有局部变换，材质和母形由宿主查表。"""
import json
import math


def _require(condition, message):
    if not condition:
        raise ValueError(message)


def _panels(rows,floors):
    """按原 CityPlan 固定截面还原踢脚、冠线、门套、端盖，交回原 UV 编译器。"""
    import city_plan
    by_level={}
    for i,part in enumerate(rows):
        _,role,shape,x,y,z,w,d,h,yaw,level,_ = part[:12]
        if not role.startswith("ip_"):
            continue
        _require(shape=="box","原版内墙只支持墙板母形")
        key = str(i)
        term = "panel"
        finish = "plaster"
        if role=="ip_trim":
            if abs(h-10.)<.01:
                term="base"
            elif abs(h-5.9)<.01:
                term="crown"
            elif w<4. and h>60.:
                # 端盖朝向远离相邻墙体。按墙轴上的相对位置确定正反。
                u,v=math.cos(math.radians(yaw)),math.sin(math.radians(yaw))
                adjacent = [(b[3]-x)*u+(b[4]-y)*v for b in rows
                            if b[1].startswith("ip_") and b[1]!="ip_trim" and b[10]==level
                            and abs((b[4]-y)*u-(b[3]-x)*v)<.2 and abs(b[9]-yaw)<.01]
                term = "endA" if adjacent and min(adjacent,key=abs)>0 else "endB"
            else:
                term = "left" if h>w and abs(w-4.)<.01 else "cap"
        else:
            finish=role.split("_")[1]
        part[0] = f"main/f{level}/plan/{key}/{term}"
        by_level.setdefault(level,[]).append(dict(id=key,finish=finish))
    raw = json.dumps(rows,separators=(",",":"),allow_nan=False)
    if not by_level:
        return raw
    plan = dict(levels=[dict(floor=n,walls=walls) for n,walls in by_level.items()])
    mass = dict(levelsCm=[n*330 for n in range(floors+1)],tiers=[dict(toFloor=floors)])
    return city_plan.compile_panels(dict(cityPlan=plan,cityMassing=mass,cityForm={}),raw)


def prepare(data, row):
    """独立校验九列参数件，重建原版饰面与亮窗所需的临时模块表。"""
    import city_building as building
    import city_plan
    import city_envelope
    _require(isinstance(data,dict) and data.keys()-{"use"} == {"style","parts","nightPercent"},
             "原建筑参数不完整")
    source = data["parts"]
    dims = row["size"]
    coverage = data["nightPercent"]
    use = data.get("use","mixed")
    _require(use in building.ENUMS["use"] and type(coverage) is int and 0 <= coverage <= 100
             and isinstance(source,list) and 1 <= len(source) <= 2048, "原建筑用途、亮窗比例或件数不符")
    style = building.style(data["style"])
    rows = []
    for i,part in enumerate(source):
        _require(isinstance(part,list) and len(part)==9, "原建筑构件必须为九列")
        role,shape,x,y,z,w,d,h,yaw = part
        _require(isinstance(role,str) and (role in building.ROLES or city_envelope.ROLE.fullmatch(role)
                 or city_plan.panel_role(role) or role in city_plan.ZONE_ROLES) and shape in building.SHAPES,
                 "未知的原建筑材质角色或形状")
        _require(all(building.num(v,-40000,40000) for v in (x,y,z))
                 and all(building.num(v,.1,40000) for v in (w,d,h)) and building.num(yaw,-720,720),
                 "原建筑局部几何无效")
        angle = math.radians(yaw)
        u,v = abs(math.cos(angle)),abs(math.sin(angle))
        _require(abs(x)+(u*w+v*d)/2 <= dims[0]/2+500.01 and abs(y)+(u*d+v*w)/2 <= dims[1]/2+500.01
                 and z-h/2 >= -200 and z+h/2 <= dims[2]*330+500, "原建筑构件超出本栋地界")
        # 九列协议未发送编辑器内部键、层号与碰撞。使用稳定序号，按窗心高度取层。
        level = max(1,min(dims[2],math.floor(z/330)+1))
        rows.append(["author/"+str(i),*part,level,role=="glass"])
    raw = json.dumps(rows,separators=(",",":"),allow_nan=False)
    modules, night = building.night_windows(raw,row["id"],use,coverage)
    if any(r[1].startswith("ip_") for r in rows):
        modules = _panels(json.loads(modules),dims[2])
    row["author"] = dict(style=style,parts=len(source),nightPercent=coverage,night=night,modules=modules)


def readback(row, roles, bounds):
    """回执只接受实际注册的原件和亮窗数量，边界取自母形在世界空间中的包围盒。"""
    source = row["author"]
    _require(roles[0]==source["parts"] and roles[1]==source["night"] and not any(roles[2:]),
             "原建筑混入默认体量或构件缺失")
    _require(len(bounds)==2 and all(len(p)==3 for p in bounds) and all(
             -1300000 < lo < hi < 1300000 for lo,hi in zip(*bounds)), "原建筑模型范围异常")
    return dict(id=row["id"],instances=sum(roles),authorStyle=source["style"],authorParts=roles[0],
                authorNightInstances=roles[1],authorNightPercent=source["nightPercent"],authorBoundsCm=bounds)


# 0..31 与 CityFrontage::EDetailRole 对应。32 为视差亮窗。缺件白模仍由原图处理。
_SURFACES = (
    ("wall","concrete","#C7B7A5"), ("wall","brick","#93593D"), ("wall","stone","#CABCAC"),
    ("wall","metal","#527377"), ("frame",), ("trim","stone","#CABCAC","#CBB99D"),
    ("glass",), ("glass",), ("inner",), ("sign","brick","#93593D","#A74928"),
    ("sign","metal","#3A4146","#126161"), ("wall","brick","#794C38"), ("floor",),
    ("accent","stone","#CABCAC","#D29454"), ("wall","concrete","#AEA69B"), ("wall","brick","#995E43"),
    ("wall","stone","#CEBEA9"), ("wall","metal","#445662"), ("wall","concrete","#F5F5F5"),
    ("accent","brick","#93593D","#EC9843"), ("door",), ("door",), ("sign",), ("trim",),
    ("roof",), ("wall","metal","#889398"), ("roof",), ("zone_wood",), ("wall","stone","#E0D8C6"),
    ("wall","metal","#7E9597"), ("frame",), ("roof",), ("room",),
)


class Art:
    """共享原工作台的动态材质。母材质、网格与贴图都只读，引用仅在本次测试世界使用。"""

    def __init__(self, world):
        import unreal as ue
        from city_building import UNITS
        from city_finishes import CityPalette
        self.ue = ue
        self.palette = CityPalette(world)
        self.meshes = {k:self.palette._load(path,ue.StaticMesh) for k,path in UNITS.items()}
        directory = "/Game/AI_layout/CityEditor/InteriorPanel/"
        self.meshes["panel"] = self.meshes["jamb"] = self.palette._load(directory+"SM_CE_InteriorPanel",ue.StaticMesh)
        self.meshes["cap"] = self.palette._load(directory+"SM_CE_InteriorCap",ue.StaticMesh)
        self.base = [self._default(*rule) for rule in _SURFACES]
        self.street = {k:self.palette.street("/Game/AI_layout/RainCrossing/Materials/MI_Rain_"+v)
                       for k,v in dict(road="Asphalt",walk="Sidewalk",curb="Patch",bike="Red",marking="White",
                                       center="Yellow",fixture="Tile_ar_carbon",red="Red").items()}
        _require(all(self.base) and all(self.street.values()), "默认材质缺失")

    def _default(self, role, kind="metal", color="#3A4146", accent="#344652"):
        return self.finish(role,dict(material=kind,color=color,accent=accent))

    def finish(self, role, style):
        import gray_finishes
        import interior_finishes
        if role.startswith("env_"):
            return gray_finishes.envelope_material(self.palette,role)
        if role.startswith("zone_"):
            return gray_finishes.material(self.palette,role)
        if role.startswith("ip_"):
            return interior_finishes.material(self.palette,role)
        return self.palette.material(role,style)

    def begin(self,host,frames,frontage,styles):
        """数值化后的槽表随 PCG 任务一起提交，按真实材质与母形跨楼栋合批。"""
        ue = self.ue
        finishes = list(self.base)
        units = [self.meshes["box"]]*len(finishes)
        indices = {}
        for row,style in zip(frontage,styles):
            if "author" not in row:
                continue
            source = row["author"]
            raw,skin = source["modules"],source["style"]
            roles = {r[1] for r in json.loads(raw)}
            lookup = {role:self.finish(role,skin) for role in sorted(roles)}
            parts = json.loads(self.palette.bind_profiles(raw,lookup,skin))
            local,slots,room,panels = [],[],[],[]
            for part in parts:
                _,role,shape,x,y,z,w,d,h,yaw = part[:10]
                if role.startswith("ip_"):
                    panels.extend(part[12:])
                if shape=="jamb":
                    w,h=h,w
                rotation = ue.Rotator(yaw=yaw,pitch=90 if shape=="jamb" else 0)
                local.append(ue.Transform(ue.Vector(x,y,z),rotation,ue.Vector(w/100,d/100,h/100)))
                if role=="room":
                    slots.append(32)
                    room.extend((w,h,*part[12:]))
                    continue
                material = lookup[role]
                key = shape,material.get_path_name()
                if key not in indices:
                    indices[key] = len(finishes)
                    finishes.append(material)
                    units.append(self.meshes[shape])
                slots.append(indices[key])
            style.author_frames,style.author_slots,style.author_room_data = local,slots,room
            style.author_panel_data=panels
        _require(len(finishes)<=4096, "原建筑材质与模型组合超限")
        seeds = [r["seed"] for r in frontage]
        task = ue.CityFrontagePcg.begin_art_frontage(host,frames,seeds,styles,finishes,units)
        return task, (finishes,units)

    def inspect(self, host, expected):
        """逐批读回实际网格和材质，防止纯色或其他槽的实例误入原建筑批。"""
        finishes,units = expected
        parents,meshes,textures = set(),set(),set()
        actual = host.get_components_by_class(self.ue.InstancedStaticMeshComponent)
        count = 0
        for component in actual:
            index = int(str(component.get_editor_property("component_tags")[0]))
            if index==18:
                continue
            material = component.get_material(0)
            mesh = component.get_editor_property("static_mesh")
            _require(mesh==units[index] and material==finishes[index], "批次实际饰面或模型不符")
            parent = material.get_editor_property("parent") if isinstance(material,self.ue.MaterialInstanceDynamic) else material
            parents.add(parent.get_name())
            if parent.get_name() in ("MI_CE_Surface","MI_CE_Profile","MI_CE_InteriorPanel"):
                maps = [material.get_texture_parameter_value(name+" A") for name in ("Albedo Color","Normal","MaskORM")]
                _require(all(isinstance(t,self.ue.Texture2D) for t in maps),"城市材质缺少底色、法线或 ORM 贴图")
                textures.update(t.get_name() for t in maps)
            meshes.add(mesh.get_name())
            count += component.get_instance_count()
        return dict(artMaterials=sorted(parents),artMeshes=sorted(meshes),artInstances=count,artTextures=sorted(textures))
