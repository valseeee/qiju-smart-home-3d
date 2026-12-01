import React,{useEffect,useRef,useState} from 'react';
import {Archive,Armchair,ArrowRight,Box,CloudSun,Disc3,DoorOpen,Eye,EyeOff,Menu,MessagesSquare,ScrollText,Workflow,X} from 'lucide-react';

export const routes=[
  ['studio','空间工作台',Box],['items','物品与设备',Armchair],['scenes','自动化场景',Workflow],
  ['environment','环境与自适应',CloudSun],['cleaning','清洁机器人',Disc3],
  ['assistant','智能管家',MessagesSquare],['logs','操作记录',ScrollText],['backup','备份与恢复',Archive]
];

export function Brand(){
  return <span className="wordmark"><img src="/qiju.svg" alt="" width="36" height="36"/><b>栖居</b></span>;
}

export function Navigation({tab,nav,link,logout}){
  const [open,setOpen]=useState(false),menu=useRef(null),toggle=useRef(null);
  useEffect(()=>{setOpen(false);window.scrollTo(0,0);},[tab]);
  useEffect(()=>{
    if(!open)return;
    const esc=e=>{if(e.key==='Escape'){setOpen(false);toggle.current?.focus();}};
    const outside=e=>{if(!menu.current?.contains(e.target)&&!toggle.current?.contains(e.target))setOpen(false);};
    document.addEventListener('keydown',esc);document.addEventListener('pointerdown',outside);
    return()=>{document.removeEventListener('keydown',esc);document.removeEventListener('pointerdown',outside);};
  },[open]);
  return <header className="masthead"><div className="masthead-inner">
    <button type="button" className="brand-link" aria-label="返回空间工作台" onClick={()=>nav('studio')}><Brand/></button>
    <button type="button" className="nav-toggle" ref={toggle} aria-label={open?'收起导航':'打开导航'} aria-controls="home-navigation" aria-expanded={open} onClick={()=>setOpen(!open)}>
      {open?<X size={18}/>:<Menu size={18}/>}导航
    </button>
    <nav id="home-navigation" ref={menu} className={'home-navigation'+(open?' is-open':'')} aria-label="家庭导航">
      {routes.map(([id,title,Icon])=><button key={id} aria-current={tab===id?'page':undefined} onClick={()=>{setOpen(false);nav(id);}}><Icon size={17} strokeWidth={1.65}/><span>{title}</span></button>)}
    </nav>
    <div className="account-tools"><span className={'connection'+(link==='实时同步'?' connected':'')} role="status"><i/>{link}</span>
      <button className="icon-action" title="退出登录" aria-label="退出登录" onClick={logout}><DoorOpen size={18}/></button></div>
  </div></header>;
}

export function Login({onLogin,error}){
  const [visible,setVisible]=useState(false),[busy,setBusy]=useState(false);
  return <main className="entry-screen">
    <div className="entry-photo"><img src="/interior-entry.webp" width="1400" height="1050" alt="" fetchPriority="high"/></div>
    <div className="entry-content"><Brand/><form aria-busy={busy} onSubmit={async e=>{
      e.preventDefault();if(busy)return;const data=new FormData(e.currentTarget);
      setBusy(true);try{await onLogin(data.get('username'),data.get('password'));}finally{setBusy(false);}
    }}>
      <h1>登录家庭工作台</h1><p>使用管理员账号进入你的住宅。</p>
      <label className="field"><span>账号</span><input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} defaultValue="admin" required/></label>
      <label className="field" htmlFor="house-password">密码</label>
      <div className="password-entry"><input id="house-password" name="password" type={visible?'text':'password'} required autoComplete="current-password" aria-invalid={!!error} aria-describedby={error?'login-error':undefined}/>
        <button type="button" aria-label={visible?'隐藏密码':'显示密码'} aria-pressed={visible} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={17}/>:<Eye size={17}/>}</button></div>
      {error&&<p id="login-error" role="alert" className="danger">{error}</p>}
      <button className="primary enter-button" disabled={busy}>{busy?'正在登录…':'登录'}<ArrowRight size={17}/></button>
    </form></div>
  </main>;
}

const descriptions={
  items:'按房间和类别查找物品，在详情中设置设备。',
  scenes:'把多个设备动作编成场景，预览每一步后执行。',
  environment:'记录住宅的环境读数，调整自动响应的条件。',
  cleaning:'查看机器人路线，安排分房清扫与返航。',
  assistant:'用日常语言控制设备，确认动作后执行。',
  logs:'查看设备命令回执与场景执行过程。',
  backup:'导出整屋配置，或预览并恢复已有备份。'
};
export function PageHeading({tab,meta,children}){
  return <header className="section-heading"><div><h1>{routes.find(r=>r[0]===tab)?.[1]}</h1><p>{meta||descriptions[tab]}</p></div>{children&&<div className="heading-actions">{children}</div>}</header>;
}
