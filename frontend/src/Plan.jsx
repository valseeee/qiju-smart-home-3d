import React, {useRef,useState} from 'react';
import {deviceState} from './api.js';

export default function Plan({home,selected,anchor,tool,onPick,onPoint,onMove,onWall,route,focus,readOnly=false}) {
  const svg=useRef(null), pointer=useRef(null), [ghost,setGhost]=useState(null);
  function coords(e){
    const p=svg.current.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
    return p.matrixTransform(svg.current.getScreenCTM().inverse());
  }
  function down(e){
    if(readOnly||e.button!==0)return;
    const p=coords(e), item=e.target.closest('[data-item]')?.dataset.item;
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
    <defs><pattern id="plan-grid" width=".25" height=".25" patternUnits="userSpaceOnUse"><path d="M .25 0 L 0 0 0 .25" fill="none" stroke="#728f83" strokeWidth=".009" opacity=".35"/></pattern></defs>
    <rect width="12" height="8" fill="#f5f4e9"/>
    {home.rooms.map(r=><g key={r.id} opacity={!focus||focus===r.id?1:.5}><rect x={r.x} y={r.y} width={r.width} height={r.depth} fill={r.color}/>
      <text x={r.x+.19} y={r.y+.39} fontSize=".225" fill="#355849">{r.name}</text></g>)}
    <rect width="12" height="8" fill="url(#plan-grid)" pointerEvents="none"/>
    <text x="6" y="-.24" textAnchor="middle" fill="#6a8175" fontSize=".17">12.00 m</text><text x="-.15" y="4" transform="rotate(-90 -.15 4)" textAnchor="middle" fill="#6a8175" fontSize=".17">8.00 m</text>
    {home.walls.map(w=><g key={w.id} data-wall={w.id}><title>编辑墙段</title><line {...{x1:w.x1,y1:w.y1,x2:w.x2,y2:w.y2}} stroke="transparent" strokeWidth=".26"/>
      <line {...{x1:w.x1,y1:w.y1,x2:w.x2,y2:w.y2}} stroke="#486158" strokeWidth=".075" strokeLinecap="round"/></g>)}
    {[...home.items].sort((a,b)=>Number(home.types.find(t=>t.id===b.typeId)?.model?.layer==='floor')-Number(home.types.find(t=>t.id===a.typeId)?.model?.layer==='floor')).map(item=>{const t=home.types.find(t=>t.id===item.typeId),isDevice=!!t.capabilities.length;
      return <g data-item={item.id} key={item.id} transform={'translate('+(ghost?.id===item.id?ghost.x:item.x)+' '+(ghost?.id===item.id?ghost.y:item.y)+')'}
        role={readOnly?undefined:'button'} tabIndex={readOnly?-1:0} aria-label={item.name} onKeyDown={e=>{if(!readOnly&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onPick(item.id);}}}>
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
