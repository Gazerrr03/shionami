"""城市编辑器的临时饰面。每次构建共享一个 CityPalette，退出场景后不持有 UE 对象。"""
import json
import re
from typing import NamedTuple

import unreal as u


_PARENT = '/Game/SenseiMaterials/Materials/M_BlendMaster.M_BlendMaster'
_RAIN = '/Game/AI_layout/RainCrossing/'
_MAT = _RAIN + 'Materials/'
_TEX = _RAIN + 'Textures/T_Rain_'
_CITY = '/Game/AI_layout/City/'
_CE = '/Game/AI_layout/CityEditor/'
_PROJECTED = _CE + 'MI_CE_Surface'
_FACADE = _CE + 'MI_CE_Facade'
_WALL = _MAT + 'MI_Rain_Wall'
_EXTERIOR = _MAT + 'MI_Rain_Exterior'
_SURFACE = _CITY + 'MI_City_Surface'
_BRICK = ('/Game/Fab/Megascans/Surfaces/Industrial_Brick_Ruin_Wall_Brick_Rough_03_vcwhagu/'
          'High/vcwhagu_tier_1/Textures/T_vcwhagu_4k_')
_COLOR = re.compile(r'#[0-9A-Fa-f]{6}')
_PAINTABLE = {_WALL, _EXTERIOR, _SURFACE}
# 旧楼还用少数不透明板模拟深色窗背。独立广告外壳、内衬和门厅也不参与换墙。
_WINDOWS = {_MAT + 'MI_Rain_Tile_ar_' + key for key in ('smoke', 'mist', 'fog', 'onyx')}
_PROTECTED = tuple(_RAIN + 'Modules/SM_Rain_architecture_' + key + '_'
                   for key in ('arcliner', 'foyer', 'clock', 'video'))


class _Finish(NamedTuple):
    color_map: str
    normal_map: str
    orm_map: str
    reference: str
    period_cm: float
    roughness: float
    normal: float
    specular: float
    trim_roughness: float


_TILE = _TEX + 'Tile_'
_STONE = _TEX + 'Sidewalk_'
_LEGACY = {
    'concrete': _Finish(_CITY + 'T_City_Concrete', _TILE + 'N', _CE + 'T_CE_Concrete_ORM',
                        '#B5BABF', 400., 1.44, .94, .42, 1.18),
    'metal': _Finish(_TILE + 'BC', _TILE + 'N', _TILE + 'ORM',
                     '#455361', 400., .68, .38, .56, .83),
    'stone': _Finish(_STONE + 'BC', _STONE + 'N', _STONE + 'ORM',
                     '#867F75', 240., 1.90, .78, .46, 1.08),
    'brick': _Finish(_BRICK + 'B', _BRICK + 'N', _BRICK + 'ORM',
                     '#79675B', 400., 1.06, .83, .42, 1.30),
}
_FP = _CE + 'FacadePBR/'
_PROFILE = _FP + 'MI_CE_Profile'
# 同源 BC、DirectX 法线、ORM。参考色是成品 sRGB 均值，物理周期见 FacadePBR/build.cjs。
def _facade_set(name, ref, cm, roughness, normal, trim):
    prefix = _FP + 'T_FP_' + name + '_'
    return _Finish(prefix+'BC',prefix+'N',prefix+'ORM',ref,cm,roughness,normal,.5,trim)


_FINISHES = {
    'brick': _facade_set('Brick','#93593D',192.,1.,.95,1.30),
    'stone': _facade_set('Stone','#CABCAC',160.,1.02,.92,1.08),
    'concrete': _facade_set('Concrete','#AEA69B',240.,1.04,.98,1.18),
    'metal': _facade_set('Metal','#3A4146',200.,.98,.85,.83),
    'paving': _LEGACY['stone'], 'site': _LEGACY['concrete'], 'street/steel': _LEGACY['metal'],
}
# 图集像素从顶部计数。带内缩进两像素，带外另有八像素同色保护区。
_BANDS = {'sign': (8,200), 'trim': (216,360), 'door': (376,472), 'accent': (488,584),
          'base': (600,808), 'frame': (824,1016), 'rail': (824,1016)}
