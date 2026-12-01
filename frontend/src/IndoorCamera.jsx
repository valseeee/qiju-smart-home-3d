import {useLayoutEffect,useRef,useState} from 'react';
import {useLoader,useThree} from '@react-three/fiber';
import {BackSide,MathUtils,PerspectiveCamera,SRGBColorSpace,TextureLoader} from 'three';

// The camera turns in place. The actual floor plan determines the safe observation
// points, so a drag can never put the visitor through a cupboard or a partition.
export default function IndoorCamera({shot,reset,onBearing}){
  const {get,set,gl,size,invalidate}=useThree();
  const [lens]=useState(()=>new PerspectiveCamera(60,1,.045,100));
  const homeAngles=useRef([0,0]);
  const [x,y,z]=shot.eye,[tx,ty,tz]=shot.target;
  useLayoutEffect(()=>{
    const original=get().camera;
    set({camera:lens});return()=>set({camera:original});
  },[lens,get,set]);
  useLayoutEffect(()=>{
    lens.aspect=size.width/Math.max(1,size.height);
    lens.fov=MathUtils.clamp(MathUtils.radToDeg(2*Math.atan(Math.tan(MathUtils.degToRad(39))/lens.aspect)),53,89);
    lens.updateProjectionMatrix();invalidate();
  },[lens,size.width,size.height,invalidate]);
  useLayoutEffect(()=>{
    lens.position.set(x,y,z);lens.lookAt(tx,ty,tz);lens.rotation.reorder('YXZ');
    homeAngles.current=[lens.rotation.y,lens.rotation.x];onBearing(-lens.rotation.y);invalidate();
  },[lens,x,y,z,tx,ty,tz,reset,onBearing,invalidate]);
  useLayoutEffect(()=>{
    const el=gl.domElement,oldIndex=el.getAttribute('tabindex'),oldLabel=el.getAttribute('aria-label');
    el.tabIndex=0;el.setAttribute('aria-label','室内视图，拖动或使用方向键环视，Home 键复位');
    let drag=null;
    function turn(yaw,pitch){
      lens.rotation.set(MathUtils.clamp(pitch,-1.12,1.07),yaw,0,'YXZ');
      onBearing(-yaw);invalidate();
    }
    function down(e){
      if(drag||e.button!==0||e.isPrimary===false)return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY};
      el.setPointerCapture(e.pointerId);el.focus({preventScroll:true});
    }
    function move(e){
      if(!drag||e.pointerId!==drag.id)return;
      const scale=MathUtils.degToRad(lens.fov)/Math.max(1,el.clientHeight);
      turn(lens.rotation.y+(e.clientX-drag.x)*scale,lens.rotation.x+(e.clientY-drag.y)*scale);
      drag.x=e.clientX;drag.y=e.clientY;
    }
    function up(e){
      if(e.pointerId!==drag?.id)return;
      drag=null;if(el.hasPointerCapture(e.pointerId))el.releasePointerCapture(e.pointerId);
    }
    function key(e){
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      const steps={ArrowLeft:[.14,0],ArrowRight:[-.14,0],ArrowUp:[0,.09],ArrowDown:[0,-.09]};
      if(e.key==='Home'){e.preventDefault();turn(...homeAngles.current);}
      else if(steps[e.key]){e.preventDefault();const [horizontal,vertical]=steps[e.key];turn(lens.rotation.y+horizontal,lens.rotation.x+vertical);}
    }
    el.addEventListener('pointerdown',down);el.addEventListener('pointermove',move);
    el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);el.addEventListener('lostpointercapture',up);
    el.addEventListener('keydown',key);
    return ()=>{
      el.removeEventListener('pointerdown',down);el.removeEventListener('pointermove',move);
      el.removeEventListener('pointerup',up);el.removeEventListener('pointercancel',up);el.removeEventListener('lostpointercapture',up);
      el.removeEventListener('keydown',key);
      if(drag&&el.hasPointerCapture(drag.id))el.releasePointerCapture(drag.id);
      if(oldIndex===null)el.removeAttribute('tabindex');else el.setAttribute('tabindex',oldIndex);
      if(oldLabel===null)el.removeAttribute('aria-label');else el.setAttribute('aria-label',oldLabel);
    };
  },[gl,lens,onBearing,invalidate]);
  return null;
}

export function GardenView({dusk}){
  const pano=useLoader(TextureLoader,'/materials/window-garden.webp');
  pano.colorSpace=SRGBColorSpace;
  return <mesh position={[6,1.45,4]} rotation-y={Math.PI} renderOrder={-10} raycast={()=>{}}>
    <sphereGeometry args={[46,48,24]}/>
    <meshBasicMaterial map={pano} side={BackSide} color={dusk?'#646f81':'#f2f1e9'} toneMapped={false} depthWrite={false}/>
  </mesh>;
}
