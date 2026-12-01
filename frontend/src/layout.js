import { resolveConstraints, resolveWallEndpoint, constrainAngle } from '../.home3d/constraintEngine.js';
import { checkCollision } from '../.home3d/collisionEngine.js';

const SCALE = 100; // Home3D design units per metre. Its plan y axis becomes Three.js z.
export const roomAt = (home, x, y) => home.rooms.findLast(r =>
  x >= r.x && y >= r.y && x <= r.x + r.width && y <= r.y + r.depth);

function walls(home) {
  return home.walls.map(w => ({ id: w.id, type: 'wall', start: [w.x1*SCALE, w.y1*SCALE],
    end: [w.x2*SCALE, w.y2*SCALE], thickness: 12 }));
}

export function wallPoint(home, x, y) {
  const p = resolveWallEndpoint(x*SCALE, y*SCALE, walls(home), null, 25);
  return { x: Math.max(0, Math.min(12, p.x/SCALE)), y: Math.max(0, Math.min(8, p.y/SCALE)) };
}
export const turn = degrees => (constrainAngle(degrees, 15) % 360 + 360) % 360;

function bounds(type, rotation) {
  const a = rotation * Math.PI / 180;
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return {width: SCALE*(type.width*c + type.depth*s), height: SCALE*(type.width*s + type.depth*c)};
}
function level(type) {
  return type.model?.layer || 'ground';
}

export function clipWall(wall,room) {
  if(!room)return {...wall,from:0,to:1};
  const dx=wall.x2-wall.x1,dy=wall.y2-wall.y1;
  let from=0,to=1;
  for(const [start,delta,min,max] of [[wall.x1,dx,room.x,room.x+room.width],[wall.y1,dy,room.y,room.y+room.depth]]){
    if(Math.abs(delta)<1e-9){
      if(start<min-1e-8||start>max+1e-8)return null;
    }else{
      const a=(min-start)/delta,b=(max-start)/delta;
      from=Math.max(from,Math.min(a,b));to=Math.min(to,Math.max(a,b));
    }
  }
  if(to-from<1e-8)return null;
  return {...wall,from,to,x1:wall.x1+dx*from,y1:wall.y1+dy*from,x2:wall.x1+dx*to,y2:wall.y1+dy*to};
}

export function wallHeight(wall,low,room){
  if(!low)return 2.48;
  const back=Math.max(wall.y1,wall.y2)<(room?.y||0)+.025||Math.max(wall.x1,wall.x2)<(room?.x||0)+.025;
  return back?2.25:.24;
}

