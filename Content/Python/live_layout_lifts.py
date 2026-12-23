"""NewMap PIE moving platforms attached to LiveLayout's generated mesh components."""
import math
import unreal as unreal

_callback = None
_test_rider = None


def set_test_rider(rider):
    """Use a temporary test character while verifying a station in PIE."""
    global _test_rider
    _test_rider = rider


def start_lifts(world, parts, components, specs):
    global _callback
    if _callback is not None:
        unreal.unregister_slate_post_tick_callback(_callback)
        _callback = None
    if not specs:
        return 0
    indexed = {part['componentId']: (part, component) for part, component in zip(parts, components)}
    states = []
    for spec in specs:
        part, component = indexed[spec['componentId']]
        component.set_mobility(unreal.ComponentMobility.MOVABLE)
        base = part['position']
        offset = max(0.0,min(spec['riseCm'],component.get_world_location().z-base['z']))
        station = spec['riseCm'] if offset>spec['riseCm']/2 else 0.0
        states.append(dict(component=component, base=base, half_x=part['scale']['x']*50,
                           half_y=part['scale']['y']*50, half_z=part['scale']['z']*50,
                           offset=offset, destination=station, armed=True, delay=0.0, spec=spec))

    def tick(seconds):
        global _callback
        try:
            current = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_game_world()
            if current != world:
                unreal.unregister_slate_post_tick_callback(_callback)
                _callback = None
                return
            pawn = _test_rider or unreal.GameplayStatics.get_player_pawn(world,0)
            if not pawn:
                return
            position = pawn.get_actor_location()
            capsule = pawn.get_component_by_class(unreal.CapsuleComponent)
            feet = position.z - (capsule.get_editor_property('capsule_half_height') if capsule else 88)
            seconds = min(max(seconds,0),.08)
            for state in states:
                # 已烘焙的朝圣序章由原生组件驱动；其他编辑器布局继续走原预览。
                if state['component'].component_has_tag('PilgrimNativeLift'):
                    continue
                spec, base = state['spec'],state['base']
                offset, target = state['offset'],state['destination']
                deck_z = base['z']+state['half_z']+offset
                boarded = (abs(position.x-base['x']) < state['half_x']-20 and
                           abs(position.y-base['y']) < state['half_y']-25 and abs(feet-deck_z)<35)
                if abs(target-offset) < .01:
                    if not boarded:
                        state['armed'] = True
                        state['delay'] = 0.0
                        for station, z in ((spec['lowerCallCm'],0),(spec['upperCallCm'],spec['riseCm'])):
                            if abs(offset-z)>1 and abs(feet-station[2])<45 and math.hypot(position.x-station[0],position.y-station[1])<150:
                                state['destination'] = z
                                break
                    elif state['armed']:
                        state['delay'] += seconds
                        if state['delay'] >= .85:
                            state['destination'] = spec['riseCm'] if offset<1 else 0
                            state['armed'] = False
                            state['delay'] = 0.0
                    continue
                if not state.get('in_motion'):
                    state['in_motion'] = True
                    state['audio'] = None
                step = min(abs(target-offset),spec['speedCmPerSecond']*seconds)
                state['offset'] += math.copysign(step,target-offset)
                state['component'].set_world_location(unreal.Vector(base['x'],base['y'],base['z']+state['offset']),False,False)
                if abs(target-state['offset']) < .01:
                    if state.get('audio'):
                        state['audio'].fade_out(.14,0.)
                    state['audio'] = None
                    state['in_motion'] = False
        except Exception as error:
            unreal.log_error('LiveLayout lift stopped: '+str(error))
            if _callback is not None:
                unreal.unregister_slate_post_tick_callback(_callback)
                _callback = None

    _callback = unreal.register_slate_post_tick_callback(tick)
    return len(states)
