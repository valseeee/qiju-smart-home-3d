import React, {useId,useRef,useState} from 'react';
import {deviceState} from './api.js';
import {roomFinish} from './finishes.js';

function FurnitureDrawing({type}){
  const asset=type.model.asset||type.model.device||'';
  let drawing;
  if(/^bed(Double|Single|Bunk)/.test(asset)){
    drawing=<><rect x="7" y="7" width="86" height="86" rx="4"/><rect x="11" y="63" width={asset==='bedSingle'?78:35} height="23" rx="5"/>
      {asset!=='bedSingle'&&<rect x="54" y="63" width="34" height="23" rx="5"/>}<path d="M8 56h84"/></>;
  }else if(/^lounge(Chair|Sofa)/.test(asset)){
    drawing=<><path d="M9 12v74h82V12M17 13v54h66V13M17 70h66"/>{/^loungeSofa/.test(asset)&&<path d="M50 14v51"/>}</>;
  }else if(/^kitchenStove/.test(asset)){
    drawing=<>{[[26,25],[72,25],[26,71],[72,71]].map(([x,y])=><circle key={x+','+y} cx={x} cy={y} r="13"/>)}</>;
  }else if(/Sink|^bathtub|^shower|^toilet/.test(asset)){
    drawing=asset==='shower'?<path d="M8 8h84v84H8z M12 12l76 76 M88 12 12 88"/>:
      <><rect x="13" y="14" width="74" height="70" rx={asset==='toilet'?29:15}/><circle cx="50" cy="32" r="3"/></>;
  }else if(/^(chair|benchCushion)/.test(asset)){
    drawing=<><rect x="12" y="13" width="76" height="72" rx="9"/><path d="M13 75h74"/></>;
  }else if(/^rug/.test(asset)){
    drawing=<rect x="4" y="6" width="92" height="88" rx={/Round/.test(asset)?34:3} strokeDasharray="3 2"/>;
  }
  if(!drawing)return null;
  return <svg x={-type.width/2} y={-type.depth/2} width={type.width} height={type.depth} viewBox="0 0 100 100" preserveAspectRatio="none" pointerEvents="none" aria-hidden="true">
    <g fill="none" stroke="#786c59" opacity=".76" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{drawing}</g></svg>;
}

