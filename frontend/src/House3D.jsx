import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { DoubleSide, MOUSE, Plane, Raycaster, Vector2, Vector3, PCFShadowMap } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import DeviceModel, {bulbTint,LightEffect} from './DeviceModels.jsx';
import Architecture from './Architecture.jsx';
import DeviceLayer from './DeviceLayer.jsx';
import {clipWall,elevation,wallHeight} from './layout.js';

const groundPlane = new Plane(new Vector3(0,1,0),0);
const groundPoint = e => e.ray.intersectPlane(groundPlane,new Vector3());
const stop = event => event.stopPropagation();

function wallHit(hit){
  for(let obj=hit?.object;obj;obj=obj.parent)if(obj.userData.wallId)return hit.point;
  return null;
}

function CameraRig({view,room,editing,onDropModel,types}) {
  const {camera,gl,scene,size,invalidate}=useThree();
  const ctrl=useRef(null);
  useEffect(()=>{
    const c=new OrbitControls(camera,gl.domElement);
    c.maxPolarAngle=Math.PI*.46;c.minZoom=19;c.maxZoom=190;c.enablePan=true;
    c.mouseButtons={LEFT:MOUSE.ROTATE,MIDDLE:MOUSE.DOLLY,RIGHT:MOUSE.PAN};
    c.addEventListener('change',invalidate);ctrl.current=c;
    return ()=>{c.removeEventListener('change',invalidate);c.dispose();ctrl.current=null;};
  },[camera,gl,invalidate]);
  useEffect(()=>{
    const c=ctrl.current;
    const x=room?room.x+room.width/2:6, z=room?room.y+room.depth/2:4;
    c.target.set(x,.58,z);
    const [dx,dy,dz]=view.name==='top'?[0,22,.01]:view.name==='front'?[1,11,17]:[8.7,13.8,15.5];
    camera.position.set(x+dx,dy,z+dz);
    const span=room?Math.max(room.width,room.depth)*1.65:16.15;
    camera.zoom=Math.min(size.width/span,size.height/(room?span*.78:10.85));
    camera.updateProjectionMatrix();c.update();invalidate();
  },[camera,size.width,size.height,room?.id,room?.width,room?.depth,room?.x,room?.y,view]);
  useEffect(()=>{if(ctrl.current)ctrl.current.enableRotate=!editing;},[editing]);
  useEffect(()=>{
    const canvas=gl.domElement, raycaster=new Raycaster();
    function drop(e){
      const typeId=e.dataTransfer.getData('text/qiju-type');
      if(!typeId)return;
      e.preventDefault();e.stopPropagation();
      const rect=canvas.getBoundingClientRect();
      const pointer=new Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
      raycaster.setFromCamera(pointer,camera);
      const model=types.find(t=>t.id===typeId)?.model;
      const mounted=model?.mount||model?.wallMounted;
      const face=mounted&&wallHit(raycaster.intersectObjects(scene.children,true)[0]);
      const point=face||raycaster.ray.intersectPlane(groundPlane,new Vector3());
      if(point)onDropModel(typeId,point.x,point.z);
    }
    canvas.addEventListener('drop',drop);
    return ()=>canvas.removeEventListener('drop',drop);
  },[camera,gl,scene,onDropModel,types]);
  return null;
}
function Asset({type}) {
  const gltf=useLoader(GLTFLoader,'/models/'+type.model.asset+'.glb');
  const object=useMemo(()=>{
    const instance=gltf.scene.clone(true);
    instance.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
    return instance;
  },[gltf]);
  return <primitive object={object} dispose={null} scale={[type.width,type.model.height,type.depth]}/>;
}
function Marker({type}) {
  const x=type.width/2+.045,z=type.depth/2+.045,arm=Math.min(.18,x*.65,z*.65);
  return <group position={[0,.027,0]}>{[-1,1].flatMap(i=>[-1,1].map(j=><group key={i+','+j}>
    <mesh position={[i*(x-arm/2),0,j*z]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[arm,.025]}/><meshBasicMaterial color="#13715c" side={DoubleSide} depthWrite={false}/></mesh>
    <mesh position={[i*x,0,j*(z-arm/2)]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[.025,arm]}/><meshBasicMaterial color="#13715c" side={DoubleSide} depthWrite={false}/></mesh>
  </group>))}</group>;
}
function Fan({item,type}){
  const shaft=useRef(null), invalidate=useThree(s=>s.invalidate);
  const motion=useMemo(()=>window.matchMedia('(prefers-reduced-motion: reduce)'),[]);
  useEffect(()=>{const redraw=()=>invalidate();motion.addEventListener('change',redraw);return()=>motion.removeEventListener('change',redraw);},[motion,invalidate]);
  useFrame((_,delta)=>{
    if(!shaft.current||!item.state.power||item.connection!=='online'||motion.matches)return;
    shaft.current.rotation.y+=Math.min(delta,.08)*({low:1.8,medium:3.4,high:5.6}[item.state.fan_speed]||1.8);
    invalidate();
  });
  return <group ref={shaft}><Asset type={type}/></group>;
}
function Model({item,type,home,selected,onPick,tool,onPoint,onMove,dusk,clipHeight}) {
  const [preview,setPreview]=useState(null),start=useRef(null);
  const lift=elevation(item,type,home);
  function down(e) {
    if(tool!=='move' || !selected || e.button!==0)return;
    stop(e);const p=groundPoint(e);if(!p)return;
    start.current={dx:item.x-p.x,dz:item.y-p.z,clientX:e.clientX,clientY:e.clientY};
    e.target.setPointerCapture(e.pointerId);
  }
  function moving(e) {
    if(!start.current)return;
    stop(e);const p=groundPoint(e);if(p)setPreview([p.x+start.current.dx,p.z+start.current.dz]);
  }
  function up(e) {
    if(!start.current)return;stop(e);const p=groundPoint(e),offset=start.current;
    start.current=null;setPreview(null);e.target.releasePointerCapture(e.pointerId);
    if(p&&Math.hypot(e.clientX-offset.clientX,e.clientY-offset.clientY)>=4)onMove(p.x+offset.dx,p.z+offset.dz);
  }
  const activate=e=>{
    if(e.delta>4)return;stop(e);
    if(tool==='place'||tool==='wall'||tool==='move'){const p=groundPoint(e);if(p&&!(selected&&tool==='move'))onPoint(p.x,p.z);}
    else onPick(item.id);
  };
  return <group name={'item:'+item.id} position={[preview?.[0]??item.x,lift,preview?.[1]??item.y]} rotation={[0,-item.rotation*Math.PI/180,0]}
    onPointerDown={down} onPointerMove={moving} onPointerUp={up} onPointerCancel={()=>{start.current=null;setPreview(null);}} onClick={activate}>
    {type.model?.animation==='fan'?<Fan item={item} type={type}/>:type.model?.asset?<Asset type={type}/>:<DeviceModel item={item} type={type} clipHeight={clipHeight}/>}
    {'brightness' in item.state&&<LightEffect item={item} height={(type.model?.height||1)*.86} poolY={type.model?.layer==='ceiling'?-lift:0} dusk={dusk}/>}
    {selected&&<Marker type={type}/>}
  </group>;
}

