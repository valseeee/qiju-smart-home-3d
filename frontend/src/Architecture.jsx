import React,{useEffect,useMemo} from 'react';
import {useLoader,useThree} from '@react-three/fiber';
import {PlaneGeometry,RepeatWrapping,SRGBColorSpace,TextureLoader} from 'three';
import {roomFinish} from './finishes.js';
import {clipWall,wallHeight} from './layout.js';
import {repeatMap} from './furnitureMaterials.js';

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
    <meshStandardMaterial map={map} bumpMap={map} bumpScale={.006} roughness={({oak:.58,walnut:.53,limestone:.77,terrazzo:.38})[finish.id]||.72}/>
  </mesh>;
}

function TileFacing({a,b,bottom,top,side,wet}){
  const tiles=repeatMap(useLoader(TextureLoader,'/materials/glazed-tile.webp'));
  const geometry=useMemo(()=>{
    const g=new PlaneGeometry(b-a,top-bottom), uv=g.attributes.uv, pos=g.attributes.position;
    for(let i=0;i<uv.count;i++)uv.setXY(i,((a+b)/2+pos.getX(i)*side)/.64,((top+bottom)/2+pos.getY(i))/.64);
    return g;
  },[a,b,bottom,top,side]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <mesh position={[(a+b)/2,(bottom+top)/2,side*.060]} rotation-y={side<0?Math.PI:0} geometry={geometry} receiveShadow>
    <meshStandardMaterial map={tiles} bumpMap={tiles} bumpScale={.006} color={wet?'#b4c9bb':'#e5dfcf'} roughness={wet?.33:.42}/>
  </mesh>;
}
function liningsFor(w,rooms,counters){
  const dx=w.x2-w.x1,dy=w.y2-w.y1,len=Math.hypot(dx,dy),tx=dx/len,ty=dy/len;
  const along=(x,y)=>(x-w.x1)*tx+(y-w.y1)*ty;
  const sideOf=(x,y)=>-(x-w.x1)*ty+(y-w.y1)*tx;
  const ranges=[];
  for(const r of rooms){
    const wet=r.id==='bath'||/卫|浴/.test(r.name);
    if(!wet&&r.id!=='kitchen'&&!/厨/.test(r.name))continue;
    const span=clipWall(w,r);
    if(!span)continue;
    const side=Math.sign(sideOf(r.x+r.width/2,r.y+r.depth/2))||1;
    const left=span.from*len,right=span.to*len;
    if(wet){ranges.push({a:left,b:right,side,wet,bottom:.09,top:1.60});continue;}
    const runs=[];
    for(const {item,type} of counters){
      if(item.roomId!==r.id||Math.abs(sideOf(item.x,item.y))>.68)continue;
      const centre=along(item.x,item.y),radians=item.rotation*Math.PI/180;
      const ux=Math.cos(radians),uy=Math.sin(radians);
      const half=(Math.abs(tx*ux+ty*uy)*type.width+Math.abs(ty*ux-tx*uy)*type.depth)/2+.045;
      const a=Math.max(left,centre-half),b=Math.min(right,centre+half);
      if(b>a)runs.push([a,b]);
    }
    const merged=[];
    for(const [a,b] of runs.sort((p,q)=>p[0]-q[0])){
      const last=merged.at(-1);
      if(last&&a<last[1]+.14)last[1]=Math.max(last[1],b);else merged.push([a,b]);
    }
    for(const [a,b] of merged)ranges.push({a,b,side,wet,bottom:.88,top:1.62});
  }
  return ranges;
}
function Wall({wall,openings,low,room,rooms,counters}){
  const {x1,x2,y1,y2}=wall, len=Math.hypot(x2-x1,y2-y1);
  const height=wallHeight(wall,low,room),back=height>.3;
  const wallColor=back?'#e8e2d6':'#eee9df';
  const linings=liningsFor(wall,rooms,counters);
  const solids=[];
  function piece(a,b,bottom,top){
    if(b-a<.002||top-bottom<.001)return;
    solids.push(<Slab key={solids.length} p={[(a+b)/2,(bottom+top)/2,0]} size={[b-a,top-bottom,.115]} color={wallColor}/>);
    if(top===height)solids.push(<Slab key={solids.length} p={[(a+b)/2,height+.009,0]} size={[b-a,.020,.125]} color={back?'#cbc5b7':'#a59b89'}/>);
    if(bottom===0)solids.push(<Slab key={solids.length} p={[(a+b)/2,.046,0]} size={[b-a,.09,.132]} color="#b7aa96"/>);
    for(const s of linings){
      const start=Math.max(a,s.a),end=Math.min(b,s.b),base=Math.max(bottom,s.bottom),cap=Math.min(top,s.top);
      if(end-start>.004&&cap-base>.004)solids.push(<TileFacing key={solids.length}
        a={start} b={end} bottom={base} top={cap} side={s.side} wet={s.wet}/>);
    }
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
export default function Architecture({home,focus,low,inside=false}){
  const room=home.rooms.find(r=>r.id===focus);
  const base=room||{x:0,y:0,width:12,depth:8};
  const walls=home.walls.map(w=>clipWall(w,room)).filter(Boolean);
  const attached=new Map();
  const counters=[];
  for(const item of home.items){
    const type=home.types.find(t=>t.id===item.typeId);
    if(/^kitchen(?:Cabinet(?!Upper)|Sink|Stove)/.test(type.model?.asset||''))counters.push({item,type});
    if(!item.wallId)continue;
    if(!type.model?.mount)continue;
    if(!attached.has(item.wallId))attached.set(item.wallId,[]);
    attached.get(item.wallId).push({item,type});
  }
  const cx=base.x+base.width/2,cz=base.y+base.depth/2;
  return <group><Slab p={[cx,-.27,cz]} size={[base.width+.29,.34,base.depth+.29]} color="#756c5d"/>
    <Slab p={[cx,-.10,cz]} size={[base.width+.20,.08,base.depth+.20]} color="#bca98c"/>
    {(room?[room]:home.rooms).map(r=>{
      const finish=roomFinish(r,home.finishes);
      return <group key={r.id}><Slab p={[r.x+r.width/2,-.055,r.y+r.depth/2]} size={[r.width,.095,r.depth]} color={finish.base}/>
        <RoomFloor room={r} finish={finish}/>
        {inside&&<mesh position={[r.x+r.width/2,2.48,r.y+r.depth/2]} rotation={[Math.PI/2,0,0]} castShadow receiveShadow>
          <planeGeometry args={[r.width,r.depth]}/><meshStandardMaterial color="#eeeae0" roughness={.94}/></mesh>}</group>;
    })}
    {walls.map(w=><Wall key={w.id} wall={w} low={low} room={room} rooms={room?[room]:home.rooms} counters={counters}
      openings={(attached.get(w.id)||[]).sort((a,b)=>a.item.wallT-b.item.wallT)}/>)}</group>;
}
