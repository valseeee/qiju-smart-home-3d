import React,{Suspense,useEffect,useMemo} from 'react';
import {useLoader,useThree} from '@react-three/fiber';
import {RepeatWrapping,SRGBColorSpace,TextureLoader} from 'three';
import {roomFinish} from './finishes.js';
import {clipWall,wallHeight} from './layout.js';

function Slab({p,size,color}) {
  return <mesh position={p} receiveShadow castShadow><boxGeometry args={size}/><meshStandardMaterial color={color} roughness={.9}/></mesh>;
}
function RoomFloor({room,finish}) {
  const source=useLoader(TextureLoader,'/materials/'+finish.id+'.webp');
  const gl=useThree(s=>s.gl);
  const map=useMemo(()=>{
    const texture=source.clone();
    texture.colorSpace=SRGBColorSpace;
    texture.wrapS=texture.wrapT=RepeatWrapping;
    texture.repeat.set(room.width/finish.repeat,room.depth/finish.repeat);
    texture.anisotropy=Math.min(8,gl.capabilities.getMaxAnisotropy());
    texture.needsUpdate=true;
    return texture;
  },[source,gl,room.width,room.depth,finish.repeat]);
  useEffect(()=>()=>map.dispose(),[map]);
  return <mesh position={[room.x+room.width/2,-.005,room.y+room.depth/2]} rotation={[-Math.PI/2,0,0]} receiveShadow>
    <planeGeometry args={[room.width,room.depth]}/>
    <meshStandardMaterial map={map} roughness={.86}/>
  </mesh>;
}
function Wall({wall,openings,low,room}){
  const {x1,x2,y1,y2}=wall, len=Math.hypot(x2-x1,y2-y1);
  const height=wallHeight(wall,low,room),back=height>.3;
  const wallColor=back?'#e5dfd2':'#eee7d9';
  const solids=[];
  function piece(a,b,bottom,top){
    if(b-a<.002||top-bottom<.001)return;
    solids.push(<Slab key={solids.length} p={[(a+b)/2,(bottom+top)/2,0]} size={[b-a,top-bottom,.115]} color={wallColor}/>);
    if(top===height)solids.push(<Slab key={solids.length} p={[(a+b)/2,height+.013,0]} size={[b-a,.031,.13]} color={back?'#abac9b':'#8c9688'}/>);
    if(bottom===0)solids.push(<Slab key={solids.length} p={[(a+b)/2,.054,0]} size={[b-a,.105,.13]} color="#b6ae98"/>);
  }
  let from=0;
  for(const {item,type} of openings){
    const center=(item.wallT-wall.from)/(wall.to-wall.from)*len;
    const a=Math.max(0,center-type.width/2),b=Math.min(len,center+type.width/2);
    if(b<=a)continue;
    piece(from,a,0,height);
    piece(a,b,0,Math.min(height,type.model.sill));
    piece(a,b,type.model.sill+type.model.height,height);
    from=b;
  }
  piece(from,len,0,height);
  return <group userData={{wallId:wall.id}} position={[x1,0,y1]} rotation={[0,-Math.atan2(y2-y1,x2-x1),0]}>{solids}</group>;
}
export default function Architecture({home,focus,low}){
  const room=home.rooms.find(r=>r.id===focus);
  const base=room||{x:0,y:0,width:12,depth:8};
  const walls=home.walls.map(w=>clipWall(w,room)).filter(Boolean);
  const attached=new Map();
  for(const item of home.items){
    if(!item.wallId)continue;
    const type=home.types.find(t=>t.id===item.typeId);
    if(!type.model?.mount)continue;
    if(!attached.has(item.wallId))attached.set(item.wallId,[]);
    attached.get(item.wallId).push({item,type});
  }
  const cx=base.x+base.width/2,cz=base.y+base.depth/2;
  return <group><Slab p={[cx,-.27,cz]} size={[base.width+.34,.34,base.depth+.34]} color="#47584f"/>
    <Slab p={[cx,-.10,cz]} size={[base.width+.20,.08,base.depth+.20]} color="#b2a38d"/>
    {(room?[room]:home.rooms).map(r=>{
      const finish=roomFinish(r,home.finishes);
      return <group key={r.id}><Slab p={[r.x+r.width/2,-.055,r.y+r.depth/2]} size={[r.width,.095,r.depth]} color={finish.base}/>
        <Suspense fallback={null}><RoomFloor room={r} finish={finish}/></Suspense></group>;
    })}
    {walls.map(w=><Wall key={w.id} wall={w} low={low} room={room} openings={(attached.get(w.id)||[]).sort((a,b)=>a.item.wallT-b.item.wallT)}/>)}</group>;
}
