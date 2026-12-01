import React,{useState} from 'react';
import {Plus,X} from 'lucide-react';
import {Modal,Field,dataOf} from './Common.jsx';
import {word} from './api.js';
import {roomFinish} from './finishes.js';
import {supportBelow} from './layout.js';

export function RoomEditor({room,finishes,mutate,close,remove}) {
  const current=roomFinish(room||{id:'',name:''},finishes);
  return <Modal title={room?'编辑房间':'添加房间'} close={close}><form onSubmit={async e=>{
    const p=dataOf(e);for(const k of ['x','y','width','depth'])p[k]=Number(p[k]);
    if(await mutate('/rooms'+(room?'/'+room.id:''),room?'PATCH':'POST',p,'房间已保存'))close();}}>
    <Field label="名称" name="name" defaultValue={room?.name} maxLength={48} required/>
    <div className="fields">{[['x','左边界 m',0,12],['y','上边界 m',0,8],['width','宽度 m',4,12],['depth','深度 m',3,8]].map(([k,n,v,max])=>
      <Field key={k} label={n} type="number" name={k} step=".01" min={['width','depth'].includes(k)?.5:0} max={max} defaultValue={room?.[k]??v} required/>)}</div>
    <fieldset className="finish-palette"><legend>地面材质</legend><div>{finishes.map(f=><label key={f.id}>
      <input type="radio" name="floorFinish" value={f.id} defaultChecked={f.id===current.id}/>
      <img src={'/materials/'+f.id+'.webp'} alt=""/><span>{f.name}</span>
    </label>)}</div></fieldset>
    <footer>{room&&<button type="button" className="bare danger" onClick={()=>remove(room)}>删除空房间</button>}<button className="primary">保存房间</button></footer></form></Modal>;
}
export function ItemEditor({item,home,mutate,close,onSelect}) {
  const [tid,typeId]=useState(item?.typeId||home.types[0].id),[rid,roomId]=useState(item?.roomId||home.rooms[0]?.id);
  const [position,setPosition]=useState(null);
  const room=home.rooms.find(r=>r.id===rid), t=home.types.find(t=>t.id===tid);
  if(!room)return <Modal title="添加物品" close={close}><p>请先在建模工作台添加房间。</p></Modal>;
  const at=position||(item?.roomId===rid?item:{x:room.x+room.width/2,y:room.y+room.depth/2});
  const shelf=t.model.layer==='surface'&&supportBelow({...at,roomId:rid,id:item?.id},home);
  return <Modal title={item?'编辑物品':'添加物品'} close={close}><form onSubmit={async e=>{
    const p=dataOf(e);p.typeId=tid;for(const k of ['x','y','rotation'])p[k]=Number(p[k]);
    if('shelfLevel' in p || item?.shelfLevel)p.shelfLevel=p.shelfLevel?Number(p.shelfLevel):null;
    const saved=await mutate('/items'+(item?'/'+item.id:''),item?'PATCH':'POST',p,'物品已保存');
    if(saved){onSelect(saved.id);close();}}}>
    <Field label="物品名称" key={item?.id||tid} name="name" defaultValue={item?.name||t.name} maxLength={48} required/>
    <div className="fields"><Field label="模型类型"><select value={tid} disabled={!!item} onChange={e=>typeId(e.target.value)}>{home.types.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
    <Field label="所属房间"><select name="roomId" value={rid} onChange={e=>{roomId(e.target.value);setPosition(null);}}>{home.rooms.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
    {[['x','横坐标 m',room.x+room.width/2,12],['y','纵坐标 m',room.y+room.depth/2,8],['rotation','朝向 °',item?.rotation??0,360]].map(([k,n,v,max])=>
      <Field key={k==='rotation'?k:k+rid} label={n} name={k} type="number" min="0" max={max} step="any" readOnly={k==='rotation'&&!!(t.model?.mount||t.model?.wallMounted)} defaultValue={item?.roomId===rid?item[k]:v}
        onChange={k==='rotation'?undefined:e=>setPosition({...at,[k]:e.target.valueAsNumber})} required/>)}
    {shelf?.model?.shelfHeights&&<Field label="陈列层板"><select key={shelf.id} name="shelfLevel" defaultValue={shelf.model.shelfHeights[item?.shelfLevel-1]!==undefined?item.shelfLevel:''}>
      <option value="">柜顶 · {shelf.height.toFixed(2)} m</option>{shelf.model.shelfHeights.map((h,i)=><option key={h} value={i+1}>第 {i+1} 层 · {h.toFixed(2)} m</option>)}</select></Field>}
    <Field label="模拟连接"><select name="connection" defaultValue={item?.connection||'online'}><option value="online">在线</option><option value="offline">离线</option><option value="timeout">超时</option></select></Field></div><footer><button className="primary">保存物品</button></footer></form></Modal>;
}
export function WallEditor({wall,mutate,close,remove}){
  return <Modal title="编辑墙段" close={close}><p className="muted">门窗会随墙段移动，并保留沿墙的相对位置。</p>
    <form onSubmit={async e=>{const draft=dataOf(e);for(const k of Object.keys(draft))draft[k]=Number(draft[k]);
      if(await mutate('/walls/'+wall.id,'PATCH',draft,'墙段与附着门窗已保存'))close();}}>
      <div className="fields">{[['x1','起点 X'],['y1','起点 Y'],['x2','终点 X'],['y2','终点 Y']].map(([k,label])=>
        <Field key={k} label={label+' m'} name={k} type="number" min={0} max={k[0]==='x'?12:8} step=".01" defaultValue={wall[k]} required/>)}</div>
      <footer><button type="button" className="bare danger" onClick={remove}>移除墙段</button><button className="primary">保存墙段</button></footer>
    </form></Modal>;
}
export function Steps({steps=[]}){
  return steps.length?<ol className="steps">{steps.map((s,i)=><li key={i}><div><b>{s.name||s.key}</b><span>{s.key&&<>{({power:'电源',brightness:'亮度',target_temp:'设温',position:'开合度',mode:'模式'})[s.key]||s.key} · {'before' in s?word(s.before)+' → ':''}{word(s.value)}</>}{s.delay>0?' · 延时 '+s.delay+' s':''}</span></div>
    <small>{s.reason} {s.status&&s.status!=='pending'?' · '+word(s.status):''} {s.message&&s.message!==s.reason?s.message:''} {s.connection&&s.connection!=='online'?' · 连接异常':''}</small></li>)}</ol>:<p className="muted">没有待执行的动作。</p>;
}
export function SceneEditor({scene,home,mutate,close}) {
  const enabled=home.types.filter(t=>t.capabilities.some(c=>!c.readOnly));
  const fresh=()=>({type:'lamp',room:'',key:'power',value:true,delay:0});
  const [rows,setRows]=useState(scene?.steps.map(s=>({...s}))||[fresh()]);
  const update=(index,data)=>setRows(cur=>cur.map((v,i)=>i===index?{...v,...data}:v));
  function caps(type){return [...enabled.find(t=>t.id===type).capabilities.filter(c=>!c.readOnly),...(type==='ac'?[{key:'comfort',label:'动态舒适温控',kind:'auto',initial:null}]:[])];}
  return <Modal title={scene?'编辑场景':'新建场景'} wide close={close}><form onSubmit={async e=>{const p=dataOf(e);
    if(await mutate('/scenes'+(scene?'/'+scene.id:''),scene?'PUT':'POST',{...p,steps:rows},'场景已保存'))close();}}>
    <div className="fields"><Field label="场景名称" name="name" defaultValue={scene?.name} required maxLength={48}/><Field label="执行条件"><select name="condition" defaultValue={scene?.condition}>
      <option value="any">无条件</option><option value="occupied">家中有人</option><option value="empty">家中无人</option></select></Field></div>
    <Field label="说明" name="description" defaultValue={scene?.description} required maxLength={120}/>
    {rows.map((s,i)=>{const list=caps(s.type), c=list.find(c=>c.key===s.key)||list[0];return <div className="rule" key={i}>
      <Field label={'动作 '+(i+1)}><select value={s.type} onChange={e=>{const t=e.target.value,cap=caps(t)[0];update(i,{type:t,key:cap.key,value:cap.initial});}}>{enabled.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
      <Field label="位置"><select value={s.room||''} onChange={e=>update(i,{room:e.target.value})}><option value="">所有房间</option>{home.rooms.map(r=><option key={r.id}>{r.name}</option>)}</select></Field>
      <Field label="能力"><select value={c.key} onChange={e=>{const cap=list.find(c=>c.key===e.target.value);update(i,{key:cap.key,value:cap.initial});}}>{list.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select></Field>
      <Field label="参数">{c.kind==='auto'?<output>按环境计算</output>:c.kind==='number'?<input type="number" value={s.value??''} min={c.min} max={c.max} step={c.step||'any'} required onChange={e=>update(i,{value:e.target.value===''?'':Number(e.target.value)})}/>:
        <select value={String(s.value)} onChange={e=>update(i,{value:c.kind==='boolean'?e.target.value==='true':e.target.value})}>{(c.values||[true,false]).map((v,j)=><option key={String(v)} value={String(v)}>{c.labels?.[j]||word(v)}</option>)}</select>}</Field>
      <Field label="延时 s"><input type="number" min="0" max="10" step=".1" required value={s.delay??0} onChange={e=>update(i,{delay:Number(e.target.value)})}/></Field>
      <button className="bare" type="button" aria-label="移除动作" disabled={rows.length===1} onClick={()=>setRows(rows.filter((_,j)=>i!==j))}><X size={15}/></button></div>;})}
    <footer><button type="button" disabled={rows.length>=15} onClick={()=>setRows([...rows,fresh()])}><Plus size={15}/>添加动作</button><button className="primary">保存场景</button></footer></form></Modal>;
}
