import React from 'react';
import {CanvasTexture,Color} from 'three';

function Block({at=[0,0,0],size,color,...props}) {
  return <mesh position={at} castShadow receiveShadow {...props}><boxGeometry args={size}/><meshStandardMaterial color={color} roughness={.72}/></mesh>;
}
function Disc({at,r,h,color}) {
  return <mesh position={at} castShadow><cylinderGeometry args={[r,r,h,30]}/><meshStandardMaterial color={color}/></mesh>;
}
function Led({at,on,color='#a4ffd4',size=[.10,.027,.02]}) {
  return <mesh position={at}><boxGeometry args={size}/><meshStandardMaterial color={on?color:'#5f6865'} emissive={color} emissiveIntensity={on?1.8:0}/></mesh>;
}
let poolTexture;
function lightPool(){
  if(poolTexture)return poolTexture;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d'),gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'rgba(255,255,255,.9)');gradient.addColorStop(.48,'rgba(255,255,255,.43)');gradient.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);poolTexture=new CanvasTexture(canvas);
  return poolTexture;
}
export function bulbTint(item){
  return new Color('#ffac48').lerp(new Color('#ecf4ff'),Math.max(0,Math.min(1,((item.state.color_temp||3500)-2200)/4300)));
}
export function LightEffect({item,height,poolY=0,dusk}) {
  const power=item.connection==='online' && item.state.power;
  const tint=bulbTint(item),intensity=(item.state.brightness||0)/100;
  return <group><mesh position={[0,height,0]}><sphereGeometry args={[.072,12,8]}/><meshStandardMaterial color={power?tint:'#c7c3ad'}
    emissive={tint} emissiveIntensity={power?intensity*(dusk?2.4:1.35):0}/></mesh>
    {power&&<mesh rotation={[-Math.PI/2,0,0]} position={[0,poolY+.026,0]}><planeGeometry args={[dusk?2.25:1.3,dusk?2.25:1.3]}/>
    <meshBasicMaterial color={tint} map={lightPool()} transparent opacity={intensity*(dusk?.62:.20)} depthWrite={false}/></mesh>}</group>;
}
export default function DeviceModel({item,type,clipHeight=Infinity}) {
  const kind=type.model?.device, on=item.connection==='online' && item.state.power;
  if(type.model?.mount){
    const w=type.width,h=Math.min(type.model.height,clipHeight),door=type.model.mount==='door',trim=door?'#937051':'#537772',edge=.055;
    return <group>{[-1,1].map(side=><Block key={side} at={[side*(w-edge)/2,h/2,0]} size={[edge,h,.155]} color={trim}/>)}
      {h===type.model.height&&<Block at={[0,h-edge/2,0]} size={[w,edge,.16]} color={trim}/>}
      {!door&&<><Block at={[0,edge/2,0]} size={[w,edge,.18]} color={trim}/><Block at={[0,h/2,0]} size={[edge*.72,h,.12]} color={trim}/>
        <mesh position={[0,h/2,0]}><boxGeometry args={[w-edge*2,h-edge*2,.018]}/><meshStandardMaterial color="#a7d2cb" transparent opacity={.33} depthWrite={false} roughness={.20}/></mesh></>}</group>;
  }
  if(kind==='ac') return <group><Block at={[0,.21,0]} size={[type.width,.40,.36]} color="#e4ebe9"/>
    <Block at={[0,.085,.19]} size={[type.width*.85,on?.065:.018,.035]} color={on?'#659da5':'#a2afaa'}/>
    <Led at={[type.width*.34,.23,.19]} on={on}/></group>;
  if(kind==='curtain'){
    const span=type.width, panel=span*(.10+.40*(1-(item.state.position??75)/100));
    return <group><Block at={[0,1.73,0]} size={[span+.09,.055,.06]} color="#6c7162"/>
      {[-1,1].map(side=><group key={side} position={[side*(span-panel)/2,0,0]}>
        {Array.from({length:7},(_,i)=><Block key={i} at={[(i-3)*panel/7,.88,(i%2)*.038]} size={[panel/7+.014,1.62,.065]}
          color={i%2?'#ad9879':'#c9b38f'}/>)}</group>)}</group>;
  }
  if(kind==='robot')return <group><Disc at={[0,.074,0]} r={type.width/2} h={.135} color="#46655f"/>
    <Disc at={[0,.128,0]} r={type.width*.47} h={.03} color="#e9eee6"/><Disc at={[-.04,.16,.02]} r={.044} h={.055} color="#779b8e"/>
    <Led at={[.08,.143,.06]} on={item.connection==='online'} size={[.045,.013,.026]}/></group>;
  if(kind==='socket')return <group><Block at={[0,.12,0]} size={[.28,.24,.07]} color="#e5e6d9"/>
    {[-.048,.048].map(x=><Block key={x} at={[x,.14,.042]} size={[.025,.072,.016]} color="#535e59"/>)}<Led at={[0,.055,.04]} on={on}/></group>;
  if(kind==='dehumidifier')return <group><Block at={[0,.34,0]} size={[type.width*.78,.66,type.depth*.73]} color="#e2e8e4"/>
    {[0,1,2,3,4].map(i=><Block key={i} at={[0,.36+i*.047,type.depth*.371]} size={[.34,.014,.018]} color="#849c94"/>)}
    <Led at={[0,.18,type.depth*.375]} on={on}/></group>;
  return <Block at={[0,.25,0]} size={[type.width,.5,type.depth]} color={type.color}/>;
}
