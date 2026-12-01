import React,{createContext,useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {AirVent,Blinds,Box,CirclePower,Droplets,LampFloor,Plug,RotateCw,Trash2,SquarePen,Disc3,PanelsTopLeft,DoorOpen,House,MoonStar,Workflow,X} from 'lucide-react';
import {api,formatTime,word} from './api.js';

export function ModelArt({type}) {
  if(type.model?.asset)return <img src={'/models/'+type.model.asset+'.webp'} alt="" loading="lazy" draggable="false"/>;
  if(type.model?.preview)return <img src={'/previews/'+type.model.preview+'.webp'} alt="" loading="lazy" draggable="false"/>;
  const Icon=({ac:AirVent,curtain:Blinds,dehumidifier:Droplets,socket:Plug,robot:Disc3,lamp:LampFloor,casement:PanelsTopLeft,transom:PanelsTopLeft,doorframe:DoorOpen})[type.id]||Box;
  return <Icon size={28} strokeWidth={1.35}/>;
}
export function SceneSymbol({scene}){
  const Icon=({home:House,away:DoorOpen,sleep:MoonStar})[scene.id]||Workflow;
  return <Icon className="scene-symbol" size={19} strokeWidth={1.6} aria-hidden="true"/>;
}
export const FeedbackContext=createContext(null);
export function Modal({title,close,children,wide=false}){
  const ref=useRef(null),feedback=useContext(FeedbackContext),titleId=React.useId();
  useLayoutEffect(()=>{
    const d=ref.current,trigger=document.activeElement;
    d.showModal();
    return ()=>{d.close();if(trigger?.isConnected)trigger.focus({preventScroll:true});};
  },[]);
  return <dialog ref={ref} aria-labelledby={titleId} className={wide?'wide':''} onCancel={e=>{e.preventDefault();close();}}>
    <header><h2 id={titleId}>{title}</h2><button className="bare" aria-label="关闭" onClick={close}><X size={19}/></button></header>{children}{feedback?.bad&&<p className="notice danger" role="alert">{feedback.text}</p>}</dialog>;
}
export function Field({label,children,...props}){return <label className="field"><span>{label}</span>{children||<input {...props}/>}</label>;}
export function Badge({children,good=false}){return <span className={'badge '+(good?'good':'')}>{children}</span>;}
export function dataOf(e){e.preventDefault();return Object.fromEntries(new FormData(e.currentTarget));}
export function History({id,updated,restored,type}) {
  const caps=type.capabilities;
  const [metric,setMetric]=useState((caps.find(c=>c.kind==='number')||caps[0]).key);
  const [rows,setRows]=useState(null),[error,setError]=useState(''),[attempt,retry]=useState(0);
  useEffect(()=>{
    let active=true;
    api('/items/'+id+'/history').then(data=>{if(active){setRows(data);setError('');}})
      .catch(()=>{if(active)setError('历史记录加载失败');});
    return ()=>{active=false;};
  },[id,updated,restored,attempt]);
  if(error)return <div className="history"><small role="status">{error}</small> <button className="text" onClick={()=>retry(n=>n+1)}>重试</button></div>;
  if(!rows)return <p className="muted">正在读取状态记录…</p>;

  const cap=caps.find(c=>c.key===metric)||caps[0];
  const samples=rows.filter(r=>r.state[cap.key]!=null).sort((a,b)=>a.time-b.time).slice(-24);
  const options=cap.kind==='boolean'?[false,true]:cap.values;
  const values=samples.map(r=>options?options.indexOf(r.state[cap.key]):r.state[cap.key]);
  const display=value=>cap.kind==='choice'?(cap.labels?.[cap.values.indexOf(value)]||word(value)):word(value);
  const first=samples[0], last=samples.at(-1);
  const low=options?0:Math.min(...values), high=options?options.length-1:Math.max(...values);
  const points=samples.map((r,i)=>({
    x:last.time===first.time?120:5+230*(r.time-first.time)/(last.time-first.time),
    y:high===low?23:39-30*(values[i]-low)/(high-low)
  }));
  const path=points.map(({x,y},i)=>i===0?'M'+x+' '+y:options?'H'+x+'V'+y:'L'+x+' '+y).join(' ');
  return <section className="history" aria-label="状态历史">
    <div className="history-head"><small>状态历史</small><select aria-label="历史指标" value={cap.key} onChange={e=>setMetric(e.target.value)}>
      {caps.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select>
      {last&&<b>{display(last.state[cap.key])}{cap.unit||''}</b>}</div>
    {last?<><svg viewBox="0 0 240 46" role="img" aria-label={cap.label+'历史曲线'}><path d="M4 10H237 M4 38H237" stroke="#d8e3db" strokeDasharray="3 4"/>
      <path d={path} fill="none" stroke="#318675" strokeWidth="2.5"/>
      {points.map(({x,y},i)=><circle key={i} cx={x} cy={y} r="2.6" fill="#318675"><title>{new Date(samples[i].time*1000).toLocaleString('zh-CN')} · {display(samples[i].state[cap.key])}{cap.unit||''}</title></circle>)}</svg>
      <div className="history-times"><span>{formatTime(first.time)}</span><span>{samples.length} 次采样</span>{first.time!==last.time&&<span>{formatTime(last.time)}</span>}</div></>:
      <p className="muted">此指标尚无采样。</p>}
  </section>;
}
function Capability({cap,item,command}){
  const [v,set]=useState(String(item.state[cap.key]??cap.initial)), [dirty,setDirty]=useState(false);
  useEffect(()=>{if(!dirty)set(String(item.state[cap.key]??cap.initial));},[item.state[cap.key],dirty]);
  const change=e=>{set(e.target.value);setDirty(true);};
  return <form className="cap" onSubmit={async e=>{e.preventDefault();const r=await command(cap.key,cap.kind==='number'?Number(v):cap.kind==='boolean'?v==='true':v);if(r?.status==='success')setDirty(false);}}>
    <label>{cap.label} {cap.unit}<span>{cap.kind==='number'?<input aria-label={cap.label} type="number" required step={cap.step||'any'} value={v} min={cap.min} max={cap.max} onChange={change}/>:
      <select aria-label={cap.label} value={v} onChange={change}>{(cap.values||['true','false']).map((key,i)=><option key={key} value={key}>{cap.labels?.[i]||word(key)}</option>)}</select>}</span></label><button>应用</button></form>;
}
function deviceCommand(mutate,item,key,value){
  return mutate('/items/'+item.id+'/commands','POST',{key,value,requestId:crypto.randomUUID()},r=>r.message);
}
export function PowerSwitch({item,mutate,label='设备电源'}){
  const [pending,setPending]=useState(false);
  return <button className={'switch '+(item.state.power?'on':'')} type="button" role="switch" aria-label={label} aria-checked={!!item.state.power} disabled={pending}
    onClick={async()=>{setPending(true);try{await deviceCommand(mutate,item,'power',!item.state.power);}finally{setPending(false);}}}><i/></button>;
}
export function Inspector({home,item,mutate,edit,remove,rotate,inDialog=false}){
  if(!item)return <section className="panel side"><h2>物品详情</h2><p className="muted">点选模型查看属性和设备控制。</p></section>;
  const t=home.types.find(t=>t.id===item.typeId),room=home.rooms.find(r=>r.id===item.roomId);
  const canPower=t.capabilities.some(c=>c.key==='power'),isDevice=t.capabilities.length>0;
  const command=(key,value)=>deviceCommand(mutate,item,key,value);
  const last=home.commands.find(c=>c.itemId===item.id);
  const editButton=<button className="bare" aria-label="编辑物品" onClick={()=>edit(item)}><SquarePen size={17}/></button>;
  return <section className="panel side">{!inDialog&&<div className="spread"><h2>{isDevice?'设备控制':'家具详情'}</h2>{editButton}</div>}
    <div className="selected-model"><span className="art"><ModelArt type={t}/></span><div><strong>{inDialog?room?.name:item.name}</strong><small>{inDialog?t.name:room?.name+' · '+t.name}</small></div>{inDialog&&editButton}</div>
    {isDevice&&<div className="spread"><Badge good={item.connection==='online'}>{({online:'在线',offline:'离线',timeout:'超时模拟'})[item.connection]}</Badge><small>{formatTime(item.updatedAt)} 更新</small></div>}
    {canPower&&<div className="powerrow"><span><CirclePower size={17}/> 电源</span><PowerSwitch {...{item,mutate}}/></div>}
    {t.capabilities.filter(c=>c.key!=='power'&&!c.readOnly).map(c=><Capability key={item.id+c.key} cap={c} item={item} command={command}/>)}
    {t.mobile&&<p>剩余电量 <b>{Math.round(item.state.battery)}%</b></p>}
    {!isDevice&&<dl className="spec"><div><dt>占地尺寸</dt><dd>{t.width} × {t.depth} m</dd></div><div><dt>中心位置</dt><dd>{item.x.toFixed(2)}, {item.y.toFixed(2)} m</dd></div><div><dt>朝向</dt><dd>{Number(item.rotation.toFixed(2))}°</dd></div></dl>}
    {last&&<p className="receipt">{word(last.status)} · {last.message}</p>}
    {isDevice&&<History key={item.id} id={item.id} updated={item.updatedAt} restored={home.backupStatus?.savedAt} type={t}/>}
    <div className="toolrow"><button disabled={!!(t.model?.mount||t.model?.wallMounted)} title={t.model?.mount||t.model?.wallMounted?'此模型的朝向随墙面确定':undefined} onClick={()=>rotate(item)}><RotateCw size={15}/> 旋转</button><button className="bare danger" onClick={()=>remove(item)}><Trash2 size={15}/> 移除</button></div>
  </section>;
}
