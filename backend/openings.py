"""Attachment geometry for structural openings and surface-mounted furnishings."""
from math import atan2, degrees, hypot

from .control import Problem


def attach(item, template, walls, peers, types, preferred=None,side=None,room=None):
    half = template['width']/2
    model=template['model']
    surface=model.get('wallMounted',False)
    if surface and side is not None and (type(side) not in (int,float) or side not in (-1,1)):
        raise Problem('请选择有效的墙面朝向。')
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
        raise Problem('请靠近长度足够的墙面布放，避开墙体端点。')
    _, wall_id,t,x,y,dx,dy,length = min(candidates)
    angle=degrees(atan2(dy,dx))
    if surface:
        nx,ny=-dy/length,dx/length
        if side is None:
            offset=(item['x']-x)*nx+(item['y']-y)*ny
            if abs(offset)<1e-6 and room:
                offset=(room['x']+room['width']/2-x)*nx+(room['y']+room['depth']/2-y)*ny
            side=1 if offset>=0 else -1
        distance=.06+template['depth']/2
        x+=nx*side*distance
        y+=ny*side*distance
        angle+=180 if side==-1 else 0
    for peer in peers:
        if peer['id'] != item['id'] and peer.get('wallId') == wall_id:
            other=types[peer['typeId']]
            neighbor=other['model']
            if surface or neighbor.get('wallMounted'):
                if surface and neighbor.get('wallMounted') and peer.get('wallSide')!=side:
                    continue
                bottom=model.get('sill',model.get('elevation',0))
                other_bottom=neighbor.get('sill',neighbor.get('elevation',0))
                if bottom>=other_bottom+neighbor['height']+.015 or other_bottom>=bottom+model['height']+.015:
                    continue
            other_half = other['width']/2
            if abs(t-peer['wallT'])*length < half+other_half+.035:
                raise Problem('这段墙面已有门窗或壁挂物，请留出间隔。',409)
    result={**item,'wallId':wall_id,'wallT':t,'x':x,'y':y,'rotation':angle%360}
    if surface: result['wallSide']=side
    return result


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