function nearbyWall(item,walls){
  let nearest=null,distance=.34;
  for(const w of walls){
    const dx=w.x2-w.x1,dy=w.y2-w.y1;
    const at=Math.max(0,Math.min(1,((item.x-w.x1)*dx+(item.y-w.y1)*dy)/(dx*dx+dy*dy)));
    const d=Math.hypot(item.x-w.x1-at*dx,item.y-w.y1-at*dy);
    if(d<distance){nearest=w;distance=d;}
  }
  return nearest;
}
class ViewError extends React.Component {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<div className="view-error"><strong>三维画布未能加载</strong><p>可检查浏览器硬件加速，或切换到平面图继续布置。</p><button onClick={this.props.onFlat}>打开平面图</button></div>:this.props.children;}
}
export default function House3D({home,selected,focus,view,low,tool,onPick,onPoint,onMove,onFlat,onDropModel,mounting,anchor,labels,dusk=false}) {
  const room=home.rooms.find(r=>r.id===focus);
  const visibleWalls=useMemo(()=>home.walls.map(w=>clipWall(w,room)).filter(Boolean),[home.walls,room]);
  const types=useMemo(()=>new Map(home.types.map(t=>[t.id,t])),[home.types]);
  const lit=dusk?home.items.filter(i=>i.connection==='online'&&i.state.power&&i.state.brightness&&(!focus||i.roomId===focus)).slice(0,4):[];
  return <ViewError onFlat={onFlat}><Canvas orthographic frameloop="demand" dpr={[1,1.55]} shadows={{type:PCFShadowMap}}
    gl={{antialias:true,powerPreference:'high-performance'}} camera={{near:.1,far:120}}
    fallback={<div className="view-error"><p>此浏览器无法创建 WebGL 画布。</p><button onClick={onFlat}>打开平面图</button></div>}>
    <color attach="background" args={[dusk?'#35444a':'#edeae2']}/>
    <hemisphereLight args={[dusk?'#b4c9de':'#fffcf2',dusk?'#555b66':'#b8c7c4',dusk?.84:1.65]}/>
    <directionalLight position={dusk?[-8,8,-3]:[-3,15,8]} color={dusk?'#ffbd87':'#fff4df'} intensity={dusk?1.35:1.95}
      castShadow shadow-mapSize={[2048,2048]} shadow-radius={2.8}
      shadow-camera-left={-15} shadow-camera-right={15} shadow-camera-top={15} shadow-camera-bottom={-15}
      shadow-normalBias={.025} shadow-bias={-.00012}/>
    <directionalLight position={[14,8,-5]} intensity={dusk?.46:.74} color={dusk?'#a9c6e5':'#e6f0ef'}/>
    {lit.map(i=>{const t=home.types.find(t=>t.id===i.typeId);
      return <pointLight key={i.id} position={[i.x,elevation(i,t,home)+(t.model.height||1)*.87,i.y]}
        color={bulbTint(i)} intensity={1+i.state.brightness*.068} distance={4.8} decay={2}/>;})}
    <group onClick={e=>{if(e.delta<=4){stop(e);const p=(mounting&&wallHit(e))||groundPoint(e);if(p)onPoint(p.x,p.z);}}}>
      <Architecture home={home} focus={focus} low={low}/>
      <mesh rotation={[-Math.PI/2,0,0]} position={[6,-.454,4]} receiveShadow><planeGeometry args={[100,100]}/>
        <meshStandardMaterial color={dusk?'#57656c':'#e9e6dd'} roughness={1}/></mesh>
    </group>
    {home.items.map(item=>{
      const type=types.get(item.typeId),model=type.model,chosen=selected===item.id;
      if(room&&item.roomId!==room.id&&!(model.mount&&item.x>=room.x&&item.x<=room.x+room.width&&item.y>=room.y&&item.y<=room.y+room.depth))return null;
      let clipHeight;
      if(low&&!chosen){
        if(model.layer==='ceiling')return null;
        if(model.layer==='wall'){
          const wall=item.wallId?visibleWalls.find(w=>w.id===item.wallId):nearbyWall(item,visibleWalls);
          if(wall){
            const height=wallHeight(wall,low,room);
            clipHeight=height-elevation(item,type,home);
            if(!model.mount&&height<.3&&clipHeight<(model.height||.4))return null;
            if(clipHeight<=.001)return null;
          }
        }
      }
      return <Suspense key={item.id} fallback={null}><Model {...{item,type,home,tool,onPick,onPoint,onMove,dusk,clipHeight}} selected={chosen}/></Suspense>;
    })}
    {anchor&&<mesh position={[anchor.x,.065,anchor.y]}><sphereGeometry args={[.12,12,8]}/><meshBasicMaterial color="#d37541"/></mesh>}
    {labels&&tool==='select'&&<DeviceLayer home={home} focus={focus} select={onPick}/>}
    <CameraRig view={view} room={room} editing={tool!=='select'} onDropModel={onDropModel} types={home.types}/>
  </Canvas></ViewError>;
}
