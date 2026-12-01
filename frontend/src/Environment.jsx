import React,{useState} from 'react';
import {Droplets,Lightbulb,ListFilter,SlidersHorizontal,Sun,Thermometer,Wind} from 'lucide-react';
import {dataOf,Field,Modal} from './Common.jsx';
import {Steps} from './Editors.jsx';
import {PageHeading} from './Shell.jsx';
import {word} from './api.js';

const metrics={
  indoor:{name:'室内温度',short:'温度',unit:'°C',icon:Thermometer,reference:'室外温度'},
  humidity:{name:'相对湿度',short:'湿度',unit:'%',icon:Droplets,reference:'除湿阈值'},
  lux:{name:'室内光照',short:'光照',unit:'lx',icon:Sun,reference:'开灯阈值'}
};
const stamp=t=>new Date(t*1000).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
const fmt=v=>Number(v.toFixed(2)).toLocaleString('zh-CN',{maximumFractionDigits:2});
function ReadingPlot({env,metric}){
  const m=metrics[metric],other=metric==='indoor'?'outdoor':metric==='humidity'?'humidityThreshold':'luxThreshold';
  const samples=[...(env.samples||[]),{...env,time:env.updatedAt}],count=samples.length;
  const a=samples.map(s=>s[metric]),b=samples.map(s=>metric==='indoor'?s.outdoor:env[other]);
  const minimum=Math.min(...a,...b),maximum=Math.max(...a,...b);
  const range=maximum-minimum,margin=Math.max(metric==='lux'?10:metric==='humidity'?3:1,range*.2);
  const low=metric==='indoor'?Math.floor(minimum-margin):Math.max(0,Math.floor(minimum-margin));
  const high=metric==='humidity'?Math.min(100,Math.ceil(maximum+margin)):Math.ceil(maximum+margin);
  const relative=v=>(v-low)/(high-low||1);
  const start=samples[0].time,end=samples.at(-1).time;
  const xx=(s,i)=>2+96*(end>start?(s.time-start)/(end-start):i/Math.max(1,count-1)),yy=v=>97-94*relative(v);
  const line=values=>values.map((v,i)=>(i?'L':'M')+xx(samples[i],i)+' '+yy(v)).join(' ');
  return <div className="reading-plot"><div className="plot-title"><h2>{m.short}{count>1?'趋势':'对照'}</h2><small>最近 {count} 次采样</small></div>
    {count===1?<div className="reading-comparison">{[[m.name,env[metric]],[m.reference,env[other]]].map(([label,num],i)=><div key={label} className={'comparison-row ref-'+i}>
      <div><span>{label}</span><b>{fmt(num)} <small>{m.unit}</small></b></div><div className="gauge-track" aria-hidden="true"><i style={{left:relative(num)*100+'%'}}/></div>
    </div>)}<div className="gauge-range"><span>{fmt(low)} {m.unit}</span><span>{fmt(high)} {m.unit}</span></div>
    <p className="plot-note">再保存一次采样，即可查看时间趋势。</p></div>:<>
    <div className="plot-legend"><span><i/>{m.name}</span><span><i/>{metric==='indoor'?m.reference:'当前'+m.reference}</span></div>
    <div className="trend-chart"><div className="axis-y"><span>{fmt(high)}</span><span>{m.unit}</span><span>{fmt(low)}</span></div><div className="plot-field">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={m.short+'趋势，'+count+' 次实际采样。最新 '+fmt(a.at(-1))+' '+m.unit}>
        {[4,50,96].map(y=><line className="chart-gridline" key={y} x1="0" x2="100" y1={y} y2={y}/>)}
        <path className="chart-ref" d={line(b)}/><path className="chart-primary" d={line(a)}/>
        {samples.map((s,i)=><path key={i} className="chart-dot" d={'M'+xx(s,i)+' '+yy(a[i])+'h.01'}><title>{stamp(s.time)} · {fmt(a[i])} {m.unit}</title></path>)}
      </svg><div className="axis-x"><span>{stamp(start)}</span><span>{stamp(end)}</span></div></div></div></>}
    {count>1&&<details className="sample-data"><summary>查看采样明细</summary><div className="table-scroll"><table><thead><tr><th>采样时间</th><th>{m.name} ({m.unit})</th>{metric==='indoor'&&<th>室外 (°C)</th>}</tr></thead>
      <tbody>{samples.slice().reverse().map((s,i)=><tr key={i}><td>{stamp(s.time)}</td><td>{fmt(s[metric])}</td>{metric==='indoor'&&<td>{fmt(s.outdoor)}</td>}</tr>)}</tbody></table></div></details>}
  </div>;
}
function SampleEditor({env,mutate,close}){
  const [saving,setSaving]=useState(false);
  return <Modal title="编辑环境采样" close={close}><form onSubmit={async event=>{
    const p=dataOf(event);for(const k of ['indoor','outdoor','humidity','lux','luxThreshold','humidityThreshold'])p[k]=Number(p[k]);
    p.occupied=p.occupied==='true';p.automatic=p.automatic==='on';setSaving(true);
    try{if(await mutate('/environment','PUT',p,'环境样本已保存'))close();}finally{setSaving(false);}
  }}><div className="fields"><Field label="季节"><select name="season" defaultValue={env.season}>{['spring','summer','autumn','winter'].map(v=><option key={v} value={v}>{word(v)}</option>)}</select></Field>
    <Field label="人体感应"><select name="occupied" defaultValue={String(env.occupied)}><option value="true">有人</option><option value="false">无人</option></select></Field>
    {[['indoor','室内温度 °C',-20,55],['outdoor','室外温度 °C',-45,60],['humidity','相对湿度 %',0,100],['lux','室内光照 lx',0,100000],['luxThreshold','开灯阈值 lx',0,100000],['humidityThreshold','除湿阈值 %',0,100]].map(([k,n,min,max])=><Field key={k} label={n} name={k} type="number" step="any" min={min} max={max} defaultValue={env[k]} required/>)}</div>
    <label className="check"><input type="checkbox" name="automatic" defaultChecked={env.automatic}/>保存时执行环境自适应</label><footer><button type="button" onClick={close}>取消</button><button className="primary" disabled={saving}>{saving?'正在保存…':'保存环境样本'}</button></footer></form></Modal>;
}
export default function Environment({home,mutate}){
  const e=home.env,[metric,setMetric]=useState('indoor'),[edit,setEdit]=useState(false);
  return <><PageHeading tab="environment" meta={word(e.season)+' · '+(e.occupied?'家中有人':'家中无人')+' · 最近采样 '+stamp(e.updatedAt)}><button className="primary" onClick={()=>setEdit(true)}><SlidersHorizontal size={16}/>编辑环境采样</button></PageHeading>
    <section className="panel climate-board"><div className="sensor-list" role="group" aria-label="选择环境指标">
      {Object.entries(metrics).map(([k,m])=><button key={k} aria-pressed={metric===k} onClick={()=>setMetric(k)}><span><m.icon size={18}/>{m.name}</span><b>{fmt(e[k])}<small>{m.unit}</small></b></button>)}
    </div><ReadingPlot env={e} metric={metric}/></section>
    <div className="environment-bottom"><section className="panel sheet"><h2>自适应条件</h2>
      {[[Lightbulb,'开灯','lux','luxThreshold','lx','低于'],[Wind,'除湿','humidity','humidityThreshold','%','达到']].map(([Icon,label,k,t,unit,verb])=>{
        const difference=e[k]-e[t],met=k==='lux'?difference<0:difference>=0;
        return <div className="threshold-row" key={k}><Icon size={20}/><div><strong>{label}条件</strong><small>有人且{metrics[k].short}{verb} {fmt(e[t])} {unit}</small></div>
          <span className={met&&e.occupied?'meets':'quiet'}>{!e.occupied?'无人优先':difference===0?'等于阈值':(difference>0?'高出 ':'低于 ')+fmt(Math.abs(difference))+(k==='humidity'?' 个百分点':' lx')}</span></div>;
      })}</section><section className="panel sheet"><div className="spread"><h2>本次决策</h2><span className="plain-status"><i className={e.automatic?'on':''}/>{e.automatic?'已启用自适应':'自适应关闭'}</span></div>
        {e.decisions.length?<Steps steps={e.decisions}/>:<div className="decision-empty"><ListFilter size={21}/><p>{e.automatic?'本次采样没有设备动作。':'本次只记录读数。编辑采样时可启用自适应，查看设备的执行依据。'}</p></div>}</section></div>
    {edit&&<SampleEditor env={e} mutate={mutate} close={()=>setEdit(false)}/>}</>;
}
