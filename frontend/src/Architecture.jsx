import React from 'react';
import {Color} from 'three';

function Slab({p,size,color}) {
  return <mesh position={p} receiveShadow castShadow><boxGeometry args={size}/><meshStandardMaterial color={color} roughness={.9}/></mesh>;
}
function Wall({wall,openings,low}){
  const {x1,x2,y1,y2}=wall, len=Math.hypot(x2-x1,y2-y1);
  const back=Math.max(y1,y2)<.025||Math.max(x1,x2)<.025;
  const height=low?(back?2.13:.24):2.48;
  const wallColor=back?'#e1ddcf':'#e9e5d8';
  const solids=[];
  function piece(a,b,bottom,top){
    if(b-a<.002||top-bottom<.001)return;
    solids.push(<Slab key={solids.length} p={[(a+b)/2,(bottom+top)/2,0]} size={[b-a,top-bottom,.115]} color={wallColor}/>);
    if(top===height)solids.push(<Slab key={solids.length} p={[(a+b)/2,height+.013,0]} size={[b-a,.031,.13]} color="#879788"/>);
    if(bottom===0)solids.push(<Slab key={solids.length} p={[(a+b)/2,.054,0]} size={[b-a,.105,.13]} color="#b6ae98"/>);
  }
  let from=0;
  for(const {item,type} of openings){
    const a=item.wallT*len-type.width/2,b=item.wallT*len+type.width/2;
    piece(from,a,0,height);
    piece(a,b,0,Math.min(height,type.model.sill));
    piece(a,b,type.model.sill+type.model.height,height);
    from=b;
  }
  piece(from,len,0,height);
  return <group userData={{wallId:wall.id}} position={[x1,0,y1]} rotation={[0,-Math.atan2(y2-y1,x2-x1),0]}>{solids}</group>;
}
export default function Architecture({home,focus,low}){
  const attached=new Map();
  for(const item of home.items){
    if(!item.wallId)continue;
    if(!attached.has(item.wallId))attached.set(item.wallId,[]);
    attached.get(item.wallId).push({item,type:home.types.find(t=>t.id===item.typeId)});
  }
  return <group><Slab p={[6,-.27,4]} size={[12.34,.34,8.34]} color="#425c54"/>
    <Slab p={[6,-.10,4]} size={[12.20,.08,8.20]} color="#b5ad98"/>
    {home.rooms.map((r,i)=>{
      const color=new Color(['#c3b297','#cbbcac','#b4c4bd','#b9baa8','#c4af95'][i%5]);
      if(focus&&focus!==r.id)color.lerp(new Color('#e1e4dc'),.53);
      return <group key={r.id}><Slab p={[r.x+r.width/2,-.055,r.y+r.depth/2]} size={[r.width,.095,r.depth]} color={color}/>
      {Array.from({length:Math.floor(r.depth/.32)},(_,j)=><Slab key={j} p={[r.x+r.width/2,-.007,r.y+.16+j*.32]} size={[r.width,.004,.009]} color={color.clone().multiplyScalar(.87)}/>)}</group>;
    })}
    {home.walls.map(w=><Wall key={w.id} wall={w} low={low} openings={(attached.get(w.id)||[]).sort((a,b)=>a.item.wallT-b.item.wallT)}/>)}</group>;
}
