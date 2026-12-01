"""Versioned household configuration snapshots and atomic replacement."""
import json
import re
import time

from .control import Problem, number, text
from .route import fingerprint
from .storage import read_config

FORMAT='qiju-home-v1'
LIMIT=1024*1024
LIMITS={'rooms':100,'walls':1800,'items':2000,'scenes':100}
ID_PATTERN=re.compile(r'[A-Za-z0-9_-]{1,56}')
COLOR_PATTERN=re.compile(r'#[A-Fa-f0-9]{6}')
ITEM_FIELDS=('id','typeId','roomId','name','x','y','rotation','connection','state','updatedAt','dock','wallId','wallT','wallSide','shelfLevel')

def validate_dock(dock,template):
    if not template.get('mobile') or not isinstance(dock,list) or len(dock)!=2:
        raise Problem('充电座坐标无效。')
    return [number(dock[0],0,12,'充电座横坐标'),number(dock[1],0,8,'充电座纵坐标')]

class Backup:
    def __init__(self, home):
        self.home=home
        self.store=home.store

    def status(self,db):
        return self.store.get(db,'backup','meta')

    def model(self,db):
        s=self.store
        env=s.get(db,'setting','env')
        return {'format':FORMAT,'rooms':s.all(db,'room'),'walls':s.all(db,'wall'),
                'items':[{key:item[key] for key in ITEM_FIELDS if key in item} for item in s.all(db,'item')],
                'scenes':[r['scene'] for r in s.all(db,'setting') if r['id'].startswith('scene:')],
                'env':{k:v for k,v in env.items() if k not in ('decisions','id')},
                'preferences':self.home.assistant.profile(db)}

    def export(self):
        with self.store.transaction() as db:
            result={**self.model(db),'exportedAt':time.time()}
        if len(json.dumps(result,ensure_ascii=False).encode())>LIMIT-2048:
            raise Problem('户型超过浏览器备份上限，请用 pg_dump 备份 PostgreSQL 数据库。',413)
        return result

    @staticmethod
    def collection(payload,key):
        rows=payload.get(key)
        if not isinstance(rows,list) or len(rows)>LIMITS[key]:
            raise Problem(f'{key} 须为数组，最多 {LIMITS[key]} 项。')
        seen=set()
        for row in rows:
            ident=row.get('id') if isinstance(row,dict) else None
            if not isinstance(ident,str) or not ID_PATTERN.fullmatch(ident) or ident in seen:
                raise Problem(f'{key} 中存在无效或重复的编号。')
            seen.add(ident)
        return rows

    def normalize(self,db,payload):
        if not isinstance(payload,dict) or payload.get('format')!=FORMAT:
            raise Problem('请选择栖居导出的整屋备份 JSON。')
        rows={key:self.collection(payload,key) for key in LIMITS}
        h=self.home
        rooms=[]
        for row in rows['rooms']:
            room=h.build_room(row,row['id'])
            color=row.get('color',room['color'])
            if not isinstance(color,str) or not COLOR_PATTERN.fullmatch(color):
                raise Problem('房间配色无效。')
            rooms.append({**room,'color':color})
        if len({r['name'] for r in rooms})!=len(rooms):
            raise Problem('备份中有重复的房间名称。')
        by_room={r['id']:r for r in rooms}
        walls=[h.build_wall(row,row['id']) for row in rows['walls']]
        items=[]
        for row in rows['items']:
            item=h.build_item(db,row,ident=row['id'],rooms=by_room,walls=walls,peers=items,reconcile_room=True)
            state=row.get('state')
            if not isinstance(state,dict):
                raise Problem(f'{item["name"]} 的设备状态无效。')
            for key,value in state.items():
                h.control.validate(item['typeId'],key,value,write=False)
            item['state'].update(state)
            item['updatedAt']=number(row.get('updatedAt',0),0,time.time()+300,'状态时间')
            if 'dock' in row:
                item['dock']=validate_dock(row['dock'],h.types[item['typeId']])
            items.append(item)
        scenes=[h.build_scene(row['id'],row,text(row.get('icon','◈'),'场景图标',8)) for row in rows['scenes']]
        raw_env=payload.get('env')
        if not isinstance(raw_env,dict):
            raise Problem('备份环境数据无效。')
        env=h.build_environment(raw_env)
        env['updatedAt']=number(raw_env.get('updatedAt',0),0,time.time()+300,'环境采样时间')
        if 'samples' in raw_env:
            history=raw_env['samples']
            if not isinstance(history,list) or len(history)>23:
                raise Problem('环境历史最多保留 23 次先前采样。')
            env['samples']=[]
            last=0
            for row in history:
                if not isinstance(row,dict):
                    raise Problem('环境历史采样无效。')
                last=number(row.get('time'),last,env['updatedAt'],'历史采样时间')
                env['samples'].append({'time':last,**h.readings(row)})
        preferences=h.assistant.normalize_profile(payload.get('preferences',{}),by_room.keys())
        return {'rooms':rooms,'walls':walls,'items':items,'scenes':scenes,'env':env,'preferences':preferences}

    def staged(self,db,payload,current=None):
        normalized=self.normalize(db,payload)
        if current is None:
            current=self.model(db)
        token=fingerprint([current,normalized,self.status(db)])
        return normalized,current,token

    def showcase(self,prepare=False):
        design=read_config('showcase')
        now=time.time()
        with self.store.transaction() as db:
            current=self.model(db)
            items=[{**i,'state':i.get('state',{}),'updatedAt':now} for i in design['items']]
            rooms=design['rooms']
            preferences=current['preferences'].copy()
            previous_room=preferences.get('roomId')
            if previous_room and not any(r['id']==previous_room for r in rooms):
                name=next((r['name'] for r in current['rooms'] if r['id']==previous_room),None)
                preferences['roomId']=next((r['id'] for r in rooms if r['name']==name),None)
            candidate={**current,'rooms':rooms,'walls':design['walls'],'items':items,'preferences':preferences}
            if prepare:
                normalized,_,token=self.staged(db,candidate,current)
                names={r['name'] for r in rooms}
                missing={s['room'] for scene in current['scenes'] for s in scene['steps'] if s['room'] and s['room'] not in names}
                return {'backup':candidate,'previewToken':token,'current':{k:len(current[k]) for k in LIMITS},
                        'incoming':{k:len(normalized[k]) for k in LIMITS},'missingSceneRooms':sorted(missing),
                        'preferredRoomCleared':bool(previous_room and not preferences.get('roomId'))}
            normalized=self.normalize(db,candidate)
        return {'name':design['name'],**{k:normalized[k] for k in ('rooms','walls','items')}}

    def checkpoint(self,db):
        checkpoint=self.store.get(db,'backup','undo')
        if not checkpoint:
            raise Problem('暂无可恢复的上一个版本。',404)
        return checkpoint['model']

    def preview(self,payload=None,undo=False):
        with self.store.transaction() as db:
            candidate=self.checkpoint(db) if undo else payload
            new,current,token=self.staged(db,candidate)
            room_names={r['id']:r['name'] for r in new['rooms']}
            corrections=[{'name':after['name'],'room':room_names[after['roomId']]}
                         for before,after in zip(candidate['items'],new['items']) if before['roomId']!=after['roomId']]
        return {'previewToken':token,'incoming':{key:len(new[key]) for key in LIMITS},
                'current':{key:len(current[key]) for key in LIMITS},'roomCorrections':corrections}

    def restore(self,payload,undo=False):
        s=self.store
        h=self.home
        with h.lock,s.transaction(write=True) as db:
            if any(run['status']=='running' for run in s.recent(db,'scene_run',1)):
                raise Problem('请结束正在执行的场景后再恢复。',409)
            task=h.cleaning.current(db)
            if task and task['phase'] in ('cleaning','returning','paused'):
                raise Problem('请结束清洁任务后再恢复。',409)
            candidate=self.checkpoint(db) if undo else payload.get('backup')
            new,current,token=self.staged(db,candidate)
            if token!=payload.get('previewToken'):
                raise Problem('当前户型或备份内容已变化，请重新预览。',409)
            for table,key in [('room','rooms'),('wall','walls'),('item','items')]:
                s.clear(db,table)
                for row in new[key]:
                    s.put(db,table,row)
            s.clear(db,'cleaning')
            if candidate['scenes']!=current['scenes']:
                for entry in s.all(db,'setting'):
                    if entry['id'].startswith('scene:'):
                        s.remove(db,'setting',entry['id'])
                for scene in new['scenes']:
                    s.put(db,'setting',{'id':'scene:'+scene['id'],'scene':scene})
            if candidate['env']!=current['env']:
                s.put(db,'setting',new['env'])
            if new['preferences']!=current['preferences']:
                s.put(db,'setting',new['preferences'])
            now=time.time()
            for item in new['items']:
                if item['state']:
                    # Preserve the device's sample time, and record when its state was restored.
                    s.add_log(db,{**item,'updatedAt':now})
            s.put(db,'backup',{'id':'undo','model':current})
            s.put(db,'backup',{'id':'meta','savedAt':now,'rooms':len(current['rooms']),'items':len(current['items'])})
        return {'ok':True}