_FIXED = {
    'frame': ('metal', '#28343D'),
    'door': ('metal', '#344652'),
    'rail': ('metal', '#28343D'),
    'inner': ('street/steel', '#192732'),
    'floor': ('concrete', '#B0B3B1'),
    'roof': ('concrete', '#666E75'),
}
# 路网由不同长宽的方块和三角切片拼成。全部走同一套世界坐标，不让局部 UV 随切片伸缩。
# 纹理物理周期与 ArtSource/RainCrossing/metric_uv.py 保持一致。
_ROAD_TILES = {
    'Asphalt': ('Asphalt', 950., '#FFFFFF', 1.04),
    'Patch': ('Asphalt', 720., '#C4CDD0', 1.18),
    'Sidewalk': ('Sidewalk', 240., '#FFFFFF', 1.80),
    'White': ('Paint', 180., '#D8DBCB', 1.12),
    'Yellow': ('Paint', 180., '#F3B735', 1.12),
    'Red': ('Paint', 180., '#9D2828', 1.12),
    'Ochre': ('Paint', 180., '#C99637', 1.12),
}
for _label, (_family, _period, _tint, _roughness) in _ROAD_TILES.items():
    _base_path = _TEX+_family+'_'
    _FINISHES['street/'+_label] = _Finish(_base_path+'BC', _base_path+'N', _base_path+'ORM',
                                          '#FFFFFF', _period, _roughness, .83, .46, 1.)
_STREET_STEEL = {'Tile_ar_carbon':'#28343D', 'Tile_ar_steel':'#536474'}
_FILMS = {
    'glass': ('M_CE_Glass', None, None),
    'light': ('M_CE_Light', 'Luminance', 2.0),
}


def _hex(value):
    if not isinstance(value, str) or not _COLOR.fullmatch(value):
        raise ValueError('饰面颜色需要 #RRGGBB')
    return value.upper()


def _linear(value):
    channels = (int(value[i:i+2], 16) / 255. for i in (1, 3, 5))
    return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in channels)


