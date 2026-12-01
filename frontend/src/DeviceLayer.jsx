import React,{useEffect,useMemo} from 'react';
import {CanvasTexture,LinearFilter,SRGBColorSpace} from 'three';
import {deviceState} from './api.js';
import {elevation} from './layout.js';

function Pin({item,type,home,select}){
  const status=deviceState(item,type);
  const tag=useMemo(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=320;canvas.height=76;
    const c=canvas.getContext('2d');
    c.fillStyle='#f9fbf2';c.strokeStyle='#688877';c.lineWidth=3;
    c.beginPath();c.roundRect(2,2,316,70,14);c.fill();c.stroke();
    c.fillStyle=item.connection==='online'?'#368266':'#b25d43';c.beginPath();c.arc(24,24,7,0,Math.PI*2);c.fill();
    c.font='600 23px "Microsoft YaHei",sans-serif';c.fillStyle='#1c4034';
    c.fillText(item.name,40,32,262);c.font='19px "Microsoft YaHei",sans-serif';c.fillStyle='#52695d';
    c.fillText(status,40,58,262);
    const tx=new CanvasTexture(canvas);tx.colorSpace=SRGBColorSpace;tx.minFilter=LinearFilter;
    return tx;
  },[item.name,item.connection,status]);
  useEffect(()=>()=>tag.dispose(),[tag]);
  const h=elevation(item,type,home)+(type.model?.height||({ac:.43,dehumidifier:.69,curtain:1.75,robot:.16,socket:.24})[type.id]||.6);
  return <sprite position={[item.x,h+.33,item.y]} scale={[2.18,.52,1]} renderOrder={5} onClick={e=>{if(e.delta<4){e.stopPropagation();select(item.id);}}}>
    <spriteMaterial map={tag} transparent depthTest={false} depthWrite={false} toneMapped={false}/></sprite>;
}
export default function DeviceLayer({home,focus,select}){
  return home.items.filter(i=>!focus||i.roomId===focus).map(i=>{
    const t=home.types.find(t=>t.id===i.typeId);
    return t.capabilities.length?<Pin key={i.id} item={i} type={t} home={home} select={select}/>:null;
  });
}
