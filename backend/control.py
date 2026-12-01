"""Capability validation, idempotency, execution and atomic state updates."""
import math
import time
from . import device

class Problem(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status

def number(value, low, high, label):
    if type(value) not in (int,float) or not low <= value <= high or not math.isfinite(value):
        raise Problem(f'{label}须在 {low}–{high} 之间。')
    return value

def text(value, label, limit=48):
    if not isinstance(value,str) or not value.strip() or len(value.strip()) > limit:
        raise Problem(f'{label}须为 1–{limit} 字的文本。')
    return value.strip()

class Control:
    def __init__(self, store, types):
        self.store, self.types = store, types

    def validate(self, type_id, key, value, write=True):
        capability = next((c for c in self.types[type_id]['capabilities'] if c['key']==key),None)
        if not capability or (write and capability.get('readOnly')):
            raise Problem('设备不支持此操作。')
        if capability['kind']=='boolean' and type(value) is not bool:
            raise Problem('请提供有效的开关值。')
        if capability['kind']=='number':
            number(value,capability['min'],capability['max'],capability['label'])
        if capability['kind']=='choice' and value not in capability['values']:
            raise Problem(f"请选择有效的{capability['label']}。")
        return capability

    def command(self, ident, key, value, request_id, source='manual', protect_after=None):
        request_id = text(request_id,'请求编号',90)
        store = self.store
        with store.transaction(write=True) as db:
            prior = store.get(db,'command',request_id)
            if prior:
                if (prior['itemId'],prior['key'],prior['value'],prior['source'],type(prior['value'])) != (ident,key,value,source,type(value)):
                    raise Problem('此请求编号已用于其他操作。',409)
                return prior
            item = store.get(db,'item',ident)
            if not item:
                raise Problem('设备已不存在。',404)
            self.validate(item['typeId'],key,value)
            manual_at=item.get('lastManualAt',item['holdUntil']-600)
            if protect_after is not None and manual_at>protect_after:
                status,message,state='skipped','场景启动后已手动操作此设备，保留用户设置。',item['state']
            else:
                status,message,state=device.execute(item['connection'],item['state'],key,value)
            now = time.time()
            result = {'id':request_id,'itemId':ident,'deviceName':item['name'],'key':key,
                      'value':value,'source':source,'status':status,'message':message,'time':now}
            if status == 'success':
                item.update(state=state,updatedAt=now)
                if source in {'manual','language'}:
                    item.update(holdUntil=now+600,lastManualAt=now)
                store.put(db,'item',item)
                store.add_log(db,item)
            store.put(db,'command',result)
            return result
