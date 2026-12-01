import React,{useState} from 'react';
import {ArrowUpRight,ChevronRight,MapPin,Plus,SquarePen,Timer} from 'lucide-react';
import {ModelArt,SceneSymbol} from './Common.jsx';
import {PageHeading} from './Shell.jsx';
import {Runs} from './Pages.jsx';
import {word} from './api.js';

const conditions={any:'无条件',occupied:'家中有人',empty:'家中无人'};
function ruleValue(step,type){
  if(step.key==='comfort')return '按环境调温';
  const cap=type?.capabilities.find(c=>c.key===step.key);
  if(!cap)return word(step.value);
  if(cap.kind==='boolean')return (step.value?'开启':'关闭')+(step.key==='power'?'电源':cap.label);
  const value=cap.labels?.[cap.values?.indexOf(step.value)]??word(step.value);
  return cap.label+' '+value+(cap.unit?' '+cap.unit:'');
}

function RoomCoverage({rooms,items}){
  const touched=new Set(items.map(i=>i.roomId)),names=rooms.filter(r=>touched.has(r.id)).map(r=>r.name);
  const x=rooms.length?Math.min(...rooms.map(r=>r.x)):0,y=rooms.length?Math.min(...rooms.map(r=>r.y)):0;
  const right=rooms.length?Math.max(...rooms.map(r=>r.x+r.width)):12,bottom=rooms.length?Math.max(...rooms.map(r=>r.y+r.depth)):8;
  return <figure className="coverage"><figcaption><MapPin size={15}/>场景覆盖<span>{touched.size} 个空间 · {items.length} 台设备</span></figcaption>
    <svg viewBox={[x-.16,y-.16,right-x+.32,bottom-y+.32].join(' ')} role="img" aria-label={'场景覆盖户型，'+(names.join('、')||'没有匹配的设备')}>
      {rooms.map(r=>{
        const limit=Math.max(1,Math.floor((r.width-.18)/.60));
        return <g key={r.id} className={touched.has(r.id)?'in-scene':'outside-scene'}><rect x={r.x} y={r.y} width={r.width} height={r.depth}/>
          {r.width>1.25&&r.depth>.70&&<text x={r.x+r.width/2} y={r.y+r.depth/2} dy=".17">{r.name.length>limit?r.name.slice(0,limit-1)+'…':r.name}</text>}</g>;
      })}
      {items.map(i=><circle key={i.id} cx={i.x} cy={i.y} r=".11"><title>{i.name}</title></circle>)}
    </svg><p className="covered-rooms">{names.length?names.join(' · '):'没有匹配的设备'}</p>
  </figure>;
}
function SceneDetail({scene,home,showScene,editScene}){
  const [focus,setFocus]=useState(null);
  const rooms=new Map(home.rooms.map(r=>[r.id,r.name]));
  const steps=scene.steps,chosen=focus!=null&&focus<steps.length?focus:null;
  const active=chosen==null?steps:[steps[chosen]];
  const matches=home.items.filter(i=>active.some(r=>r.type===i.typeId&&(!r.room||r.room===rooms.get(i.roomId))));
  return <section className="panel scene-detail" aria-label="场景编排">
    <div className="scene-overview"><div className="scene-summary"><span className="scene-large-symbol"><SceneSymbol scene={scene}/></span>
      <h2>{scene.name}</h2><p>{scene.description}</p>
      <dl className="scene-facts"><div><dt>执行条件</dt><dd>{conditions[scene.condition]}</dd></div><div><dt>编排动作</dt><dd>{steps.length} 项</dd></div></dl>
      <div className="toolrow"><button className="primary" onClick={()=>showScene(scene)}>预览与执行<ArrowUpRight size={16}/></button><button onClick={()=>editScene(scene)}><SquarePen size={15}/>编辑</button></div>
    </div><RoomCoverage rooms={home.rooms} items={matches}/></div>
    <div className="sequence-heading"><h3>动作顺序</h3>{chosen!=null?<button className="text" onClick={()=>setFocus(null)}>显示全部覆盖</button>:<small>点选动作查看覆盖范围</small>}</div>
    <ol className="rule-sequence">{steps.map((step,i)=>{
      const type=home.types.find(t=>t.id===step.type);
      return <li key={i}><button aria-pressed={chosen===i} onClick={()=>setFocus(chosen===i?null:i)}>
        <span className="rule-num">{String(i+1).padStart(2,'0')}</span>{type&&<span className="rule-art"><ModelArt type={type}/></span>}
        <span className="rule-object"><b>{type?.name||step.type}</b><small>{step.room||'全部房间'}</small></span>
        <span className="rule-value">{ruleValue(step,type)}</span><span className="rule-time"><Timer size={13}/>{step.delay>0?step.delay+' 秒':'即时'}</span>
      </button></li>;})}</ol>
  </section>;
}
export default function Scenes({home,editScene,showScene,mutate}){
  const [id,setId]=useState(''),scene=home.scenes.find(s=>s.id===id)||home.scenes[0];
  return <><PageHeading tab="scenes" meta={home.scenes.length+' 个家庭场景 · 执行前可预览每台设备的变化'}><button className="primary" onClick={()=>editScene(null)}><Plus size={16}/>新建场景</button></PageHeading>
    {scene?<div className="scene-layout"><section className="panel scene-index"><h2>我的场景</h2><div role="group" aria-label="选择场景">
      {home.scenes.map(s=><button key={s.id} aria-pressed={s.id===scene.id} onClick={()=>setId(s.id)}><SceneSymbol scene={s}/><span><b>{s.name}</b><small>{s.steps.length} 项动作</small></span><ChevronRight size={16}/></button>)}
    </div></section><SceneDetail key={scene.id} {...{scene,home,showScene,editScene}}/></div>:<section className="panel sheet"><p className="empty">新建场景后，可以在这里编排动作、预演和执行。</p></section>}
    <Runs {...{home,mutate}}/></>;
}
