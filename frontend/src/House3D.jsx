import React, { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { DoubleSide, MOUSE, Object3D, Plane, PMREMGenerator, Raycaster, Vector2, Vector3, PCFShadowMap, TextureLoader } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import DeviceModel, {bulbTint,softDisc} from './DeviceModels.jsx';
import {DETAIL_URLS,furnishedScene} from './furnitureMaterials.js';
import {daylightOpenings} from './daylight.js';
import Architecture from './Architecture.jsx';
import IndoorCamera,{GardenView} from './IndoorCamera.jsx';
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
    const width=(room?.width||12)+.36,depth=(room?.depth||8)+.36;
    const x=room?room.x+room.width/2:6,z=room?room.y+room.depth/2:4;
    // An orthographic fit includes the plinth and tall walls. This also lets a
    // long corridor use the canvas width without cropping the top of a small bath.
    c.target.set(x,1.04,z);
    const [dx,dy,dz]=view.name==='top'?[0,22,.01]:view.name==='front'?[1,11,17]:[8.7,13.8,15.5];
    camera.position.set(x+dx,c.target.y+dy,z+dz);camera.lookAt(c.target);
    const right=new Vector3(1,0,0).applyQuaternion(camera.quaternion);
    const up=new Vector3(0,1,0).applyQuaternion(camera.quaternion);
    const span=v=>Math.abs(v.x)*width+Math.abs(v.z)*depth+Math.abs(v.y)*3.04;
    camera.zoom=Math.min(size.width*.90/span(right),size.height*.90/span(up));
    c.minZoom=Math.min(19,camera.zoom*.76);c.maxZoom=Math.max(190,camera.zoom*1.5);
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
function Asset({type,item,dusk=false}) {
  const gltf=useLoader(GLTFLoader,'/models/'+type.model.asset+'.glb');
  const maps=useLoader(TextureLoader,DETAIL_URLS);
  const invalidate=useThree(s=>s.invalidate);
  const {object,shades}=useMemo(()=>{
    const object=furnishedScene(gltf,type,maps).clone(true),shades=[];
    object.traverse(node=>{
      if(node.material?.name==='lamp shade'){
        node.material=node.material.clone();shades.push(node.material);
      }
    });
    return {object,shades};
  },[gltf,type.id,maps]);
  useLayoutEffect(()=>{
    if(!shades.length||!item)return;
    const on=item.connection==='online'&&item.state.power;
    for(const mat of shades){
      mat.emissive.copy(bulbTint(item));
      mat.color.set(on?'#dac8a7':'#d5c9b1');
      mat.emissiveIntensity=on?(item.state.brightness??0)/100*(dusk?1.10:.39):0;
    }
    invalidate();
  },[shades,item?.connection,item?.state.power,item?.state.brightness,item?.state.color_temp,dusk,invalidate]);
  useEffect(()=>()=>shades.forEach(mat=>mat.dispose()),[shades]);
  const reverse=type.model.wallMounted&&type.model.source!=='qiju';
  return <primitive object={object} dispose={null} scale={[type.width,type.model.height,type.depth]} rotation-y={reverse?Math.PI:0}/>;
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
    {type.model?.animation==='fan'?<Fan item={item} type={type}/>:type.model?.asset?<Asset {...{type,item,dusk}}/>:<DeviceModel item={item} type={type} clipHeight={clipHeight}/>}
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

function WindowLight({source,dusk}){
  const target=useMemo(()=>new Object3D(),[]);
  return <><primitive object={target} position={source.target}/><spotLight target={target} position={source.position}
    color={dusk?'#bacde2':'#fff1d7'} intensity={source.area*(dusk?.68:8.1)} angle={1.13} penumbra={.94} decay={2} distance={7}/></>;
}
function Lighting({home,room,types,dusk,inside}){
  const {scene,gl,invalidate,size}=useThree();
  const target=useMemo(()=>new Object3D(),[]);
  useLayoutEffect(()=>{
    // A small prefiltered studio environment gives metal and glass a real reflection.
    // It is generated once per canvas, independently of the number of lights or models.
    const studio=new RoomEnvironment(),pmrem=new PMREMGenerator(gl);
    const baked=pmrem.fromScene(studio,.04,.1,50,{size:64});
    scene.environment=baked.texture;studio.dispose();pmrem.dispose();invalidate();
    return ()=>{scene.environment=null;baked.dispose();};
  },[gl,scene,invalidate]);
  useEffect(()=>{scene.environmentIntensity=dusk?.15:.32;invalidate();},[scene,dusk,invalidate]);
  const openings=useMemo(()=>daylightOpenings(home,room,types),[home.walls,home.items,home.rooms,room,types]);
  const lights=useMemo(()=>{
    const on=home.items.filter(i=>(!room||room.id===i.roomId)&&i.connection==='online'&&i.state.power&&i.state.brightness>0)
      .sort((a,b)=>b.state.brightness-a.state.brightness);
    const rooms=new Set(),first=[],extra=[];
    for(const item of on){
      if(rooms.has(item.roomId))extra.push(item);
      else{first.push(item);rooms.add(item.roomId);}
    }
    return first.concat(extra).slice(0,8);
  },[home.items,room]);
  const x=room?room.x+room.width/2:6,z=room?room.y+room.depth/2:4;
  const resolution=size.width<520?1024:2048;
  return <>
    <primitive object={target} position={[x,0,z]}/>
    <hemisphereLight args={[dusk?'#c0cde1':'#f7f7f0',dusk?'#817c77':'#beaa94',dusk?.46:.76]}/>
    <directionalLight target={target} position={dusk?[x-6,8,z-5]:[x-7,inside?7.2:12,z+5]} color={dusk?'#b6c6d5':'#fff3e2'}
      intensity={dusk?.61:2.10} castShadow shadow-mapSize={[resolution,resolution]} shadow-radius={4}
      shadow-camera-left={-10} shadow-camera-right={10} shadow-camera-top={10} shadow-camera-bottom={-10}
      shadow-normalBias={.016} shadow-bias={-.00016}/>
    <directionalLight target={target} position={[x+6,7,z+2]} intensity={dusk?.23:.47} color={dusk?'#c8d3e4':'#e8f0f4'}/>
    {openings.map(source=><WindowLight key={source.id} {...{source,dusk}}/>)}
    {lights.map(i=>{
      const t=types.get(i.typeId),pendant=t.model.layer==='ceiling';
      const height=elevation(i,t,home)+(pendant?-.04:t.model.height*.83);
      const intensity=(.3+i.state.brightness/100)*(pendant?6.1:t.model.layer==='surface'?2.7:4.4);
      return <pointLight key={i.id} position={[i.x,height,i.y]} color={bulbTint(i)}
        intensity={intensity*(dusk?1:.33)} distance={pendant?5.5:3.4} decay={2}/>;
    })}
  </>;
}

function ContactShadows({home,room,types}){
  const mesh=useRef(null);
  const feet=useMemo(()=>home.items.filter(i=>{
    const t=types.get(i.typeId);
    return (!room||i.roomId===room.id)&&!t.model.layer&&!t.model.device&&t.width*t.depth>.22;
  }),[home.items,room,types]);
  useLayoutEffect(()=>{
    if(!mesh.current)return;
    const pose=new Object3D();
    feet.forEach((i,index)=>{
      const t=types.get(i.typeId);
      pose.position.set(i.x,.003,i.y);pose.rotation.set(-Math.PI/2,0,-i.rotation*Math.PI/180);
      pose.scale.set(t.width*1.25,t.depth*1.25,1);pose.updateMatrix();mesh.current.setMatrixAt(index,pose.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate=true;mesh.current.computeBoundingSphere();
  },[feet,types]);
  if(!feet.length)return null;
  return <instancedMesh key={feet.length} ref={mesh} args={[undefined,undefined,feet.length]} raycast={()=>{}}>
    <planeGeometry args={[1,1]}/><meshBasicMaterial map={softDisc()} color="#50423a" transparent opacity={.22} depthWrite={false}/>
  </instancedMesh>;
}
class ViewError extends React.Component {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<div className="view-error"><strong>三维画布未能加载</strong><p>可检查浏览器硬件加速，或切换到平面图继续布置。</p><button onClick={this.props.onFlat}>打开平面图</button></div>:this.props.children;}
}

function ReadyPart({tracker,id}){
  const invalidate=useThree(s=>s.invalidate);
  useLayoutEffect(()=>{
    tracker.waiting.delete(id);invalidate();
  },[tracker,id,invalidate]);
  return null;
}
function ReadyFrame({tracker,show}){
  const pending=useRef(0);
  useLayoutEffect(()=>()=>cancelAnimationFrame(pending.current),[tracker]);
  useFrame(()=>{
    if(tracker.waiting.size||tracker.reported)return;
    tracker.reported=true;
    // R3F draws just after its frame callbacks. The following animation frame
    // signals that the complete scene was drawn, including on demand canvases.
    pending.current=requestAnimationFrame(()=>show(tracker));
  });
  return null;
}
export default function House3D({home,selected,focus,view,low,tool,onPick,onPoint,onMove,onFlat,onDropModel,mounting,anchor,labels,dusk=false,shot,onBearing}) {
  const room=home.rooms.find(r=>r.id===focus);
  const inside=!!shot,isolated=inside?undefined:room;
  const visibleWalls=useMemo(()=>home.walls.map(w=>clipWall(w,room)).filter(Boolean),[home.walls,room]);
  const types=useMemo(()=>new Map(home.types.map(t=>[t.id,t])),[home.types]);
  const visible=home.items.flatMap(item=>{
    const type=types.get(item.typeId),model=type.model,chosen=selected===item.id;
    if(isolated&&item.roomId!==isolated.id&&!(model.mount&&item.x>=isolated.x&&item.x<=isolated.x+isolated.width&&item.y>=isolated.y&&item.y<=isolated.y+isolated.depth))return [];
    let clipHeight;
    if(low&&!inside&&!chosen){
      if(model.layer==='ceiling')return [];
      if(model.layer==='wall'){
        const wall=item.wallId?visibleWalls.find(w=>w.id===item.wallId):nearbyWall(item,visibleWalls);
        if(wall){
          const height=wallHeight(wall,low,room);
          clipHeight=height-elevation(item,type,home);
          if(clipHeight<=.001||(!model.mount&&height<.3&&clipHeight<(model.height||.4)))return [];
        }
      }
    }
    return [{item,type,clipHeight,chosen}];
  });
  const signature=JSON.stringify([home.name,focus,low,dusk,shot?.eye,(isolated?[isolated]:home.rooms).map(r=>[r.id,r.floorFinish]),visible.map(({item})=>[item.id,item.typeId])]);
  const tracker=useMemo(()=>({waiting:new Set(['architecture',...(inside?['outlook']:[]),...visible.map(v=>'item:'+v.item.id)]),reported:false}),[signature]);
  const [painted,showPainted]=useState(null),ready=painted===tracker;
  return <ViewError onFlat={onFlat}><div className="house-render" data-scene-ready={ready} data-visible-models={visible.length} aria-busy={!ready} style={{position:'absolute',inset:0}}>
    <Canvas orthographic frameloop="demand" dpr={[1,1.55]} shadows={{type:PCFShadowMap}}
    gl={{antialias:true,powerPreference:'high-performance'}} camera={{near:.1,far:120}}
    fallback={<div className="view-error"><p>此浏览器无法创建 WebGL 画布。</p><button onClick={onFlat}>打开平面图</button></div>}>
    <color attach="background" args={[dusk?'#393e43':'#e7e3db']}/>
    <Lighting {...{home,room,types,dusk,inside}}/>
    {inside&&<Suspense fallback={null}><GardenView dusk={dusk}/><ReadyPart tracker={tracker} id="outlook"/></Suspense>}
    <group onClick={e=>{if(e.delta<=4){stop(e);if(!inside){const p=(mounting&&wallHit(e))||groundPoint(e);if(p)onPoint(p.x,p.z);}}}}>
      <Suspense fallback={null}><Architecture home={home} focus={isolated?.id} low={low&&!inside} inside={inside}/><ReadyPart tracker={tracker} id="architecture"/></Suspense>
      {!inside&&<mesh rotation={[-Math.PI/2,0,0]} position={[6,-.454,4]} receiveShadow><planeGeometry args={[100,100]}/>
        <shadowMaterial color={dusk?'#11171c':'#756e65'} opacity={dusk?.36:.23} depthWrite={false}/></mesh>}
    </group>
    <ContactShadows {...{home,room,types}}/>
    {visible.map(({item,type,clipHeight,chosen})=><Suspense key={item.id} fallback={null}>
      <Model {...{item,type,home,tool,onPick,onPoint,onMove,dusk,clipHeight}} selected={!inside&&chosen}/>
      <ReadyPart tracker={tracker} id={'item:'+item.id}/>
    </Suspense>)}
    {anchor&&<mesh position={[anchor.x,.065,anchor.y]}><sphereGeometry args={[.12,12,8]}/><meshBasicMaterial color="#d37541"/></mesh>}
    {!inside&&labels&&tool==='select'&&<DeviceLayer home={home} focus={focus} select={onPick}/>}
    {inside?<IndoorCamera shot={shot} reset={view} onBearing={onBearing}/>:<CameraRig view={view} room={room} editing={tool!=='select'} onDropModel={onDropModel} types={home.types}/>}
    <ReadyFrame tracker={tracker} show={showPainted}/>
  </Canvas>{!ready&&<span className="scene-loading" role="status"
    style={{position:'absolute',left:'50%',bottom:12,transform:'translateX(-50%)',pointerEvents:'none',padding:'4px 10px',borderRadius:4,whiteSpace:'nowrap',background:'#faf7efed',color:'#524d42',fontSize:12}}>正在载入空间模型…</span>}</div></ViewError>;
}
