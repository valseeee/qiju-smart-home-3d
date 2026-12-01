"""Occupancy grid and coverage planning for the simulated cleaning robot."""
from collections import deque
from hashlib import sha256
from heapq import heappop, heappush
from itertools import pairwise
import json
from math import cos, dist, radians, sin
from .control import Problem

CELL = .25
BODY_RADIUS = .18
# With endpoints and midpoint checked, every edge point lies within CELL/4 of a check.
CLEARANCE = BODY_RADIUS + CELL/4
DRAIN = 1.15
RESERVE = 10

def fingerprint(geometry):
    return sha256(json.dumps(geometry,sort_keys=True,separators=(',',':')).encode()).hexdigest()

def contains(room, p):
    return room['x']<=p[0]<=room['x']+room['width'] and room['y']<=p[1]<=room['y']+room['depth']

def segment_distance(p, a, b):
    dx,dy=b[0]-a[0],b[1]-a[1]
    fraction=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)
    f=max(0,min(1,fraction))
    return dist(p,(a[0]+dx*f,a[1]+dy*f))

def metres(path):
    return sum(dist(a,b) for a,b in pairwise(path))

class Grid:
    def __init__(self, geometry):
        self.rooms,self.walls,furniture=geometry
        self.obstacles=[]
        for x,y,rotation,width,depth in furniture:
            angle=radians(rotation)
            self.obstacles.append((x,y,cos(angle),sin(angle),width/2,depth/2))
        self.points={(i,j):((i+.5)*CELL,(j+.5)*CELL) for j in range(32) for i in range(48)}
        self.points={node:p for node,p in self.points.items() if self.free(p)}
        self.links={}
        for node,p in self.points.items():
            i,j=node
            adjacent=((i+1,j),(i-1,j),(i,j+1),(i,j-1))
            self.links[node]=[other for other in adjacent
                              if other in self.points and self.edge(p,self.points[other])]

    def free(self, p):
        x,y=p
        if not (CLEARANCE<x<12-CLEARANCE and CLEARANCE<y<8-CLEARANCE):
            return False
        if not any(contains(room,p) for room in self.rooms):
            return False
        if any(segment_distance(p,(w['x1'],w['y1']),(w['x2'],w['y2']))<=CLEARANCE+.06
               for w in self.walls):
            return False
        for cx,cy,c,s,half_w,half_h in self.obstacles:
            dx,dy=x-cx,y-cy
            if abs(dx*c+dy*s)<=half_w+CLEARANCE and abs(-dx*s+dy*c)<=half_h+CLEARANCE:
                return False
        return True

    def edge(self,a,b):
        return self.free(((a[0]+b[0])/2,(a[1]+b[1])/2))

    def anchor(self, point):
        if not self.free(point):
            return None
        choices=[n for n,p in self.points.items() if dist(p,point)<=CELL and self.edge(p,point)]
        return min(choices,key=lambda n:dist(self.points[n],point),default=None)

    def distances(self, origin):
        distances={origin:0}
        queue=deque([origin])
        while queue:
            node=queue.popleft()
            for other in self.links[node]:
                if other not in distances:
                    distances[other]=distances[node]+1
                    queue.append(other)
        return distances

    def astar(self, start, goal):
        queue=[(0,0,start)]
        distance={start:0}
        previous={}
        while queue:
            _,cost,node=heappop(queue)
            if cost!=distance[node]:
                continue
            if node==goal:
                path=[node]
                while node!=start:
                    node=previous[node]
                    path.append(node)
                return path[::-1]
            for other in self.links[node]:
                if cost+1<distance.get(other,float('inf')):
                    distance[other]=cost+1
                    previous[other]=node
                    h=abs(other[0]-goal[0])+abs(other[1]-goal[1])
                    heappush(queue,(cost+1+h,cost+1,other))
        return []

    def returning(self, current, dock, charge):
        start,end=self.anchor(current),self.anchor(dock)
        if start is None or end is None:
            return []
        corridor=self.astar(start,end)
        if not corridor:
            return []
        path=compact([current,*[self.points[n] for n in corridor],dock])
        return path if metres(path)*DRAIN<=charge else []

    def sweep_segments(self, goals):
        segments=[]
        for node in sorted(goals,key=lambda n:(n[1],n[0])):
            if not segments or node[1]!=segments[-1][-1][1] or node not in self.links[segments[-1][-1]]:
                segments.append([])
            segments[-1].append(node)
        return segments

    def coverage(self, room, current, dock, charge):
        start,end=self.anchor(current),self.anchor(dock)
        if start is None or end is None:
            raise Problem('机器人或充电座周围空间不足，请布放在开阔地面。')
        home=self.distances(end)
        if start not in home:
            raise Problem('当前位置到充电座不连通，请检查墙段和门口。')
        goals={node for node,p in self.points.items() if contains(room,p)}
        reachable=goals.intersection(home)
        if not reachable:
            raise Problem('该房间没有可达的清扫区，请检查墙段、门口和家具。')
        segments=self.sweep_segments(reachable)
        max_metres=(charge-RESERVE)/DRAIN
        start_distance=dist(current,self.points[start])
        dock_distance=dist(dock,self.points[end])
        if start_distance+home[start]*CELL+dock_distance>max_metres:
            raise Problem('电量不足以预留返航电量，请先回座充电。')
        cleaned={start} & goals
        corridor=[start]
        while segments:
            segments=[[node for node in row if node not in cleaned] for row in segments]
            segments=[row for row in segments if row]
            if not segments:
                break
            distance=self.distances(corridor[-1])
            nearest=min(range(len(segments)),key=lambda i:min(distance[segments[i][0]],distance[segments[i][-1]]))
            row=segments.pop(nearest)
            if distance[row[-1]]<distance[row[0]]:
                row.reverse()
            # Follow one connected row segment before choosing the next. This avoids
            # repeated crossings between opposite sides of the same obstacle.
            approach=self.astar(corridor[-1],row[0])
            sweep=self.astar(row[0],row[-1])
            for node in approach[1:]+sweep[1:]:
                if start_distance+(len(corridor)+home[node])*CELL+dock_distance>max_metres:
                    break
                corridor.append(node)
                if node in goals:
                    cleaned.add(node)
            else:
                continue
            break
        if not cleaned:
            raise Problem('剩余电量只够返航，请先充电，或选择较近房间。')
        clean_path=compact([current,*[self.points[n] for n in corridor]])
        return_path=self.astar(corridor[-1],end)[1:]
        route=compact([*clean_path,*[self.points[n] for n in return_path],dock])
        return {'route':route,'cleanEnd':len(clean_path)-1,'goals':[self.points[n] for n in sorted(goals)],
                'reachable':len(reachable),'planned':len(cleaned),'length':round(metres(route),1),
                'finish':'complete' if len(cleaned)==len(reachable) else 'low_battery'}

def compact(path):
    return [p for i,p in enumerate(path) if not i or p!=path[i-1]]
