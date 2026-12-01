import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useLoader, useThree } from '@react-three/fiber';
import { DoubleSide, MOUSE, Plane, Raycaster, Vector2, Vector3, PCFSoftShadowMap } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import DeviceModel, { LightEffect } from './DeviceModels.jsx';
import Architecture from './Architecture.jsx';
import DeviceLayer from './DeviceLayer.jsx';
import { elevation } from './layout.js';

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
      const mounted=types.find(t=>t.id===typeId)?.model?.mount;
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
  return <mesh rotation={[-Math.PI/2,0,0]} position={[0,.023,0]} scale={[type.width+.14,type.depth+.14,1]}>
    <ringGeometry args={[.55,.585,48]}/><meshBasicMaterial color="#1a7569" side={DoubleSide} depthWrite={false}/></mesh>;
}
function Model({item,type,home,selected,onPick,tool,onPoint,onMove}) {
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
    {type.model?.asset?<Asset type={type}/>:<DeviceModel item={item} type={type}/>}
    {'brightness' in item.state&&<LightEffect item={item} height={(type.model?.height||1)*.86}/>}
    {selected&&<Marker type={type}/>}
  </group>;
}
class ViewError extends React.Component {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<div className="view-error"><strong>三维画布未能加载</strong><p>可检查浏览器硬件加速，或切换到平面图继续布置。</p><button onClick={this.props.onFlat}>打开平面图</button></div>:this.props.children;}
}
export default function House3D({home,selected,focus,view,low,tool,onPick,onPoint,onMove,onFlat,onDropModel,mounting,anchor,labels}) {
  const room=home.rooms.find(r=>r.id===focus);
  return <ViewError onFlat={onFlat}><Canvas orthographic frameloop="demand" dpr={[1,1.55]} shadows={{type:PCFSoftShadowMap}}
    gl={{antialias:true,powerPreference:'high-performance'}} camera={{near:.1,far:120}}
    fallback={<div className="view-error"><p>此浏览器无法创建 WebGL 画布。</p><button onClick={onFlat}>打开平面图</button></div>}>
    <color attach="background" args={['#e3e9df']}/>
    <hemisphereLight args={['#fff7e6','#b4c4bb',1.85]}/>
    <directionalLight position={[-4,14,8]} intensity={1.8} castShadow shadow-mapSize={[2048,2048]}
      shadow-camera-left={-15} shadow-camera-right={15} shadow-camera-top={15} shadow-camera-bottom={-15}
      shadow-normalBias={.025} shadow-bias={-.00012}/>
    <directionalLight position={[14,8,-5]} intensity={.68} color="#f5e4c7"/>
    <group onClick={e=>{if(e.delta<=4){stop(e);const p=(mounting&&wallHit(e))||groundPoint(e);if(p)onPoint(p.x,p.z);}}}>
      <Architecture home={home} focus={focus} low={low}/>
      <mesh rotation={[-Math.PI/2,0,0]} position={[6,-.454,4]} receiveShadow><planeGeometry args={[100,100]}/>
        <meshStandardMaterial color="#e0e6dc" roughness={1}/></mesh>
    </group>
    {home.items.map(item=><Suspense key={item.id} fallback={null}><Model {...{item,home,tool,onPick,onPoint,onMove}} selected={selected===item.id} type={home.types.find(t=>t.id===item.typeId)}/></Suspense>)}
    {anchor&&<mesh position={[anchor.x,.065,anchor.y]}><sphereGeometry args={[.12,12,8]}/><meshBasicMaterial color="#d37541"/></mesh>}
    {labels&&tool==='select'&&<DeviceLayer home={home} focus={focus} select={onPick}/>}
    <CameraRig view={view} room={room} editing={tool!=='select'} onDropModel={onDropModel} types={home.types}/>
  </Canvas></ViewError>;
}
