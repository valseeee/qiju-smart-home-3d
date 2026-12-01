import {esc, icon} from './ui.js';

export function stateText(item,type){
  if (!type?.capabilities.length) return '家具';
  if (item.connection==='offline') return '离线';
  if (item.connection==='timeout') return '响应超时';
  if (type.mobile) return `电量 ${Math.floor(item.state.battery)}%`;
  if ('power' in item.state && !item.state.power) return '已关闭';
  if ('target_temp' in item.state) return `${item.state.target_temp}°C`;
  if ('brightness' in item.state) return `${item.state.brightness}% 亮度`;
  if ('position' in item.state) return `${item.state.position}% 开合`;
  if ('power' in item.state) return '已开启';
  const capability=type.capabilities[0];
  const v=item.state[capability.key]??capability.initial;
  if(capability.kind==='choice') return capability.labels[capability.values.indexOf(v)]||v;
  if(capability.kind==='boolean') return v?'已启用':'未启用';
  return `${v}${capability.unit||''}`;
}

const furnitureShapes = {
  sofa: (w,h)=>`<rect x="${-w/2+.05}" y="${-h/2+.04}" width="${w-.1}" height="${h*.28}" rx=".08" fill="#93a798"/><path d="M${-w/6} ${-h/2+h*.32}v${h*.57} M${w/6} ${-h/2+h*.32}v${h*.57} M${-w/2+.2} ${h/2-.14}h${w-.4}" stroke="#9caea0" fill="none" stroke-width=".035"/>`,
  bed: (w,h)=>`<rect x="${-w/2+.08}" y=".04" width="${w-.16}" height="${h/2-.12}" rx=".09" fill="#acaccb"/><rect x="${-w/2+.12}" y="${-h/2+.14}" width="${w*.38}" height=".47" rx=".09" fill="#f5f2f8"/><rect x="${w*.04}" y="${-h/2+.14}" width="${w*.38}" height=".47" rx=".09" fill="#f5f2f8"/>`,
  table: (w,h)=>`<rect x="${-w/2+.10}" y="${-h/2+.10}" width="${w-.2}" height="${h-.2}" rx=".12" fill="none" stroke="#ba9e7e" stroke-width=".035"/><circle r=".10" fill="#f1e7d5"/>`,
  desk: (w,h)=>`<rect x="${-w*.19}" y="${-h*.24}" width="${w*.38}" height="${h*.35}" rx=".045" fill="#899e9a"/>`,
  cabinet: (w,h)=>`<path d="M0 ${-h/2+.03}v${h-.06} M${-w/4} .04h.10 M${w/4} .04h.10" stroke="#a6a096" stroke-width=".034"/>`
};

export function itemSvg(item,type,chosen,interactive=true) {
  const selected = item.id===chosen;
  const w=type.width, h=type.depth;
  const isDevice=type.capabilities.length>0;
  const isActive=item.connection==='online'&&(item.state.power || item.state.position>0);
  const color=isActive ? type.color : '#f8f8f3';
  const ring=isDevice ? `<circle class="device-halo" r=".39" fill="${esc(color)}" opacity=".35"/><circle r=".260" fill="${esc(color)}" stroke="#526966" stroke-width=".025"/><text y=".013" text-anchor="middle" dominant-baseline="middle" fill="#203f3a" font-size=".285">${esc(type.icon)}</text><circle cx=".210" cy="-.190" r=".065" fill="${item.connection==='online'?'#268a69':'#bb5748'}" stroke="white" stroke-width=".018"/>`
    : `<rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx=".12" fill="${esc(type.color)}" stroke="#869891" stroke-width=".038"/>${furnitureShapes[type.id]?.(w,h)||''}`;
  return `<g data-item="${esc(item.id)}" class="map-item ${selected?'picked':''}" role="${interactive?'button':'img'}" tabindex="${interactive?0:-1}" aria-label="${esc(item.name)}，${esc(stateText(item,type))}" transform="translate(${item.x} ${item.y})">
    <title>${esc(item.name)} · ${esc(stateText(item,type))}</title>
    <g transform="rotate(${item.rotation})">${ring}${type.mobile?'<path class="map-heading" d="M.19 -.11 L.38 0 L.19 .11 Z"/>':''}<rect class="item-outline" x="${isDevice?-.38:-w/2-.08}" y="${isDevice?-.38:-h/2-.08}" width="${isDevice?.76:w+.16}" height="${isDevice?.76:h+.16}" rx=".09"/></g>
  </g>`;
}
function thumbnail(type) {
  const w=type.width, h=type.depth;
  const device=type.capabilities.length>0;
  const view=Math.max(w,h,1.2)*1.25;
  return `<svg class="type-sketch" viewBox="${-view/2} ${-view/2} ${view} ${view}" aria-hidden="true">
  ${device
    ? `<circle r="${view*.31}" fill="${esc(type.color)}" stroke="#637e71" stroke-width=".03"/><text y=".02" text-anchor="middle" dominant-baseline="middle" fill="#203d33" font-size="${view*.38}">${esc(type.icon)}</text>`
    : `<rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx=".08" fill="${esc(type.color)}" stroke="#869891" stroke-width=".035"/>${furnitureShapes[type.id]?.(w,h)||''}`}
  </svg>`;
}

