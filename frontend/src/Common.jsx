import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {AirVent,Blinds,Box,CirclePower,Droplets,LampFloor,Plug,RotateCw,Trash2,SquarePen,Disc3,PanelsTopLeft,DoorOpen,X} from 'lucide-react';
import {api,formatTime,word} from './api.js';

export function ModelArt({type}) {
  if(type.model?.asset)return <img src={'/models/'+type.model.asset+'.webp'} alt="" loading="lazy" draggable="false"/>;
  const Icon=({ac:AirVent,curtain:Blinds,dehumidifier:Droplets,socket:Plug,robot:Disc3,lamp:LampFloor,casement:PanelsTopLeft,transom:PanelsTopLeft,doorframe:DoorOpen})[type.id]||Box;
  return <Icon size={28} strokeWidth={1.35}/>;
}
export const FeedbackContext=createContext(null);
export function Modal({title,close,children,wide=false}){
  const ref=useRef(null),feedback=useContext(FeedbackContext);
  useEffect(()=>{const d=ref.current;d.showModal();return ()=>d.close();},[]);
  return <dialog ref={ref} className={wide?'wide':''} onCancel={e=>{e.preventDefault();close();}}>
    <header><h2>{title}</h2><button className="bare" aria-label="关闭" onClick={close}><X size={19}/></button></header>{children}{feedback?.bad&&<p className="notice danger" role="alert">{feedback.text}</p>}</dialog>;
}
export function Field({label,children,...props}){return <label className="field"><span>{label}</span>{children||<input {...props}/>}</label>;}
export function Badge({children,good=false}){return <span className={'badge '+(good?'good':'')}>{children}</span>;}
export function dataOf(e){e.preventDefault();return Object.fromEntries(new FormData(e.currentTarget));}
export function History({id,updated}) {
  const [rows,setRows]=useState([]);
  useEffect(()=>{let alive=true;setRows([]);api('/items/'+id+'/history').then(v=>{if(alive)setRows(v);}).catch(()=>{});
    return ()=>{alive=false;};},[id,updated]);
  if(!rows.length)return <p className="muted">尚无状态采样。</p>;
  const last=rows[rows.length-1], key=Object.keys(last.state).find(k=>typeof last.state[k]==='number')||Object.keys(last.state)[0];
  if(!key)return null;
  const pts=rows.slice(-24).map(r=>Number(r.state[key])).filter(Number.isFinite);
  if(!pts.length)return null;
  const min=Math.min(...pts),max=Math.max(...pts), y=n=>39-30*(n-min)/Math.max(1,max-min);
  const xy=pts.map((n,i)=>[(pts.length===1?120:5+230*i/(pts.length-1)),y(n)]);
  return <div className="history"><div className="spread"><small>状态历史 · {({brightness:'亮度',target_temp:'温度',position:'开合度',battery:'电量',power:'电源'})[key]||key}</small><b>{pts.at(-1)}</b></div>
    <svg viewBox="0 0 240 46" aria-label="最近状态曲线"><path d="M4 10H237 M4 38H237" stroke="#d8e3db" strokeDasharray="3 4"/><polyline fill="none" stroke="#318675" strokeWidth="2.5" points={xy.map(p=>p.join(',')).join(' ')}/>
    {xy.map(([x,cy],i)=><circle key={i} cx={x} cy={cy} r="2.7" fill="#318675"/>)}</svg></div>;
}
function Capability({cap,item,command}){
  const [v,set]=useState(String(item.state[cap.key]??cap.initial)), [dirty,setDirty]=useState(false);
  useEffect(()=>{if(!dirty)set(String(item.state[cap.key]??cap.initial));},[item.state[cap.key],dirty]);
  const change=e=>{set(e.target.value);setDirty(true);};
  return <form className="cap" onSubmit={async e=>{e.preventDefault();const r=await command(cap.key,cap.kind==='number'?Number(v):cap.kind==='boolean'?v==='true':v);if(r?.status==='success')setDirty(false);}}>
    <label>{cap.label} {cap.unit}<span>{cap.kind==='number'?<input aria-label={cap.label} type="number" required value={v} min={cap.min} max={cap.max} onChange={change}/>:
      <select aria-label={cap.label} value={v} onChange={change}>{(cap.values||['true','false']).map((key,i)=><option key={key} value={key}>{cap.labels?.[i]||word(key)}</option>)}</select>}</span></label><button>应用</button></form>;
}
export function Inspector({home,item,mutate,edit,remove,rotate}){
  if(!item)return <section className="panel side"><h2>物品详情</h2><p className="muted">点选模型查看属性和设备控制。</p></section>;
  const t=home.types.find(t=>t.id===item.typeId),room=home.rooms.find(r=>r.id===item.roomId);
  const canPower=t.capabilities.some(c=>c.key==='power'),isDevice=t.capabilities.length>0;
  const command=(key,value)=>mutate('/items/'+item.id+'/commands','POST',{key,value,requestId:crypto.randomUUID()},r=>r.message);
  const last=home.commands.find(c=>c.itemId===item.id);
  return <section className="panel side"><div className="spread"><h2>{isDevice?'设备控制':'家具详情'}</h2><button className="bare" aria-label="编辑物品" onClick={()=>edit(item)}><SquarePen size={17}/></button></div>
    <div className="selected-model"><span className="art"><ModelArt type={t}/></span><div><strong>{item.name}</strong><small>{room?.name} · {t.name}</small></div></div>
    {isDevice&&<div className="spread"><Badge good={item.connection==='online'}>{({online:'在线',offline:'离线',timeout:'超时模拟'})[item.connection]}</Badge><small>{formatTime(item.updatedAt)} 更新</small></div>}
    {canPower&&<div className="powerrow"><span><CirclePower size={17}/> 电源</span><button className={'switch '+(item.state.power?'on':'')} role="switch" aria-label="设备电源" aria-checked={!!item.state.power} onClick={()=>command('power',!item.state.power)}><i/></button></div>}
    {t.capabilities.filter(c=>c.key!=='power'&&!c.readOnly).map(c=><Capability key={item.id+c.key} cap={c} item={item} command={command}/>)}
    {t.mobile&&<p>剩余电量 <b>{Math.round(item.state.battery)}%</b></p>}
    {!isDevice&&<dl className="spec"><div><dt>占地尺寸</dt><dd>{t.width} × {t.depth} m</dd></div><div><dt>中心位置</dt><dd>{item.x.toFixed(2)}, {item.y.toFixed(2)} m</dd></div><div><dt>朝向</dt><dd>{Number(item.rotation.toFixed(2))}°</dd></div></dl>}
    {last&&<p className="receipt">{word(last.status)} · {last.message}</p>}
    {isDevice&&<History id={item.id} updated={item.updatedAt}/>}
    <div className="toolrow"><button disabled={!!t.model?.mount} title={t.model?.mount?'门窗随墙段确定朝向':undefined} onClick={()=>rotate(item)}><RotateCw size={15}/> 旋转</button><button className="bare danger" onClick={()=>remove(item)}><Trash2 size={15}/> 移除</button></div>
  </section>;
}
