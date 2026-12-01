"""Device adapter, with no home, user or persistence dependencies."""
from itertools import pairwise
from math import atan2, degrees, dist

def execute(status, state, key, value):
    if status == 'offline':
        return 'failed', '设备离线。恢复连接后可重试。', state
    if status == 'timeout':
        return 'timeout', '设备响应超时。恢复模拟器后可重试。', state
    return 'success', '设备已确认', {**state, key:value}

def move(item,path,drain):
    heading=item['rotation']
    if len(path)>1:
        a,b=path[-2:]
        heading=round(degrees(atan2(b[1]-a[1],b[0]-a[0])))%360
    charge=max(0,item['state']['battery']-drain*sum(dist(a,b) for a,b in pairwise(path)))
    return {**item,'x':path[-1][0],'y':path[-1][1],'rotation':heading,
            'state':{**item['state'],'battery':round(charge,3)}}