export default function Plan({home,selected,anchor,tool,onPick,onPoint,onMove,onWall,route,focus,readOnly=false}) {
  const svg=useRef(null), pointer=useRef(null), [ghost,setGhost]=useState(null);
  const patternId=useId();
  function coords(e){
    const p=svg.current.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
    return p.matrixTransform(svg.current.getScreenCTM().inverse());
  }
  function down(e){
    if(e.button!==0)return;
    const p=coords(e), item=e.target.closest('[data-item]')?.dataset.item;
    if(readOnly){if(item)onPick?.(item);return;}
    if(tool==='place'||tool==='wall'){onPoint(p.x,p.y);return;}
    if(tool==='move'&&item!==selected){onMove(p.x,p.y);return;}
    if(item){
      const it=home.items.find(i=>i.id===item);onPick(item);
      pointer.current={id:item,x:e.clientX,y:e.clientY,dx:it.x-p.x,dy:it.y-p.y};svg.current.setPointerCapture(e.pointerId);
    }else if(e.target.closest('[data-wall]'))onWall?.(e.target.closest('[data-wall]').dataset.wall);
  }
  function moving(e){const d=pointer.current;if(!d||Math.hypot(e.clientX-d.x,e.clientY-d.y)<4)return;
    const p=coords(e);setGhost({id:d.id,x:p.x+d.dx,y:p.y+d.dy});}
  function up(e){const d=pointer.current;if(d&&Math.hypot(e.clientX-d.x,e.clientY-d.y)>=4){const p=coords(e);onMove(p.x+d.dx,p.y+d.dy,d.id);}
    pointer.current=null;setGhost(null);}
  return <svg ref={svg} className="plan-view" viewBox="-0.55 -0.63 13.1 9.22" role="group" aria-label="户型平面图"
    onPointerDown={down} onPointerMove={moving} onPointerUp={up} onPointerCancel={()=>{pointer.current=null;setGhost(null);}}>
    <defs><pattern id={patternId+'-grid'} width=".25" height=".25" patternUnits="userSpaceOnUse"><path d="M .25 0 L 0 0 0 .25" fill="none" stroke="#8a806f" strokeWidth=".008" opacity=".2"/></pattern>
      {home.finishes.map(f=><pattern key={f.id} id={patternId+f.id} width="1.2" height="1.2" patternUnits="userSpaceOnUse">
        <rect width="1.2" height="1.2" fill={f.plan}/>
        <path d={({plank:'M0 .3h1.2 M0 .6h1.2 M0 .9h1.2 M0 0h1.2 M.3 0v.3 M.8 .3v.3 M.15 .6v.3 M.65 .9v.3',
          parquet:'M0 0H1.2 M0 .6h1.2 M0 0v1.2 M.6 0v1.2 M.2 0v.6 M.4 0v.6 M.6 .2h.6 M.6 .4h.6 M0 .8h.6 M0 1h.6 M.8 .6v.6 M1 .6v.6',
          tile:'M0 1.2V0h1.2 M.6 0v1.2 M0 .6h1.2',terrazzo:'M.12 .18l.035 .018 M.62 .60l.05 -.025 M1 .92l.04 .01'})[f.pattern]}
          fill="none" stroke={f.grain} opacity=".28" strokeWidth={f.pattern==='terrazzo'?'.037':'.012'}/>
      </pattern>)}</defs>
    <rect width="12" height="8" fill="#f5f1e7"/>
    {home.rooms.map(r=><g key={r.id} opacity={!focus||focus===r.id?1:.5}><rect x={r.x} y={r.y} width={r.width} height={r.depth} fill={'url(#'+patternId+roomFinish(r,home.finishes).id+')'}/>
      <text x={r.x+.19} y={r.y+.39} fontSize=".225" fill="#355849">{r.name}</text></g>)}
    <rect width="12" height="8" fill={'url(#'+patternId+'-grid)'} pointerEvents="none"/>
    <text x="6" y="-.24" textAnchor="middle" fill="#6a8175" fontSize=".17">12.00 m</text><text x="-.15" y="4" transform="rotate(-90 -.15 4)" textAnchor="middle" fill="#6a8175" fontSize=".17">8.00 m</text>
    {home.walls.map(w=><g key={w.id} data-wall={w.id}><title>编辑墙段</title><line {...{x1:w.x1,y1:w.y1,x2:w.x2,y2:w.y2}} stroke="transparent" strokeWidth=".26"/>
      <line {...{x1:w.x1,y1:w.y1,x2:w.x2,y2:w.y2}} stroke="#5a584c" strokeWidth=".075" strokeLinecap="round"/></g>)}
    {[...home.items].sort((a,b)=>Number(home.types.find(t=>t.id===b.typeId)?.model?.layer==='floor')-Number(home.types.find(t=>t.id===a.typeId)?.model?.layer==='floor')).map(item=>{const t=home.types.find(t=>t.id===item.typeId),isDevice=!!t.capabilities.length;
      return <g data-item={item.id} key={item.id} transform={'translate('+(ghost?.id===item.id?ghost.x:item.x)+' '+(ghost?.id===item.id?ghost.y:item.y)+')'}
        role={onPick?'button':undefined} tabIndex={onPick?0:-1} aria-label={item.name} onKeyDown={e=>{if(onPick&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onPick(item.id);}}}>
        <title>{item.name} · {deviceState(item,t)}</title><g transform={'rotate('+item.rotation+')'}><rect x={-t.width/2} y={-t.depth/2} width={t.width} height={t.depth} rx=".07"
          fill={t.model?.mount?'#f7f2e7':t.color} fillOpacity={t.model?.layer==='floor'?.26:.69} stroke={selected===item.id?'#9b4c30':'#8b806d'} strokeWidth={selected===item.id?.075:.027}/>
          <FurnitureDrawing type={t}/>
          {t.model?.mount==='window'&&<path d={`M${-t.width/2} -.035h${t.width} M${-t.width/2} .035h${t.width} M0 -.085v.17`} stroke="#41665e" strokeWidth=".022" fill="none"/>}
          {t.model?.mount==='door'&&<path d={`M${-t.width/2} -.10v.20 M${t.width/2} -.10v.20`} stroke="#745f42" strokeWidth=".065"/>}</g>
        {isDevice&&<circle r=".10" fill={item.connection!=='online'?'#b95e49':item.state.power===false?'#62786f':'#148b6b'}/>}</g>;
    })}
    {route?.route&&<polyline points={route.route.map(p=>p.join(',')).join(' ')} fill="none" stroke="#dc9547" strokeWidth=".04" strokeDasharray=".09 .09" pointerEvents="none"/>}
    {route?.trace&&<polyline points={route.trace.map(p=>p.join(',')).join(' ')} fill="none" stroke="#078e74" strokeWidth=".065" pointerEvents="none"/>}
    {anchor&&<circle cx={anchor.x} cy={anchor.y} r=".11" fill="#b36236"/>}
  </svg>;
}
