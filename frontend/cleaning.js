import {esc, icon, glyph} from './ui.js';
import {plan} from './plan.js';

const phases={cleaning:'清扫中',returning:'返航中',paused:'已暂停',complete:'已完成',low_battery:'低电量返航',
  returned:'已回座',blocked:'已安全停止',interrupted:'任务已中断'};
const percentage=(a,b)=>b?Math.floor(100*a/b):0;
const controls={
  pause:['暂停','pause'],resume:['继续','play'],return:['回充电座','home'],stop:['结束任务','close'],recharge:['模拟充满','scenes']
};
export const isActive=phase=>['cleaning','returning','paused'].includes(phase);
const stat=(name,val)=>`<div><dt>${name}</dt><dd>${val}</dd></div>`;
const btn=(action,id)=>`<button class="button small" data-do="robot-${action}" data-id="${esc(id)}">${icon(controls[action][1])} ${controls[action][0]}</button>`;
const option=(id,name,selected)=>`<option value="${esc(id)}" ${selected===id?'selected':''}>${esc(name)}</option>`;

export function cleaningStats(home, ui){
  const robot=home.items.find(i=>i.id===ui.cleaningRobot);
  const task=home.cleaning?.robotId===robot?.id ? home.cleaning : null;
  const room=home.rooms.find(r=>r.id===robot?.roomId);
  if(!robot) return '';
  const percent=Math.floor(robot.state.battery);
  const covered=task?.covered??0;
  const totals=task?.total??0;
  return `<div id="cleaning-stats" class="cleaning-stats">
    <dl class="clean-numbers">
      ${stat('剩余电量',percent+'<small>%</small>')}
      ${stat('任务覆盖',task?percentage(covered,totals)+'<small>%</small>':'—')}
      ${stat('当前空间',esc(room?.name||'—'))}
    </dl>
    ${task?`<progress value="${covered}" max="${totals||1}" aria-label="清扫覆盖进度"></progress>
      <div class="clean-status"><strong>${phases[task.phase]}</strong><span>${covered} / ${totals} 格</span></div>
      <p>${esc(task.message)}</p>`:'<p>选择房间，查看规划路线后启动。</p>'}
  </div>`;
}
export function cleaningView(home,ui){
  const robots=home.items.filter(i=>home.types.find(t=>t.id===i.typeId)?.mobile);
  const robot=robots.find(i=>i.id===ui.cleaningRobot);
  const task=home.cleaning;
  const currentTask=task?.robotId===robot?.id?task:null;
  const active=isActive(task?.phase);
  const preview=ui.cleaningPreview;
  const dock=robot?.dock;
  const atDock=!dock||Math.hypot(robot.x-dock[0],robot.y-dock[1])<=.02;
  const status=robot?.connection==='online'?'在线':robot?.connection==='offline'?'离线':'响应超时';
  return `<div class="work-grid clean-grid">
    ${plan(home,ui)}
    <section class="panel clean-panel"><header class="panel-head"><div><h2>清洁任务</h2><p>扫地机器人模拟</p></div>${icon('clean')}</header>
    ${robot?`<div class="clean-body">
      <div class="device-head">${glyph(home.types.find(t=>t.id===robot.typeId))}<div><h3>${esc(robot.name)}</h3><p>${status} · 航向 <span id="robot-heading">${robot.rotation}°</span></p></div></div>
      ${cleaningStats(home,ui)}
      <form id="cleaning-options">
        <label>机器人<select id="cleaning-robot" name="robotId">${robots.map(r=>option(r.id,r.name,robot.id)).join('')}</select></label>
        <label>目标房间<select id="cleaning-room" name="roomId" required>
        ${option('','选择房间',ui.cleaningRoom)}${home.rooms.map(r=>option(r.id,r.name,ui.cleaningRoom)).join('')}</select></label>
        <button class="button ${preview?'':'primary'}" ${active?'disabled':''}>${icon('target')} 路线预演</button>
      </form>
      ${preview?`<div class="clean-preview"><h4>预演结果</h4>
        <dl>${stat('计划路线',preview.length+' m')}${stat('预计覆盖',preview.planned+' / '+preview.total+' 格')}
           ${stat('不可达',preview.total-preview.reachable+' 格')}</dl>
        <p>${preview.finish==='low_battery'?'电量有限，本次会提前返航。':'任务结束后将自动返回充电座。'}</p>
        <div class="toolbar"><button class="link" data-do="robot-preview-close">关闭预演</button><button class="button primary small" data-do="robot-start" ${active?'disabled':''}>开始清扫</button></div>
      </div>`:''}
      <div class="toolbar clean-actions">
        ${currentTask&&['cleaning','returning'].includes(currentTask.phase)?btn('pause',robot.id):''}
        ${currentTask?.phase==='paused'?btn('resume',robot.id):''}
        ${currentTask&&!atDock&&currentTask.phase!=='returning'?btn('return',robot.id):''}
        ${currentTask&&active?btn('stop',robot.id):''}
        ${!active&&atDock?btn('recharge',robot.id):''}
      </div>
      ${active&&task.robotId!==robot.id?'<p class="subtle">另一台机器人正在执行任务。</p>':''}
    </div>`:`<div class="empty">在户型的开阔地面布放一台机器人。初始位置作为充电座。
      <button class="button small clean-empty" data-do="place-type" data-id="robot">${icon('add')} 布放机器人</button></div>`}
    </section>
    <section class="panel clean-guide"><header class="panel-head"><div><h2>覆盖率如何计算</h2><p>已清扫的格数除以目标房间内的可通行格数。</p></div></header>
    <div class="clean-guide-body"><p>路线按 0.25 m 网格在连续地带往返扫掠，使用 A* 绕开墙段和家具。家具下方、墙边安全距离以及布局外的格子会排除；可通行但与充电座隔断的格子计入不可达范围。</p>
    <p>移动家具或改动墙体时，机器人会在下一步移动前停止。调整后可重新预演，或为当前机器人重新规划返航。</p></div></section>
  </div>`;
}
