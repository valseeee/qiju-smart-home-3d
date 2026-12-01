"""Cleaning task lifecycle and persisted simulation."""
import logging
import threading
import time
from math import dist
from uuid import uuid4

import httpx
from . import device
from .openings import walkable_walls
from .control import Problem, text
from .route import DRAIN, Grid, contains, fingerprint

ACTIVE={'cleaning','returning','paused'}
MOVING={'cleaning','returning'}
MESSAGES={'cleaning':'按规划覆盖目标房间。','returning':'沿安全路线返回充电座。',
          'complete':'已完成可达区域的清扫并返回充电座。','low_battery':'已预留返航电量，可在充满后重新安排清扫。',
          'returned':'已返回充电座。','paused':'已暂停，保留当前轨迹和覆盖进度。',
          'blocked':'路线或设备状态已变化，机器人安全停留在当前位置。',
          'interrupted':'服务重启，机器人停留在最后保存的位置。'}

class Cleaning:
    def __init__(self, home):
        self.home=home
        self.store=home.store
        with self.store.transaction(write=True) as db:
            task=self.current(db)
            if task and task['phase'] in ACTIVE:
                self.stop(db,task,'interrupted')

    def current(self, db):
        return self.store.get(db,'cleaning','current')

    def is_reserved(self, db, ident):
        task=self.current(db)
        return task and task['robotId']==ident and task['phase'] in ACTIVE

    def public(self,db):
        task=self.current(db)
        if not task or not self.store.get(db,'item',task['robotId']):
            return None
        return {k:v for k,v in task.items() if k not in {'goals','layout','previousPhase','coveredCells','previewToken'}}

    def robot(self,db,ident):
        item=self.store.get(db,'item',text(ident,'机器人编号'))
        if not item or not self.home.types[item['typeId']].get('mobile'):
            raise Problem('请选择已布放的扫地机器人。',404)
        return item

    def geometry(self,db,ident):
        s=self.store
        rooms=[{k:r[k] for k in ('id','name','x','y','width','depth')} for r in s.all(db,'room')]
        walls=s.all(db,'wall')
        obstacles=[]
        items=s.all(db,'item')
        for item in items:
            type_=self.home.types[item['typeId']]
            if item['id']!=ident and type_.get('model',{}).get('layer') not in ('floor','surface','wall','ceiling'):
                obstacles.append([item['x'],item['y'],item['rotation'],type_['width'],type_['depth']])
        return rooms,walkable_walls(walls,items,self.home.types),obstacles

    def plan(self,db,payload):
        item=self.robot(db,payload.get('robotId'))
        if item['connection']!='online':
            raise Problem('机器人当前无法响应，请先恢复在线。',409)
        geom=self.geometry(db,item['id'])
        room=next((r for r in geom[0] if r['id']==payload.get('roomId')),None)
        if not room:
            raise Problem('请选择要清扫的房间。')
        current=(item['x'],item['y'])
        dock=tuple(item.get('dock',current))
        charge=item['state']['battery']
        layout=fingerprint(geom)
        task=Grid(geom).coverage(room,current,dock,charge)
        task.update(robotId=item['id'],roomId=room['id'],room=room['name'],dock=dock,layout=layout,
                    battery=charge,previewToken=fingerprint([layout,item['id'],current,dock,charge,room['id']]))
        return task

    def preview(self,payload):
        with self.store.transaction() as db:
            task=self.plan(db,payload)
        return {**{k:v for k,v in task.items() if k not in {'goals','layout'}},'total':len(task['goals'])}

    def start(self,payload):
        s=self.store
        with self.home.lock,s.transaction(write=True) as db:
            current=self.current(db)
            if current and current['phase'] in ACTIVE:
                raise Problem('清扫任务正在进行，请先结束当前任务。',409)
            task=self.plan(db,payload)
            if task['previewToken']!=payload.get('previewToken'):
                raise Problem('布局、位置或电量已变化，请重新预演。',409)
            task.update(id='current',runId=uuid4().hex,index=0,phase='cleaning',trace=[],
                        coveredCells=[],covered=0,total=len(task['goals']),message=MESSAGES['cleaning'])
            s.put(db,'cleaning',task)
        self.launch(task['runId'])
        return {'ok':True}

    def launch(self,run_id):
        threading.Thread(target=self.work,args=(run_id,),daemon=True).start()

    def stop(self,db,task,phase):
        task.update(phase=phase,message=MESSAGES[phase])
        self.store.put(db,'cleaning',task)
        item=self.store.get(db,'item',task['robotId'])
        if item:
            self.store.add_log(db,item)

    def control(self,action,payload):
        s=self.store
        launch=None
        with self.home.lock,s.transaction(write=True) as db:
            robot=self.robot(db,payload.get('robotId'))
            task=self.current(db)
            if action=='return' and (not task or task['robotId']!=robot['id']):
                if task and task['phase'] in ACTIVE:
                    raise Problem('另一台机器人正在执行任务，请等待它结束。',409)
                if 'dock' not in robot:
                    raise Problem('此机器人尚无离座记录。',409)
                task={'id':'current','robotId':robot['id'],'roomId':robot['roomId'],'dock':robot['dock'],
                      'goals':[],'coveredCells':[],'covered':0,'total':0,'trace':[]}
            if action=='recharge':
                if self.is_reserved(db,robot['id']):
                    raise Problem('结束当前任务后才能充电。',409)
                pose=(robot['x'],robot['y'])
                if dist(pose,robot.get('dock',pose))>.02 or robot['connection']!='online':
                    raise Problem('机器人在充电座且在线时可模拟充满。',409)
                robot['state']['battery']=100
                robot['updatedAt']=time.time()
                s.put(db,'item',robot)
                s.add_log(db,robot)
            elif not task or task['robotId']!=robot['id']:
                raise Problem('当前没有此机器人的任务。',409)
            elif action=='pause':
                if task['phase'] not in MOVING:
                    raise Problem('当前任务无法暂停。',409)
                task['previousPhase']=task['phase']
                task.update(phase='paused',message=MESSAGES['paused'])
                s.put(db,'cleaning',task)
            elif action=='resume':
                if task['phase']!='paused':
                    raise Problem('当前任务无法继续。',409)
                phase=task['previousPhase']
                task.update(phase=phase,message=MESSAGES[phase],runId=uuid4().hex)
                s.put(db,'cleaning',task)
                launch=task['runId']
            elif action=='return':
                if robot['connection']!='online':
                    raise Problem('恢复机器人在线后才能返航。',409)
                geom=self.geometry(db,robot['id'])
                path=Grid(geom).returning((robot['x'],robot['y']),tuple(task['dock']),robot['state']['battery'])
                if not path:
                    raise Problem('返航路径不可达或电量不足，请检查布局和设备。',409)
                task.update(route=path,index=0,cleanEnd=0,layout=fingerprint(geom),finish='returned',
                            phase='returning',message=MESSAGES['returning'],runId=uuid4().hex)
                s.put(db,'cleaning',task)
                launch=task['runId']
            elif action=='stop':
                if task['phase'] not in ACTIVE:
                    raise Problem('当前任务已停止。',409)
                self.stop(db,task,'interrupted')
                task['message']='用户已结束任务，机器人停留在当前位置。'
                s.put(db,'cleaning',task)
        if launch:
            self.launch(launch)
        return {'ok':True}

    def tick(self,db,task):
        s=self.store
        item=s.get(db,'item',task['robotId'])
        geom=self.geometry(db,task['robotId'])
        if not item or item['connection']!='online' or fingerprint(geom)!=task['layout']:
            self.stop(db,task,'blocked')
            return False
        next_index=min(task['index']+6,len(task['route'])-1)
        start=task['index']
        path=task['route'][start:next_index+1]
        try:
            pose=device.move(item,path,DRAIN)
        except httpx.HTTPError:
            self.stop(db,task,'blocked')
            task['message']='模拟器没有确认移动，保留最后一次确认的位置。'
            s.put(db,'cleaning',task)
            return False
        room=next((r for r in reversed(geom[0]) if contains(r,(pose['x'],pose['y']))),None)
        if room:
            pose['roomId']=room['id']
        pose['updatedAt']=time.time()
        pose['dock']=task['dock']
        s.put(db,'item',pose)
        trace=task['trace']
        trace.extend(path[1:] if trace else path)
        clean_path=task['route'][start:min(next_index,task['cleanEnd'])+1] if task['phase']=='cleaning' else []
        goals={tuple(point) for point in task['goals']}
        covered=set(map(tuple,task['coveredCells']))|goals.intersection(map(tuple,clean_path))
        task.update(index=next_index,coveredCells=sorted(covered),covered=len(covered))
        if next_index==len(task['route'])-1:
            self.stop(db,task,task['finish'])
            return False
        s.add_log(db,pose)
        if next_index>=task['cleanEnd']:
            task.update(phase='returning',message=MESSAGES['returning'])
        s.put(db,'cleaning',task)
        return True

    def work(self,run_id):
        s=self.store
        try:
            while True:
                time.sleep(.28)
                with self.home.lock,s.transaction(write=True) as db:
                    task=self.current(db)
                    if not task or task['runId']!=run_id or task['phase'] not in MOVING:
                        break
                    if not self.tick(db,task):
                        break
        except Exception:
            logging.exception('Cleaning simulation interrupted')
            with self.home.lock,s.transaction(write=True) as db:
                task=self.current(db)
                if task and task['runId']==run_id and task['phase'] in MOVING:
                    self.stop(db,task,'interrupted')
