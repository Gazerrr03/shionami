"""Resolve stair connection points in Unreal coordinates and generate a tangent landing."""
import math


def resolve_socket(component, socket):
    """Convert an asset-local connection to a world position, tangent and clear width."""
    scale = [size / native for size, native in zip(component['sizeCm'], component['sourceSizeCm'])]
    sx, sy, sz = scale
    cx, cy, cz = component['sourceOriginCm']
    x, y, z = socket['positionCm']
    tx, ty = socket['tangentXY']
    yaw = math.radians(component.get('yawDegrees', 0))
    cosine, sine = math.cos(yaw), math.sin(yaw)

    def rotate(dx, dy):
        return (dx * cosine - dy * sine, dx * sine + dy * cosine)

    dx, dy = rotate((x - cx) * sx, (y - cy) * sy)
    px, py, pz = component['positionCm']
    direction = rotate(tx * sx, ty * sy)
    length = math.hypot(*direction)
    tangent = tuple(value / length for value in direction)
    # Width is measured perpendicular to the transformed tangent.
    width_scale = sx * sy / length
    return {'positionCm': (px + dx, py + dy, pz + (z - cz) * sz + component['sizeCm'][2] / 2),
            'tangentXY': tangent, 'clearWidthCm': socket['clearWidthCm'] * width_scale,
            'deckWidthCm': socket['deckWidthCm'] * width_scale}


def tangent_landing(identity, socket, start_cm, end_cm, thickness_cm, material):
    """Place the landing from signed stations measured along the ascending path."""
    if end_cm <= start_cm or thickness_cm <= 0:
        raise ValueError('Landing end must follow its start, with positive thickness')
    x, y, top = socket['positionCm']
    tx, ty = socket['tangentXY']
    middle = (start_cm + end_cm) / 2
    return {'id': identity, 'kind': 'floor', 'positionCm': [x + tx * middle, y + ty * middle, top-thickness_cm],
            'yawDegrees': math.degrees(math.atan2(ty, tx)), 'collision': True,
            'sizeCm': [end_cm-start_cm, socket['deckWidthCm'], thickness_cm], 'materialPath': material}


def fit_arc_landings(component, template, prefix, material, rail_material):
    sockets = {name:resolve_socket(component,port) for name,port in template['sockets'].items()}
    landings = [tangent_landing(prefix+'stair-low-tangent',sockets['lower'],-545,12,125,material),
                tangent_landing(prefix+'stair-high-tangent',sockets['upper'],-12,590,145,material)]
    for name,start,end in (('lower',-150,0),('upper',0,155)):
        socket = sockets[name]
        tx,ty = socket['tangentXY']
        x,y,top = socket['positionCm']
        middle = (start+end)/2
        for side in (-1,1):
            offset = side*(socket['clearWidthCm']/2+16.5)
            landings.append({'id':f'{prefix}stair-{name}-rail-{side}','kind':'low_wall',
                             'positionCm':[x+tx*middle-ty*offset,y+ty*middle+tx*offset,top],
                             'yawDegrees':math.degrees(math.atan2(ty,tx)),
                             'sizeCm':[end-start,36,108],'materialPath':rail_material,'collision':True})
    return sockets,landings
