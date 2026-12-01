import React,{useEffect,useState} from 'react';
import {Archive,ArrowDownToLine,ArchiveRestore,MessageCircle,Send} from 'lucide-react';
import {Field,Modal,dataOf} from './Common.jsx';
import {api,download,formatTime,word} from './api.js';

export function Assistant({home,mutate,run,showScene}){
  const [text,setText]=useState(''),[plan,setPlan]=useState(null),[context,setContext]=useState(null),[turns,setTurns]=useState([]);
  const [sample,setSample]=useState(false),[advice,setAdvice]=useState(null);
  const [previewing,setPreviewing]=useState(false);
  const p=home.preferences;
  useEffect(()=>{let current=true;api('/assistant/suggestions','POST',{sample,offsetMinutes:-new Date().getTimezoneOffset()})
    .then(v=>{if(current)setAdvice(v);}).catch(()=>{});return()=>{current=false;};},[sample,p.suggestions,home.runs[0]?.status,home.runs[0]?.id]);
  return <div className="two assistant-layout"><section className="panel sheet conversation"><div className="sheet-title"><MessageCircle size={22}/><h2>设备对话</h2></div><p className="muted">{context?'当前指代 '+context.name:'说出房间、设备和动作，确认后执行。'}</p>
    <div role="log" aria-label="已执行的对话" aria-live="polite">{turns.map((t,i)=><div className="turn" key={i}><b>{t.q}</b><span><small>管家</small>{t.a}</span></div>)}</div>
    <form className="composer" aria-busy={previewing} onSubmit={async e=>{
      e.preventDefault();
      if(previewing)return;
      setPreviewing(true);setPlan(null);
      try{const v=await run(()=>api('/language/preview','POST',{query:text,contextId:context?.id}));
        if(v)setPlan({...v,requestId:crypto.randomUUID()});
      }finally{setPreviewing(false);}
    }}>
      <Field label="中文指令"><textarea rows={2} required onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.nativeEvent.keyCode!==229){e.preventDefault();e.currentTarget.form.requestSubmit();}}} disabled={previewing} maxLength={80} value={text} onChange={e=>{setText(e.target.value);setPlan(null);}} placeholder="把客厅空调调到 26 度"/></Field>
      <div className="pills" role="group" aria-label="常用指令">{(context?['把它关掉','再低一度']:['把客厅空调调到 26 度','打开客厅主灯']).map(s=><button key={s} type="button" disabled={previewing} onClick={()=>{setText(s);setPlan(null);}}>{s}</button>)}</div>
      <button className="primary" disabled={previewing}>{previewing?'正在解析…':'预览指令'}<Send size={15}/></button></form>
    {plan&&<div className="notice"><b>{plan.name} · {plan.label}</b><p>{word(plan.before)} → {word(plan.value)} {plan.unit}</p><p>{plan.reason}</p><button className="primary" onClick={async()=>{
      const result=await mutate('/language/execute','POST',plan,r=>r.message);
      if(result){if(result.status==='success')setContext({id:plan.itemId,name:plan.name});setTurns(ts=>[...ts.slice(-7),{q:text,a:plan.name+' · '+word(plan.value)+' · '+result.message}]);setPlan(null);setText('');}}}>确认执行</button></div>}
    {turns.length>0&&<button className="text" disabled={previewing} onClick={()=>{setContext(null);setTurns([]);setPlan(null);setText('');}}>清空对话</button>}</section>
    <aside><section className="panel sheet"><h2>我的偏好</h2><form onSubmit={e=>{const f=dataOf(e);mutate('/assistant/preferences','PUT',{roomId:f.roomId||null,brightness:f.brightness===''?null:Number(f.brightness),temperature:f.temperature===''?null:Number(f.temperature),suggestions:f.suggestions==='on'},'偏好已保存');}}>
      <Field label="默认房间"><select name="roomId" defaultValue={p.roomId||''}><option value="">未设置</option>{home.rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      <div className="fields"><Field label="亮度偏好 %" type="number" min="1" max="100" step="any" name="brightness" defaultValue={p.brightness??''}/><Field label="温度偏好 °C" type="number" min="16" max="30" step="any" name="temperature" defaultValue={p.temperature??''}/></div>
      <label className="check"><input type="checkbox" name="suggestions" defaultChecked={p.suggestions}/>显示习惯建议</label><button>保存偏好</button></form></section>
      <section className="panel sheet"><div className="spread"><h2>习惯建议</h2><button className="text" onClick={()=>setSample(!sample)}>{sample?'返回实际记录':'演示建议'}</button></div>
      <small>{sample?'演示样本':'最近 28 天的执行记录'}</small>{advice?.suggestions.length?advice.suggestions.map(s=><div key={s.sceneId} className="notice"><b>{s.name}</b><p>{s.window} 时段在 {s.count} 个不同日期运行</p><small>{s.dates.join(' · ')}</small><button onClick={()=>showScene(home.scenes.find(v=>v.id===s.sceneId))}>预览建议场景</button></div>):<p className="muted">{p.suggestions?'有至少三个不同日期的同一时段记录时会给出建议。':'已关闭习惯建议。'}</p>}</section></aside></div>;
}

