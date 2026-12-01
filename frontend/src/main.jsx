import React,{useCallback,useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Archive,Armchair,Box,ChevronRight,CloudSun,Disc3,DoorOpen,House,Layers3,MessagesSquare,ScrollText,Workflow} from 'lucide-react';
import Studio from './Studio.jsx';
import {Inventory,Scenes,Environment,Cleaning,Logs} from './Pages.jsx';
import {Assistant,Backup} from './Household.jsx';
import {Modal,FeedbackContext} from './Common.jsx';
import {ItemEditor,RoomEditor,SceneEditor,WallEditor,Steps} from './Editors.jsx';
import {place,turn} from './layout.js';
import {api,word} from './api.js';
import './style.css';
import './studio.css';

const pages=[
  ['studio','空间工作台',Box,'住宅建模'],['items','物品与设备',Armchair,'物品管理'],['scenes','自动化场景',Workflow,'场景编排'],
  ['environment','环境与自适应',CloudSun,'环境样本'],['cleaning','清洁机器人',Disc3,'清扫任务'],['assistant','智能管家',MessagesSquare,'家庭助手'],
  ['logs','操作记录',ScrollText,'执行历史'],['backup','备份与恢复',Archive,'家庭数据']
];
const availableView=()=>pages.some(p=>p[0]===location.hash.slice(1))?location.hash.slice(1):'studio';
function Brand(){return <div className="brand"><span><Layers3 size={25}/></span><div><b>栖居</b><small>智能家居工作台</small></div></div>;}
function Login({onLogin,error}){
  return <main className="login"><div className="login-home"><Brand/><div className="login-scene" aria-hidden="true">{['loungeSofa','pottedPlant','lampRoundFloor','tableCoffee'].map(a=><img key={a} src={'/models/'+a+'.webp'} alt=""/>)}</div><h1>从空间开始，<br/>连接家里的每一件设备。</h1></div>
    <form onSubmit={e=>{e.preventDefault();onLogin(new FormData(e.currentTarget).get('password'));}}><h2>登录家庭工作台</h2><p>使用项目启动时显示的管理员口令。</p><label className="field">管理员口令<input name="password" type="password" autoFocus required autoComplete="current-password"/></label>
    <button className="primary">登录 <ChevronRight size={16}/></button>{error&&<p role="alert" className="danger">{error}</p>}</form></main>;
}
function App(){
  const [home,setHome]=useState(null),[ready,setReady]=useState(false),[auth,setAuth]=useState(false),[error,setError]=useState(''),[link,setLink]=useState('正在连接');
  const [tab,setTab]=useState(availableView),[selected,pick]=useState('light'),[dialog,setDialog]=useState(null),[message,setMessage]=useState(null);
  const timer=useRef(null),generation=useRef(0),busy=useRef(new Set()),dialogSerial=useRef(0);
  const notify=useCallback((text,bad=false)=>{setMessage({text,bad});clearTimeout(timer.current);timer.current=setTimeout(()=>setMessage(null),4200);},[]);
  const sync=useCallback(async()=>{const g=++generation.current;const next=await api('/home');if(g===generation.current)setHome(next);return next;},[]);
  function signOut(){generation.current++;dialogSerial.current++;setAuth(false);setHome(null);setDialog(null);setReady(true);setLink('正在连接');}
  useEffect(()=>{function hash(){setTab(availableView());setDialog(null);dialogSerial.current++;}
    window.addEventListener('hashchange',hash);window.addEventListener('qiju:signed-out',signOut);
    api('/session').then(async s=>{if(s.authenticated){await sync();setAuth(true);}}).catch(e=>setError(e.message)).finally(()=>setReady(true));
    return()=>{window.removeEventListener('hashchange',hash);window.removeEventListener('qiju:signed-out',signOut);};},[]);
  useEffect(()=>{
    if(!auth)return;
    let stopped=false,socket,retry,delay=800;let missing=false;
    function open(){
      if(stopped)return;
      socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws/state');
      socket.onopen=()=>{delay=800;missing=false;setLink('实时同步');};
      socket.onmessage=e=>{if(stopped)return;const frame=JSON.parse(e.data);if(frame.type==='state'){generation.current++;setHome(frame.home);}};
      socket.onclose=e=>{if(stopped)return;if(e.code===1008){signOut();return;}missing=true;setLink('正在重连');retry=setTimeout(open,delay);delay=Math.min(delay*2,8000);};
    }
    open();const fallback=setInterval(()=>{if(missing)sync().catch(()=>{});},3000);
    return()=>{stopped=true;clearTimeout(retry);clearInterval(fallback);socket?.close();};
  },[auth,sync]);
  async function run(fn){try{return await fn();}catch(e){notify(e.message||'操作失败',true);return null;}}
  function mutate(path,method,p,msg){
    // One user gesture per endpoint until its outcome comes back (including double taps).
    const key=method+path;if(busy.current.has(key))return Promise.resolve(null);busy.current.add(key);
    return run(async()=>{try{const r=await api(path,method,p);await sync();if(msg)notify(typeof msg==='function'?msg(r):msg,['failed','timeout'].includes(r?.status));return r;}finally{busy.current.delete(key);}});
  }
  async function login(password){try{await api('/login','POST',{password});await sync();setAuth(true);setError('');}catch(e){setError(e.message);}}
  function nav(id){location.hash=id;setTab(id);setDialog(null);}
  const close=()=>{dialogSerial.current++;setDialog(null);};
  const editItem=item=>setDialog({kind:'item',item}), editRoom=room=>setDialog({kind:'room',room}), editScene=scene=>setDialog({kind:'scene',scene});
  const remove=(group,id,name)=>setDialog({kind:'delete',group,id,name});
  function rotate(item){
    const type=home.types.find(t=>t.id===item.typeId), rotation=turn(item.rotation+15);
    return run(()=>{
      place(home,type,item.x,item.y,rotation,item.id,true);
      return mutate('/items/'+item.id,'PATCH',{rotation},'朝向已保存');
    });
  }
  function showScene(scene){if(!scene)return;const ticket=++dialogSerial.current;run(async()=>{const forecast=await api('/scenes/'+scene.id+'/preview');if(ticket===dialogSerial.current)setDialog({kind:'forecast',forecast});});}
  if(!ready)return <main className="loading"><Brand/><p>正在连接家庭工作台…</p></main>;
  if(!auth||!home)return <Login onLogin={login} error={error}/>;
  const info=pages.find(p=>p[0]===tab)||pages[0],select=id=>pick(id);
  const props={home,selected,select,mutate,notify,editItem,editRoom,editScene,rotate,showScene,run,
    removeItem:item=>remove('items',item.id,item.name),editWall:id=>setDialog({kind:'wall',wall:home.walls.find(w=>w.id===id)})};
  const Page={studio:Studio,items:Inventory,scenes:Scenes,environment:Environment,cleaning:Cleaning,assistant:Assistant,logs:Logs,backup:Backup}[tab]||Studio;
  return <FeedbackContext.Provider value={message}><div className="shell"><aside className="sidebar"><Brand/><nav aria-label="家庭导航">{pages.map(([id,name,I])=><button key={id} onClick={()=>nav(id)} aria-label={name} title={name} aria-current={tab===id?'page':undefined}><I size={18}/><span>{name}</span></button>)}</nav>
    <div className="sidebar-foot"><div><i/>家用设备模拟器</div><button aria-label="退出登录" title="退出登录" onClick={()=>run(async()=>{await api('/logout','POST',{});signOut();})}><DoorOpen size={16}/>退出登录</button></div></aside>
    <main className="workspace"><div className="breadcrumb"><House size={14}/>我的住宅 <ChevronRight size={12}/>{info[3]}<span className={'live '+(link==='实时同步'?'ok':'')}><i/>{link}</span></div>
      <header className="pagehead"><div><h1>{info[1]}</h1>{tab==='studio'&&<p>查看户型，布置家具与设备。</p>}</div>{tab==='studio'&&<div className="weather"><CloudSun size={22}/><span>{word(home.env.season)} · 室内 <b>{home.env.indoor}°</b></span></div>}</header>
      <Page {...props} key={tab==='assistant'||tab==='environment'?tab+(home.backupStatus?.savedAt||''):tab}/>
    </main>
    {dialog?.kind==='room'&&<RoomEditor {...dialog} finishes={home.finishes} {...{mutate,close}} remove={r=>remove('rooms',r.id,r.name)}/>}
    {dialog?.kind==='wall'&&<WallEditor wall={dialog.wall} {...{mutate,close}} remove={()=>remove('walls',dialog.wall.id,'该墙段')}/>}
    {dialog?.kind==='item'&&<ItemEditor {...dialog} {...{home,mutate,close,onSelect:select}}/>}
    {dialog?.kind==='scene'&&<SceneEditor {...dialog} {...{home,mutate,close}}/>}
    {dialog?.kind==='delete'&&<Modal title={'移除'+dialog.name} close={close}><p>确认从户型中移除「{dialog.name}」？</p><footer><button onClick={close}>取消</button><button className="danger" onClick={async()=>{if(await mutate('/'+dialog.group+'/'+dialog.id,'DELETE',undefined,'已移除'))close();}}>确认移除</button></footer></Modal>}
    {dialog?.kind==='forecast'&&<Modal title={dialog.forecast.scene.name} wide close={close}><p>{dialog.forecast.scene.description}</p><Steps steps={dialog.forecast.steps}/><footer>{dialog.forecast.steps.some(s=>s.blockedBy==='stale_sample')&&<button onClick={()=>nav('environment')}>更新环境样本</button>}<button onClick={()=>showScene(dialog.forecast.scene)}>刷新预演</button><button className="primary" onClick={async()=>{
      const f=dialog.forecast;if(await mutate('/scenes/'+f.scene.id+'/runs','POST',{previewToken:f.previewToken},'场景已启动')){close();nav('scenes');}}}>启动场景</button></footer></Modal>}
    {message&&!dialog&&<div className={'toast '+(message.bad?'bad':'')} role="status">{message.text}</div>}
  </div></FeedbackContext.Provider>;
}
createRoot(document.getElementById('app')).render(<App/>);
