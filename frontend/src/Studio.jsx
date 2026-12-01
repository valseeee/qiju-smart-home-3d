import React,{lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Armchair,ArrowLeft,ArrowUpRight,Box,ChevronLeft,ChevronRight,Compass,Expand,Eye,GalleryHorizontalEnd,Grid2X2,House,Layers3,MapPin,MoonStar,Move,Plus,Radio,RotateCcw,ScanLine,Search,SquareDashed,Sun,Undo2,X} from 'lucide-react';
import {ModelArt,Inspector,Modal,SceneSymbol} from './Common.jsx';
import {place,wallPoint} from './layout.js';
import Plan from './Plan.jsx';
import {api} from './api.js';
import {roomFinish} from './finishes.js';
import {indoorViews} from './indoorViews.js';

const House3D=lazy(()=>import('./House3D.jsx'));
const hints={select:'点选物品 · 拖动环视 · 滚轮缩放',move:'点击目标位置，或拖动选中的模型',wall:'依次点击两个端点绘制墙体',place:'点击房间地面放置模型'};

function Library({types,choose,close,dragging,setDragging}){
  const [query,setQuery]=useState(''),[category,setCategory]=useState('');
  const matches=types.filter(t=>(!category||t.category===category)&&(t.name+' '+t.category).includes(query.trim()));
  return <aside className={'library'+(dragging?' dragging':'')} aria-label="家具模型库"><div className="spread"><h3>模型库 <small aria-live="polite">{matches.length===types.length?types.length:matches.length+' / '+types.length}</small></h3><button className="bare" onClick={close} aria-label="关闭模型库"><X size={17}/></button></div>
    <label className="search"><Search size={15}/><input aria-label="搜索模型" placeholder="找家具或设备" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <select aria-label="模型类别" value={category} onChange={e=>setCategory(e.target.value)}><option value="">全部类别</option>{[...new Set(types.map(t=>t.category))].map(c=><option key={c}>{c}</option>)}</select>
    <div className="model-options">{matches.map(t=><button key={t.id} draggable onDragStart={e=>{e.dataTransfer.effectAllowed='copy';e.dataTransfer.setData('text/qiju-type',t.id);setDragging(true);}} onDragEnd={()=>setDragging(false)} onClick={()=>choose(t)}><span><ModelArt type={t}/></span><b>{t.name}</b><small>{t.width} × {t.depth} m</small></button>)}
    {!matches.length&&<p className="muted">没有匹配的模型。</p>}</div></aside>;
}
function SampleInspector({item,home,room}){
  if(!item&&room){
    const finish=roomFinish(room,home.finishes);
    return <section className="panel side room-material"><h2>{room.name}材质</h2>
      <img src={'/materials/'+finish.id+'.webp'} alt=""/><div className="spread"><strong>{finish.name}</strong><small>{home.items.filter(i=>i.roomId===room.id).length} 件物品</small></div>
      <p className="muted">点选家具可以查看尺寸与设备能力。</p></section>;
  }
  const t=home.types.find(t=>t.id===item?.typeId);
  if(!t)return <section className="panel side"><h2>样板地材</h2><ul className="sample-finishes">{home.finishes.filter(f=>home.rooms.some(r=>roomFinish(r,home.finishes).id===f.id)).map(f=><li key={f.id}><img src={'/materials/'+f.id+'.webp'} alt=""/>{f.name}</li>)}</ul></section>;
  return <section className="panel side"><h2>样板物品</h2><div className="selected-model"><span className="art"><ModelArt type={t}/></span>
    <div><strong>{item.name}</strong><small>{home.rooms.find(r=>r.id===item.roomId)?.name} · {t.name}</small></div></div>
    <dl className="spec"><div><dt>占地尺寸</dt><dd>{t.width} × {t.depth} m</dd></div>
    {t.model.height&&<div><dt>模型高度</dt><dd>{t.model.height} m</dd></div>}{!!t.capabilities.length&&<div><dt>设备能力</dt><dd>{t.capabilities.map(c=>c.label).join('、')}</dd></div>}</dl></section>;
}
export default function Studio({home:liveHome,selected:liveSelected,select:selectLive,mutate,notify,run,editItem,removeItem,rotate,editRoom,editWall,showScene}){
  const [mode,setMode]=useState('3d'),[tool,setTool]=useState('select'),[lib,setLib]=useState(false),[type,setType]=useState(null);
  const [dragging,setDragging]=useState(false);
  const [focus,setFocus]=useState(''),[full,setFull]=useState(false),[labels,setLabels]=useState(false),[low,setLow]=useState(true),[view,setView]=useState({name:'iso'}),[anchor,setAnchor]=useState(null);
  const [sample,setSample]=useState(null),[samplePick,pickSample]=useState(''),[pending,setPending]=useState(null),[loading,setLoading]=useState(false),[dusk,setDusk]=useState(false);
  const [shotIndex,setShotIndex]=useState(0);
  const cameraArrow=useRef(null);
  const onBearing=useCallback(radians=>cameraArrow.current?.style.setProperty('--bearing',radians+'rad'),[]);
  const home=sample?{...sample,types:liveHome.types,finishes:liveHome.finishes}:liveHome;
  const selected=sample?samplePick:liveSelected,select=sample?pickSample:selectLive;
  const item=home.items.find(i=>i.id===selected);
  const inside=mode==='inside';
  const firstRoom=home.rooms.find(r=>r.id==='living')||home.rooms[0];
  const shownFocus=home.rooms.some(r=>r.id===focus)?focus:(inside?firstRoom?.id||'':'');
  const room=home.rooms.find(r=>r.id===shownFocus), devices=home.items.filter(i=>home.types.find(t=>t.id===i.typeId)?.capabilities.length);
  const viewpoints=useMemo(()=>inside&&room?indoorViews(home,room):[],[inside,room,home.items,home.types,home.walls]);
  const shot=viewpoints[shotIndex]||viewpoints[0],roomIndex=home.rooms.indexOf(room);
  function reset(){setTool('select');setAnchor(null);setType(null);setLib(false);setDragging(false);}
  function switchHome(next){
    reset();setSample(next);pickSample('');setFocus('');setLabels(false);setMode('3d');setLow(true);setShotIndex(0);setView({name:'iso'});setPending(null);
  }
  async function visit(){
    setLoading(true);
    try {const next=await run(()=>api('/showcase'));if(next)switchHome(next);} finally {setLoading(false);}
  }
  async function prepare(){
    setLoading(true);
    try {const result=await run(()=>api('/showcase/preview','POST',{}));if(result)setPending(result);} finally {setLoading(false);}
  }
  async function applySample(){
    setLoading(true);
    try {
      const done=await mutate('/backups/restore','POST',{backup:pending.backup,previewToken:pending.previewToken},'样板间已套用，可在备份与恢复中找回原户型');
      if(done){selectLive(samplePick||sample.items.find(i=>i.state?.power)?.id||sample.items[0]?.id||'');switchHome(null);}
    } finally {setLoading(false);}
  }
  useEffect(()=>{const key=e=>{if(e.key==='Escape'){reset();setFull(false);}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
  function choose(t){if(!home.rooms.length){editRoom(null);notify('请先添加房间。');return;}setType(t);setTool('place');setLib(false);setAnchor(null);}
  async function saveAt(x,y,addType=null,moveId=null){
    if(sample||inside)return;
    try{
      if(x<0||x>12||y<0||y>8)throw Error('请选择图纸范围内的位置。');
      if(room&&(x<room.x-.08||x>room.x+room.width+.08||y<room.y-.08||y>room.y+room.depth+.08))throw Error('请在当前房间内布放，跨房间编辑请先切换到全屋。');
      if(addType||tool==='place'){
        const t=addType||type;
        if(!t)return;
        const pose=place(home,t,x,y);
        if(room&&pose.roomId!==room.id)throw Error('吸附位置在其他房间，请切换到全屋后布放。');
        const saved=await mutate('/items','POST',{...pose,name:t.name,typeId:t.id},'已放置 '+t.name);
        if(saved){select(saved.id);reset();}
      }else if(tool==='move'||moveId){
        const current=home.items.find(i=>i.id===(moveId||selected));if(!current)return;
        const t=home.types.find(t=>t.id===current.typeId);
        const pose=place(home,t,x,y,current.rotation,current.id);
        if(room&&pose.roomId!==room.id)throw Error('跨房间移动请先切换到全屋。');
        const saved=await mutate('/items/'+current.id,'PATCH',pose,'位置已保存');
        if(saved)reset();
      }else if(tool==='wall'){
        const p=wallPoint(home,x,y);
        if(!anchor){setAnchor(p);return;}
        const saved=await mutate('/walls','POST',{x1:anchor.x,y1:anchor.y,x2:p.x,y2:p.y},'墙体已保存');
        if(saved)reset();
      }
    }catch(e){notify(e.message,true);}
  }
  const switchTool=t=>{setAnchor(null);setTool(t);setType(null);setLib(false);};
  const onPoint=(x,y)=>saveAt(x,y);
  const onMove=(x,y,id)=>saveAt(x,y,null,id||selected);
  function onDropModel(typeId,x,y){
    setDragging(false);
    const t=home.types.find(t=>t.id===typeId);
    if(!t)return;
    if(!home.rooms.length){choose(t);return;}
    saveAt(x,y,t);
  }
  const onFlat=()=>setMode('2d');
  const activeModel=tool==='place'?type?.model:tool==='move'?home.types.find(t=>t.id===item?.typeId)?.model:null;
  const inspector={home,item,mutate,edit:editItem,remove:removeItem,rotate};
  function focusRoom(id){
    setFocus(id);setShotIndex(0);setView({name:'iso'});
    if(!id&&inside)setMode('3d');
    if(sample){pickSample('');return;}
    if(id&&item?.roomId!==id)select(home.items.find(v=>v.roomId===id)?.id||'');
  }
  function enterInside(){
    if(!firstRoom||inside)return;
    reset();focusRoom(shownFocus||firstRoom.id);setMode('inside');
  }
  function pickInView(id){
    if(!inside||home.items.find(i=>i.id===id)?.roomId===shownFocus)select(id);
  }
  const area=Number(home.rooms.reduce((sum,r)=>sum+r.width*r.depth,0).toFixed(1));
  return <>
    <header className="section-heading studio-intro"><div><h1>{sample?sample.name:'空间工作台'}</h1>
      <p className="home-facts"><span>{sample?'样板间':'我的住宅'}</span><span>{area} m²</span><span>{home.rooms.length} 个空间</span><span>{home.items.length} 件物品</span><span>{sample?devices.length+' 台样板设备':devices.filter(i=>i.connection==='online').length+' 台设备在线'}</span></p></div>
      <div className="heading-actions">{sample?<><button onClick={()=>switchHome(null)}><ArrowLeft size={16}/>返回我的住宅</button><button className="primary" onClick={prepare} disabled={loading}>套用样板间</button></>:
        <button className="primary" onClick={visit} disabled={loading}><GalleryHorizontalEnd size={17}/>{loading?'正在载入…':'参观样板间'}<ArrowUpRight size={15}/></button>}</div>
    </header>
    <div className="studio-grid">
      <section className={'panel studio '+(full?'expanded':'')} aria-label="Home3D 建模工作区"><div className="studio-head"><div className="mode-tabs" role="group" aria-label="视图">
        <button className={mode==='3d'?'active':''} aria-pressed={mode==='3d'} onClick={()=>setMode('3d')}><Box size={16}/>三维空间</button>
        <button className={inside?'active':''} aria-pressed={inside} disabled={!home.rooms.length} onClick={enterInside}><Eye size={16}/>室内看房</button>
        <button className={mode==='2d'?'active':''} aria-pressed={mode==='2d'} onClick={onFlat}><Grid2X2 size={16}/>平面图</button></div>
        <div className="stage-actions"><label className="view-room"><MapPin size={15}/><select aria-label="定位房间" value={shownFocus} onChange={e=>focusRoom(e.target.value)}><option value="">全屋</option>{home.rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          {mode!=='2d'&&<div className="light-tabs" role="group" aria-label="光照预览"><button aria-pressed={!dusk} onClick={()=>setDusk(false)}><Sun size={15}/>日光</button>
          <button aria-pressed={dusk} onClick={()=>setDusk(true)}><MoonStar size={15}/>暮色</button></div>}
          {!sample&&!inside&&<button className="icon-action" title="添加房间" aria-label="添加房间" onClick={()=>editRoom(null)}><Plus size={17}/></button>}
          <button className="icon-action" title={full?'退出宽屏':'宽屏视图'} aria-label={full?'退出宽屏':'宽屏视图'} onClick={()=>setFull(!full)}>{full?<X size={17}/>:<Expand size={17}/>}</button></div></div>
        <div className={'stage '+(tool!=='select'?'editing ':'')+(inside?'indoor ':'')+(dusk&&mode!=='2d'?'dusk':'')} onDragOver={e=>{if(!sample&&!inside&&e.target.closest('canvas,svg.plan-view')&&e.dataTransfer.types.includes('text/qiju-type')){e.preventDefault();e.dataTransfer.dropEffect='copy';}}}
          onDrop={e=>{const svg=e.target.closest('svg.plan-view'),typeId=e.dataTransfer.getData('text/qiju-type');
            if(!svg||!typeId)return;e.preventDefault();
            const at=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
            onDropModel(typeId,at.x,at.y);}}>
          {inside&&!shot?<div className="view-error"><strong>这里没有足够的观察空间</strong><p>可切换房间，或回到三维空间调整家具。</p><button onClick={()=>setMode('3d')}>返回三维空间</button></div>:mode!=='2d'?<Suspense fallback={<div className="view-error">正在载入三维工作台…</div>}><House3D {...{home,selected,focus:shownFocus,view,low,tool,onPick:pickInView,onPoint,onMove,onFlat,onDropModel,anchor,labels,dusk,shot,onBearing}} mounting={activeModel?.mount||activeModel?.wallMounted}/></Suspense>:
          <Plan {...{home,selected,focus:shownFocus,anchor,tool,onPick:select,onPoint,onMove,onWall:editWall,route:home.cleaning}} readOnly={!!sample}/>}
          {mode==='3d'&&<div className="view-tools"><button title="还原轴测视角" aria-label="还原轴测视角" onClick={()=>setView({name:'iso'})}><Compass size={17}/></button>
            <button title="设备状态图层" aria-label="设备状态图层" aria-pressed={labels} onClick={()=>setLabels(!labels)}><Radio size={17}/></button><button title="俯视" aria-label="俯视" onClick={()=>setView({name:'top'})}><ScanLine size={17}/></button><button aria-label="切换墙高" title={low?'显示完整墙高和高位模型':'剖切墙体，隐藏遮挡视线的高位模型'} aria-pressed={!low} onClick={()=>setLow(!low)}><Layers3 size={17}/></button></div>}
          {!inside&&!home.rooms.length&&<div className="empty-stage"><h3>从第一个房间开始</h3><button onClick={()=>editRoom(null)}>添加房间</button></div>}
          {inside?(shot&&<div className="stage-key"><span>{room.name}</span>视高 {shot.eye[1].toFixed(2)} m<span className="touch-look">拖动环视</span></div>):<div className="stage-key"><span>{mode==='3d'?'Home3D':'平面图'}</span>{room?room.name:'全屋'} · {room?Number((room.width*room.depth).toFixed(1)):'12 × 8'} {room?'m²':'m'}</div>}
          {lib&&<Library types={home.types} choose={choose} close={()=>setLib(false)} {...{dragging,setDragging}}/>}
        </div>
        {inside?<div className="indoor-tools">
          {shot&&<><label className="station"><span>观察点</span><select aria-label="室内观察点" value={viewpoints.indexOf(shot)} onChange={e=>setShotIndex(Number(e.target.value))}>{viewpoints.map((s,i)=><option key={i} value={i}>{s.name}</option>)}</select></label>
            <button className="return-sight" aria-label="重置视线" title="重置视线" onClick={()=>setView({name:'inside'})}><RotateCcw size={16}/></button></>}
          {shot&&<span className="look-hint">拖动环视<span> · 方向键微调</span></span>}
          {room&&<div className="room-pager" role="group" aria-label="逐间参观">
            <button aria-label="上一间" title="上一间" disabled={roomIndex<=0} onClick={()=>focusRoom(home.rooms[roomIndex-1].id)}><ChevronLeft size={17}/></button>
            <span aria-live="polite">{roomIndex+1} / {home.rooms.length}</span><button aria-label="下一间" title="下一间" disabled={roomIndex>=home.rooms.length-1} onClick={()=>focusRoom(home.rooms[roomIndex+1].id)}><ChevronRight size={17}/></button>
          </div>}</div>:sample?<div className="editor-tools sample-tools"><GalleryHorizontalEnd size={16}/><strong>{room?room.name:sample.name}</strong><span className="tool-hint">点选物品查看尺寸，切换房间浏览细节</span></div>:
        <div className="editor-tools"><button className={'primary '+(lib?'held':'')} onClick={()=>{setLib(!lib);setTool('select');setAnchor(null);}}><Armchair size={16}/>模型库</button>
          <button className={tool==='move'?'held':''} disabled={!item} onClick={()=>switchTool(tool==='move'?'select':'move')}><Move size={16}/>移动</button>
          <button className={tool==='wall'?'held':''} onClick={()=>switchTool(tool==='wall'?'select':'wall')}><SquareDashed size={16}/>绘墙</button>
          {tool!=='select'&&<button className="bare" onClick={reset}><Undo2 size={15}/>取消</button>}
          <span className="tool-hint">{type?type.name+' · ':''}{dragging?'在目标位置松开放置模型':anchor?'点击终点完成墙段':activeModel?.wallMounted||activeModel?.mount?'点击目标墙面布放':tool==='select'&&mode==='2d'?'点选物品 · 拖动移位 · 点墙编辑':hints[tool]}</span>
        </div>}
      </section>
      <aside className="rail"><section className="panel side rooms"><div className="spread"><h2>空间导航</h2><button className="text all-rooms" aria-pressed={!shownFocus} onClick={()=>focusRoom('')}><House size={14}/>全屋</button></div>
        <div className="room-map" role="group" aria-label="按实际户型选择房间">{home.rooms.map(r=>{
          const f=roomFinish(r,home.finishes),area=Number((r.width*r.depth).toFixed(1));
          return <button key={r.id} aria-label={r.name} aria-pressed={shownFocus===r.id} title={r.name+' · '+area+' m² · '+f.name}
            onClick={()=>focusRoom(r.id)} style={{left:(r.x/12*100)+'%',top:(r.y/8*100)+'%',width:(r.width/12*100)+'%',height:(r.depth/8*100)+'%','--surface':f.plan,'--grain':f.grain}}>
            <span>{r.name}</span>{r.width>=2.5&&r.depth>=1.8&&<small>{area} m²</small>}
          </button>;})}
          {shot&&<span className="plan-eye" ref={cameraArrow} aria-label="当前观察位置与视线" role="img" style={{left:shot.eye[0]/12*100+'%',top:shot.eye[2]/8*100+'%','--start-bearing':Math.atan2(shot.target[0]-shot.eye[0],shot.eye[2]-shot.target[2])+'rad'}}/>}
        </div>
        {room&&!sample&&!inside&&<button className="text room-edit" onClick={()=>editRoom(room)}>编辑房间</button>}
        <label className="field compact"><span>选中物品</span><select aria-label="选择空间物品" value={item?.id||''} onChange={e=>select(e.target.value)}><option value="">选择…</option>{home.items.filter(i=>!shownFocus||i.roomId===shownFocus||i.id===selected).map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
      </section>{sample?<SampleInspector {...{item,home,room}}/>:<Inspector {...inspector}/>}</aside>
    </div>
    {!sample&&<section className="panel scene-strip"><div><h2>一键场景</h2><p className="muted">查看设备变化后执行</p></div>{home.scenes.slice(0,3).map(s=><button key={s.id} onClick={()=>showScene(s)}><SceneSymbol scene={s}/><span>{s.name}</span><ArrowUpRight size={15}/></button>)}</section>}
    {pending&&<Modal title={'套用「'+sample.name+'」'} close={()=>setPending(null)}>
      <p>将替换当前的房间、墙体与物品。原户型可在“备份与恢复”中找回。</p>
      <table><thead><tr><th>布局</th><th>我的住宅</th><th>套用后</th></tr></thead><tbody>{Object.entries({rooms:'房间',walls:'墙段',items:'物品'}).map(([k,n])=><tr key={k}><td>{n}</td><td>{pending.current[k]}</td><td>{pending.incoming[k]}</td></tr>)}</tbody></table>
      {!!pending.missingSceneRooms.length&&<p className="notice">原场景引用了样板中缺少的房间：{pending.missingSceneRooms.join('、')}。套用后可在自动化场景中调整。</p>}
      {pending.preferredRoomCleared&&<p className="notice">原默认房间在样板中不存在，管家的默认房间将设为未指定。</p>}
      <footer><button onClick={()=>setPending(null)}>取消</button><button onClick={prepare} disabled={loading}>刷新预览</button><button className="primary" onClick={applySample} disabled={loading}>确认套用</button></footer>
    </Modal>}
  </>;
}
