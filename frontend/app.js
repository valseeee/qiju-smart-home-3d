import {esc, icon, capField, parseValue, valueText} from './ui.js';
import {point, roomAt, itemSvg, routeLayer} from './plan.js';
import {navigation, sidebar, login, dashboard, inspector, itemsView, itemRows, scenesView, environmentView, logsView, stepsList, sceneForecast} from './views.js';
import {cleaningView, cleaningStats} from './cleaning.js';
import {assistantView} from './assistant.js';
import {backupView, backupComparison, backupCounts, backupCheckpoint} from './backup.js';

const root=document.querySelector('#app');
const dialog=document.querySelector('#dialog');
const toastNode=document.querySelector('#toast');
const ui={tab:'home',item:null,room:null,wall:null,wallMode:false,anchor:null,library:false,
  filters:{query:'',room:'',category:''},logs:[],language:null,connection:'connecting',cleaningRobot:null,cleaningRoom:null,cleaningPreview:null,
  assistantContext:null,assistantTurns:[],assistantDraft:'',assistantAdvice:null,backupPending:null};
let home=null, stream=null, poll=null, toastTimer=null, drag=null, generation=0, pendingRefresh=false;
const itemById=id=>home.items.find(i=>i.id===id);
const typeById=id=>home.types.find(t=>t.id===id);
const toast=(message,bad=false)=>{
  toastNode.textContent=message;
  toastNode.className=bad?'visible error':'visible';
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>toastNode.className='',3800);
};
async function api(path, method='GET', data){
  const opts={method,cache:'no-store'};
  if(data!==undefined){
    opts.headers={'Content-Type':'application/json'};
    opts.body=JSON.stringify(data);
  }
  const response=await fetch('/api'+path,opts);
  const obj=await response.json();
  if(!response.ok){
    const error=new Error(obj.message||'服务未能处理请求。');
    error.status=response.status;
    if(error.status===401&&path!=='/login') signedOut();
    throw error;
  }
  return obj;
}
function signedOut(){
  generation++;
  stream?.close();
  stream=null;
  clearInterval(poll);
  poll=null;
  home=null;
  clearAssistant();
  ui.assistantAdvice=null;
  ui.backupPending=null;
  dialog.open&&dialog.close();
  render();
}
function render(){
  if(!home){
    root.innerHTML=login();
    return;
  }
  const nav=navigation.find(([id])=>id===ui.tab);
  const page={home:dashboard,items:itemsView,scenes:scenesView,environment:environmentView,
    language:assistantView,logs:logsView,cleaning:cleaningView,backup:backupView}[ui.tab];
  root.innerHTML=`<div class="app-shell">${sidebar(ui)}<main class="workspace">
    <header class="page-head"><div><h1>${nav[2]}</h1><p>${nav[3]}</p></div><div class="head-right">
    <span class="live" id="live-status"></span><span class="avatar" title="家庭管理员">家</span></div></header>
    ${page(home,ui)}</main></div>`;
  showConnection();
  pendingRefresh=false;
}
function showConnection(){
  const node=document.querySelector('#live-status');
  if(!node) return;
  const status=ui.connection;
  node.className='live is-'+status;
  node.textContent={live:'实时同步',polling:'轮询同步',connecting:'正在连接'}[status];
}
async function loadHistory(){
  if(!ui.item||!home||!['home','items'].includes(ui.tab)) return;
  const id=ui.item;
  const item=itemById(id);
  const type=item&&typeById(item.typeId);
  if(!type?.capabilities.length){ui.logs=[];return;}
  const logs=await api('/items/'+id+'/history');
  if(ui.item===id) ui.logs=logs;
}
function cleanSelection(){
  const robot=itemById(ui.cleaningRobot);
  if(!robot || !typeById(robot.typeId).mobile){
    ui.cleaningRobot=home.cleaning?.robotId||home.items.find(i=>typeById(i.typeId).mobile)?.id||null;
  }
  if(!home.rooms.some(r=>r.id===ui.cleaningRoom))ui.cleaningRoom=home.rooms[0]?.id||null;
}
function robotMovement(previous, next){
  const task=next.cleaning;
  const old=previous?.cleaning;
  if(!old||!task||old.runId!==task.runId||old.phase!==task.phase||task.index<=old.index) return false;
  const stable=homeState=>{
    const {cleaning,items,...rest}=homeState;
    const stableItems=items.map(i=>i.id===task.robotId
      ? [i.id,i.typeId,i.name,i.connection,i.dock] : i);
    return JSON.stringify([rest,stableItems]);
  };
  if(stable(previous)!==stable(next)) return false;
  const svg=root.querySelector('#floor');
  if(svg){
    const current=itemById(task.robotId);
    const selected=ui.tab==='cleaning'?ui.cleaningRobot:ui.item;
    const node=[...svg.querySelectorAll('[data-item]')].find(n=>n.dataset.item===current.id);
    if(node)node.outerHTML=itemSvg(current,typeById(current.typeId),selected,ui.tab!=='cleaning');
    const layer=svg.querySelector('#route-layer');
    if(layer)layer.outerHTML=routeLayer(home,ui);
  }
  const stats=root.querySelector('#cleaning-stats');
  if(stats)stats.outerHTML=cleaningStats(home,ui);
  const heading=root.querySelector('#robot-heading');
  if(heading&&task.robotId===ui.cleaningRobot)heading.textContent=itemById(task.robotId).rotation+'°';
  if(ui.tab==='items')updateFilters();
  if(ui.item===task.robotId){
    const panel=root.querySelector('.inspector');
    if(panel)panel.outerHTML=inspector(home,ui);
  }
  return true;
}
function holdRendering(){
  return drag||document.activeElement?.matches('input, textarea, select');
}
function syncBackup(previous){
  const counts=root.querySelector('#backup-counts');
  const checkpoint=root.querySelector('#backup-checkpoint');
  if(!counts||!checkpoint)return false;
  const markup=backupCounts(home);
  if(counts.innerHTML!==markup)counts.innerHTML=markup;
  if(previous?.backupStatus?.savedAt!==home.backupStatus?.savedAt){
    checkpoint.innerHTML=backupCheckpoint(home.backupStatus);
  }
  return true;
}
async function refresh(force=false){
  const ticket=++generation;
  const next=await api('/home');
  if(ticket!==generation) return;
  const previous=home;
  home=next;
  if(!previous){
    ui.cleaningRobot=null;ui.cleaningRoom=null;ui.cleaningPreview=null;
    ui.tab='home';ui.wallMode=false;ui.anchor=null;ui.library=false;
    ui.room=home.rooms[0]?.id||null;
    ui.item=(home.items.find(i=>i.id==='cooler')||home.items[0])?.id||null;
  }
  if(previous&&previous.backupStatus?.savedAt!==home.backupStatus?.savedAt){
    clearAssistant();
    ui.assistantAdvice=null;
    ui.cleaningPreview=null;ui.item=null;ui.room=home.rooms[0]?.id||null;ui.wall=null;ui.anchor=null;
    if(ui.tab==='language')loadAdvice().catch(()=>{});
  }
  if(ui.item&&!itemById(ui.item)) {ui.item=null;ui.logs=[];}
  if(!home.rooms.some(r=>r.id===ui.room))ui.room=home.rooms[0]?.id||null;
  cleanSelection();
  if(!force&&ui.tab==='backup'&&syncBackup(previous))return;
  if(!force&&!drag&&robotMovement(previous,next)) return;
  await loadHistory();
  if(ticket!==generation) return;
  if(!force&&holdRendering()){
    pendingRefresh=true;
    return;
  }
  render();
}
function live(){
  if(stream) return;
  ui.connection='connecting';
  stream=new EventSource('/api/events');
  stream.onopen=()=>{ui.connection='live';showConnection();};
  stream.onmessage=()=>refresh().catch(()=>{});
  stream.onerror=()=>{ui.connection='polling';showConnection();};
  poll=setInterval(()=>{if(ui.connection!=='live')refresh().catch(()=>{});},2000);
}
async function change(path, method, data, message){
  const result=await api(path,method,data);
  if(message) toast(message);
  await refresh(true);
  return result;
}
function newRequest(){
  return crypto.randomUUID();
}
async function command(id,key,value){
  const result=await change('/items/'+id+'/commands','POST',{key,value,requestId:newRequest()});
  toast(result.message,result.status!=='success');
}
function options(rows,selected,placeholder=''){
  return (placeholder?`<option value="">${esc(placeholder)}</option>`:'')+
    rows.map(r=>`<option value="${esc(r.id)}" ${r.id===selected?'selected':''}>${esc(r.name)}</option>`).join('');
}
function modal(title,content){
  dialog.innerHTML=`<div class="modal-head"><h2>${esc(title)}</h2><button class="icon-button" data-do="dialog-close" aria-label="关闭">${icon('close')}</button></div>${content}`;
  if(!dialog.open) dialog.showModal();
}
const footer=(name='保存')=>`<div class="modal-actions"><button class="button" type="button" data-do="dialog-close">取消</button><button class="button primary">${name}</button></div>`;
const numberField=(key,title,value,min,max,step='any')=>`<label>${title}<input type="number" name="${key}" value="${value}" min="${min}" max="${max}" step="${step}" required></label>`;
function roomEditor(room){
  const bounds=room||{x:0,y:0,width:4,depth:3};
  modal(room?'编辑房间':'添加房间',`<form data-form="room" data-id="${esc(room?.id)}" class="form-body">
    <label>房间名称<input name="name" placeholder="例如：客厅" value="${esc(room?.name)}" maxlength="48" required></label>
    <div class="form-grid">${numberField('x','起点横坐标 m',bounds.x,0,12)}${numberField('y','起点纵坐标 m',bounds.y,0,8)}
    ${numberField('width','房间宽度 m',bounds.width,.5,12)}${numberField('depth','房间深度 m',bounds.depth,.5,8)}</div>
    ${room?`<button type="button" class="link danger-text" data-do="room-delete" data-id="${esc(room.id)}">移除空房间</button>`:''}
    ${footer(room?'保存房间':'添加房间')}</form>`);
}
function itemEditor(item,preset={}){
  if(!home.rooms.length){roomEditor();toast('先添加房间，再放置物品。');return;}
  const initial=item||preset;
  const room=home.rooms.find(r=>r.id===(initial.roomId||ui.room))||home.rooms[0];
  modal(item?'编辑物品':'添加物品',`<form data-form="item" data-id="${esc(item?.id||'')}" class="form-body">
    <div class="form-grid"><label>物品名称<input name="name" value="${esc(initial.name||'')}" maxlength="48" required></label>
    <label>类型<select name="typeId" ${item?'disabled':''} required>${options(home.types,initial.typeId,'选择类型')}</select></label>
    <label>所属房间<select name="roomId" required>${options(home.rooms,room.id)}</select></label>
    <label>模拟连接<select name="connection"><option value="online">在线</option><option value="offline" ${item?.connection==='offline'?'selected':''}>离线</option><option value="timeout" ${item?.connection==='timeout'?'selected':''}>超时</option></select></label>
    ${numberField('x','横坐标 m',initial.x??room.x+room.width/2,0,12)}${numberField('y','纵坐标 m',initial.y??room.y+room.depth/2,0,8)}
    ${numberField('rotation','旋转角度 °',initial.rotation||0,0,359,1)}</div>${footer()}</form>`);
}
async function addType(id, where, direct=false){
  const t=typeById(id);
  if(!t)return;
  if(!home.rooms.length){roomEditor();toast('先添加房间，再放置物品。');return;}
  const room=(where&&roomAt(home,where))||home.rooms.find(r=>r.id===ui.room)||home.rooms[0];
  const values={typeId:id,roomId:room.id,name:t.name,x:where?.x??room.x+room.width/2,y:where?.y??room.y+room.depth/2};
  if(!direct){itemEditor(null,values);return;}
  const item=await api('/items','POST',values);
  ui.item=item.id;ui.room=item.roomId;ui.logs=[];
  await refresh(true);
  toast('已放置 '+item.name);
}
function sceneRow(data={}){
  const used=home.types.filter(t=>t.capabilities.some(c=>!c.readOnly));
  const t=typeById(data.type)||used[0];
  const caps=[...t.capabilities.filter(c=>!c.readOnly),...(t.id==='ac'?[{key:'comfort',label:'动态舒适温控',kind:'auto'}]:[])];
  const cap=caps.find(c=>c.key===data.key)||caps[0];
  return `<div class="scene-row">
  <label>设备类型<select name="step-type">${options(used,t.id)}</select></label>
  <label>房间<select name="step-room"><option value="">所有房间</option>${home.rooms.map(r=>`<option value="${esc(r.name)}" ${r.name===data.room?'selected':''}>${esc(r.name)}</option>`).join('')}</select></label>
  <label>动作<select name="step-key">${options(caps.map(c=>({id:c.key,name:c.label})),cap.key)}</select></label>
  <label>参数${cap.kind==='auto'?'<span class="automatic-value">按环境计算</span>':capField(cap,data.value??cap.initial)}</label>
  ${numberField('step-delay','延时 秒',data.delay||0,0,10)}
  <button class="icon-button" type="button" data-do="remove-step" aria-label="移除步骤">${icon('close')}</button></div>`;
}
function sceneEditor(scene){
  modal(scene?'编辑场景':'新建场景',`<form data-form="scene" data-id="${esc(scene?.id||'')}" class="form-body">
    <div class="form-grid"><label>场景名称<input name="name" value="${esc(scene?.name)}" maxlength="48" required></label>
    <label>执行条件<select name="condition">${options([{id:'any',name:'无条件'},{id:'occupied',name:'家中有人'},{id:'empty',name:'家中无人'}],scene?.condition||'any')}</select></label></div>
    <label>场景说明<input name="description" value="${esc(scene?.description)}" maxlength="120" required></label>
    <div class="builder"><div id="scene-rows">${(scene?.steps||[{}]).map(sceneRow).join('')}</div>
    <button class="button small" type="button" data-do="add-step">${icon('add')} 添加动作</button></div>${footer('保存场景')}</form>`);
  dialog.classList.add('dialog-wide');
}
function confirmDelete(group,id){
  const name=group==='items'?itemById(id)?.name:group==='rooms'?home.rooms.find(r=>r.id===id)?.name:'墙段';
  modal('移除'+name,`<form data-form="delete" data-group="${group}" data-id="${esc(id)}" class="form-body">
  <p>将在当前户型中移除「${esc(name)}」。</p>${footer('确认移除')}</form>`);
}
async function selectItem(id){
  const item=itemById(id);
  if(!item) return;
  ui.item=id;ui.room=item.roomId;ui.wall=null;ui.logs=[];
  render();
  await loadHistory();
  render();
}
async function robotControl(action,id){
  await change('/cleaning/'+action,'POST',{robotId:id});
}
function clearAssistant(){
  ui.language=null;ui.assistantTurns=[];ui.assistantContext=null;ui.assistantDraft='';
}
async function loadAdvice(sample=false){
  const advice=await api('/assistant/suggestions','POST',{offsetMinutes:-new Date().getTimezoneOffset(),sample});
  ui.assistantAdvice=advice;
  if(ui.tab==='language'&&home&&!document.activeElement?.matches('input,select,textarea'))render();
}
function downloadJson(data,name,formatted=false){
  const content=JSON.stringify(data,null,formatted?2:0);
  const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));
  const anchor=document.createElement('a');
  anchor.href=url;anchor.download=name;anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function backupDialog(result,backup=null){
  const undo=backup===null;
  ui.backupPending={backup,undo,token:result.previewToken};
  modal(undo?'恢复上一个版本':'确认替换当前户型',`<form class="form-body" data-form="backup-restore">
    ${backupComparison(result)}<p>恢复会替换布局、当前设备状态、场景与偏好，并自动保存一份恢复前快照。已有操作记录会保留。</p>
    <div class="modal-actions"><button class="button" type="button" data-do="backup-repreview">刷新预览</button>
    <button class="button" type="button" data-do="dialog-close">取消</button><button class="button danger">确认恢复</button></div></form>`);
}
const actions={
  tab:async id=>{
    ui.tab=id;ui.wallMode=false;ui.anchor=null;ui.language=null;render();
    if(id==='language'){await loadAdvice();return;}
    await loadHistory();render();
  },
  logout:async()=>{await api('/logout','POST',{});signedOut();},
  'wall-mode':()=>{ui.wallMode=!ui.wallMode;ui.anchor=null;ui.wall=null;render();},
  'library-toggle':()=>{ui.library=!ui.library;render();},
  'room-new':()=>roomEditor(),
  'room-edit':id=>roomEditor(home.rooms.find(r=>r.id===id)),
  'room-delete':id=>confirmDelete('rooms',id),
  'place-type':id=>addType(id),
  'item-edit':id=>itemEditor(itemById(id)),
  'item-new':()=>itemEditor(null),
  'item-select':selectItem,
  'item-delete':id=>confirmDelete('items',id),
  'wall-delete':id=>confirmDelete('walls',id),
  rotate:id=>change('/items/'+id,'PATCH',{rotation:(itemById(id).rotation+90)%360},'已旋转 90°'),
  power:id=>command(id,'power',!itemById(id).state.power),
  'dialog-close':()=>dialog.close(),
  export:()=>downloadJson({format:'qiju-items-v1',items:home.items},'栖居-物品清单.json',true),
  'backup-export':async ()=>{
    const data=await api('/backups/export');
    const date=new Intl.DateTimeFormat('sv-SE').format(new Date(data.exportedAt*1000));
    downloadJson(data,'栖居-整屋备份-'+date+'.json');
    toast('整屋备份已下载');
  },
  'backup-undo-preview':async()=>backupDialog(await api('/backups/undo-preview','POST',{})),
  'backup-repreview':async()=>{
    const pending=ui.backupPending;
    if(!pending)return;
    const result=await api('/backups/'+(pending.undo?'undo-preview':'preview'),'POST',pending.backup||{});
    backupDialog(result,pending.backup);
  },
  import:()=>modal('导入物品清单',`<form data-form="import" class="form-body"><p>选择本系统导出的 JSON 清单。房间和类型需已存在，导入会新增物品。</p><label>JSON 文件<input name="file" type="file" accept=".json,application/json" required></label>${footer('导入')}</form>`),
  'cleaning-open':id=>{ui.cleaningRobot=id;ui.cleaningPreview=null;ui.tab='cleaning';render();},
  'robot-preview-close':()=>{ui.cleaningPreview=null;render();},
  'robot-start':async ()=>{
    const {robotId,roomId,previewToken}=ui.cleaningPreview;
    await api('/cleaning/start','POST',{robotId,roomId,previewToken});
    ui.cleaningPreview=null;
    await refresh(true);
    toast('清扫任务已启动');
  },
  'robot-pause':id=>robotControl('pause',id),
  'robot-resume':id=>robotControl('resume',id),
  'robot-return':id=>robotControl('return',id),
  'robot-recharge':id=>robotControl('recharge',id),
  'robot-stop':id=>robotControl('stop',id),
  'scene-preview':async id=>{
    const obj=await api('/scenes/'+id+'/preview');
    modal(obj.scene.name,`<form data-form="scene-run" data-id="${esc(id)}" data-preview-token="${esc(obj.previewToken)}" class="form-body">
      ${sceneForecast(obj.steps)}${stepsList(obj.steps,true)}
      <div class="modal-actions"><button class="button" type="button" data-do="scene-preview" data-id="${esc(id)}">刷新预演</button>
      <button class="button" type="button" data-do="dialog-close">取消</button><button class="button primary">启动场景</button></div></form>`);
    dialog.classList.add('dialog-wide');
  },
  'scene-cancel':id=>modal('终止后续动作',`<form class="form-body" data-form="scene-cancel" data-id="${esc(id)}">
    <p>已完成的动作及其记录会保留。等待中的动作将标为终止。</p>${footer('确认终止')}</form>`),
  'scene-edit':id=>sceneEditor(home.scenes.find(s=>s.id===id)),
  'scene-new':()=>sceneEditor(),
  'add-step':()=>{
    const rows=document.querySelector('#scene-rows');
    if(rows.children.length>=15){toast('最多 15 个动作。',true);return;}
    rows.insertAdjacentHTML('beforeend',sceneRow());
  },
  'remove-step':(_id,node)=>{
    const row=node.closest('.scene-row');
    if(row.parentElement.children.length>1)row.remove();
    else toast('至少保留一项动作。',true);
  },
  'language-example':id=>{
    ui.language=null;ui.assistantDraft=id;render();
    document.querySelector('#language-form [name=query]').focus();
  },
  'language-cancel':()=>{ui.language=null;render();},
  'assistant-clear':()=>{clearAssistant();render();},
  'assistant-sample':()=>loadAdvice(!ui.assistantAdvice?.sample),
  'language-execute':async(_id,button)=>{
    if(!ui.language||button.disabled)return;
    button.disabled=true;
    const data=ui.language;
    try{
      const result=await api('/language/execute','POST',data);
      ui.assistantTurns=[...ui.assistantTurns.slice(-5),{query:data.query,status:result.status,
        summary:`${data.name} · ${data.label} ${valueText(data.value)}${data.unit}。 ${result.message}`}];
      if(result.status==='success')ui.assistantContext={id:data.itemId,name:data.name};
      ui.language=null;ui.assistantDraft='';
      await refresh(true);
      toast(result.message,result.status!=='success');
    }finally{button.disabled=false;}
  }
};
function formData(form){return Object.fromEntries(new FormData(form));}
function numberKeys(values,keys){for(const key of keys) values[key]=Number(values[key]);}
function modalError(message){
  const node=dialog.querySelector('.dialog-error')||document.createElement('p');
  node.className='dialog-error';node.setAttribute('role','alert');node.textContent=message;
  dialog.querySelector('form')?.append(node);
}
const submit={
  room:async (form,p)=>{
    numberKeys(p,['x','y','width','depth']);
    const id=form.dataset.id;
    const r=await api('/rooms'+(id?'/'+id:''),id?'PATCH':'POST',p);
    ui.room=r.id;dialog.close();await refresh(true);toast('房间已保存');
  },
  item:async (form,p)=>{
    numberKeys(p,['x','y','rotation']);
    const id=form.dataset.id;
    const result=await api('/items'+(id?'/'+id:''),id?'PATCH':'POST',p);
    ui.item=result.id;ui.room=result.roomId;ui.logs=[];
    if(typeById(result.typeId).mobile)ui.cleaningRobot=result.id;
    dialog.close();await refresh(true);toast('物品已保存');
  },
  delete:async form=>{
    await api('/'+form.dataset.group+'/'+form.dataset.id,'DELETE');
    if(form.dataset.group==='walls') ui.wall=null;
    if(form.dataset.group==='rooms') ui.room=null;
    dialog.close();await refresh(true);toast('已移除');
  },
  import:async (_form,p)=>{
    if(p.file.size>262144)throw Error('导入文件过大，请拆分后重试。');
    let data;
    try{data=JSON.parse(await p.file.text());}
    catch{throw Error('文件不是有效的 JSON。');}
    const result=await api('/items/import','POST',data);
    dialog.close();await refresh(true);toast('已导入 '+result.count+' 项');
  },
  capability:async (form,p)=>{
    const {id,key}=form.dataset;
    const cap=typeById(itemById(id).typeId).capabilities.find(c=>c.key===key);
    await command(id,key,parseValue(cap,p.value));
  },
  scene:async (form,p)=>{
    const id=form.dataset.id;
    const steps=[...form.querySelectorAll('.scene-row')].map(row=>{
      const read=name=>row.querySelector(`[name="${name}"]`)?.value;
      const type=read('step-type'),key=read('step-key');
      const cap=typeById(type).capabilities.find(c=>c.key===key);
      return {type,key,room:read('step-room'),delay:Number(read('step-delay')),value:cap?parseValue(cap,read('value')):null};
    });
    await api('/scenes'+(id?'/'+id:''),id?'PUT':'POST',{name:p.name,condition:p.condition,description:p.description,steps});
    dialog.close();await refresh(true);toast('已保存场景');
  },
  'backup-restore':async ()=>{
    const pending=ui.backupPending;
    await api('/backups/'+(pending.undo?'undo':'restore'),'POST',{backup:pending.backup,previewToken:pending.token});
    dialog.close();await refresh(true);toast('户型与配置已恢复');
  },
  'scene-cancel':async form=>{
    await api('/scene-runs/'+form.dataset.id+'/cancel','POST',{});
    dialog.close();await refresh(true);toast('后续动作已终止');
  },
  'scene-run':async form=>{
    await api('/scenes/'+form.dataset.id+'/runs','POST',{previewToken:form.dataset.previewToken});
    ui.tab='scenes';
    dialog.close();await refresh(true);toast('场景已启动');
  }
};
document.addEventListener('submit',async event=>{
  const form=event.target;
  event.preventDefault();
  const button=event.submitter;
  if(button?.disabled) return;
  if(button)button.disabled=true;
  try{
    const p=formData(form);
    if(form.id==='login-form'){
      await api('/login','POST',p);
      await refresh(true);
      live();
    }else if(form.id==='env-form'){
      numberKeys(p,['indoor','outdoor','humidity','lux','luxThreshold','humidityThreshold']);
      p.occupied=p.occupied==='true';p.automatic=p.automatic==='on';
      await change('/environment','PUT',p,'环境样本已保存');
    }else if(form.id==='cleaning-options'){
      ui.cleaningRobot=p.robotId;ui.cleaningRoom=p.roomId;
      ui.cleaningPreview=await api('/cleaning/preview','POST',p);
      render();
    }else if(form.id==='language-form'){
      ui.assistantDraft=p.query;
      ui.language=await api('/language/preview','POST',{...p,contextId:ui.assistantContext?.id});
      ui.language.requestId=newRequest();
      render();
    }else if(form.id==='preferences-form'){
      await change('/assistant/preferences','PUT',{roomId:p.roomId||null,
        brightness:p.brightness===''?null:Number(p.brightness),temperature:p.temperature===''?null:Number(p.temperature),
        suggestions:p.suggestions==='on'},'偏好已保存');
      ui.language=null;
      await loadAdvice();
    }else if(form.id==='backup-upload'){
      if(p.file.size>1024*1024-2048)throw Error('备份文件超过 1 MiB，请选择较小的备份。');
      let backup;
      try{backup=JSON.parse(await p.file.text());}
      catch{throw Error('文件不是有效的 JSON。');}
      const result=await api('/backups/preview','POST',backup);
      backupDialog(result,backup);
    }else if(form.dataset.form) await submit[form.dataset.form](form,p);
  }catch(error){
    const loginError=document.querySelector('#login-error');
    if(form.id==='login-form'&&loginError)loginError.textContent=error.message;
    else if(dialog.open&&dialog.contains(form))modalError(error.message);
    else toast(error.message,true);
  }finally{if(button)button.disabled=false;}
});
dialog.addEventListener('close',()=>{
  dialog.classList.remove('dialog-wide');
  ui.backupPending=null;
});
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-do]');
  if(button&&home){
    const action=actions[button.dataset.do];
    if(!action)return;
    try{await action(button.dataset.id,button);}
    catch(error){toast(error.message,true);}
    return;
  }
  if(!home) return;
  const svg=event.target.closest('#floor');
  if(!svg||ui.wallMode||ui.tab==='cleaning') return;
  const wall=event.target.closest('[data-wall]');
  const room=event.target.closest('[data-room]');
  if(wall){ui.wall=wall.dataset.wall;render();}
  else if(room){ui.room=room.dataset.room;ui.wall=null;render();}
});
function updateFilters(){
  const body=document.querySelector('#item-rows');
  if(body) body.innerHTML=itemRows(home,ui)||'<tr><td colspan="5" class="empty">没有匹配的物品</td></tr>';
}
root.addEventListener('input',event=>{
  if(event.target.id==='filter-query'){ui.filters.query=event.target.value;updateFilters();}
  if(event.target.closest('#language-form')){
    ui.assistantDraft=event.target.value;
    if(ui.language){ui.language=null;document.querySelector('.assistant-intent')?.remove();}
  }
});
document.addEventListener('change',event=>{
  const target=event.target;
  if(target.id==='cleaning-robot'||target.id==='cleaning-room'){
    ui[target.id==='cleaning-robot'?'cleaningRobot':'cleaningRoom']=target.value;
    ui.cleaningPreview=null;
    render();
    document.getElementById(target.id)?.focus();
  }
  if(target.id==='filter-room'||target.id==='filter-category'){
    ui.filters[target.id.slice(7)]=target.value;updateFilters();
  }
  if(target.name==='step-type'||target.name==='step-key'){
    const row=target.closest('.scene-row');
    if(row) row.outerHTML=sceneRow({type:row.querySelector('[name=step-type]').value,key:row.querySelector('[name=step-key]').value,
                                   room:row.querySelector('[name=step-room]').value,delay:Number(row.querySelector('[name=step-delay]').value)});
  }
});
root.addEventListener('focusout',event=>{
  if(pendingRefresh&&!event.target.closest('form')) requestAnimationFrame(()=>{
    if(pendingRefresh&&!holdRendering())render();
  });
});
root.addEventListener('pointerdown',event=>{
  const svg=event.target.closest('#floor');
  if(!svg||event.button!==0||ui.tab==='cleaning')return;
  if(ui.wallMode){
    const p=point(svg,event,home.walls);
    if(!ui.anchor){ui.anchor=p;render();}
    else{
      const old=ui.anchor;
      if(old.x===p.x&&old.y===p.y){toast('请选择不同的墙体端点。',true);return;}
      ui.anchor=null;
      change('/walls','POST',{x1:old.x,y1:old.y,x2:p.x,y2:p.y},'墙段已保存')
        .catch(error=>{render();toast(error.message,true);});
    }
    return;
  }
  const node=event.target.closest('[data-item]');
  if(!node)return;
  const item=itemById(node.dataset.item);
  drag={node,item,svg,startX:event.clientX,startY:event.clientY,moved:false};
  svg.setPointerCapture(event.pointerId);
  if(ui.item!==item.id){
    ui.logs=[];
    ui.item=item.id;ui.room=item.roomId;ui.wall=null;
    svg.querySelector('.map-item.picked')?.classList.remove('picked');
    node.classList.add('picked');
    root.querySelector('.inspector').outerHTML=inspector(home,ui);
  }
});
root.addEventListener('pointermove',event=>{
  const svg=event.target.closest('#floor');
  if(!svg)return;
  if(ui.wallMode&&ui.anchor){
    const p=point(svg,event,home.walls), line=svg.querySelector('#wall-ghost');
    line.setAttribute('x2',p.x);line.setAttribute('y2',p.y);
  }
  if(!drag)return;
  if(Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)>4)drag.moved=true;
  if(drag.moved){
    const p=point(drag.svg,event);
    drag.node.setAttribute('transform',`translate(${p.x} ${p.y})`);
  }
});
root.addEventListener('pointerup',async event=>{
  if(!drag)return;
  const active=drag;drag=null;
  try{
    if(!active.moved){await selectItem(active.item.id);return;}
    const p=point(active.svg,event);
    const roomId=roomAt(home,p)?.id||active.item.roomId;
    ui.item=active.item.id;ui.room=roomId;ui.wall=null;
    await change('/items/'+active.item.id,'PATCH',{...p,roomId},'位置已保存');
  }catch(error){render();toast(error.message,true);}
});
root.addEventListener('pointercancel',()=>{if(drag){drag=null;render();}});
root.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&ui.wallMode){ui.anchor=null;ui.wallMode=false;render();}
  if(!['Enter',' '].includes(event.key)||ui.tab==='cleaning')return;
  const item=event.target.closest('[data-item]');
  const wall=event.target.closest('[data-wall]');
  if(item){event.preventDefault();selectItem(item.dataset.item).catch(error=>toast(error.message,true));}
  if(wall){event.preventDefault();ui.wall=wall.dataset.wall;render();}
});
root.addEventListener('dragstart',event=>{
  const t=event.target.closest('[data-type]');
  if(t){event.dataTransfer.setData('text/qiju-type',t.dataset.type);event.dataTransfer.effectAllowed='copy';}
});
root.addEventListener('dragover',event=>{if(event.target.closest('#floor')&&event.dataTransfer.types.includes('text/qiju-type'))event.preventDefault();});
root.addEventListener('drop',event=>{
  const svg=event.target.closest('#floor');
  if(!svg||ui.tab==='cleaning')return;
  const type=event.dataTransfer.getData('text/qiju-type');
  if(!type)return;
  event.preventDefault();
  addType(type,point(svg,event),true).catch(error=>toast(error.message,true));
});
refresh(true).then(live).catch(error=>{
  if(error.status!==401){render();toast('无法连接本地服务。请检查启动窗口。',true);}
});
