"""Camera blocking for 《给窗留一条缝》.

M is relative to DeepSeek's seat. G is relative to the bridge and strings.
All final poses are ordinary editable Blender cameras, with focus pull
keyframes and a shot marker on each cut.
"""

import bpy
from mathutils import Vector as V


def cameras(scene, data, lens):
    scene.frame_set(93)
    seat = bpy.data.objects["DeepSeek"].matrix_world.copy()
    neck = bpy.data.objects["Guitar"].matrix_world.copy()

    def m(x, y, z):
        return seat @ V((x, -z, y))

    def g(x, y, z):
        return neck @ V((x, -z, y))

    def shot(name, start, end, mm, aperture, eye, look, dolly, final=None, focus=None):
        eye, look = V(eye), V(look)
        cam = lens(name, eye, look, mm, start)
        cam.data.dof.aperture_fstop = aperture
        for frame, position, point in [
            (start, eye, look),
            (end, eye + V(dolly), V(final) if final is not None else look),
        ]:
            cam.location = position
            cam.rotation_euler = (point - position).to_track_quat("-Z", "Y").to_euler("XYZ", cam.rotation_euler)
            for prop in ("location", "rotation_euler"):
                cam.keyframe_insert(data_path=prop, frame=frame)
            depth = V(focus) if focus is not None else point
            cam.data.dof.focus_distance = (depth - position).length
            cam.data.dof.keyframe_insert(data_path="focus_distance", frame=frame)
        return cam

    # Allow the first line to finish in one shot, then cut on the intake of
    # breath before the opening bass note.
    a = shot(
        "01  给你听",
        1,
        66,
        37,
        4.6,
        m(0.432, 1.229, 1.401),
        m(0.025, 1.105, 0.102),
        (-0.081, 0.011, 0.019),
        focus=m(0.031, 1.192, 0.103),
    )
    shot(
        "02  指腹",
        67,
        120,
        50,
        7.3,
        g(0.214, 0.092, 0.476),
        g(0.006, 0.226, 0.063),
        g(0.181, 0.224, 0.464) - g(0.214, 0.092, 0.476),
    )
    shot(
        "03  换把",
        121,
        180,
        46,
        7.5,
        g(-0.118, 0.977, 0.548),
        g(0.023, 0.718, 0.049),
        g(-0.093, 0.869, 0.515) - g(-0.118, 0.977, 0.548),
        g(0.022, 0.610, 0.045),
    )
    shot(
        "04  望过来",
        181,
        244,
        45,
        3.7,
        m(0.765, 1.313, 1.006),
        m(0.024, 1.201, 0.108),
        m(0.598, 1.281, 0.993) - m(0.765, 1.313, 1.006),
    )
    shot(
        "05  屋里",
        245,
        308,
        29,
        5.2,
        (-0.477, 1.657, 4.247),
        (-2.927, -0.659, 3.917),
        (-0.289, 0.095, -0.066),
        focus=m(0, 1.114, 0.119),
    )
    shot(
        "06  窗帘",
        309,
        369,
        28,
        5.1,
        (-2.428, -1.773, 4.173),
        (-0.785, -3.712, 3.873),
        (0.222, -0.213, 0.019),
        focus=(-1.976, -3.217, 4.246),
    )
    shot(
        "07  侧耳",
        370,
        430,
        30,
        4.2,
        m(-0.631, 1.138, 1.068),
        m(-0.062, 1.093, 0.142),
        m(-0.509, 1.201, 1.173) - m(-0.631, 1.138, 1.068),
    )
    shot(
        "08  琴颈",
        431,
        486,
        44,
        6.0,
        g(-0.091, 0.98, 0.31),
        g(0.027, 0.538, 0.056),
        g(-0.076, 0.896, 0.294) - g(-0.091, 0.98, 0.31),
    )
    shot("09  尾句", 487, 551, 33, 6.1, m(0.264, 1.926, 1.18), m(0.061, 1.116, 0.198), (-0.039, 0.111, -0.032))
    shot("10  留给风", 552, 609, 43, 3.9, m(0.304, 1.206, 1.119), m(0.021, 1.193, 0.111), (0.028, 0.054, 0.028))
    cut = data["cut"]
    shot(
        "11  回音",
        610,
        scene.frame_end,
        17.4,
        3.8,
        (-0.808, -3.223, 4.929),
        (-0.954, -3.808, 5.054),
        (-0.085, -0.059, -0.035),
    )
    scene.timeline_markers.new("拨弦", frame=data["notes"][0]["frame"])
    scene.timeline_markers.new("渐慢", frame=data["notes"][-4]["frame"])
    scene.timeline_markers.new("余韵", frame=data["notes"][-1]["frame"])
    scene.timeline_markers.new("风过", frame=cut)
    scene.frame_set(28)
    scene.camera = a
