"""Hudson 拆件后的实际装配面。插口是 UE 厘米，碰撞顶点是 Blender 厘米。"""
from math import cos, radians, sin

LEFT, RIGHT = (-1, 0, 0), (1, 0, 0)
IN, OUT = (0, -1, 0), (0, 1, 0)
DOWN, UP = (0, 0, -1), (0, 0, 1)
COLUMNS = (-1224, -822, -274, 274, 822, 1224)
H = 798.7
ARCHES = {'spring_arch': '石灰岩三心拱', 'spring_tall': '石灰岩高拱', 'spring_temple': '石灰岩三角山花'}
CURTAINS = ('低垂褶帘', '束帘与台灯', '木百叶')
SHADES = ('短百叶', '半垂百叶', '低垂百叶', '棉帘')


def _doors(box, angle):
    """与 storefronts.fit_pair 相同的转轴及开度，镜像时保持 UCX 面环绕序。"""
    a = radians(angle)
    for hinge, side in ((106, 1), (294, -1)):
        mesh = box((.2, -2.4, .62), (93.8, 3.3, 249.4))
        if side < 0:
            mesh = [mesh[i] for i in (1, 0, 3, 2, 5, 4, 7, 6)]
        yield [(hinge + side * (x*cos(a) - y*sin(a)), 22 + x*sin(a) + y*cos(a), z)
               for x, y, z in mesh]