class CityPalette:
    """同一饰面、颜色及明度共用一个 MID。所有修改只作用于动态实例或指定组件。"""

    def __init__(self, world):
        self.world = world
        self.instances = {}
        self._assets = {}
        self._slots = {}

    def _load(self, path, cls):
        if path not in self._assets:
            asset = u.load_asset(path)
            if not isinstance(asset, cls):
                raise RuntimeError('缺少城市饰面资源 ' + path)
            self._assets[path] = asset
        return self._assets[path]

    def _dynamic(self, parent, opaque=True):
        if opaque and parent.get_editor_property('parent').get_path_name() != _PARENT:
            raise RuntimeError('外墙必须继承 M_BlendMaster，实际实例为 ' + parent.get_path_name())
        mid = u.MaterialLibrary.create_dynamic_material_instance(
            self.world, parent, creation_flags=u.MIDCreationFlags.TRANSIENT)
        if not mid:
            raise RuntimeError('无法创建动态饰面 ' + parent.get_path_name())
        return mid

    def _surface(self, kind, color, brightness=1., source=_PROJECTED, accent=None):
        # 所有 Rain 外饰面的 A 层色号和粗糙度都将被明确指定，可共用同一双层实例。
        if source not in (_WALL, _SURFACE, _PROJECTED, _FACADE):
            source = _EXTERIOR
        key = (source, kind, color, brightness, accent)
        if key not in self.instances:
            if kind not in _FINISHES:
                raise ValueError('未知建筑饰面 ' + str(kind))
            finish = _FINISHES[kind]
            mid = self._dynamic(self._load(source, u.MaterialInstanceConstant))
            for parameter, path in (('Albedo Color A', finish.color_map), ('Normal A', finish.normal_map),
                                    ('MaskORM A', finish.orm_map)):
                mid.set_texture_parameter_value(parameter, self._load(path, u.Texture2D))
            if source in (_EXTERIOR, _FACADE):
                # UV0 每 4 米一周期。父图关闭扩展偏移时直接读取 Size A。
                scale = 400. / finish.period_cm
                mid.set_scalar_parameter_value('Size A', scale)
            else:
                # 参数几何、共享墙芯和 City 的 A 层为世界坐标厘米 / 100。
                mid.set_scalar_parameter_value('Size A', 100. / finish.period_cm)
            mid.set_scalar_parameter_value('Roughness Strength A', finish.roughness)
            mid.set_scalar_parameter_value('Normal Strength A', finish.normal)
            mid.set_scalar_parameter_value('Specular Strength A', finish.specular)
            rgb = [brightness * c / base for c, base in zip(_linear(color), _linear(finish.reference))]
            mid.set_vector_parameter_value('Albedo Tint A', u.LinearColor(*rgb, 1.))
            if source not in (_WALL, _PROJECTED):
                # 成品 B 层同槽承载板缝、暗窗和压边，保留原 Trim、法线及其 UV。
                # 以 #A0A0A0 为中性点，保留 20% 原色，避免饱和色或纯黑抹去暗部层次。
                if source == _FACADE:
                    # 固定的钢框、压边、门头等均用 B 层。弱调制保留原有青铜与碳钢色差。
                    trim = [.52 + .48 * c / .351533 for c in _linear(accent)]
                else:
                    trim = [.20 + .80 * c / .351533 for c in _linear(color)]
                mid.set_vector_parameter_value('Albedo Tint B', u.LinearColor(*trim, 1.))
                mid.set_scalar_parameter_value('Roughness Strength B', finish.trim_roughness)
            self.instances[key] = mid
        return self.instances[key]

    def _profile(self, role, style, repeat=1):
        # 六条共用同一组三张图，不增加每个实例的材质槽或新建逐件 MID。
        kind = style['material']
        lo, hi = _BANDS[role]
        color = _hex(style['color'] if role == 'base' else style['accent']) if role in (
            'base','sign','trim','accent') else None
        key = (_PROFILE,kind,lo,color,repeat)
        if key not in self.instances:
            mid = self._dynamic(self._load(_PROFILE, u.MaterialInstanceConstant))
            prefix = _FP + 'T_FP_' + kind.capitalize() + 'Trim_'
            for parameter, suffix in (('Albedo Color A','BC'),('Normal A','N'),('MaskORM A','ORM')):
                mid.set_texture_parameter_value(parameter, self._load(prefix+suffix,u.Texture2D))
            mid.set_vector_parameter_value('Tiling A', u.LinearColor(
                float(repeat), (hi-lo-4)/1024., 0., (lo+2)/1024.))
            if color:
                weight = .24 if role=='base' else .44
                factor = .63 if role=='base' else 1.
                tint = [factor*(1.-weight+weight*c/.351533) for c in _linear(color)]
                mid.set_vector_parameter_value('Albedo Tint A', u.LinearColor(*tint,1.))
            self.instances[key] = mid
        return self.instances[key]

    def bind_profiles(self, modules, finishes, style):
        """仅派生本次提交用的材质键。窗间覆板、首层墙和矮勒脚原本共用 base。 """
        if not finishes.keys() & _BANDS.keys() or style.get('material') not in ('brick','concrete','stone','metal'):
            return modules
        rows = json.loads(modules)
        for row in rows:
            key,role,shape = row[:3]
            if role not in _BANDS:
                continue
            w,d,h = row[6:9]
            band = role
            if role == 'base':
                if shape != 'box' or h > 48 or w < h or '/finish/' in key:
                    row[1] = 'wall'
                    if 'wall' not in finishes:
                        finishes['wall'] = self.material('wall',style)
                    continue
                if key.endswith('/lintel'):
                    band = 'sign'
            if (role in ('frame','door','rail') and h > max(w,d)) or (role=='door' and h>55):
                # 竖梃和门扇保持烤漆世界投射，避免横向螺钉沿整层楼高拉长。
                row[1] = 'profile_post'
                if row[1] not in finishes:
                    finishes[row[1]] = self._surface('metal','#28343D')
                continue
            # 200 cm 一段。只有带固定节距的饰带需要沿物体的长边重复。
            repeat = min(16,max(1,int(w/200+.5))) if band in ('sign','base','door') else 1
            if band!=role or repeat!=1:
                row[1] = 'profile_'+band+'_'+str(repeat)
                if row[1] not in finishes:
                    finishes[row[1]] = self._profile(band,style,repeat)
        return json.dumps(rows,separators=(',',':'),ensure_ascii=False)

    def street(self, path):
        """由原雨夜材质路径选择共享世界投射实例。保留原始手工模型的 UV 和材质插槽。"""
        prefix = _MAT+'MI_Rain_'
        if not path.startswith(prefix):
            return None
        label = path[len(prefix):].split('.',1)[0]
        if label in _STREET_STEEL:
            return self._surface('street/steel', _STREET_STEEL[label])
        if label in _ROAD_TILES:
            return self._surface('street/'+label, _ROAD_TILES[label][2])
        return None

    def material(self, role, style):
        """参数体用世界投射，标准立面用 UV0 双层。玻璃及灯罩受光，窗后视差独立发光。"""
        if style.get('material') == 'marso' and role.startswith('kit:'):
            key = role[4:]
            if not re.fullmatch(r'[a-z0-9_]{1,48}', key):
                raise ValueError('无效立面母件')
            path = _CE + 'Marso/MI_CE_Marso_' + key
            return self._original(self._load(path, u.MaterialInstanceConstant), path, _hex(style['color']))
        if role == 'room':
            return self._load(_CE + 'M_CityEditor_Interior', u.Material)
        if role in _FILMS:
            if role not in self.instances:
                name, parameter, value = _FILMS[role]
                mid = self._dynamic(self._load(_CE + name, u.Material), opaque=False)
                # 薄玻璃直接继承材质中的透色与表面灰度，避免把旧窗片的不透明度写回实例。
                if parameter:
                    mid.set_scalar_parameter_value(parameter, value)
                self.instances[role] = mid
            return self.instances[role]
        if role in _BANDS and style.get('material') in ('brick','concrete','stone','metal'):
            return self._profile(role,style)
        if role in _FIXED:
            return self._surface(*_FIXED[role])
        if role in ('accent', 'trim', 'sign'):
            return self._surface('metal', _hex(style['accent']))
        if role in ('wall', 'base', 'facade'):
            kind = style['material']
            color = _hex(style['color'])
            if kind == 'original':
                path = _FACADE if role == 'facade' else _WALL
                return self._original(self._load(path, u.MaterialInstanceConstant), path, color)
            if role == 'facade':
                return self._surface(kind, color, source=_FACADE, accent=_hex(style['accent']))
            return self._surface(kind, color, .58 if role == 'base' else 1.)
        raise ValueError('未知城市构件用途 ' + str(role))

    def _original(self, parent, path, color):
        # 以原始 MI 开始，每次读到的都是未调色的 A/B 层。白色直接复原。
        if color == '#FFFFFF':
            return parent
        key = ('original', path, color)
        if key not in self.instances:
            mid = self._dynamic(parent)
            rgb = _linear(color)
            for layer in ('A',) if path == _WALL or path.startswith(_CE+'Marso/') else ('A', 'B'):
                parameter = 'Albedo Tint ' + layer
                base = mid.get_vector_parameter_value(parameter)
                mid.set_vector_parameter_value(parameter, u.LinearColor(
                    base.r * rgb[0], base.g * rgb[1], base.b * rgb[2], base.a))
            self.instances[key] = mid
        return self.instances[key]

    def _wall_slots(self, mesh):
        # 预制楼共用静态网格。材质来源始终是网格原始槽，避免调色时 MID 反复叠加。
        key = mesh.get_path_name()
        if key.startswith(_PROTECTED):
            return ()
        if key not in self._slots:
            slots = []
            for i in range(len(mesh.get_editor_property('static_materials'))):
                base = mesh.get_material(i)
                if not isinstance(base, u.MaterialInstanceConstant):
                    continue
                path = base.get_path_name().split('.', 1)[0]
                if path in _PAINTABLE or (path.startswith(_MAT + 'MI_Rain_Tile_ar_') and path not in _WINDOWS):
                    slots.append((i, base, path))
            self._slots[key] = slots
        return self._slots[key]

    def paint(self, component, style):
        """只覆盖所选楼体的外墙槽。保留其余槽和其他组件，返回实际改动的槽数。"""
        mesh = component.get_editor_property('static_mesh')
        if not mesh:
            return 0
        count = 0
        color = _hex(style['color'])
        for slot, base, path in self._wall_slots(mesh):
            target = (self._original(base, path, color) if style['material'] == 'original'
                      else self._surface(style['material'], color, source=path))
            if component.get_material(slot) != target:
                component.set_material(slot, target)
                count += 1
        return count
