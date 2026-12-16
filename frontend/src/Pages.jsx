import React,{useState} from 'react';
import {BatteryMedium,ClipboardList,Disc3,Footprints,Route,Search} from 'lucide-react';
import {Field} from './Common.jsx';
import {Steps} from './Editors.jsx';
import {api,formatTime,word} from './api.js';
import Plan from './Plan.jsx';

const sources={manual:'手动',language:'管家',scene:'场景',automatic:'自适应',undo:'撤销'};
const severity=s=>['failed','timeout','partial','interrupted','blocked'].includes(s)?'issue':['success','complete','returned'].includes(s)?'live':'idle';
function Outcome({status}){return <span className={'item-state '+severity(status)}><i/>{word(status)}</span>;}

export function Runs({home,mutate}){
  return <section className="panel sheet run-history"><header className="spread"><h2>场景执行记录</h2><small>最近 {home.runs.length} 次</small></header>
    {home.runs.length?home.runs.map((r,i)=><details key={r.id} open={i===0||undefined}><summary><b>{r.name}</b><time dateTime={new Date(r.startedAt*1000).toISOString()}>{new Date(r.startedAt*1000).toLocaleDateString('zh-CN')} {formatTime(r.startedAt)}</time><Outcome status={r.status}/></summary>
      {r.status==='running'&&<button onClick={()=>mutate('/scene-runs/'+r.id+'/cancel','POST',{},'已终止后续动作')}>终止后续动作</button>}
      {r.status!=='running'&&!r.revertedAt&&r.steps.some(s=>s.status==='success'&&s.before!=null)&&<button onClick={()=>mutate('/scene-runs/'+r.id+'/revert','POST',{},'已撤销这次场景')}>撤销这次场景</button>}
      {r.revert&&<div className="revert"><small>撤销记录 · {formatTime(r.revertedAt)}</small><ol className="steps">{r.revert.map((s,j)=><li key={j}><div><b>{s.name}</b><span>{({power:'电源',brightness:'亮度',target_temp:'设温',position:'开合度',mode:'模式',fan_speed:'风速',color_temp:'色温'})[s.key]||s.key} · 恢复为 {word(s.value)}</span></div><small>{word(s.status)} · {s.message}</small></li>)}</ol></div>}
      <Steps steps={r.steps}/></details>):
      <div className="decision-empty"><ClipboardList size={22}/><p>执行一次场景后，可在此查看每一步的结果。</p></div>}</section>;
}

