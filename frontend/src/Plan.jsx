import React, {useId,useRef,useState} from 'react';
import {deviceState} from './api.js';
import {roomFinish} from './finishes.js';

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
    <defs><pattern id={patternId+'-grid'} width=".25" height=".25" patternUnits="userSpaceOnUse"><path d="M .25 0 L 0 0 0 .25" fill="none" stroke="#728f83" strokeWidth=".008" opacity=".27"/></pattern>
      {home.finishes.map(f=><pattern key={f.id} id={patternId+f.id} width="1.2" height="1.2" patternUnits="userSpaceOnUse">
        <rect width="1.2" height="1.2" fill={f.plan}/>
        <path d={({plank:'M0 .3h1.2 M0 .6h1.2 M0 .9h1.2 M0 0h1.2 M.3 0v.3 M.8 .3v.3 M.15 .6v.3 M.65 .9v.3',
          parquet:'M0 0H1.2 M0 .6h1.2 M0 0v1.2 M.6 0v1.2 M.2 0v.6 M.4 0v.6 M.6 .2h.6 M.6 .4h.6 M0 .8h.6 M0 1h.6 M.8 .6v.6 M1 .6v.6',
          tile:'M0 1.2V0h1.2 M.6 0v1.2 M0 .6h1.2',terrazzo:'M.12 .18l.035 .018 M.62 .60l.05 -.025 M1 .92l.04 .01'})[f.pattern]}
          fill="none" stroke={f.grain} opacity=".28" strokeWidth={f.pattern==='terrazzo'?'.037':'.012'}/>
      </pattern>)}</defs>
    <rect width="12" height="8" fill="#f5f4e9"/>
    {home.rooms.map(r=><g key={r.id} opacity={!focus||focus===r.id?1:.5}><rect x={r.x} y={r.y} width={r.width} height={r.depth} fill={'url(#'+patternId+roomFinish(r,home.finishes).id+')'}/>
      <text x={r.x+.19} y={r.y+.39} fontSize=".225" fill="#355849">{r.name}</text></g>)}
    <rect width="12" height="8" fill={'url(#'+patternId+'-grid)'} pointerEvents="none"/>
    <text x="6" y="-.24" textAnchor="middle" fill="#6a8175" fontSize=".17">12.00 m</text><text x="-.15" y="4" transform="rotate(-90 -.15 4)" textAnchor="middle" fill="#6a8175" fontSize=".17">8.00 m</text>
    {home.walls.map(w=><g key={w.id} data-wall={w.id}><title>编辑墙段</title><line {...{x1:w.x1,y1:w.y1,x2:w.x2,y2:w.y2}} stroke="transparent" strokeWidth=".26"/>
      <line {...{x1:w.x1,y1:w.y1,x2:w.x2,y2:w.y2}} stroke="#486158" strokeWidth=".075" strokeLinecap="round"/></g>)}
    {[...home.items].sort((a,b)=>Number(home.types.find(t=>t.id===b.typeId)?.model?.layer==='floor')-Number(home.types.find(t=>t.id===a.typeId)?.model?.layer==='floor')).map(item=>{const t=home.types.find(t=>t.id===item.typeId),isDevice=!!t.capabilities.length;
      return <g data-item={item.id} key={item.id} transform={'translate('+(ghost?.id===item.id?ghost.x:item.x)+' '+(ghost?.id===item.id?ghost.y:item.y)+')'}
        role={onPick?'button':undefined} tabIndex={onPick?0:-1} aria-label={item.name} onKeyDown={e=>{if(onPick&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onPick(item.id);}}}>
        <title>{item.name} · {deviceState(item,t)}</title><g transform={'rotate('+item.rotation+')'}><rect x={-t.width/2} y={-t.depth/2} width={t.width} height={t.depth} rx=".07"
          fill={t.model?.mount?'#f4f5ea':t.color} fillOpacity={t.model?.layer==='floor'?.25:1} stroke={selected===item.id?'#006b52':'#83968b'} strokeWidth={selected===item.id?.075:.027}/>
          {t.model?.mount==='window'&&<path d={`M${-t.width/2} -.035h${t.width} M${-t.width/2} .035h${t.width} M0 -.085v.17`} stroke="#41665e" strokeWidth=".022" fill="none"/>}
          {t.model?.mount==='door'&&<path d={`M${-t.width/2} -.10v.20 M${t.width/2} -.10v.20`} stroke="#745f42" strokeWidth=".065"/>}</g>
        {isDevice&&<circle r=".10" fill={item.connection!=='online'?'#b95e49':item.state.power===false?'#62786f':'#148b6b'}/>}</g>;
    })}
    {route?.route&&<polyline points={route.route.map(p=>p.join(',')).join(' ')} fill="none" stroke="#dc9547" strokeWidth=".04" strokeDasharray=".09 .09" pointerEvents="none"/>}
    {route?.trace&&<polyline points={route.trace.map(p=>p.join(',')).join(' ')} fill="none" stroke="#078e74" strokeWidth=".065" pointerEvents="none"/>}
    {anchor&&<circle cx={anchor.x} cy={anchor.y} r=".11" fill="#b36236"/>}
  </svg>;
}
