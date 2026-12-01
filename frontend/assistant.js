import {esc, icon, tag, valueText} from './ui.js';

const examples=['把客厅空调调到 26 度','再低一度','把它关掉','把客厅灯亮度调到我的偏好'];
const field=(name,label,val,min,max)=>`<label>${label}<input name="${name}" type="number" min="${min}" max="${max}" step="0.1" placeholder="未设置" value="${esc(val)}"></label>`;

function advicePanel(ui){
  const data=ui.assistantAdvice;
  let content='<p class="subtle">正在读取本机的场景执行记录。</p>';
  if(data&&!data.enabled)content='<p class="subtle">习惯建议已暂停。可在偏好设置中启用。</p>';
  else if(data?.suggestions.length)content=data.suggestions.map(s=>`<article class="habit">
    <div><strong>${esc(s.name)}</strong><p>${esc(s.window)} 在 ${s.count} 个不同日期执行成功。</p></div>
    <button type="button" class="button small" data-do="scene-preview" data-id="${esc(s.sceneId)}">预览</button>
    <details><summary>查看依据</summary><p>${s.dates.map(esc).join('、')}</p></details>
  </article>`).join('');
  else if(data)content=`<p class="subtle">${esc(data.window)} 暂无足够记录。近 28 天内，同一时段在至少 3 个不同日期成功执行过的场景才会显示。</p>`;
  return `<section class="panel advice-panel"><header class="panel-head"><div><h2>习惯建议</h2><p>${data?.sample?'正在查看演示样本':'依据本机记录生成'}</p></div>
    <button class="button small" data-do="assistant-sample">${data?.sample?'查看实际记录':'演示建议'}</button>
  </header><div class="advice-content">${content}</div></section>`;
}
export function assistantView(home,ui){
  const step=ui.language;
  const prefs=home.preferences;
  return `<div class="workspace-split assistant-grid">
    <section class="panel assistant-conversation">
      <header class="panel-head"><div><h2>设备对话</h2><p>${ui.assistantContext?`当前指代对象为 ${esc(ui.assistantContext.name)}`:'成功控制设备后，可继续用「它」指代。'}</p></div>
        ${ui.assistantTurns.length?`<button class="link" data-do="assistant-clear">清空会话</button>`:icon('chat')}
      </header>
      ${ui.assistantTurns.length?`<ol class="assistant-turns">${ui.assistantTurns.map(turn=>`<li>
        <p class="user-turn">${esc(turn.query)}</p><div class="result-turn">${tag(turn.status)} <span>${esc(turn.summary)}</span></div></li>`).join('')}</ol>`:''}
      <form class="form-body" id="language-form">
        <label>中文指令<input type="text" maxlength="80" name="query" placeholder="例如：把客厅空调调到 26 度" value="${esc(ui.assistantDraft)}" required></label>
        <div class="example-buttons">${examples.map(x=>`<button class="button small" type="button" data-do="language-example" data-id="${esc(x)}">${esc(x)}</button>`).join('')}</div>
        <button class="button primary">预览指令</button>
      </form>
      ${step?`<div class="assistant-intent">
        <div><h3>待确认的动作</h3><p>${esc(step.room)} / ${esc(step.name)}</p>
        <strong>${esc(step.label)} · ${esc(valueText(step.before))}${esc(step.unit)} → ${esc(valueText(step.value))}${esc(step.unit)}</strong>
        <p>${esc(step.reason)}</p>${step.connection!=='online'?'<p class="forecast-risk">设备连接异常，可能无法执行。</p>':''}</div>
        <div class="toolbar"><button class="button" data-do="language-cancel">取消</button><button class="button primary" data-do="language-execute">确认执行</button></div>
      </div>`:''}
    </section>
    <div class="workflow-column">
      <section class="panel"><header class="panel-head"><div><h2>我的偏好</h2><p>用于指令推断，确认后才应用。</p></div>${icon('target')}</header>
        <form class="form-body" id="preferences-form">
          <label>默认房间<select name="roomId"><option value="">未设置</option>
            ${home.rooms.map(r=>`<option value="${esc(r.id)}" ${prefs.roomId===r.id?'selected':''}>${esc(r.name)}</option>`).join('')}</select></label>
          <div class="form-grid">${field('brightness','亮度偏好 %',prefs.brightness,1,100)}${field('temperature','温度偏好 °C',prefs.temperature,16,30)}</div>
          <label class="check"><input type="checkbox" name="suggestions" ${prefs.suggestions?'checked':''}> 显示习惯建议</label>
          <button class="button small primary">保存偏好</button>
        </form>
      </section>
      ${advicePanel(ui)}
    </div>
  </div>`;
}
