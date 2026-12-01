"""Local household preferences, follow-up control and explainable suggestions."""
import re
import time
import unicodedata
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from .control import Problem, number
from .rules import action, parse_language

PROFILE={'id':'preferences','roomId':None,'brightness':None,'temperature':None,'suggestions':True}
KEYS={'lamp':('brightness','brightness','%'), 'ac':('target_temp','temperature','℃')}
RELATIVE={'再亮一点':('brightness',10,'%'),'再暗一点':('brightness',-10,'%'),
          '再高一度':('target_temp',1,'℃'),'再低一度':('target_temp',-1,'℃')}
REFERENCES={
    '打开它':('power',True),'开启它':('power',True),'把它打开':('power',True),
    '关闭它':('power',False),'关掉它':('power',False),'把它关掉':('power',False),
    '把它关闭':('power',False)
}

class Assistant:
    def __init__(self, home):
        self.home=home
        self.store=home.store

    def profile(self,db):
        return {**PROFILE, **(self.store.get(db,'setting','preferences') or {})}

    def normalize_profile(self,payload,room_ids):
        if not isinstance(payload,dict):
            raise Problem('偏好设置须为对象。')
        room=payload.get('roomId')
        if room is not None and (not isinstance(room,str) or room not in room_ids):
            raise Problem('请选择有效的默认房间。')
        suggestions=payload.get('suggestions',True)
        if type(suggestions) is not bool:
            raise Problem('习惯建议的开关无效。')
        brightness=payload.get('brightness')
        temperature=payload.get('temperature')
        if brightness is not None:
            self.home.control.validate('lamp','brightness',brightness)
        if temperature is not None:
            self.home.control.validate('ac','target_temp',temperature)
        return {**PROFILE,'roomId':room,'suggestions':suggestions,
                'brightness':brightness,'temperature':temperature}

    def save_profile(self,payload):
        s=self.store
        with s.transaction(write=True) as db:
            profile=self.normalize_profile(payload,{r['id'] for r in s.all(db,'room')})
            s.put(db,'setting',profile)
        return profile

    def intent(self,db,query,context_id):
        s=self.store
        items=s.all(db,'item')
        types=self.home.types
        rooms=s.all(db,'room')
        profile=self.profile(db)
        phrase=re.sub(r'\s+', '', unicodedata.normalize('NFKC',query)).strip('。！？!？')
        phrase=re.sub(r'^(?:请|帮我)+','',phrase)
        context=next((i for i in items if i['id']==context_id),None)
        if phrase in REFERENCES or phrase in RELATIVE or phrase=='把它调到我的偏好':
            if not context:
                raise Problem('请先在本次会话确认一条设备指令，再用「它」或调整指令。')
            if phrase in REFERENCES:
                key,value=REFERENCES[phrase]
                return action(context,key,value,'沿用本次会话最后一次成功控制的设备。')
            if phrase in RELATIVE:
                key,change,unit=RELATIVE[phrase]
                previous=context['state'].get(key)
                if previous is None:
                    raise Problem('上一台设备不支持该参数，请明确指定目标设备。')
                return action(context,key,round(previous+change,1),f'沿用上一台设备，以当前值 {previous}{unit} 调整。')
            key,pref,unit=KEYS.get(context['typeId'],(None,None,None))
            value=profile.get(pref)
            if value is None:
                raise Problem('请先保存适用于上一台设备的亮度或温度偏好。')
            return action(context,key,value,f'沿用上一台设备，使用已保存偏好 {value}{unit}。')
        preferred=profile['roomId']
        if phrase.endswith('调到我的偏好'):
            prefix=phrase[:-len('调到我的偏好')]
            suffixes=(('亮度','brightness','%'),('温度','temperature','度'))
            setting=next((s for s in suffixes if prefix.endswith(s[0])),None)
            if not setting:
                raise Problem('请指明亮度或温度，例如「把客厅灯亮度调到我的偏好」。')
            _,pref,unit=setting
            value=profile[pref]
            if value is None:
                raise Problem('请先在右侧保存这一项偏好。')
            step=parse_language(f'{prefix}调到{value}{unit}',items,types,rooms,preferred)
            step['reason']=f'{step["reason"]} 使用已保存偏好 {value}{unit}。'
            return step
        return parse_language(query,items,types,rooms,preferred)

    def suggestions(self,payload):
        offset=number(payload.get('offsetMinutes',0),-840,840,'时区偏移分钟')
        sample=payload.get('sample',False)
        if type(sample) is not bool:
            raise Problem('建议模式无效。')
        s=self.store
        with s.transaction() as db:
            profile=self.profile(db)
            scenes={entry['scene']['id']:entry['scene'] for entry in s.all(db,'setting') if entry['id'].startswith('scene:')}
            runs=s.recent(db,'scene_run',350) if profile['suggestions'] and not sample else []
        zone=timezone(timedelta(minutes=offset))
        now=datetime.now(zone)
        bucket=now.hour//2
        window=f'{bucket*2:02d}:00–{bucket*2+2:02d}:00'
        if not profile['suggestions'] and not sample:
            return {'suggestions':[],'window':window,'sample':False,'enabled':False}
        if sample and scenes:
            favorite='home' if 'home' in scenes else next(iter(scenes))
            runs=[{'sceneId':favorite,'status':'success','startedAt':(now-timedelta(days=i)).timestamp()} for i in (1,3,5,6)]
        dates=defaultdict(set)
        cutoff=now-timedelta(days=28)
        for run in runs:
            if run['sceneId'] not in scenes or run['status']!='success':
                continue
            started=datetime.fromtimestamp(run['startedAt'],zone)
            if cutoff<=started<=now and started.hour//2==bucket:
                dates[run['sceneId']].add(started.date().isoformat())
        ordered=sorted(dates.items(),key=lambda pair:(-len(pair[1]),pair[0]))
        suggestions=[{'sceneId':ident,'name':scenes[ident]['name'],'count':len(days),
                      'dates':sorted(days,reverse=True)[:5],'window':window}
                     for ident,days in ordered if len(days)>=3][:3]
        return {'suggestions':suggestions,'window':window,'sample':sample,'enabled':True}