def adjust(k, title, group, ports, hulls, lo, hi, port, box):
    """修正按名字和包围盒无法区分的构件。group 沿用 split.cats 的数字下标。"""
    def sides(a, b, z, role):
        return [port('in', (a, 0, z), LEFT, role), port('out', (b, 0, z), RIGHT, role)]

    def add(name, pt, axis, role):
        ports.append(port(name, pt, axis, role))

    if k in ('orn_capital', 'orn_civiccapital'):
        group = 2
    elif k == 'orn_corbel':
        group = 3
        ports = [port('seat', (0, 0, 0), IN, 'hd_corbel')]
    elif k == 'orn_keystone':
        group = 2
        ports = [port('seat', (0, 0, 0), IN, 'hd_keystone')]
    elif k == 'orn_lampbase':
        add('base', (0, 0, 0), DOWN, 'support')
    elif k in ('hd_standard', 'cafe_gooseneck'):
        # 杆座嵌入 4 cm，合口在 88，不在杆身底端的 84。
        ports = [port('mast', (0, 0, 88), DOWN, 'lamp')]

    # 侧、背面洞口墙芯已按同网格去重。后窗沿用对应首层或标准层的洞口。
    if k.startswith(('spring_flank_', 'spring_rear_')):
        level = 'base' if '_base_' in k else 'upper'
        window = '首层防护窗' if level == 'base' else '标准层窗'
        if k.endswith('_core'):
            title = '石灰岩侧背墙 · ' + window + ' · 洞口墙芯'
        else:
            title = ('石灰岩内院后窗' if '_rear_' in k else '石灰岩侧窗') + ' · ' + window + ' · 窗套窗扇'
        for p in ports:
            if p['id'] == 'opening':
                p['type'] = 'spring_flank_' + level + '_window'
    stem, _, suffix = k.rpartition('_')
    # 洞口与窗扇是不同母件。单独使用洞口时必须留空，由窗扇提供玻璃碰撞。
    if suffix in ('core', 'fit') and (stem in (*ARCHES, 'hud_segment', 'cafe_lift')
                                      or stem.startswith(('spring_flank_', 'spring_rear_', 'hd_yard_'))):
        if stem == 'cafe_lift':
            x, z, Z, depth, rail = 114.5, 58, 289, 20, 5
        elif stem in (*ARCHES, 'hud_segment'):
            apex = 175 + 122*.603 if stem == 'spring_temple' else 297
            x, z, Z, depth, rail = 90, 50, apex, 20, 9
        else:
            sill = 95 if stem.endswith(('_base', '_ground')) else 68
            x, z, Z, depth, rail = 135, sill, 254, 30, 1
        X = 400 - x
        hulls = ([box((0, 0, 0), (x, depth, 360)), box((X, 0, 0), (400, depth, 360)),
                  box((x, 0, 0), (X, depth, z)), box((x, 0, Z), (X, depth, 360))]
                 if suffix == 'core' else [box((x, rail, z), (X, min(depth, rail+13), Z))])
    if stem in ARCHES and suffix in ('core', 'fit'):
        title = ARCHES[stem] + (' · 洞口墙芯' if suffix == 'core' else ' · 提拉窗与窗套')
    if suffix == 'fit' and stem in (*ARCHES, 'hud_segment', 'cafe_lift'):
        add('lining', (200, 0, 0), OUT, stem + '_lining')
        if stem in ('hud_segment', 'spring_arch', 'spring_tall'):
            add('key', (200, 5.5, 289), OUT, 'hd_keystone')
        if stem == 'cafe_lift':
            add('fan', (202, 0, 58), OUT, 'cafe_ac')
    elif k.startswith(('hud_lining_', 'cafe_shade_')) or (stem in ARCHES and suffix.startswith('lining')):
        family = 'hud_segment' if k.startswith('hud_') else 'cafe_lift' if k.startswith('cafe_') else stem
        title = ARCHES.get(family, '咖啡馆' if family == 'cafe_lift' else '红砖书店') + ' · '
        title += (SHADES if family == 'cafe_lift' else CURTAINS)[int(k[-1])]
        ports = [port('lining', (200, 0, 0), IN, family + '_lining')]
    elif k == 'cafe_fan':
        title = '咖啡馆 · 百叶窗式空调机'
        ports = [port('mount', (0, 0, 0), IN, 'cafe_ac')]

    if k in ('hd_string', 'hd_apron'):
        add('upper_end', (400, 0, 19), UP, 'hd_base')
    if k in ('hd_string', 'hd_attic', 'stone_attic'):
        add('lower_end', (400, 0, -22), DOWN, 'hd_slab')
    if k == 'hd_string':
        for j in (0, 1):
            add('impost_' + str(j), (400*j, 25.15, -17.4), OUT, 'hd_impost')
    elif k == 'hd_impost':
        ports = [port('seat', (0, 25.15, -17.4), IN, 'hd_impost')]
    if k in ('hd_attic', 'stone_attic', 'cafe_frieze'):
        for i, x in enumerate((18, 139.3, 260.7, 382)):
            add('bracket_' + str(i), (x, 9.95, 15.9), OUT, 'hd_corbel')
    if k == 'spring_flatroof':
        hulls = [box((0, 20, 75), (1600, 770, 85)), box((0, 0, -22), (1600, 20, 109)),
                 box((0, 770, 0), (1600, 800, 109))]
        hulls += [box((x, 0, 0), (x+30, 800, 109)) for x in (-30, 1600)]
    elif k == 'cafe_crown':
        hulls = [box((0, 20, -3), (1600, 1180, 6))]
    elif k == 'cafe_frieze':
        title = '咖啡馆 · 齿饰与铸铁嵌板'
    elif k == 'cafe_corner':
        title = '砖墙锁角和店头回折 · 左'
    elif k == 'cafe_buffet':
        hulls = [box((0, 128, 0), (400, 201, 106)), box((0, 283, 0), (400, 323, 342))]
    elif k == 'cafe_canopy':
        ports = [port('wall', (800, 0, 318), IN, 'wall_bracket')]

    if k in ('shop_portal', 'spring_atelier', 'spring_hall', 'cafe_door'):
        hulls = [box((0, 0, 0), (110, 20, 360)), box((290, 0, 0), (400, 20, 360)),
                 box((110, 0, 250), (290, 20, 360))]
        if k == 'shop_portal':
            for name, x, angle in (('hinge_l', 106, 108), ('hinge_r', 294, 72)):
                add(name, (x, -22, 0), DOWN, 'hinge')
                ports[-1]['up'] = [sin(radians(angle)), cos(radians(angle)), 0]
        else:
            hulls.extend(_doors(box, {'cafe_door': 8, 'spring_atelier': 93, 'spring_hall': 0}[k]))
            if k in ('spring_atelier', 'spring_hall'):
                hulls += [box((88, 17, -4), (312, 298, .08)), box((88, 278, .08), (312, 294, 250))]
                hulls += [box((x-6.6, 30, 0), (x+6.6, 278, 250)) for x in (95, 305)]
            if k == 'spring_atelier':
                hulls.append(box((114, 187, 0), (286, 243, 108)))
    elif k in ('retail_door_leaf', 'retail_door_inside'):
        y, Y = (-2.4, 3.3) if k == 'retail_door_leaf' else (-3.3, 2.4)
        hulls = [box((.2, y, .62), (93.8, Y, 249.4))]
    elif k == 'escape_landing_open_l_base':
        add('step', (0, 127.5, 0), UP, 'stair')

    if k.startswith(('bookshop_letter_', 'cafe_letter_')):
        i = int(suffix)
        book = k.startswith('bookshop_')
        side = book or i >= 5
        tag = '书店山墙' if book else ('咖啡馆山墙' if side else ('路牌', '雨篷', '雨篷', '咖啡馆店头', '咖啡馆店头')[i])
        text = ('ARC & QUILL', 'BOOKS', 'RARE EDITIONS', 'EST. 1897') if book else (
            'W 12 St', 'Corner Café', '117', 'COFFEE', 'BAKERY', 'MAISON', 'COFFEE', 'ROASTERS', 'EST. 1917')
        title = tag + ' · ' + text[i]
        ports = [port('wall', (float(hi[0]), 0, 0), RIGHT, 'wall_bracket') if side else
                 port('wall', (0, -float(hi[1]), 0), IN, 'wall_bracket')]

    # 公共图书馆各立面共用首层标高 80、夹层标高 576、檐底标高 798.7。
    if k == 'hd_lib_stylobate':
        title = '图书馆 · 门廊台基与六级石阶'
        hulls = [box((-1337, -179, -12), (1337, 1421, 80))]
        for j in range(6):
            y = -221 - 42*j
            hulls.append(box((-478, y, -6), (478, y+42, (6-j)*80/6)))
        ports = [port('base', (0, 0, 0), DOWN, 'support')]
        for j, x in enumerate(COLUMNS):
            add('column_' + str(j), (x, 88, 80), UP, 'civic_base')
        for j, x in enumerate((-1022, -548, 0, 548, 1022)):
            add('front_' + str(j), (x, 0, 80), UP, 'lib_base')
    elif k == 'hd_civic_shaft':
        ports = [port('foot', (0, 0, 0), DOWN, 'civic_base'), port('head', (0, 0, 600.8), UP, 'civic_cap')]
    elif k == 'orn_civiccapital':
        add('head', (0, 0, 117.9), UP, 'civic_cornice')
    elif k == 'hd_lib_cornice':
        ports = [port('column_' + str(i), (x, 88, H), DOWN, 'civic_cornice') for i, x in enumerate(COLUMNS)]
        hulls = [box((-1321, -158, H), (1321, 1404, 940)), box((-1280, -68, 940), (1280, 1352, 950)),
                 box((-1280, -68, 1124), (1280, 1352, 1168))]
    elif k == 'hd_civic_plinth':
        add('seat', (0, 0, 118.95), UP, 'lib_lion')
    elif k in ('orn_lion', 'orn_lion_r'):
        ports = [port('base', (0, 0, 0), DOWN, 'lib_lion')]
    elif k == 'orn_eagle':
        ports = [port('seat', (0, 0, 0), IN, 'lib_eagle')]
    elif k.startswith(('hd_lib_arcade_', 'hd_lib_study_', 'hd_lib_attic_')):
        span = int(suffix)
        group = 1
        label, height, bottom, top = {
            'hd_lib_arcade': ('长廊拱窗', 496, 'lib_aisle', 'lib_gallery'),
            'hd_lib_study': ('夹层阅览窗与沉板', H-576, 'lib_gallery', 'lib_eave'),
            'hd_lib_attic': ('阁楼采光窗与沉板', 174, 'lib_attic_base', 'lib_attic_cap'),
        }[stem]
        title = f'图书馆 · {label} · {span} cm'
        ports = sides(0, span, 0, stem)
        add('foot', (span/2, 0, 0), DOWN, bottom)
        add('head', (span/2, 0, height), UP, top)
        hulls = [box((0, 0, 0), (span, 50, height))]
    elif k in ('hd_lib_portal', 'hd_lib_wreath', 'hd_lib_wreath_w'):
        group = 1
        if k == 'hd_lib_portal':
            title = '图书馆 · 门廊圆拱墙芯'
            ports = sides(-274, 274, 80, 'lib_front')
            add('opening', (0, 0, 80), OUT, 'lib_arch')
            hulls = [box((-274, 0, 80), (-184, 153, H)), box((184, 0, 80), (274, 153, H)),
                     box((-184, 0, 594), (184, 153, H))]
        else:
            west = k.endswith('_w')
            title = '图书馆 · ' + ('西翼' if west else '东翼') + '石板与桂冠浮雕'
            x, X = (-298, 200) if west else (-200, 298)
            ports = sides(x, X, 80, 'lib_front')
            hulls = [box((x, 0, 80), (X, 153, H))]
        add('foot', (0, 0, 80), DOWN, 'lib_base')
    elif k in ('hd_civic_fan', 'hd_lib_reading'):
        ports = [port('opening', (0, 0, 80), IN, 'lib_arch')]
        if k == 'hd_lib_reading':
            hulls = [box((-184, -8, 80), (184, 140, 157)), box((-184, 24, 157), (184, 34, 594))]
        else:
            hulls = [box((-184, 24, 80), (184, 40, 594))]

    return title, group, ports, hulls