export function place(home, type, x, y, rotation=0, id=null, fixedCentre=false) {
  const shape = {type: 'furniture', ...bounds(type, rotation)};
  const types = new Map(home.types.map(t => [t.id,t]));
  if(type.model?.mount||type.model?.wallMounted){
    const surface=type.model.wallMounted;
    const edges=walls(home);
    const match=resolveConstraints(x*SCALE,y*SCALE,{objectType:surface?'window':type.model.mount,objects:edges,excludeId:id});
    if(!match.attachment)throw Error('此模型需要贴墙布放，请点击墙段附近。');
    const wall=home.walls.find(w=>w.id===match.attachment.wallId);
    const dx=wall.x2-wall.x1,dy=wall.y2-wall.y1,length=Math.hypot(dx,dy);
    const margin=(type.width/2+.035)/length;
    if(margin>.5)throw Error('墙段短于模型宽度，请换一段墙。');
    const t=Math.max(margin,Math.min(1-margin,match.attachment.t));
    const mx=wall.x1+t*dx,my=wall.y1+t*dy,angle=Math.atan2(dy,dx)*180/Math.PI;
    if(surface){
      const nx=-dy/length,ny=dx/length,offset=.06+type.depth/2;
      let side=(x-mx)*nx+(y-my)*ny>=0?1:-1;
      if(!roomAt(home,mx+nx*side*offset,my+ny*side*offset))side=-side;
      const px=mx+nx*side*offset,py=my+ny*side*offset,room=roomAt(home,px,py);
      if(!room)throw Error('请选择房间内侧的墙面。');
      return {x:px,y:py,wallId:wall.id,wallSide:side,roomId:room.id,rotation:(angle+(side<0?180:0)+360)%360};
    }
    const room=roomAt(home,mx,my);
    if(!room)throw Error('请选择房间边界上的墙段。');
    return {x:mx,y:my,wallId:wall.id,roomId:room.id,rotation:(angle+360)%360};
  }
  const levelId = level(type);
  const moving=home.items.find(i=>i.id===id);
  const candidate={id,x,y,roomId:roomAt(home,x,y)?.id,shelfLevel:moving?.shelfLevel};
  const rack=levelId==='surface'?supportBelow(candidate,home):null;
  const peers = home.items.filter(i => i.id !== id && level(types.get(i.typeId)) === levelId)
    .filter(i=>{
      if(!rack?.model.shelfHeights || i.shelfLevel===candidate.shelfLevel) return true;
      if(i.roomId!==candidate.roomId || Math.hypot(i.x-x,i.y-y)>rack.type.width+rack.type.depth) return true;
      if(supportBelow(i,home)?.id!==rack.id) return true;
      const a=surfaceHeight(candidate,rack), b=surfaceHeight(i,rack);
      return a < b+types.get(i.typeId).model.height && b < a+type.model.height;
    })
    .map(i => ({id:i.id, type:'furniture', x:i.x*SCALE, y:i.y*SCALE, ...bounds(types.get(i.typeId),i.rotation)}));
  const edges = walls(home);
  const proposed = fixedCentre?{x:x*SCALE,y:y*SCALE}:
    resolveConstraints(x*SCALE, y*SCALE, {objects:[...edges,...peers], excludeId:id});
  const obstacles = [...peers];
  if (levelId === 'ground') {
    // Split diagonal segments before Home3D's axis-aligned collision query.
    for (const w of edges) {
      const dx=w.end[0]-w.start[0], dy=w.end[1]-w.start[1];
      const n=dx && dy ? Math.ceil(Math.hypot(dx,dy)/12) : 1;
      for(let j=0;j<n;j++) obstacles.push({...w,start:[w.start[0]+dx*j/n,w.start[1]+dy*j/n],
        end:[w.start[0]+dx*(j+1)/n,w.start[1]+dy*(j+1)/n]});
    }
  }
  let px=proposed.x, py=proposed.y;
  for(let n=0;n<5;n++){
    if(fixedCentre&&(px<shape.width/2||px>1200-shape.width/2||py<shape.height/2||py>800-shape.height/2))break;
    px=Math.max(shape.width/2,Math.min(1200-shape.width/2,px));
    py=Math.max(shape.height/2,Math.min(800-shape.height/2,py));
    const hit=checkCollision(px,py,shape,obstacles,id);
    if(!hit.collides){
      const mx=fixedCentre?x:Math.round(px)/SCALE, my=fixedCentre?y:Math.round(py)/SCALE, room=roomAt(home,mx,my);
      if(room) return {x:mx,y:my,roomId:room.id,rotation};
      break;
    }
    if(fixedCentre)break;
    px=hit.x;py=hit.y;
  }
  throw Error(fixedCentre?'原位转动空间不足，请先移动物品。':'这里没有足够的房间空间，请换一处布放。');
}

export function supportBelow(item, home) {
  let support=null;
  for (const peer of home.items) {
    if(peer.id===item.id || peer.roomId!==item.roomId) continue;
    const t=home.types.find(t=>t.id===peer.typeId);
    const height=t?.model?.supportHeight??(t?.model?.support?t.model.height:0);
    if(!height || (support && height<=support.height)) continue;
    const a=-peer.rotation*Math.PI/180, dx=item.x-peer.x, dy=item.y-peer.y;
    if(Math.abs(dx*Math.cos(a)-dy*Math.sin(a))<=t.width/2 && Math.abs(dx*Math.sin(a)+dy*Math.cos(a))<=t.depth/2)
      support={id:peer.id,type:t,model:t.model,height};
  }
  return support;
}

function surfaceHeight(item,support){
  return support?.model.shelfHeights?.[item.shelfLevel-1]??support?.height??0;
}

export function elevation(item, type, home) {
  if(type.model?.mount)return type.model.sill;
  if(type.model?.elevation!=null)return type.model.elevation;
  if(type.model?.layer !== 'surface') return ({ac:1.55,socket:.27,curtain:.16})[type.model?.device] || 0;
  return surfaceHeight(item,supportBelow(item,home));
}
