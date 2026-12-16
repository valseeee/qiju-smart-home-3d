"""Application facade for the HTTP layer."""
import time
import uuid
import threading
from .assistant import Assistant
from .backup import Backup, ID_PATTERN, LIMITS, validate_dock
from .cleaning import Cleaning
from .route import contains, fingerprint
from .control import Control, Problem, number, text
from .rules import plan_environment, plan_scene, UnrecognizedInstruction
from . import local_language
from .openings import attach
from .storage import read_config

def uid():
    return uuid.uuid4().hex

ENV = {'season':'summer','indoor':28.8,'outdoor':33,'humidity':67,'lux':95,
       'occupied':True,'automatic':False,'luxThreshold':150,'humidityThreshold':65}

class Home:
    def __init__(self,store,blank=False):
        self.store=store
        self.types={t['id']:t for t in read_config('types')}
        self.finishes={f['id']:f for f in read_config('finishes')}
        self.control=Control(store,self.types)
        self.lock=threading.RLock()
        self.scene_events={}
        with store.transaction(write=True) as db:
            if not store.get(db,'setting','env'):
                now=time.time()
                store.put(db,'setting',{'id':'env',**ENV,'updatedAt':now,'decisions':[]})
                seed=read_config('demo')
                if not blank:
                    for room in seed['rooms']:
                        store.put(db,'room',room)
                    for wall in seed['walls']:
                        store.put(db,'wall',wall)
                    for values in seed['items']:
                        item=self.build_item(db,values,ident=values['id'])
                        item['state'].update(values['state'])
                        store.put(db,'item',item)
                        if item['state']:
                            store.add_log(db,item)
                for scene in read_config('scenes'):
                    store.put(db,'setting',{'id':'scene:'+scene['id'],'scene':scene})
            for run in store.all(db,'scene_run'):
                if run['status']=='running':
                    for index,step in enumerate(run['steps']):
                        if step['status']=='pending':
                            existing=store.get(db,'command',run['id']+'-'+str(index))
                            if existing:
                                step.update(status=existing['status'],message=existing['message'])
                            else:
                                step.update(status='interrupted',message='服务重启，尚未执行。')
                    run.update(status='interrupted',endedAt=time.time())
                    store.put(db,'scene_run',run)

        self.cleaning=Cleaning(self)
        self.assistant=Assistant(self)
        self.backup=Backup(self)

    def snapshot(self):
        s=self.store
        with s.transaction() as db:
            return dict(rooms=s.all(db,'room'),walls=s.all(db,'wall'),items=s.all(db,'item'),
                        types=list(self.types.values()),finishes=list(self.finishes.values()),env=s.get(db,'setting','env'),
                        scenes=[r['scene'] for r in s.all(db,'setting') if r['id'].startswith('scene:')],
                        runs=s.recent(db,'scene_run',8),commands=s.recent(db,'command',30),
                        cleaning=self.cleaning.public(db),preferences=self.assistant.profile(db),
                        backupStatus=self.backup.status(db))

    def build_item(self,db,payload,previous=None,ident=None,rooms=None,walls=None,peers=None,reconcile_room=False):
        previous=previous or {}
        values={**previous,**payload}
        type_id=text(values.get('typeId'),'家具类型')
        room_id=text(values.get('roomId'),'房间编号')
        room=rooms.get(room_id) if rooms is not None else self.store.get(db,'room',room_id)
        if type_id not in self.types or not room:
            raise Problem('请选择已存在的类型与房间。')
        if previous and previous['typeId']!=type_id:
            raise Problem('已布放物品的类型固定，可创建新物品。')
        connection=values.get('connection','online')
        if connection not in ('online','offline','timeout'):
            raise Problem('请选择有效的模拟设备连接状态。')
        item={'id':previous.get('id') or ident or uid(),'name':text(values.get('name'),'名称'),
              'typeId':type_id,'roomId':room_id,'x':number(values.get('x'),0,12,'横坐标'),
              'y':number(values.get('y'),0,8,'纵坐标'),
              'rotation':number(values.get('rotation',0),0,360,'旋转角度')%360,
              'connection':connection,'state':{c['key']:c['initial'] for c in self.types[type_id]['capabilities']},
              'updatedAt':time.time(),'holdUntil':0}
        if previous:
            item.update(state=previous['state'],updatedAt=previous['updatedAt'],holdUntil=previous['holdUntil'])
            if 'lastManualAt' in previous:
                item['lastManualAt']=previous['lastManualAt']
            if 'dock' in previous and (item['x'],item['y'])==(previous['x'],previous['y']):
                item['dock']=previous['dock']
        template=self.types[type_id]
        shelf_level=values.get('shelfLevel')
        if shelf_level is not None:
            levels=max(len(t['model'].get('shelfHeights',[])) for t in self.types.values())
            if template['model'].get('layer')!='surface' or type(shelf_level) is not int or not 1<=shelf_level<=levels:
                raise Problem('请选择有效的书架层板。')
            item['shelfLevel']=shelf_level
        if template['model'].get('mount') or template['model'].get('wallMounted'):
            candidates=self.store.all(db,'wall') if walls is None else walls
            neighbors=self.store.all(db,'item') if peers is None else peers
            preferred=payload.get('wallId') or (previous.get('wallId') if 'x' not in payload and 'y' not in payload else None)
            side=payload.get('wallSide')
            if side is None and 'x' not in payload and 'y' not in payload:
                side=previous.get('wallSide')
            item=attach(item,template,candidates,neighbors,self.types,preferred,side,room)
        if not contains(room,(item['x'],item['y'])):
            # Existing households may contain an old assignment. Metadata-only edits keep it intact.
            if previous and all(item[k]==previous[k] for k in ('x','y','roomId')):
                return item
            matches=[r for r in rooms.values() if contains(r,(item['x'],item['y']))] if reconcile_room else []
            if len(matches)!=1:
                raise Problem(f'「{item["name"]}」的中心坐标不在「{room["name"]}」内，请调整坐标或所属房间。')
            item['roomId']=matches[0]['id']
        return item

    def save_item(self,payload,ident=None):
        s=self.store
        with s.transaction(write=True) as db:
            previous=s.get(db,'item',ident) if ident else None
            if ident and not previous:
                raise Problem('物品已不存在。',404)
            item=self.build_item(db,payload,previous)
            if previous and self.types[item['typeId']].get('mobile'):
                moved=(item['x'],item['y'],item['rotation'],item['roomId'])!=(
                    previous['x'],previous['y'],previous['rotation'],previous['roomId'])
                if moved and self.cleaning.is_reserved(db,ident):
                    raise Problem('请结束清扫任务后再移动机器人。',409)
                task=self.cleaning.current(db)
                if task and task['robotId']==ident and (item['x'],item['y'])!=(previous['x'],previous['y']):
                    s.remove(db,'cleaning','current')
            s.put(db,'item',item)
            if not previous and item['state']:
                s.add_log(db,item)
            return item

    def import_items(self,payload):
        rows=payload.get('items')
        if not isinstance(rows,list) or len(rows)>LIMITS['items'] or not all(isinstance(r,dict) for r in rows):
            raise Problem(f'导入文件须包含物品数组，最多 {LIMITS["items"]} 件。')
        s=self.store
        with s.transaction(write=True) as db:
            existing={i['id']:i for i in s.all(db,'item')}
            rooms={r['id']:r for r in s.all(db,'room')}
            peers=list(existing.values())
            walls=s.all(db,'wall')
            validated=[]
            seen=set()
            skipped=0
            for index,row in enumerate(rows,1):
                try:
                    ident=row.get('id')
                    if 'id' in row:
                        if not isinstance(ident,str) or not ID_PATTERN.fullmatch(ident) or ident in seen:
                            raise Problem('物品编号无效或在文件中重复。')
                        seen.add(ident)
                        if ident in existing:
                            if row.get('typeId')!=existing[ident]['typeId']:
                                raise Problem('此编号已属于另一种物品。')
                            skipped+=1
                            continue
                    item=self.build_item(db,row,ident=ident,rooms=rooms,walls=walls,peers=peers)
                    state=row.get('state',{})
                    if not isinstance(state,dict):
                        raise Problem('状态须为对象。')
                    for key,value in state.items():
                        self.control.validate(item['typeId'],key,value,write=False)
                    item['state'].update(state)
                    if 'dock' in row:
                        item['dock']=validate_dock(row['dock'],self.types[item['typeId']])
                    validated.append(item)
                    peers.append(item)
                except Problem as exc:
                    raise Problem(f'第 {index} 条记录：{exc}') from exc
            for item in validated:
                s.put(db,'item',item)
                if item['state']:
                    s.add_log(db,item)
        return {'count':len(validated),'skipped':skipped}

    def build_room(self,p,ident=None):
        x,y=number(p.get('x'),0,12,'房间横坐标'),number(p.get('y'),0,8,'房间纵坐标')
        width=number(p.get('width'),.5,12,'房间宽度')
        depth=number(p.get('depth'),.5,8,'房间深度')
        if x+width>12+1e-9 or y+depth>8+1e-9:
            raise Problem('房间超出图纸边界，请调整起点或尺寸。')
        room={'id':ident or uid(),'name':text(p.get('name'),'房间名称'),'x':x,'y':y,'width':width,
              'depth':depth,'color':'#e3eee6'}
        finish=p.get('floorFinish')
        if finish not in (None,''):
            if not isinstance(finish,str) or finish not in self.finishes:
                raise Problem('请选择模型库中的地面材质。')
            room['floorFinish']=finish
        return room

    def room(self,p,ident=None):
        s=self.store
        with s.transaction(write=True) as db:
            previous=s.get(db,'room',ident) if ident else None
            if ident and not previous:
                raise Problem('所选房间已不存在。',404)
            room=self.build_room({**(previous or {}),**p},ident)
            if any(r['id']!=ident and r['name']==room['name'] for r in s.all(db,'room')):
                raise Problem('已有同名房间。')
            if previous:
                room['color']=previous['color']
                bounds=('x','y','width','depth')
                changed=any(room[k]!=previous[k] for k in bounds)
                if changed and any(i['roomId']==ident and not contains(room,(i['x'],i['y'])) for i in s.all(db,'item')):
                    raise Problem('新边界外仍有属于该房间的物品，请先移动物品。',409)
                if room['name']!=previous['name']:
                    for entry in s.all(db,'setting'):
                        if not entry['id'].startswith('scene:'):
                            continue
                        steps=[step for step in entry['scene']['steps'] if step['room']==previous['name']]
                        if steps:
                            for step in steps:
                                step['room']=room['name']
                            s.put(db,'setting',entry)
            s.put(db,'room',room)
        return room

    def build_wall(self,p,ident=None):
        wall={'id':ident or uid(),**{key:number(p.get(key),0,12 if key.startswith('x') else 8,key)
                            for key in ('x1','y1','x2','y2')}}
        if (wall['x1'],wall['y1'])==(wall['x2'],wall['y2']):
            raise Problem('请选择两个不同的墙体端点。')
        return wall

    def wall(self,p,ident=None):
        with self.store.transaction(write=True) as db:
            prior=self.store.get(db,'wall',ident) if ident else None
            if ident and not prior:
                raise Problem('墙段已不存在。',404)
            wall=self.build_wall({**(prior or {}),**p},ident)
            if prior:
                items=self.store.all(db,'item')
                rooms=self.store.all(db,'room')
                adjusted=[]
                for child in (row for row in items if row.get('wallId')==ident):
                    t=child['wallT']
                    updated={**child,'x':wall['x1']+t*(wall['x2']-wall['x1']),'y':wall['y1']+t*(wall['y2']-wall['y1'])}
                    updated=attach(updated,self.types[child['typeId']],[wall],adjusted,self.types,ident,child.get('wallSide'))
                    allowed=[r for r in rooms if contains(r,(updated['x'],updated['y']))]
                    if not allowed:
                        raise Problem('移墙后有附着物位于房间之外，请调整墙端点。')
                    if child['roomId'] not in (r['id'] for r in allowed):
                        updated['roomId']=allowed[0]['id']
                    self.store.put(db,'item',updated)
                    adjusted.append(updated)
            self.store.put(db,'wall',wall)
        return wall

    def remove(self,table,ident):
        with self.store.transaction(write=True) as db:
            if not self.store.get(db,table,ident):
                raise Problem('所选对象已不存在。',404)
            if table=='item' and self.cleaning.is_reserved(db,ident):
                raise Problem('请结束清扫任务后再移除机器人。',409)
            if table=='wall' and any(i.get('wallId')==ident for i in self.store.all(db,'item')):
                raise Problem('请先移动或移除墙上的门窗和壁挂物。',409)
            if table=='room':
                if any(item['roomId']==ident for item in self.store.all(db,'item')):
                    raise Problem('请先移动或移除房间内的物品，再移除此房间。',409)
                profile=self.assistant.profile(db)
                if profile['roomId']==ident:
                    self.store.put(db,'setting',{**profile,'roomId':None})
            self.store.remove(db,table,ident)
        return {'ok':True}

    def history(self,ident):
        with self.store.transaction() as db:
            if not self.store.get(db,'item',ident):
                raise Problem('设备已不存在。',404)
            return self.store.history(db,ident)

    def command(self,ident,p,source='manual'):
        with self.lock:
            return self.control.command(ident,p.get('key'),p.get('value'),p.get('requestId'),source)

    def build_scene(self,ident,p,icon):
        steps=p.get('steps')
        condition=p.get('condition')
        if condition not in ('any','occupied','empty') or not isinstance(steps,list) or not 1<=len(steps)<=15:
            raise Problem('请选择条件并填写 1–15 个场景步骤。')
        validated=[]
        for st in steps:
            if not isinstance(st,dict) or not isinstance(st.get('type'),str) or st['type'] not in self.types:
                raise Problem('请选择有效的设备类型。')
            key=text(st.get('key'),'能力名')
            room=st.get('room','')
            if not isinstance(room,str) or len(room)>48:
                raise Problem('房间筛选无效。')
            value=st.get('value')
            if (st['type'],key)!=('ac','comfort'):
                self.control.validate(st['type'],key,value)
            validated.append({'type':st['type'],'room':room.strip(),'key':key,'value':value,
                              'delay':number(st.get('delay',0),0,10,'延时')})
        return {'id':ident,'name':text(p.get('name'),'场景名称'),'icon':icon,
                'description':text(p.get('description'),'场景说明',120),'condition':condition,'steps':validated}

    def scene_config(self,ident,p):
        s=self.store
        with s.transaction(write=True) as db:
            saved=s.get(db,'setting','scene:'+ident)
            scene=self.build_scene(ident,p,saved['scene']['icon'] if saved else '◈')
            s.put(db,'setting',{'id':'scene:'+ident,'scene':scene})
        return scene

    def _scene_preview(self,db,ident):
        s=self.store
        entry=s.get(db,'setting','scene:'+ident)
        if not entry:
            raise Problem('场景已不存在。',404)
        scene=entry['scene']
        steps=plan_scene(scene,s.all(db,'item'),s.all(db,'room'),s.get(db,'setting','env'))
        return {'scene':scene,'steps':steps,'previewToken':fingerprint([scene,steps])}

    def scene_preview(self,ident):
        with self.store.transaction() as db:
            return self._scene_preview(db,ident)

    def start_scene(self,ident,preview_token=None):
        s=self.store
        with self.lock:
            with s.transaction(write=True) as db:
                preview=self._scene_preview(db,ident)
                if preview_token is not None and preview_token!=preview['previewToken']:
                    raise Problem('设备状态或场景配置已变化，请刷新预演再启动。',409)
                scene,steps=preview['scene'],preview['steps']
                if any(r['status']=='running' for r in s.all(db,'scene_run')):
                    raise Problem('已有场景运行中，请等待当前场景结束。',409)
                run={'id':uid(),'sceneId':ident,'name':scene['name'],'status':'running',
                     'startedAt':time.time(),'steps':steps}
                s.put(db,'scene_run',run)
            stop=threading.Event()
            self.scene_events[run['id']]=stop
            threading.Thread(target=self._run_scene,args=(run,stop),daemon=True).start()
            return run

    def cancel_scene(self,ident):
        s=self.store
        with self.lock:
            with s.transaction(write=True) as db:
                run=s.get(db,'scene_run',ident)
                if not run:
                    raise Problem('场景运行记录不存在。',404)
                if run['status']=='cancelled':
                    return run
                if run['status']!='running' or not any(step['status']=='pending' for step in run['steps']):
                    raise Problem('场景已执行结束。',409)
                for step in run['steps']:
                    if step['status']=='pending':
                        step.update(status='cancelled',message='用户终止，动作未下发。')
                run.update(status='cancelled',endedAt=time.time())
                s.put(db,'scene_run',run)
            if ident in self.scene_events:
                self.scene_events[ident].set()
        return run

    def _run_scene(self,run,stop):
        s=self.store
        try:
            for idx,step in enumerate(run['steps']):
                if step['status']!='pending':
                    continue
                if stop.wait(step['delay']):
                    return
                with self.lock:
                    if stop.is_set():
                        return
                    self._execute(step,run['id']+'-'+str(idx),'scene',run['startedAt'])
                    with s.transaction(write=True) as db:
                        s.put(db,'scene_run',run)
            steps=run['steps']
            if all(step.get('blockedBy') for step in steps):
                run['status']='skipped'
            elif all(step['status'] in {'failed','timeout'} for step in steps):
                run['status']='failed'
            elif any(step.get('blockedBy') or step.get('protected') or step['status'] in {'failed','timeout'} for step in steps):
                run['status']='partial'
            else:
                run['status']='success'
        finally:
            with self.lock:
                self.scene_events.pop(run['id'],None)
                if not stop.is_set():
                    if run['status']=='running':
                        run['status']='interrupted'
                        for step in run['steps']:
                            if step['status']=='pending':
                                step.update(status='interrupted',message='执行中断。')
                    run['endedAt']=time.time()
                    with s.transaction(write=True) as db:
                        s.put(db,'scene_run',run)

    def _execute(self,step,request_id,source,protect_after=None):
        try:
            if source=='scene':
                # 记录执行瞬间的旧值：预演时的 before 是计划值，执行前的实际状态可能已变。
                with self.store.transaction() as db:
                    current=self.store.get(db,'item',step['itemId'])
                if current:
                    step['connection']=current['connection']
                    if step.get('key') in current.get('state',{}):
                        step['before']=current['state'][step['key']]
                    else:
                        step.pop('before',None)
            result=self.control.command(step['itemId'],step['key'],step['value'],request_id,source,protect_after)
            step.update(status=result['status'],message=result['message'])
            if result['status']=='skipped':
                step['protected']=True
        except Problem as exc:
            step.update(status='failed',message=str(exc))

    def revert_scene_run(self,ident):
        """把一次已结束的场景运行中成功下发的动作改回执行前的值。

        只撤销：状态仍等于场景写入值的步骤；被后续手动/自动操作改过的设备保持现状并记为跳过。
        同一运行记录只能撤销一次，重复调用返回原记录。
        """
        s=self.store
        with self.lock:
            with s.transaction() as db:
                run=s.get(db,'scene_run',ident)
                if not run:
                    raise Problem('场景运行记录不存在。',404)
                if run.get('revertedAt'):
                    return run
                if run['status']=='running' or any(r['status']=='running' for r in s.all(db,'scene_run')):
                    raise Problem('有场景仍在执行，请等它结束或终止后再撤销。',409)
                undoable=[(i,step) for i,step in enumerate(run['steps'])
                          if step.get('status')=='success' and step.get('before') is not None]
                if not undoable:
                    raise Problem('这次场景没有可撤销的动作。',409)
            results=[]
            for i,step in undoable:
                with s.transaction() as db:
                    current=s.get(db,'item',step['itemId'])
                name=step.get('name') or step['itemId']
                row={'itemId':step['itemId'],'name':name,'key':step['key'],'value':step['before']}
                if not current:
                    results.append({**row,'status':'skipped','message':'设备已不存在，未撤销。'})
                    continue
                if current['state'].get(step['key'])!=step['value']:
                    results.append({**row,'status':'skipped','message':'场景之后设备状态已变化，未覆盖新值。'})
                    continue
                try:
                    result=self.control.command(step['itemId'],step['key'],step['before'],ident+'-undo-'+str(i),'undo')
                    results.append({**row,'status':result['status'],'message':result['message']})
                except Problem as exc:
                    results.append({**row,'status':'failed','message':str(exc)})
            run['revertedAt']=time.time()
            run['revert']=results
            with s.transaction(write=True) as db:
                s.put(db,'scene_run',run)
            return run

    @staticmethod
    def readings(p):
        return {k:number(p.get(k),lo,hi,label) for k,lo,hi,label in (
            ('indoor',-20,55,'室温'),('outdoor',-45,60,'室外温度'),
            ('humidity',0,100,'湿度'),('lux',0,100000,'光照'))}

    def build_environment(self,p):
        env={'id':'env','season':p.get('season'),'updatedAt':time.time(),'decisions':[],**self.readings(p)}
        if env['season'] not in ('summer','winter','spring','autumn'):
            raise Problem('请选择季节。')
        for key,lo,hi,label in [('luxThreshold',0,100000,'光照阈值'),('humidityThreshold',0,100,'湿度阈值')]:
            env[key]=number(p.get(key),lo,hi,label)
        for key in ('occupied','automatic'):
            if type(p.get(key)) is not bool:
                raise Problem('环境开关无效。')
            env[key]=p[key]
        return env

    def environment(self,p):
        s=self.store
        env=self.build_environment(p)
        with self.lock:
            with s.transaction(write=True) as db:
                previous=s.get(db,'setting','env')
                env['updatedAt']=time.time()
                history=[*previous.get('samples',[]),{'time':previous['updatedAt'],**self.readings(previous)}]
                env['samples']=[row for row in history if row['time']<=env['updatedAt']][-23:]
                s.put(db,'setting',env)
                items=s.all(db,'item')
                busy=any(r['status']=='running' for r in s.all(db,'scene_run'))
            if env['automatic']:
                if busy:
                    env['decisions']=[{'name':'环境自适应','status':'skipped','reason':'场景运行优先，当前环境样本已保存。'}]
                else:
                    env['decisions']=plan_environment(items,env)
                    for step in env['decisions']:
                        if step['status']=='pending':
                            self._execute(step,uid(),'automatic')
                with s.transaction(write=True) as db:
                    s.put(db,'setting',env)
        return env

    def language(self,p,execute=False):
        try:
            return self._language(p,execute)
        except UnrecognizedInstruction as error:
            if execute:
                raise
            # The model only proposes a preview. Network inference runs outside the household lock.
            original=p['query'].strip()
            canonical=local_language.normalize(original)
            if not canonical:
                raise
            try:
                step=self._language({**p,'query':canonical},False)
            except Problem:
                raise error from None
            if not local_language.matches_request(original,canonical,step,self.types[step['typeId']]):
                raise error
            step['reason']=f'本地模型将原话理解为「{canonical}」。{step["reason"]}'
            return step

    def _language(self,p,execute):
        query=text(p.get('query'),'中文指令',80)
        with self.lock:
            s=self.store
            with s.transaction() as db:
                request_id=p.get('requestId')
                prior=s.get(db,'command',request_id) if execute and isinstance(request_id,str) else None
                if prior:
                    if (prior['itemId'],prior['key'],prior['value'],type(prior['value']),prior['source'])!=(
                        p.get('itemId'),p.get('key'),p.get('value'),type(p.get('value')),'language'):
                        raise Problem('此请求编号已用于其他操作。',409)
                    return prior
                step=self.assistant.intent(db,query,p.get('contextId'))
                item=s.get(db,'item',step['itemId'])
                cap=self.control.validate(item['typeId'],step['key'],step['value'])
                room=s.get(db,'room',item['roomId'])
            step.update(query=query,typeId=item['typeId'],label=cap['label'],unit=cap.get('unit',''),room=room['name'],
                        contextId=p.get('contextId') if isinstance(p.get('contextId'),str) else None,
                        before=item['state'].get(step['key']),connection=item['connection'])
            if execute:
                if (p.get('itemId'),p.get('key'),p.get('value'))!=(step['itemId'],step['key'],step['value']):
                    raise Problem('设备或解析结果已变化，请重新预览。',409)
                return self.command(step['itemId'],{**step,'requestId':p.get('requestId')},'language')
            return step
