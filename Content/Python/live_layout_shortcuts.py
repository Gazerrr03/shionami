"""One-sided shortcut gates restored with the NewMap LiveLayout scene."""
import math
import unreal as u

_world = None
_callback = None
_doors = {}
_unbarred = set()


def approach_side(spec, feet):
    distances = [math.dist(feet[:2], spec[point][:2]) if abs(feet[2]-spec[point][2]) < 105 else math.inf
                 for point in ('lockedSideCm','unlockSideCm')]
    if min(distances) > spec['radiusCm']:
        return None
    return 'locked' if distances[0] <= distances[1] else 'unlock'


def interact(identity, feet):
    """Apply the same interaction rule for keyboard input and PIE verification."""
    state = _doors[identity]
    if identity in _unbarred:
        return 'open'
    side = approach_side(state['spec'], feet)
    if side == 'unlock':
        _unbarred.add(identity)
        return 'unbarred'
    if side:
        return 'locked'
    return 'out-of-reach'


def message(text):
    if hasattr(u.SystemLibrary,'print_string'):
        u.SystemLibrary.print_string(_world,text,True,False,u.LinearColor(.92,.81,.48,1),3.0)


def start_shortcuts(world, parts, components, specs):
    global _world, _callback, _doors, _unbarred
    if _callback is not None:
        u.unregister_slate_post_tick_callback(_callback)
        _callback = None
    if world != _world:
        _unbarred = set()
    _world = world
    _doors = {}
    if not specs:
        return 0
    indexed = {part['componentId']:(part,component) for part,component in zip(parts,components)}
    for spec in specs:
        identity = spec['componentId']
        entry = indexed.get(identity)
        if entry is None:
            u.log_warning(f'NewMap 已保存场景缺少捷径门构件 {identity}，跳过该门')
            continue
        part,component = entry
        component.set_mobility(u.ComponentMobility.MOVABLE)
        base = part['position']
        opened = spec['travelCm'] if identity in _unbarred else 0.0
        component.set_world_location(u.Vector(base['x'],base['y'],base['z']+opened),False,False)
        _doors[identity] = dict(spec=spec,base=base,component=component,offset=opened,last_side=None)
    if not _doors:
        return 0
    key = u.Key()
    key.import_text('(KeyName="E")')
    pressed_last = False

    def tick(seconds):
        global _callback
        nonlocal pressed_last
        try:
            if u.get_editor_subsystem(u.UnrealEditorSubsystem).get_game_world() != world:
                u.unregister_slate_post_tick_callback(_callback)
                _callback = None
                return
            pawn = u.GameplayStatics.get_player_pawn(world,0)
            pc = u.GameplayStatics.get_player_controller(world,0)
            pressed = bool(pc and pc.is_input_key_down(key))
            trigger = pressed and not pressed_last
            pressed_last = pressed
            for identity,state in _doors.items():
                spec,base = state['spec'],state['base']
                if identity in _unbarred:
                    if state['offset'] < spec['travelCm']:
                        state['offset'] = min(spec['travelCm'],state['offset']+290*min(max(seconds,0),.08))
                        state['component'].set_world_location(u.Vector(base['x'],base['y'],base['z']+state['offset']),False,False)
                    continue
                if not pawn:
                    continue
                pos = pawn.get_actor_location()
                capsule = pawn.get_component_by_class(u.CapsuleComponent)
                feet = [pos.x,pos.y,pos.z-(capsule.get_editor_property('capsule_half_height') if capsule else 88)]
                side = approach_side(spec,feet)
                if side and side != state['last_side']:
                    message('E  Unbar shortcut' if side == 'unlock' else 'Locked from the other side')
                state['last_side'] = side
                if trigger and side:
                    result = interact(identity,feet)
                    message('Shortcut opened' if result == 'unbarred' else 'Locked from the other side')
        except Exception as error:
            u.log_error('LiveLayout shortcut stopped: '+str(error))
            if _callback is not None:
                u.unregister_slate_post_tick_callback(_callback)
                _callback = None

    _callback = u.register_slate_post_tick_callback(tick)
    return len(_doors)
