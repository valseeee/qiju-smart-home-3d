import React,{useRef,useState} from 'react';
import {ArrowDownToLine,ArrowUpFromLine,ArrowUpRight,ClipboardList,Droplets,Plus,Search,Sun,Thermometer} from 'lucide-react';
import {Field,Inspector,ModelArt,SceneSymbol,dataOf} from './Common.jsx';
import {Steps} from './Editors.jsx';
import {api,download,formatTime,word,deviceState} from './api.js';
import Plan from './Plan.jsx';

export function Inventory({home,selected,select,editItem,removeItem,rotate,mutate,run}){
  const [query,setQ]=useState(''),[room,setRoom]=useState(''),[cat,setCat]=useState('');const file=useRef();
  const rows=home.items.filter(i=>i.name.includes(query.trim())&&(!room||i.roomId===room)&&(!cat||home.types.find(t=>t.id===i.typeId)?.category===cat));
  return <div className="studio-grid inventory"><section className="panel sheet"><div className="spread"><h2>物品清单 <small>{rows.length}</small></h2>
    <div className="toolrow"><button onClick={()=>file.current.click()}><ArrowUpFromLine size={15}/>导入</button><button onClick={()=>download({items:home.items},'栖居物品.json')}><ArrowDownToLine size={15}/>导出</button><button className="primary" onClick={()=>editItem(null)}><Plus size={15}/>添加</button></div></div>
    <input ref={file} hidden type="file" accept=".json" onChange={e=>{const f=e.target.files[0];e.target.value='';if(f)run(async()=>{if(f.size>1048576)throw Error('请将物品文件拆分到 1 MiB 以内。');await mutate('/items/import','POST',JSON.parse(await f.text()),r=>'已新增 '+r.count+' 件，保留已有 '+r.skipped+' 件');});}}/>
    <div className="filters"><label className="search"><Search size={16}/><input value={query} onChange={e=>setQ(e.target.value)} placeholder="搜索物品名称"/></label>
      <select aria-label="按房间筛选" value={room} onChange={e=>setRoom(e.target.value)}><option value="">全部房间</option>{home.rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>
      <select aria-label="按类别筛选" value={cat} onChange={e=>setCat(e.target.value)}><option value="">全部类别</option>{[...new Set(home.types.map(t=>t.category))].map(c=><option key={c}>{c}</option>)}</select></div>
    <div className="table-scroll"><table><thead><tr><th>物品</th><th>房间</th><th>类别</th><th>状态</th></tr></thead><tbody>{rows.map(i=>{const t=home.types.find(t=>t.id===i.typeId);
      return <tr key={i.id} className={i.id===selected?'chosen':''}><td><button className="table-item" onClick={()=>select(i.id)}><ModelArt type={t}/>{i.name}</button></td><td>{home.rooms.find(r=>r.id===i.roomId)?.name}</td><td>{t.category}</td><td>{deviceState(i,t)}</td></tr>;})}</tbody></table>{!rows.length&&<p className="empty">没有匹配的物品。</p>}</div>
  </section><Inspector {...{home,item:home.items.find(i=>i.id===selected),mutate,edit:editItem,remove:removeItem,rotate}}/></div>;
}
export function Runs({home,mutate}){
  return <section className="panel sheet"><h2>场景执行记录</h2>{home.runs.length?home.runs.map((r,i)=><details key={r.id} open={i===0||undefined}><summary>{r.name} · {word(r.status)} <small>{formatTime(r.startedAt)}</small></summary>
    {r.status==='running'&&<button onClick={()=>mutate('/scene-runs/'+r.id+'/cancel','POST',{},'已终止后续动作')}>终止后续动作</button>}<Steps steps={r.steps}/></details>):<p className="empty-log"><ClipboardList size={22}/>执行一次场景后，可在此查看每一步的结果。</p>}</section>;
}
export function Scenes({home,editScene,showScene,mutate}){
  return <div className="scenario-layout"><section className="panel scenario-board">
    <header className="spread"><h2>我的场景 <small>{home.scenes.length}</small></h2><button className="primary" onClick={()=>editScene(null)}><Plus size={16}/>新建场景</button></header>
    {home.scenes.map(s=>{
      const models=[...new Set(s.steps.map(step=>step.type))].map(id=>home.types.find(t=>t.id===id)).filter(Boolean);
      const places=[...new Set(s.steps.map(step=>step.room||'全屋'))];
      return <article key={s.id} className="scene-row"><SceneSymbol scene={s}/>
        <div className="scene-main"><h3>{s.name}</h3><p>{s.description}</p><small>{s.steps.length} 项动作{places.length?' · '+places.join('、'):''}</small></div>
        <div className="scene-models">{models.slice(0,3).map(t=><span key={t.id} title={t.name}><ModelArt type={t}/></span>)}</div>
        <div className="row-actions"><button onClick={()=>showScene(s)}>预览与执行<ArrowUpRight size={14}/></button><button className="text" onClick={()=>editScene(s)}>编辑</button></div>
      </article>;
    })}{!home.scenes.length&&<p className="empty">新建场景后，在这里预演和执行。</p>}</section><Runs {...{home,mutate}}/></div>;
}
export function Environment({home,mutate}){
  const e=home.env;
  return <><dl className="climate-strip">{[[Thermometer,'室内温度',e.indoor,'°C'],[Droplets,'相对湿度',e.humidity,'%'],[Sun,'室内光照',e.lux,'lx']].map(([Icon,label,value,unit])=><div key={label}><dt><Icon size={17}/>{label}</dt><dd>{value}<small>{unit}</small></dd></div>)}</dl><div className="two"><section className="panel sheet"><h2>环境采样</h2><form onSubmit={async event=>{
    const p=dataOf(event);for(const k of ['indoor','outdoor','humidity','lux','luxThreshold','humidityThreshold'])p[k]=Number(p[k]);p.occupied=p.occupied==='true';p.automatic=p.automatic==='on';await mutate('/environment','PUT',p,'环境样本已保存');}}>
    <div className="fields"><Field label="季节"><select name="season" defaultValue={e.season}>{['spring','summer','autumn','winter'].map(v=><option key={v} value={v}>{word(v)}</option>)}</select></Field>
    <Field label="人体感应"><select name="occupied" defaultValue={String(e.occupied)}><option value="true">有人</option><option value="false">无人</option></select></Field>
    {[['indoor','室内温度 °C',-20,55],['outdoor','室外温度 °C',-45,60],['humidity','相对湿度 %',0,100],['lux','室内光照 lx',0,100000],['luxThreshold','开灯阈值 lx',0,100000],['humidityThreshold','除湿阈值 %',0,100]].map(([k,n,min,max])=><Field key={k} label={n} name={k} type="number" step="any" min={min} max={max} defaultValue={e[k]} required/>)}</div>
    <label className="check"><input type="checkbox" name="automatic" defaultChecked={e.automatic}/>保存时执行环境自适应</label><button className="primary">保存环境样本</button></form></section>
    <section className="panel sheet"><h2>决策依据</h2><p className="muted">最近采样于 {formatTime(e.updatedAt)}。用户手动接管的设备优先。</p><Steps steps={e.decisions}/></section></div></>;
}
export function Logs({home,mutate}){
  return <><section className="panel sheet"><h2>设备命令</h2>{home.commands.length?<div className="table-scroll"><table><thead><tr><th>时间</th><th>设备</th><th>来源</th><th>状态</th><th>回执</th></tr></thead><tbody>{home.commands.map(c=><tr key={c.id}><td>{formatTime(c.time)}</td><td>{c.deviceName}</td><td>{({manual:'手动',language:'管家',scene:'场景',automatic:'自适应'})[c.source]||c.source}</td><td>{word(c.status)}</td><td>{c.message}</td></tr>)}</tbody></table></div>:<p className="muted">还没有设备命令。</p>}</section><Runs {...{home,mutate}}/></>;
}
export function Cleaning({home,mutate,run}){
  const robots=home.items.filter(i=>home.types.find(t=>t.id===i.typeId).mobile);
  const [robot,choose]=useState(home.cleaning?.robotId||robots[0]?.id||''),[room,setRoom]=useState(home.rooms.find(r=>r.id==='bedroom')?.id||home.rooms[0]?.id||''),[preview,setPreview]=useState(null);
  const item=robots.find(r=>r.id===robot)||robots[0],task=home.cleaning?.robotId===item?.id?home.cleaning:null;
  const active=['cleaning','paused','returning'].includes(task?.phase),detail=preview||task;
  const dock=item?.dock||task?.dock;
  const atDock=!dock||Math.hypot(item.x-dock[0],item.y-dock[1])<=.02;
  return <div className="studio-grid"><section className="panel"><div className="sheet"><h2>清扫路线</h2><div className="route-legend" aria-label="清扫路线图例"><span><i/>规划路线</span><span><i/>已走轨迹</span></div></div><Plan home={home} selected={item?.id} readOnly route={detail}/></section>
    <section className="panel side"><h2>清洁任务</h2>{item?<><Field label="机器人"><select value={item.id} onChange={e=>{choose(e.target.value);setPreview(null);}}>{robots.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      <Field label="清扫房间"><select value={room} onChange={e=>{setRoom(e.target.value);setPreview(null);}}>{home.rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
      <div className="battery"><label>电量 <b>{Math.floor(item.state.battery)}%</b><meter value={item.state.battery} min="0" max="100"/></label><small>朝向 {item.rotation}°</small></div><div className="toolrow">
      <button disabled={active||!room} onClick={()=>run(async()=>setPreview(await api('/cleaning/preview','POST',{robotId:item.id,roomId:room})))}>预演路线</button>
      {preview&&!active&&<button className="primary" onClick={async()=>{if(await mutate('/cleaning/start','POST',{robotId:item.id,roomId:room,previewToken:preview.previewToken},'已开始清扫'))setPreview(null);}}>开始清扫</button>}</div>
      {detail&&<p className="receipt">{task&&!preview?word(task.phase)+' · 已覆盖 '+task.covered+' / '+task.total+' 格':'规划 '+detail.total+' 格'}<br/>{detail.message}</p>}
      <div className="toolrow">{(active?(task.phase==='paused'?['resume','return','stop']:['pause','return','stop']):[]).map(a=><button key={a} onClick={()=>mutate('/cleaning/'+a,'POST',{robotId:item.id})}>{({pause:'暂停',resume:'继续',return:'回座',stop:'结束'})[a]}</button>)}
        {!active&&<button disabled={item.connection!=='online'} onClick={()=>mutate('/cleaning/'+(atDock?'recharge':'return'),'POST',{robotId:item.id},atDock?'已充满电':'已开始返航')}>{atDock?'回座后充满':'返回充电座'}</button>}</div></>:<p className="muted">先从模型库布放扫地机器人。</p>}</section></div>;
}
