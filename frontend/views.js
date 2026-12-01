import {esc, icon, glyph, time, dateTime, tag, season, valueText, capField} from './ui.js';
import {plan, stateText} from './plan.js';

export const navigation=[
  ['home','grid','空间总览','在平面图上管理物品、家具与智能设备。'],
  ['items','devices','物品与设备','查找家中的物品，维护位置或调整运行状态。'],
  ['scenes','scenes','自动化场景','预览回家、离家、睡眠场景的设备动作和执行依据。'],
  ['environment','env','环境与自适应','录入模拟环境，观察规则如何响应和解释。'],
  ['cleaning','clean','清洁机器人','规划房间清扫路线，查看实时轨迹与覆盖率。'],
  ['language','chat','智能管家','继续上一轮设备对话，保存偏好，查看可解释的场景建议。'],
  ['logs','logs','操作记录','查看设备命令和场景的运行结果。'],
  ['backup','backup','备份与恢复','保存、迁移或恢复整个户型与家庭配置。']
];

export function sidebar(ui){
  return `<aside class="sidebar">
    <div class="brand"><span class="brand-icon">${icon('logo')}</span><div><b>栖居</b><small>智能家居工作台</small></div></div>
    <nav aria-label="工作台导航">${navigation.map(([key,ico,name])=>`<button aria-label="${name}" data-do="tab" data-id="${key}" ${ui.tab===key?'aria-current="page"':''}>${icon(ico)}<span>${name}</span>${ui.tab===key?icon('chevron'):''}</button>`).join('')}</nav>
    <div class="sidebar-end">
      <div class="sim-note"><i></i><div>本地模拟住宅<small>设备状态来自模拟器</small></div></div>
      <button data-do="logout">${icon('logout')} 退出登录</button>
    </div>
  </aside>`;
}
export function login(){
  return `<div class="entry"><div class="entry-art"><div class="brand"><span class="brand-icon">${icon('logo')}</span><b>栖居</b></div>
    <div><h1>空间、设备与场景</h1><p>从一张平面图开始，管理这个家。</p></div>
    <div class="entry-pattern" aria-hidden="true"></div></div>
    <form id="login-form" class="login-form"><h2>登录工作台</h2><p>使用启动窗口显示的本次登录口令。</p>
      <label>管理员口令<input name="password" type="password" autocomplete="current-password" required autofocus></label>
      <button class="button primary">登录</button><div id="login-error" role="alert"></div>
    </form></div>`;
}
function microStats(env){
  const metrics=[
    ['temp','室内温度',env.indoor,'°C'],
    ['env','相对湿度',env.humidity,'%'],
    ['sun','室内光照',env.lux,'lx'],
    ['users','人员状态',env.occupied?'有人':'无人','']
  ];
  return `<div class="metrics">${metrics.map(([i,k,v,u])=>`<div class="metric"><span>${icon(i)}</span><div><small>${k}</small><strong>${esc(v)} <em>${u}</em></strong></div></div>`).join('')}</div>`;
}
function sceneTiles(home,wide=false){
  const icons={home:'home',away:'away',sleep:'moon'};
  return `<div class="scene-grid ${wide?'wide':''}">${home.scenes.map(s=>`<article class="scene-tile"><span class="scene-icon">${icon(icons[s.id]||'scenes')}</span>
    <div><strong>${esc(s.name)}</strong><p>${esc(s.description)}</p></div><div class="scene-ops">
    <button class="button small" data-do="scene-preview" data-id="${esc(s.id)}">预览</button>
    ${wide?`<button class="button small" data-do="scene-edit" data-id="${esc(s.id)}" aria-label="编辑${esc(s.name)}">${icon('edit')}</button>`:''}</div></article>`).join('')}</div>`;
}
export function dashboard(home, ui) {
  const devices=home.items.filter(i=>home.types.find(t=>t.id===i.typeId)?.capabilities.length);
  const online=devices.filter(i=>i.connection==='online').length;
  return `<section class="overview">
    <div class="home-overview"><span class="home-symbol">${icon('home')}</span><div><small>当前住宅</small><h2>${home.rooms.length?'栖居样板家':'空白户型'}</h2><p>${esc(season[home.env.season])} <span class="sep"></span> 室外 ${home.env.outdoor} °C <span class="sep"></span> ${online}/${devices.length} 台在线</p></div></div>
    ${microStats(home.env)}</section>
    <div class="work-grid">${plan(home,ui)}${inspector(home,ui)}</div>
    <section class="panel scenes-home"><header class="panel-head"><div><h2>常用场景</h2><p>先查看动作，再执行。</p></div><button class="link" data-do="tab" data-id="scenes">管理场景 ${icon('chevron')}</button></header>${sceneTiles(home)}</section>`;
}
function chart(item,type,logs) {
  if(!logs?.length) return '<p class="subtle">暂无采样记录</p>';
  const cap=type.capabilities.find(c=>c.kind==='number') || type.capabilities.find(c=>c.kind==='boolean');
  if(!cap) return '<p class="subtle">此类型暂无可绘制的数值能力。</p>';
  const points=logs.filter(l=>l.state[cap.key]!==undefined).slice(-24);
  if(!points.length) return '<p class="subtle">暂无该属性的采样记录</p>';
  const ys=points.map(l=>Number(l.state[cap.key]));
  const min=Math.min(...ys),max=Math.max(...ys),range=Math.max(1,max-min);
  const coords=ys.map((v,i)=>[points.length===1?112:12+200*i/(ys.length-1),57-42*(v-min)/range]);
  return `<div class="chart-label"><span>${esc(cap.label)} · 最近 ${points.length} 次</span><strong>${valueText(points.at(-1).state[cap.key])}${esc(cap.unit||'')}</strong></div>
    <svg viewBox="0 0 224 67" role="img" aria-label="${esc(cap.label)}历史曲线" class="chart">
     <path d="M10 15H214 M10 36H214 M10 57H214" fill="none" stroke="#dee9e4" stroke-dasharray="3 4"/>
     <polyline points="${coords.map(([x,y])=>x+','+y).join(' ')}" fill="none" stroke="#22866a" stroke-width="2.3"/>
     ${coords.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="3" fill="#22866a"><title>${time(points[i].time)}  ${valueText(points[i].state[cap.key])}</title></circle>`).join('')}
    </svg><div class="chart-times"><span>${time(points[0].time)}</span><span>${time(points.at(-1).time)}</span></div>`;
}
export function inspector(home,ui) {
  const item=home.items.find(i=>i.id===ui.item);
  if(!item) return '<aside class="panel inspector"><header class="panel-head"><h2>物品详情</h2></header><div class="empty">从平面图或列表选择一件物品。</div></aside>';
  const type=home.types.find(t=>t.id===item.typeId);
  const room=home.rooms.find(r=>r.id===item.roomId);
  const isDevice=type.capabilities.length>0;
  const power=type.capabilities.find(c=>c.key==='power');
  const others=type.capabilities.filter(c=>c.key!=='power'&&!c.readOnly);
  const last=home.commands.find(c=>c.itemId===item.id);
  return `<aside class="panel inspector" aria-label="物品详情">
    <header class="panel-head"><h2>${isDevice?'设备控制':'家具详情'}</h2><button class="icon-button" title="编辑物品" aria-label="编辑物品" data-do="item-edit" data-id="${esc(item.id)}">${icon('edit')}</button></header>
    <div class="inspector-body"><div class="device-head">${glyph(type)}<div><h3>${esc(item.name)}</h3><p>${esc(room?.name)} / ${esc(type.category)}</p></div></div>
    ${isDevice?`<div class="device-meta"><span class="connection ${item.connection==='online'?'online':'offline'}"><i></i>${item.connection==='online'?'在线':item.connection==='offline'?'离线':'超时模拟'}</span><span>更新于 ${time(item.updatedAt)}</span></div>
      ${power?`<div class="power-row"><div>${icon('power')}<strong>电源</strong><span>${item.state.power?'开启':'关闭'}</span></div><button class="switch" type="button" role="switch" aria-label="设备电源" aria-checked="${Boolean(item.state.power)}" data-do="power" data-id="${esc(item.id)}"><i></i></button></div>`:''}
      <div class="cap-fields">${others.map(c=>`<form data-form="capability" data-id="${esc(item.id)}" data-key="${esc(c.key)}"><label><span>${esc(c.label)} ${c.unit?`<small>${esc(c.unit)}</small>`:''}</span>${capField(c,item.state[c.key]??c.initial)}</label><button class="button small" aria-label="应用${esc(c.label)}">应用</button></form>`).join('')}</div>
      ${type.mobile?`<div class="power-row"><strong>剩余电量 ${Math.floor(item.state.battery)}%</strong><button class="link" data-do="cleaning-open" data-id="${esc(item.id)}">清洁任务 ${icon('chevron')}</button></div>`:''}
      ${last?`<div class="last-command">${tag(last.status)}<span>${esc(last.message)}</span></div>`:''}
      ${item.holdUntil>Date.now()/1000?`<div class="takeover">手动接管至 ${time(item.holdUntil)}</div>`:''}
      <div class="history"><h4>状态历史</h4>${chart(item,type,ui.logs)}</div>`:
      `<dl class="properties"><div><dt>规格</dt><dd>${type.width} × ${type.depth} m</dd></div><div><dt>位置</dt><dd>${item.x}, ${item.y} m</dd></div><div><dt>朝向</dt><dd>${item.rotation}°</dd></div></dl>`}
    <div class="inspector-actions"><button class="button small" data-do="rotate" data-id="${esc(item.id)}">${icon('rotate')} 旋转</button><button class="link danger-text" data-do="item-delete" data-id="${esc(item.id)}">移除</button></div>
    </div>
  </aside>`;
}
export function itemRows(home,ui){
  const {query,category,room}=ui.filters;
  return home.items.filter(i=>{
    const t=home.types.find(t=>t.id===i.typeId);
    return (!room||i.roomId===room)&&(!category||t.category===category)&&i.name.toLowerCase().includes(query.trim().toLowerCase());
  }).map(i=>{
    const r=home.rooms.find(r=>r.id===i.roomId),t=home.types.find(t=>t.id===i.typeId);
    return `<tr><td><button class="item-name" data-do="item-select" data-id="${esc(i.id)}">${glyph(t)}<span>${esc(i.name)}</span></button></td><td>${esc(r?.name)}</td><td>${esc(t.category)}</td>
      <td>${esc(stateText(i,t))}</td><td class="align-end"><button class="link" data-do="item-edit" data-id="${esc(i.id)}">编辑</button></td></tr>`;
  }).join('');
}
export function itemsView(home,ui) {
  return `<div class="work-grid list-grid">
    <section class="panel items-panel"><header class="panel-head"><div><h2>物品清单</h2><p>家庭设备与家具统一管理</p></div><div class="toolbar">
      <button class="button small" data-do="import">导入 JSON</button><button class="button small" data-do="export">导出</button><button class="button primary small" data-do="item-new">${icon('add')} 新增</button>
    </div></header><div class="filters"><label class="search">${icon('search')}<input id="filter-query" placeholder="搜索名称" aria-label="搜索名称" value="${esc(ui.filters.query)}"></label>
    <select id="filter-room" aria-label="按房间筛选"><option value="">全部房间</option>${home.rooms.map(r=>`<option value="${esc(r.id)}" ${r.id===ui.filters.room?'selected':''}>${esc(r.name)}</option>`).join('')}</select>
    <select id="filter-category" aria-label="按类别筛选"><option value="">全部类别</option>${[...new Set(home.types.map(t=>t.category))].map(c=>`<option value="${esc(c)}" ${c===ui.filters.category?'selected':''}>${esc(c)}</option>`).join('')}</select></div>
    <div class="table-wrap"><table><thead><tr><th>物品名称</th><th>空间</th><th>类别</th><th>状态</th><th class="align-end">操作</th></tr></thead><tbody id="item-rows">${itemRows(home,ui)||'<tr><td colspan="5" class="empty">没有匹配的物品</td></tr>'}</tbody></table></div></section>
    ${inspector(home,ui)}</div>`;
}
function stepValue(value) {
  return ({cool:'制冷',heat:'制热',fan:'送风',auto:'自动',low:'低',high:'高'})[value]||valueText(value);
}
export function stepsList(steps, preview=false) {
  return steps.length ? `<ol class="steps">${steps.map(st=>`<li><div class="step-top"><strong>${esc(st.name)}</strong>${st.key?`<span>${esc(({power:'电源',target_temp:'温度',mode:'模式',brightness:'亮度',position:'开合度'})[st.key]||st.key)} · ${preview&&'before' in st?`<span class="step-before">${esc(stepValue(st.before))}</span> → `:''}${esc(stepValue(st.value))}</span>`:''}${preview&&st.connection&&st.connection!=='online'?`<span class="status status-timeout">${st.connection==='offline'?'离线':'超时模拟'}</span>`:''}${st.delay?`<span>延时 ${st.delay}s</span>`:''}${tag(st.status)}</div><p>${esc(st.reason)}${st.message&&st.message!==st.reason&&st.status!=='success'?` ${esc(st.message)}`:''}</p></li>`).join('')}</ol>`:'<div class="empty">没有待执行的设备动作。</div>';
}
function runsView(home){
  return `<div class="run-list">${home.runs.length?home.runs.map((r,i)=>`<details ${i===0?'open':''}><summary><strong>${esc(r.name)}</strong><span>${dateTime(r.startedAt)}</span>${tag(r.status)}</summary>
    ${r.status==='running'?`<div class="run-actions"><button class="button small" data-do="scene-cancel" data-id="${esc(r.id)}">终止后续动作</button></div>`:''}
    ${r.steps.length?`<p class="run-progress">已处理 ${r.steps.filter(st=>st.status!=='pending').length} / ${r.steps.length} 个步骤</p>`:''}${stepsList(r.steps)}</details>`).join(''):'<div class="empty">执行一个场景后可在这里查看进度。</div>'}</div>`;
}

export function sceneForecast(steps){
  const pending=steps.filter(s=>s.status==='pending');
  const risks=pending.filter(s=>s.connection!=='online');
  const affected=new Set(pending.filter(s=>s.connection==='online' && s.before!==s.value).map(s=>s.itemId));
  const riskCount=new Set(risks.map(s=>s.itemId)).size;
  const delay=pending.reduce((total,s)=>total+s.delay,0).toFixed(1).replace(/\.0$/,'');
  const stat=(name,value)=>`<div><dt>${name}</dt><dd>${value}</dd></div>`;
  return `<div class="scene-forecast">
    <dl class="clean-numbers">${stat('预计变化',affected.size+'<small> 台</small>')}${stat('连接异常',riskCount+'<small> 台</small>')}${stat('累计延时',delay+'<small> 秒</small>')}</dl>
    ${risks.length?`<p class="forecast-risk">${esc([...new Set(risks.map(s=>s.name))].join('、'))} 的动作可能失败，其余设备仍会执行。</p>`:''}
  </div>`;
}

export function scenesView(home) {
  return `<section class="panel"><header class="panel-head"><div><h2>场景方案</h2><p>按条件执行一组设备动作。</p></div><button class="button primary" data-do="scene-new">${icon('add')} 新建场景</button></header>${sceneTiles(home,true)}</section>
    <section class="panel below"><header class="panel-head"><div><h2>执行进度</h2><p>展开查看每一步结果与原因。</p></div></header>${runsView(home)}</section>`;
}
export function environmentView(home) {
  const e=home.env;
  const field=(name,label,min,max)=>`<label>${label}<input name="${name}" type="number" min="${min}" max="${max}" step="any" value="${e[name]}" required></label>`;
  return `<div class="work-grid auxiliary">
    <section class="panel"><header class="panel-head"><div><h2>模拟环境</h2><p>样本更新时间 ${dateTime(e.updatedAt)}</p></div><span class="status">${e.automatic?'自动化已启用':'自动化已暂停'}</span></header>
      <form class="form-body" id="env-form"><div class="form-grid"><label>季节<select name="season">${Object.entries(season).map(([id,n])=>`<option value="${id}" ${e.season===id?'selected':''}>${n}</option>`).join('')}</select></label>
      <label>人体存在<select name="occupied"><option value="true" ${e.occupied?'selected':''}>有人</option><option value="false" ${!e.occupied?'selected':''}>无人</option></select></label>
      ${field('indoor','室内温度 °C',-20,55)}${field('outdoor','室外温度 °C',-45,60)}
      ${field('humidity','相对湿度 %',0,100)}${field('lux','照度 lx',0,100000)}
      ${field('luxThreshold','开灯照度阈值 lx',0,100000)}${field('humidityThreshold','除湿湿度阈值 %',0,100)}</div>
      <label class="check"><input name="automatic" type="checkbox" ${e.automatic?'checked':''}> 保存样本时运行环境自适应</label>
      <button class="button primary">保存环境样本</button></form></section>
    <section class="panel"><header class="panel-head"><div><h2>决策依据</h2><p>手动接管优先，其次处理无人，再评估温湿度和光照。</p></div></header>
      ${e.decisions?.length?stepsList(e.decisions):'<div class="empty">启用自适应并保存样本后，这里会显示规则结果。</div>'}</section></div>`;
}
export function logsView(home){
  const source={manual:'手动',language:'自然语言',scene:'场景',automatic:'环境自适应'};
  return `<section class="panel"><header class="panel-head"><div><h2>设备命令</h2><p>最近 30 条命令</p></div></header>
    <div class="table-wrap"><table><thead><tr><th>时间</th><th>对象</th><th>来源</th><th>结果</th><th>回执</th></tr></thead>
    <tbody>${home.commands.length?home.commands.map(c=>`<tr><td>${dateTime(c.time)}</td><td>${esc(c.deviceName)}</td><td>${esc(source[c.source]||c.source)}</td><td>${tag(c.status)}</td><td>${esc(c.message)}</td></tr>`).join(''):'<tr><td colspan="5" class="empty">当前没有命令记录</td></tr>'}</tbody></table></div></section>
    <section class="panel below"><header class="panel-head"><h2>场景记录</h2></header>${runsView(home)}</section>`;
}
