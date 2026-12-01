"""Relationships between metre-based wall segments and attached doors or windows."""
from math import atan2, degrees, hypot

from .control import Problem


def attach(item, template, walls, peers, types, preferred=None):
    half = template['width']/2
    candidates = []
    for wall in walls:
        if preferred and wall['id'] != preferred:
            continue
        dx, dy = wall['x2']-wall['x1'], wall['y2']-wall['y1']
        length = hypot(dx, dy)
        if length < 2*(half+.035):
            continue
        t = ((item['x']-wall['x1'])*dx+(item['y']-wall['y1'])*dy) / length**2
        t = max((half+.035)/length, min(1-(half+.035)/length,t))
        x,y = wall['x1']+dx*t,wall['y1']+dy*t
        distance = hypot(x-item['x'],y-item['y'])
        if distance <= .26:
            candidates.append((distance,wall['id'],t,x,y,dx,dy,length))
    if not candidates:
        raise Problem('请在长度足够的墙段上放置门窗，避开墙体端点。')
    _, wall_id,t,x,y,dx,dy,length = min(candidates)
    for peer in peers:
        if peer['id'] != item['id'] and peer.get('wallId') == wall_id:
            other_half = types[peer['typeId']]['width']/2
            if abs(t-peer['wallT'])*length < half+other_half+.035:
                raise Problem('这段墙面已有门窗，请留出间隔。',409)
    return {**item,'wallId':wall_id,'wallT':t,'x':x,'y':y,'rotation':degrees(atan2(dy,dx))%360}


def walkable_walls(walls, items, types):
    doors = [item for item in items if types[item['typeId']].get('model',{}).get('mount')=='door']
    if not doors:
        return walls
    result = []
    for w in walls:
        openings = sorted((i for i in doors if i.get('wallId')==w['id']),key=lambda i:i['wallT'])
        if not openings:
            result.append(w)
            continue
        dx,dy = w['x2']-w['x1'],w['y2']-w['y1']
        length = hypot(dx,dy)
        ranges = []
        start = 0
        for item in openings:
            radius = (types[item['typeId']]['width']/2-.055)/length
            ranges.append((start,item['wallT']-radius))
            start = item['wallT']+radius
        for index,(a,b) in enumerate([*ranges,(start,1)]):
            if b>a:
                result.append({'id':w['id']+'-'+str(index),'x1':w['x1']+a*dx,'y1':w['y1']+a*dy,
                               'x2':w['x1']+b*dx,'y2':w['y1']+b*dy})
    return result
