"""Scene planning, environmental decisions and constrained Chinese commands."""
import re
import time
import unicodedata
from .control import Problem

DEVICE_ALIASES = {'lamp': {'灯', '灯光', '照明'}, 'ac': {'空调'}, 'curtain': {'窗帘'},
                  'socket': {'插座'}, 'dehumidifier': {'除湿机'}}


class UnrecognizedInstruction(Problem):
    """The wording may be paraphrased before normal capability validation."""

def action(item,key,value,reason,delay=0):
    return {'itemId':item['id'],'name':item['name'],'key':key,'value':value,
            'reason':reason,'delay':delay,'status':'pending'}

def skipped(item, reason, blocked_by=None):
    step={**action(item,'',None,reason),'status':'skipped','message':reason}
    if blocked_by:
        step['blockedBy']=blocked_by
    return step

def comfort(item, env, delay=0):
    indoor,outdoor,humidity = (env[k] for k in ('indoor','outdoor','humidity'))
    season=env['season']
    if time.time()-env['updatedAt']>900:
        return [skipped(item,'环境读数超过 15 分钟，请先更新环境样本。','stale_sample')]
    if season in {'spring','autumn'}:
        reason='春秋过渡季优先建议自然通风。'
        return [action(item,'power',False,reason,delay)] if item['state']['power'] else [skipped(item,reason)]
    summer=season=='summer'
    base,low,high=(26,24,28) if summer else (20,18,22)
    bias=.08*(outdoor-(30 if summer else 5))-.08*(indoor-base)
    if summer:
        bias-=.025*(humidity-55)
    target=round(max(low,min(high,base+bias)),1)
    on=item['state']['power']
    delta=indoor-target if summer else target-indoor
    power=True if delta>.5 else False if delta<-.5 else on
    label='夏季制冷' if summer else '冬季制热'
    mode='cool' if summer else 'heat'
    decision=('保持开机' if power else '保持关机') if power==on else ('打开空调' if power else '关闭空调')
    reason=f'室内 {indoor}℃、室外 {outdoor}℃、湿度 {humidity}%，{label}目标 {target}℃，滞回 ±0.5℃，{decision}。'
    changes=[(k,v) for k,v in [('mode',mode),('target_temp',target),('power',power)] if item['state'][k]!=v]
    return [action(item,k,v,reason,delay if i==0 else 0) for i,(k,v) in enumerate(changes)] or [skipped(item,reason)]

def plan_scene(scene,items,rooms,env):
    condition=scene['condition']
    if condition!='any' and env['occupied'] != (condition=='occupied'):
        raise Problem('当前环境不满足场景的在家条件。',409)
    room_names={r['id']:r['name'] for r in rooms}
    steps=[]
    items=[{**item,'state':item['state'].copy()} for item in items]
    for rule in scene['steps']:
        targets=[i for i in items if i['typeId']==rule['type'] and
                 (not rule['room'] or room_names[i['roomId']]==rule['room'])]
        if not targets:
            steps.append(skipped({'id':'','name':rule['room'] or rule['type']},'找不到匹配的设备。','missing_device'))
        for item in targets:
            if rule['key']=='comfort':
                planned=comfort(item,env,rule['delay'])
            else:
                planned=[action(item,rule['key'],rule['value'],scene['name'],rule['delay'])]
            for step in planned:
                if step['status']=='pending':
                    key=step['key']
                    step.update(before=item['state'].get(key),connection=item['connection'])
                    if item['connection']=='online':
                        item['state'][key]=step['value']
                steps.append(step)
    return steps

def plan_environment(items,env):
    results=[]
    for item in items:
        kind='lamp' if 'brightness' in item['state'] and 'power' in item['state'] else item['typeId']
        if kind not in {'lamp','ac','dehumidifier'}:
            continue
        if item['holdUntil']>time.time():
            results.append(skipped(item,'手动接管优先，自动化暂时让位。'))
            continue
        if not env['occupied']:
            if item['state']['power']:
                results.append(action(item,'power',False,'无人优先，关闭设备。'))
            else:
                results.append(skipped(item,'无人优先，设备已关闭。'))
            continue
        if kind=='ac':
            results.extend(comfort(item,env))
            continue
        key,unit,high=('lux',' lx',False) if kind=='lamp' else ('humidity','%',True)
        threshold=env['humidityThreshold' if high else 'luxThreshold']
        reading=env[key]
        target=reading>=threshold if high else reading<threshold
        reason=f'{"湿度" if high else "光照"} {reading}{unit}，阈值 {threshold}{unit}，{"开启" if target else "关闭"}。'
        results.append(action(item,'power',target,reason) if target!=item['state']['power'] else skipped(item,reason))
    return results

def parse_language(query,items,types,rooms,preferred_room=None):
    clean=lambda s: re.sub(r'\s+','',unicodedata.normalize('NFKC',s))
    phrase=clean(query).strip('。！？!')
    rooms=sorted(rooms,key=lambda r:len(r['name']),reverse=True)
    room=next((r for r in rooms if phrase.startswith(clean(r['name']))),None)
    # Prefixes and suffixes are deliberately constrained to one explicit action.
    phrase=re.sub(r'^(请)?(帮我)?(把|将)?','',phrase,count=1)
    room=next((r for r in rooms if phrase.startswith(clean(r['name']))),room)
    if room:
        phrase=phrase[len(clean(room['name'])):]
    prefix=re.match(r'^(打开|开启|关闭|关掉)',phrase)
    if prefix:
        name=phrase[prefix.end():]
        key,value='power',prefix.group() in {'打开','开启'}
        room=next((r for r in rooms if name.startswith(clean(r['name']))),room)
        if room and name.startswith(clean(room['name'])):
            name=name[len(clean(room['name'])):]
    else:
        match=re.fullmatch(r'(.+?)(?:的)?(温度|亮度|开合度)?(?:调到|设为|设置为)(\d{1,3}(?:\.\d+)?)(度|℃|°C|%|档)?',phrase)
        if not match:
            raise UnrecognizedInstruction('请提供一个明确动作，例如「把客厅空调调到 26 度」或「打开书房台灯」。')
        name,label,raw,unit=match.groups()
        label=label or ('温度' if unit in ('度','℃','°C') else None)
        if label is None:
            label='开合度' if '窗帘' in name else '亮度' if '灯' in name else None
        key={'温度':'target_temp','亮度':'brightness','开合度':'position'}.get(label)
        if key is None:
            raise Problem('请指明设定温度、亮度或开合度。')
        value=float(raw) if '.' in raw else int(raw)
    candidates=[]
    for item in items:
        if room and room['id']!=item['roomId']:
            continue
        names={clean(item['name']),clean(types[item['typeId']]['name']),*DEVICE_ALIASES.get(item['typeId'],set())}
        if room and clean(item['name']).startswith(clean(room['name'])):
            names.add(clean(item['name'])[len(clean(room['name'])):])
        if name in names:
            candidates.append(item)
    if len(candidates)>1 and not room and preferred_room:
        preferred=[item for item in candidates if item['roomId']==preferred_room]
        if len(preferred)==1:
            room_name=next(r['name'] for r in rooms if r['id']==preferred_room)
            return action(preferred[0],key,value,f'候选设备有多个，按默认房间选择「{room_name}」。')
    if len(candidates)!=1:
        raise Problem('找到多个设备，请写明房间和设备全名。' if candidates else '找不到目标设备，请使用控制台显示的名称。')
    item=candidates[0]
    return action(item,key,value,'本地中文解析，等待确认。')
