import React,{useEffect,useMemo} from 'react';
import {useLoader} from '@react-three/fiber';
import {BufferGeometry,CanvasTexture,Color,DoubleSide,Float32BufferAttribute,TextureLoader} from 'three';
import {repeatMap} from './furnitureMaterials.js';

function Block({at=[0,0,0],size,color,roughness=.72,metalness=0,...props}) {
  return <mesh position={at} castShadow receiveShadow {...props}><boxGeometry args={size}/><meshStandardMaterial {...{color,roughness,metalness}}/></mesh>;
}
function Disc({at,r,h,color}) {
  return <mesh position={at} castShadow><cylinderGeometry args={[r,r,h,30]}/><meshStandardMaterial color={color}/></mesh>;
}
function Led({at,on,color='#a4ffd4',size=[.10,.027,.02]}) {
  return <mesh position={at}><boxGeometry args={size}/><meshStandardMaterial color={on?color:'#5f6865'} emissive={color} emissiveIntensity={on?1.8:0}/></mesh>;
}
let poolTexture;
export function softDisc(){
  if(poolTexture)return poolTexture;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d'),gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'rgba(255,255,255,.9)');gradient.addColorStop(.48,'rgba(255,255,255,.43)');gradient.addColorStop(1,'rgba(255,255,255,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);poolTexture=new CanvasTexture(canvas);
  return poolTexture;
}
export function bulbTint(item){
  return new Color('#ffb779').lerp(new Color('#ecf4ff'),Math.max(0,Math.min(1,((item.state.color_temp||3500)-2200)/4300)));
}
function Drapery({span,position}){
  const width=span*(.10+.40*(1-position/100));
  const map=repeatMap(useLoader(TextureLoader,'/materials/linen.webp'));
  const curtain=useMemo(()=>{
    const vertices=[],uv=[],indices=[],columns=36,rows=4;
    for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
      const u=i/columns,v=j/rows,fold=Math.cos(u*8*Math.PI);
      vertices.push((u-.5)*width*(1.04-.04*v),.06+v*1.61+.008*fold*(1-v),(.034+.018*v)*fold);
      uv.push(u*width*2.5,v*3.6);
      if(i&&j){
        const d=j*(columns+1)+i,c=d-1,b=d-(columns+1),a=b-1;
        indices.push(a,b,d,a,d,c);
      }
    }
    const g=new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(vertices,3));
    g.setAttribute('uv',new Float32BufferAttribute(uv,2));
    g.setIndex(indices);g.computeVertexNormals();return g;
  },[width]);
  useEffect(()=>()=>curtain.dispose(),[curtain]);
  return <group><mesh position={[0,1.70,.025]} rotation={[0,0,Math.PI/2]} castShadow>
    <cylinderGeometry args={[.018,.018,span+.09,12]}/><meshStandardMaterial color="#7d715d" metalness={.74} roughness={.36}/>
  </mesh>{[-1,1].map(side=><mesh key={side} position={[side*(span-width)/2,0,.065]} geometry={curtain} castShadow receiveShadow>
    <meshStandardMaterial color="#d1c2a8" map={map} bumpMap={map} bumpScale={.002} roughness={.97} side={DoubleSide}/>
  </mesh>)}</group>;
}
export default function DeviceModel({item,type,clipHeight=Infinity}) {
  const kind=type.model?.device, on=item.connection==='online' && item.state.power;
  if(type.model?.mount){
    const w=type.width,h=Math.min(type.model.height,clipHeight),door=type.model.mount==='door',trim=door?'#98765b':'#555e5b',edge=door?.048:.032;
    return <group>{[-1,1].map(side=><Block key={side} at={[side*(w-edge)/2,h/2,0]} size={[edge,h,.135]} color={trim} metalness={door?.02:.60}/>)}
      {h===type.model.height&&<Block at={[0,h-edge/2,0]} size={[w,edge,.135]} color={trim} metalness={door?.02:.60}/>}
      {!door&&<><Block at={[0,.013,.012]} size={[w+.06,.028,.205]} color="#c9c5b9" roughness={.49}/>
        <Block at={[0,h/2,0]} size={[edge*.72,h,.08]} color={trim} metalness={.62}/>
        {h>edge*2&&<mesh position={[0,h/2,0]}><boxGeometry args={[w-edge*2,h-edge*2,.012]}/>
          <meshStandardMaterial color="#bfd3cf" transparent opacity={.19} depthWrite={false} metalness={.22} roughness={.09}/></mesh>}</>}</group>;
  }
  if(kind==='ac') return <group><Block at={[0,.21,0]} size={[type.width,.40,.36]} color="#e4ebe9"/>
    <Block at={[0,.085,.19]} size={[type.width*.85,on?.065:.018,.035]} color={on?'#659da5':'#a2afaa'}/>
    <Led at={[type.width*.34,.23,.19]} on={on}/></group>;
  if(kind==='curtain')return <Drapery span={type.width} position={item.state.position??75}/>;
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