export function Backup({home,mutate,run}){
  const [file,setFile]=useState(null),[pending,setPending]=useState(null);
  async function preview(undo,data){
    const candidate=undo?null:(data||JSON.parse(await file.text()));
    const change=await api('/backups/'+(undo?'undo-preview':'preview'),'POST',candidate||{});
    setPending({undo,model:candidate,...change});
  }
  return <div className="two backup-layout"><section className="panel sheet"><div className="sheet-title"><Archive size={23}/><h2>整屋备份</h2></div><p>保存房间、墙体、物品状态、场景、环境样本和管家偏好。</p>
    <div className="backup-manifest"><dl className="backup-counts">{[['房间',home.rooms.length],['物品',home.items.length],['场景',home.scenes.length]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="manifest-rooms" aria-label="备份包含的房间">{home.rooms.map(r=><span key={r.id}>{r.name}</span>)}</div></div>
    <button className="primary" onClick={()=>run(async()=>download(await api('/backups/export'),'栖居整屋备份.json'))}><ArrowDownToLine size={16}/>下载整屋 JSON</button></section>
    <section className="panel sheet"><div className="sheet-title"><ArchiveRestore size={23}/><h2>恢复户型</h2></div><p className="muted">恢复前可以核对差异，恢复后可回到上一个版本。</p><Field label="选择备份 JSON"><input type="file" accept=".json" onChange={e=>setFile(e.target.files[0]||null)}/></Field>
    <button disabled={!file} onClick={()=>run(async()=>{if(file.size>1046528)throw Error('备份超过 1 MiB');await preview(false);})}>预览恢复</button>
    {home.backupStatus&&<div className="notice"><p>恢复前快照 · {formatTime(home.backupStatus.savedAt)}</p><button onClick={()=>run(()=>preview(true))}>预览上一个版本</button></div>}</section>
    {pending&&<Modal title={pending.undo?'恢复上一个版本':'确认替换户型'} close={()=>setPending(null)}><table><thead><tr><th>项目</th><th>当前</th><th>恢复后</th></tr></thead><tbody>{Object.entries({rooms:'房间',walls:'墙体',items:'物品',scenes:'场景'}).map(([k,n])=><tr key={k}><td>{n}</td><td>{pending.current[k]}</td><td>{pending.incoming[k]}</td></tr>)}</tbody></table>
      {!!pending.roomCorrections?.length&&<details><summary>{pending.roomCorrections.length} 件物品将按坐标校正所属房间</summary>
        <ul>{pending.roomCorrections.map((c,i)=><li key={i}>{c.name} → {c.room}</li>)}</ul></details>}
      <footer><button onClick={()=>run(()=>preview(pending.undo,pending.model))}>刷新预览</button><button className="primary" onClick={async()=>{if(await mutate('/backups/'+(pending.undo?'undo':'restore'),'POST',{backup:pending.model,previewToken:pending.previewToken},'整屋配置已恢复'))setPending(null);}}>确认恢复</button></footer></Modal>}</div>;
}