export function routeLayer(home,ui) {
  const routing=ui.tab==='cleaning';
  const task=home.cleaning;
  const active=['cleaning','returning','paused'].includes(task?.phase);
  const preview=routing&&ui.cleaningPreview;
  const visible=preview||(routing||active?task:null);
  const dock=visible?.dock;
  const points=route=>route.map(p=>p.join(',')).join(' ');
  return `<g id="route-layer" pointer-events="none">
    ${visible?`<polyline class="route-planned" points="${points(visible.route)}"/>
      ${!preview&&task?.trace.length?`<polyline class="route-traced" points="${points(task.trace)}"/>`:''}
      <g class="robot-dock" transform="translate(${dock.join(' ')})"><rect x="-.18" y="-.18" width=".36" height=".36" rx=".05"/><title>充电座</title></g>`:''}</g>`;
}

export function plan(home, ui) {
  const routing=ui.tab==='cleaning';
  return `<section class="panel blueprint">
    <header class="panel-head plan-head">
      <div><h2>家居平面图</h2><p>${home.rooms.length} 个空间<span class="sep"></span>${home.items.length} 件物品</p></div>
      ${routing?`<div class="route-legend"><span class="legend-plan">规划路线</span><span class="legend-trace">已走轨迹</span><span class="legend-dock">充电座</span></div>`:`<div class="toolbar">
        <button class="button small ${ui.wallMode?'active':''}" data-do="wall-mode" aria-pressed="${ui.wallMode}">${icon('wall')} 绘墙</button>
        <button class="button small" data-do="room-new">${icon('add')} 房间</button>
        ${ui.room?`<button class="button small" data-do="room-edit" data-id="${esc(ui.room)}">${icon('edit')} 编辑房间</button>`:''}
        <button class="button small ${ui.library?'active':''}" data-do="library-toggle" aria-expanded="${ui.library}">${icon('grid')} 组件库</button>
      </div>`}
    </header>
    ${ui.library&&!routing?`<div class="library" aria-label="家具与设备模板">${home.types.map(t=>`<button type="button" draggable="true" data-type="${esc(t.id)}" data-do="place-type" data-id="${esc(t.id)}" title="拖到平面图或点击添加">${thumbnail(t)}<span>${esc(t.name)}<small>${t.width} × ${t.depth} m</small></span></button>`).join('')}</div>`:''}
    <div class="drawing ${ui.wallMode?'drawing-wall':''}">
      <svg id="floor" viewBox="-0.85 -0.65 13.7 9.35" aria-label="${routing?'清扫路线平面图':'可交互平面图'}" role="group">
        <defs>
          <pattern id="minor" width=".25" height=".25" patternUnits="userSpaceOnUse"><path d="M.25 0H0v.25" fill="none" stroke="#5a7674" stroke-opacity=".15" stroke-width=".015"/></pattern>
          <pattern id="major" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0v1" fill="none" stroke="#587b70" stroke-opacity=".29" stroke-width=".019"/></pattern>
        </defs>
        <rect x="0" y="0" width="12" height="8" rx=".02" fill="#f8faf5" stroke="#b6c4bb" stroke-dasharray=".10 .08" stroke-width=".031"/>
        <path d="M0-.27H12 M0-.38v.22 M12-.38v.22 M-.28 0V8 M-.40 0h.24 M-.40 8h.24" stroke="#91a59e" stroke-width=".018" fill="none"/>
        <text x="6" y="-.34" text-anchor="middle" class="dimension">12.00 m</text><text x="-.43" y="4" text-anchor="middle" transform="rotate(-90 -.43 4)" class="dimension">8.00 m</text>
        ${home.rooms.map(r=>`<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.depth}" fill="${esc(r.color)}" class="${r.id===ui.room?'room-chosen':''}" data-room="${esc(r.id)}"/>`).join('')}
        <rect width="12" height="8" fill="url(#minor)" pointer-events="none"/><rect width="12" height="8" fill="url(#major)" pointer-events="none"/>
        ${routeLayer(home,ui)}
        ${home.rooms.map(r=>`<g pointer-events="none"><text class="room-label" x="${r.x+.22}" y="${r.y+.44}">${esc(r.name)}</text><text class="room-size" x="${r.x+.22}" y="${r.y+.72}">${(r.width*r.depth).toFixed(1)} m²</text></g>`).join('')}
        ${home.walls.map(w=>`<g class="wall ${ui.wall===w.id?'selected':''}" data-wall="${esc(w.id)}" role="${routing?'presentation':'button'}" tabindex="${routing||ui.wallMode?-1:0}" aria-label="选择墙段"><line x1="${w.x1}" y1="${w.y1}" x2="${w.x2}" y2="${w.y2}" class="wall-hit"/><line x1="${w.x1}" y1="${w.y1}" x2="${w.x2}" y2="${w.y2}" class="wall-line"/></g>`).join('')}
        ${home.items.map(item=>itemSvg(item,home.types.find(t=>t.id===item.typeId),routing?ui.cleaningRobot:ui.item,!routing)).join('')}
        <g pointer-events="none"><line id="wall-ghost" class="wall-ghost" x1="${ui.anchor?.x||0}" y1="${ui.anchor?.y||0}" x2="${ui.anchor?.x||0}" y2="${ui.anchor?.y||0}"/>${ui.anchor?`<circle cx="${ui.anchor.x}" cy="${ui.anchor.y}" r=".10" fill="#248363"/>`:''}</g>
      </svg>
      ${(!home.rooms.length&&!ui.wallMode)?`<div class="empty-map">${routing?'请先在空间总览创建房间':'新图纸 · 点击「房间」开始布置'}</div>`:''}
    </div>
    <footer class="plan-foot"><span>${routing?'根据右侧设置预演清扫路线。设备当前位置随任务同步。':ui.wallMode?(ui.anchor?'选择第二个端点，按 Esc 取消':'选择第一个端点 · 自动吸附到 0.25 m 网格及临近墙端点'):'选择设备查看状态，拖动家具或设备调整位置'}</span>
    ${!routing&&ui.wall?`<button class="link danger-text" data-do="wall-delete" data-id="${esc(ui.wall)}">删除墙段</button>`:routing?'':'<span class="legend"><i></i> 设备图标</span>'}</footer>
  </section>`;
}
export function point(svg, event, walls=[]) {
  const local=new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  for (const w of walls) {
    for (const [x,y] of [[w.x1,w.y1],[w.x2,w.y2]]) {
      if (Math.hypot(local.x-x,local.y-y)<.21) return {x,y};
    }
  }
  return {x:Math.max(0,Math.min(12,Math.round(local.x*4)/4)),y:Math.max(0,Math.min(8,Math.round(local.y*4)/4))};
}
export const roomAt = (home,{x,y}) => [...home.rooms].reverse().find(r=>x>=r.x && x<=r.x+r.width && y>=r.y && y<=r.y+r.depth);
