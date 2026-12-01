import {esc, icon, dateTime} from './ui.js';

export function backupCounts(home){
  return `<dl class="clean-numbers"><div><dt>房间</dt><dd>${home.rooms.length}</dd></div>
    <div><dt>物品与设备</dt><dd>${home.items.length}</dd></div><div><dt>自动化场景</dt><dd>${home.scenes.length}</dd></div></dl>`;
}
export function backupCheckpoint(status){
  return status?`<div class="checkpoint"><div><strong>恢复前快照</strong>
    <p>${dateTime(status.savedAt)} 保存，含 ${status.rooms} 个房间和 ${status.items} 件物品。</p></div>
    <button class="button small" data-do="backup-undo-preview">预览上一个版本</button></div>`:'';
}
export function backupView(home){
  return `<div class="workspace-split backup-grid">
    <section class="panel"><header class="panel-head"><div><h2>整屋备份</h2><p>迁移或交付户型时，下载一个 JSON 文件。</p></div>${icon('backup')}</header>
      <div class="backup-body">
      <div id="backup-counts">${backupCounts(home)}</div>
      <p>备份包含房间、墙段、设备状态、场景配置、环境样本和管家偏好。操作记录留在本机数据库。</p>
      <button class="button primary" data-do="backup-export">${icon('download')} 下载整屋备份</button></div>
    </section>
    <section class="panel"><header class="panel-head"><div><h2>恢复户型</h2><p>选择本系统的整屋备份，核对内容后再应用。</p></div>${icon('rotate')}</header>
      <form id="backup-upload" class="form-body"><label>整屋备份 JSON<input name="file" type="file" accept=".json,application/json" required></label>
      <button class="button">${icon('target')} 预览恢复</button></form>
      <div id="backup-checkpoint">${backupCheckpoint(home.backupStatus)}</div>
    </section>
  </div>`;
}
export function backupComparison(data){
  const labels={rooms:'房间',walls:'墙段',items:'物品与设备',scenes:'自动化场景'};
  return `<table class="backup-table">
    <thead><tr><th>项目</th><th>当前户型</th><th>恢复后</th></tr></thead>
    <tbody>${Object.entries(labels).map(([key,name])=>`<tr><th scope="row">${esc(name)}</th><td>${data.current[key]}</td><td>${data.incoming[key]}</td></tr>`).join('')}</tbody>
  </table>`;
}
