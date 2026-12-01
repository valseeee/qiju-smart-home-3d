import React,{useEffect,useRef,useState} from 'react';
import {ArrowDownToLine,ArrowUpFromLine,ChevronRight,Plus,Search,SlidersHorizontal} from 'lucide-react';
import {Inspector,Modal,ModelArt,PowerSwitch} from './Common.jsx';
import {PageHeading} from './Shell.jsx';
import {download,deviceState} from './api.js';

export default function Inventory({home,selected,select,editItem,removeItem,rotate,mutate,run}){
  const [query,setQuery]=useState(''),[room,setRoom]=useState(''),[category,setCategory]=useState(''),[group,setGroup]=useState('all');
  const [opened,setOpened]=useState(''),[small,setSmall]=useState(()=>matchMedia('(max-width:850px)').matches);
  const file=useRef(null);
  useEffect(()=>{
    const screen=matchMedia('(max-width:850px)');
    const resize=()=>{setSmall(screen.matches);if(!screen.matches)setOpened('');};
    screen.addEventListener('change',resize);return()=>screen.removeEventListener('change',resize);
  },[]);
  const types=new Map(home.types.map(t=>[t.id,t])),rooms=new Map(home.rooms.map(r=>[r.id,r.name]));
  const devices=home.items.filter(i=>types.get(i.typeId).capabilities.length);
  const rows=home.items.filter(i=>{
    const t=types.get(i.typeId),device=!!t.capabilities.length;
    return (!room||room===i.roomId)&&(!category||category===t.category)&&
      (group==='all'||(group==='devices')===device)&&i.name.includes(query.trim());
  });
  const current=rows.find(i=>i.id===selected)||rows[0],mobileItem=home.items.find(i=>i.id===opened);
  function inspect(item){select(item.id);if(small)setOpened(item.id);}
  const inspector={home,mutate,rotate,edit:i=>{setOpened('');editItem(i);},remove:i=>{setOpened('');removeItem(i);}};
  return <><PageHeading tab="items" meta={home.rooms.length+' 个空间 · '+devices.filter(i=>i.connection==='online').length+' 台设备在线'}>
    <button onClick={()=>file.current.click()}><ArrowUpFromLine size={16}/>导入</button>
    <button onClick={()=>download({items:home.items},'栖居物品.json')}><ArrowDownToLine size={16}/>导出</button>
    <button className="primary" onClick={()=>editItem(null)}><Plus size={16}/>添加物品</button>
  </PageHeading>
  <input ref={file} hidden type="file" accept=".json" onChange={e=>{
    const f=e.target.files[0];e.target.value='';if(f)run(async()=>{
      if(f.size>1048576)throw Error('请将物品文件拆分到 1 MiB 以内。');
      await mutate('/items/import','POST',JSON.parse(await f.text()),r=>'已新增 '+r.count+' 件，保留已有 '+r.skipped+' 件');
    });
  }}/>
  <div className="inventory-layout"><section className="panel catalogue" aria-label="物品清单">
    <div className="catalogue-tabs" role="group" aria-label="物品范围">
      {[['all','全部物品',home.items.length],['devices','智能设备',devices.length],['furniture','家具陈设',home.items.length-devices.length]].map(([id,name,count])=>
        <button key={id} aria-pressed={group===id} onClick={()=>setGroup(id)}>{name}<span>{count}</span></button>)}
    </div>
    <div className="catalogue-filters"><label className="search"><Search size={17}/><input aria-label="搜索物品名称" placeholder="搜索物品名称" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <select aria-label="按房间筛选" value={room} onChange={e=>setRoom(e.target.value)}><option value="">全部房间</option>{home.rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>
      <select aria-label="按类别筛选" value={category} onChange={e=>setCategory(e.target.value)}><option value="">全部类别</option>{[...new Set(home.types.map(t=>t.category))].map(n=><option key={n}>{n}</option>)}</select>
    </div>
    <div className="catalogue-list"><table><thead><tr><th scope="col">物品</th><th scope="col" className="room-col">所在空间</th><th scope="col">当前状态</th><th scope="col" className="power-col">控制</th></tr></thead>
      <tbody>{rows.map(i=>{
        const t=types.get(i.typeId),device=!!t.capabilities.length,power=t.capabilities.some(c=>c.key==='power');
        return <tr key={i.id} className={current?.id===i.id?'is-current':''}>
          <td><button className="table-item" aria-pressed={current?.id===i.id} onClick={()=>inspect(i)}><span className="item-art"><ModelArt type={t}/></span>
            <span><strong>{i.name}</strong><small><span className="mobile-room">{rooms.get(i.roomId)} · </span>{t.category}</small></span></button></td>
          <td className="room-col">{rooms.get(i.roomId)}</td>
          <td>{device?<span className={'item-state '+(i.connection!=='online'?'issue':i.state.power===false?'idle':'live')}><i/>{deviceState(i,t)}</span>:<span className="quiet">陈设</span>}</td>
          <td className="power-col">{power?<PowerSwitch item={i} mutate={mutate} label={i.name+'电源'}/>:<button className="row-detail" aria-label={'查看'+i.name} onClick={()=>inspect(i)}><ChevronRight size={17}/></button>}</td>
        </tr>;
      })}</tbody></table></div>
    {!rows.length&&<div className="list-empty"><Search size={22}/><strong>没有匹配的物品</strong>{query||room||category||group!=='all'?<button className="text" onClick={()=>{setGroup('all');setQuery('');setRoom('');setCategory('');}}>清除筛选</button>:<button className="text" onClick={()=>editItem(null)}>添加第一件物品</button>}</div>}
    <footer className="list-total" aria-live="polite">{rows.length} 件物品</footer>
  </section>
  {!small&&<aside className="device-inspector">{current?<Inspector key={current.id} item={current} {...inspector}/>:<div className="panel sheet inspector-empty"><SlidersHorizontal size={23}/><p>选择清单中的物品查看详情。</p></div>}</aside>}
  </div>
  {small&&mobileItem&&<Modal title={mobileItem.name} close={()=>setOpened('')}><div className="device-inspector mobile-inspector"><Inspector key={mobileItem.id} item={mobileItem} inDialog {...inspector}/></div></Modal>}</>;
}