export function Logs({home,mutate}){
  const [source,setSource]=useState(''),[status,setStatus]=useState('');
  const rows=home.commands.filter(c=>(!source||c.source===source)&&(!status||c.status===status));
  return <><section className="panel ledger"><div className="ledger-tools"><h2>设备命令</h2><div>
    <select aria-label="命令来源" value={source} onChange={e=>setSource(e.target.value)}><option value="">全部来源</option>{Object.entries(sources).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select>
    <select aria-label="回执状态" value={status} onChange={e=>setStatus(e.target.value)}><option value="">全部状态</option>{[...new Set(home.commands.map(c=>c.status))].map(s=><option key={s} value={s}>{word(s)}</option>)}</select></div></div>
    {rows.length?<table className="log-table"><thead><tr><th>时间</th><th>设备</th><th>来源</th><th>状态</th><th>回执</th></tr></thead><tbody>{rows.map(c=><tr key={c.id}>
      <td><time dateTime={new Date(c.time*1000).toISOString()}>{formatTime(c.time)}<small>{new Date(c.time*1000).toLocaleDateString('zh-CN')}</small></time></td>
      <td><strong>{c.deviceName}</strong></td><td>{sources[c.source]||c.source}</td><td><Outcome status={c.status}/></td><td>{c.message}</td></tr>)}</tbody></table>:
      <div className="list-empty"><Search size={21}/><p>{home.commands.length?'当前筛选没有匹配的命令。':'还没有设备命令。'}</p>{(source||status)&&<button className="text" onClick={()=>{setSource('');setStatus('');}}>清除筛选</button>}</div>}
    <footer className="list-total" aria-live="polite">显示 {rows.length} 条 · 最多保留最近 30 条供查看</footer>
  </section><Runs {...{home,mutate}}/></>;
}

export function Cleaning({home,mutate,run}){
  const robots=home.items.filter(i=>home.types.find(t=>t.id===i.typeId).mobile);
  const [robot,choose]=useState(home.cleaning?.robotId||robots[0]?.id||''),[room,setRoom]=useState(home.rooms.find(r=>r.id==='bedroom')?.id||home.rooms[0]?.id||''),[preview,setPreview]=useState(null);
  const item=robots.find(r=>r.id===robot)||robots[0],task=home.cleaning?.robotId===item?.id?home.cleaning:null;
  const active=['cleaning','paused','returning'].includes(task?.phase),validRoom=home.rooms.some(r=>r.id===room)?room:home.rooms[0]?.id||'';
  const draft=preview?.robotId===item?.id&&preview?.roomId===validRoom?preview:null,detail=draft||task;
  const dock=item?.dock||task?.dock,atDock=!item||!dock||Math.hypot(item.x-dock[0],item.y-dock[1])<=.02;
  return <div className="studio-grid cleaning-layout"><section className="panel route-sheet">
    <header><div><Route size={20}/><h2>清扫路线</h2></div><div className="route-legend" aria-label="清扫路线图例"><span><i/>规划路线</span><span><i/>已走轨迹</span></div></header>
    <Plan home={home} selected={item?.id} readOnly route={detail}/>
    <footer><span><Footprints size={16}/>{draft?'路线预演':task?word(task.phase):'待规划'}</span>{detail&&<span>{draft?'规划 '+draft.total+' 格':'已覆盖 '+task.covered+' / '+task.total+' 格'}</span>}</footer></section>
    <section className="panel side cleaning-task"><h2>清洁任务</h2>{item?<><div className="robot-state"><Disc3 size={25}/><div><strong>{item.name}</strong><small>{word(task?.phase||'')||'待命'} · {item.connection==='online'?'在线':'连接异常'}</small></div></div>
      <Field label="机器人"><select value={item.id} onChange={e=>{choose(e.target.value);setPreview(null);}}>{robots.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      <Field label="清扫房间"><select value={validRoom} onChange={e=>{setRoom(e.target.value);setPreview(null);}}>{home.rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      <div className="battery"><label><BatteryMedium size={17}/> 电量 <b>{Math.floor(item.state.battery)}%</b><meter value={item.state.battery} min="0" max="100"/></label><small>朝向 {item.rotation}°</small></div>
      <div className="toolrow"><button className={!draft&&!active?'primary':''} disabled={active||!validRoom} onClick={()=>run(async()=>setPreview(await api('/cleaning/preview','POST',{robotId:item.id,roomId:validRoom})))}>预演路线</button>
      {draft&&!active&&<button className="primary" onClick={async()=>{if(await mutate('/cleaning/start','POST',{robotId:item.id,roomId:validRoom,previewToken:draft.previewToken},'已开始清扫'))setPreview(null);}}>开始清扫</button>}</div>
      {detail&&<p className="receipt" role="status">{detail.message}</p>}
      <div className="toolrow robot-actions">{(active?(task.phase==='paused'?['resume','return','stop']:['pause','return','stop']):[]).map(a=><button key={a} onClick={()=>mutate('/cleaning/'+a,'POST',{robotId:item.id})}>{({pause:'暂停',resume:'继续',return:'回座',stop:'结束'})[a]}</button>)}
        {!active&&<button disabled={item.connection!=='online'} onClick={()=>mutate('/cleaning/'+(atDock?'recharge':'return'),'POST',{robotId:item.id},atDock?'已充满电':'已开始返航')}>{atDock?'回座后充满':'返回充电座'}</button>}</div></>:<p className="muted">先从模型库布放扫地机器人。</p>}</section></div>;
}
