export async function api(path, method='GET', body) {
  const res = await fetch('/api' + path, { method, cache:'no-store',
    headers: body === undefined ? {} : {'Content-Type':'application/json'},
    body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) {
    const message = data.message || (typeof data.detail === 'string' ? data.detail : '请求无效，请检查输入。');
    const error = new Error(message);
    error.status = res.status;
    if(res.status === 401 && path !== '/login') window.dispatchEvent(new Event('qiju:signed-out'));
    throw error;
  }
  return data;
}

export function download(data, name) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export const formatTime = t => t ? new Date(t*1000).toLocaleTimeString('zh-CN',{hour12:false}) : '—';
export const word = value => ({true:'开启',false:'关闭',cool:'制冷',heat:'制热',fan:'送风',auto:'自动',high:'高',low:'低',
  success:'成功',timeout:'超时',failed:'失败',partial:'部分完成',skipped:'跳过',pending:'等待',running:'执行中',
  cancelled:'已终止',interrupted:'已中断',cleaning:'清扫中',returning:'正在返航',paused:'已暂停',complete:'已完成',
  returned:'已回座',blocked:'已停止',low_battery:'低电量返航',spring:'春季',summer:'夏季',autumn:'秋季',winter:'冬季'})[value] ?? String(value ?? '—');

export function deviceState(item,type) {
  if(!type?.capabilities.length)return '家具';
  if(item.connection!=='online')return item.connection==='offline'?'离线':'响应超时';
  const s=item.state;
  if(s.power===false)return '已关闭';
  if('brightness' in s)return '开启 · '+s.brightness+'%';
  if('target_temp' in s)return word(s.mode)+' · '+s.target_temp+' °C';
  if('position' in s)return '开合 '+s.position+'%';
  if('battery' in s)return '电量 '+Math.floor(s.battery)+'%';
  return 'power' in s?word(s.power):word(s[type.capabilities[0].key]);
}
