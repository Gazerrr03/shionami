"""Pick the same stills when staging the action and revisiting a packed film."""


def selected_frames(scene, recital):
    if recital:
        return [
            (19, "prelude"),
            (94, "pluck"),
            (161, "neck"),
            (234, "look"),
            (273, "rehearsal"),
            (338, "curtain"),
            (407, "evening"),
            (460, "lacquer"),
            (522, "cadence"),
            (575, "answer"),
            (645, "echo"),
        ]
    _, door, _, tea, _, cut = sorted(m.frame for m in scene.timeline_markers if m.camera)
    return [
        (32, "opening"),
        (door + 18, "together"),
        (door + 88, "listen"),
        (door + 124, "smile"),
        (tea + 40, "tea"),
        (tea + 291, "sip"),
        (cut + 142, "balcony"),
        (cut + 192, "turn"),
    ]
