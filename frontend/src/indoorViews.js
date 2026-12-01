import {elevation} from './layout.js';

// Positions are fractions of room width and depth. Subjects are real furniture
// instances, so a moved or rotated furnishing remains the centre of its view.
const guides={
  living:[
    {name:'起居区',from:[.13,.88],subjects:['chaiseSofa','sofa','cornerSofa','armchair']},
    {name:'沙发看电视',from:[.83,.82],subjects:['tv','retroTV'],seat:['chaiseSofa','sofa','cornerSofa']}],
  bedroom:[
    {name:'床边全景',from:[.20,.91],subjects:['bed','singleBed','bunk']},
    {name:'衣物收纳',from:[.73,.87],subjects:['doubleCupboard','archMirror','cabinet']}],
  entry:[
    {name:'换鞋区',from:[.52,.74],subjects:['oakBench','bench','cabinet']},
    {name:'门厅纵览',from:[.06,.64],toward:[.91,.52]}],
  kitchen:[
    {name:'备餐台',from:[.83,.13],subjects:['gasHob','hob','sink','baseCab'],aim:.96},
    {name:'用餐区',from:[.24,.20],subjects:['roundTable','table','linenTable','island'],aim:.94}],
  study:[
    {name:'工作区',from:[.81,.30],subjects:['monitor','desk','deskCorner']},
    {name:'藏书区',from:[.16,.84],subjects:['wideShelf','shelf','shelfLow','backShelf']}],
  bath:[
    {name:'淋浴区',from:[.76,.18],subjects:['shower','bath','washTower']},
    {name:'洗漱区',from:[.76,.70],subjects:['washstand','mirrorCab','mirror'],aim:.95}]
};
const general=[{name:'房间全景',from:[.13,.86],toward:[.64,.38]},{name:'对角视角',from:[.87,.15],toward:[.35,.66]}];
const kinds=[[/客厅|起居/,'living'],[/卧室|主卧|次卧/,'bedroom'],[/玄关|门厅|走廊/,'entry'],[/餐厨|厨房/,'kitchen'],[/书房|工作室/,'study'],[/卫浴|浴室|卫生间/,'bath']];
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

function footprint(item,type){
  const angle=(item.rotation||0)*Math.PI/180;
  return {item,halfX:type.width/2,halfZ:type.depth/2,cos:Math.cos(angle),sin:Math.sin(angle),height:type.model.height||.7};
}
function clearance(shape,x,z){
  const dx=x-shape.item.x,dz=z-shape.item.y;
  const a=Math.abs(dx*shape.cos+dz*shape.sin)-shape.halfX;
  const b=Math.abs(-dx*shape.sin+dz*shape.cos)-shape.halfZ;
  return Math.hypot(Math.max(0,a),Math.max(0,b))+Math.min(Math.max(a,b),0);
}
function wallDistance(w,x,z){
  const dx=w.x2-w.x1,dz=w.y2-w.y1;
  const t=clamp(((x-w.x1)*dx+(z-w.y1)*dz)/(dx*dx+dz*dz||1),0,1);
  return Math.hypot(x-w.x1-t*dx,z-w.y1-t*dz);
}
function clearSight(point,target,shapes,walls){
  const dx=target[0]-point[0],dz=target[2]-point[2];
  const samples=Math.max(3,Math.ceil(Math.hypot(dx,dz)/.25));
  for(let j=1;j<samples;j++){
    const t=j/samples,x=point[0]+dx*t,z=point[2]+dz*t,y=point[1]+(target[1]-point[1])*t;
    if(shapes.some(s=>s.height>y&&clearance(s,x,z)<0)||walls.some(w=>wallDistance(w,x,z)<.09))return false;
  }
  return true;
}

export function indoorViews(home,room){
  if(!room)return [];
  const types=new Map(home.types.map(t=>[t.id,t]));
  const items=home.items.filter(i=>i.roomId===room.id);
  const shapes=items.flatMap(i=>{
    const t=types.get(i.typeId);
    return t&&(!t.model.layer||t.model.layer==='furniture')?[footprint(i,t)]:[];
  });
  const walls=home.walls.filter(w=>Math.max(w.x1,w.x2)>=room.x&&Math.min(w.x1,w.x2)<=room.x+room.width&&Math.max(w.y1,w.y2)>=room.y&&Math.min(w.y1,w.y2)<=room.y+room.depth);
  const internal=walls.filter(w=>!(w.x1===w.x2&&(Math.abs(w.x1-room.x)<.001||Math.abs(w.x1-room.x-room.width)<.001))&&!(w.y1===w.y2&&(Math.abs(w.y1-room.y)<.001||Math.abs(w.y1-room.y-room.depth)<.001)));
  const kind=Object.hasOwn(guides,room.id)?room.id:kinds.find(([re])=>re.test(room.name))?.[1];
  const guide=guides[kind]||general;
  const world=(u,v)=>[room.x+room.width*u,room.y+room.depth*v];
  const padX=Math.min(.28,room.width*.32),padZ=Math.min(.28,room.depth*.32);
  function inBounds(x,z){return x>=room.x+padX&&x<=room.x+room.width-padX&&z>=room.y+padZ&&z<=room.y+room.depth-padZ;}
  function free(x,z){return inBounds(x,z)&&shapes.every(s=>clearance(s,x,z)>=.16)&&internal.every(w=>wallDistance(w,x,z)>.22);}
  const grid=[];
  for(let i=0;i<=8;i++)for(let j=0;j<=8;j++){
    const x=room.x+padX+(room.width-2*padX)*i/8,z=room.y+padZ+(room.depth-2*padZ)*j/8;
    if(free(x,z))grid.push([x,1.54,z]);
  }
  const find=ids=>ids?.map(type=>items.find(i=>i.typeId===type)).find(Boolean);
  const views=[];
  for(const [index,g] of guide.entries()){
    const subject=find(g.subjects),seat=subject&&find(g.seat);
    const t=subject&&types.get(subject.typeId),fallback=world(...(g.toward||general[index].toward));
    const target=subject?[subject.x,clamp(elevation(subject,t,home)+(t.model.height||.8)*(g.aim??.60),.56,1.4),subject.y]:[fallback[0],1.03,fallback[1]];
    const [idealX,idealZ]=world(...g.from);
    const obstacles=shapes.filter(s=>s.item.id!==subject?.id);
    let eye,seated=false;
    if(seat){
      const dx=target[0]-seat.x,dz=target[2]-seat.y,len=Math.hypot(dx,dz)||1;
      const x=seat.x+dx/len*.15,z=seat.y+dz/len*.15;
      const sit=[x,(types.get(seat.typeId).model.supportHeight??.43)+.75,z];
      if(inBounds(x,z)&&internal.every(w=>wallDistance(w,x,z)>.22)&&obstacles.every(s=>s.item.id===seat.id||s.height<sit[1]||clearance(s,x,z)>.10)&&clearSight(sit,target,obstacles,internal)){
        eye=sit;seated=true;
      }
    }
    if(!eye){
      const candidates=free(idealX,idealZ)?[[idealX,1.54,idealZ],...grid]:[...grid];
      candidates.sort((a,b)=>Math.hypot(a[0]-idealX,a[2]-idealZ)-Math.hypot(b[0]-idealX,b[2]-idealZ));
      const apart=p=>Math.hypot(p[0]-target[0],p[2]-target[2])>.32&&(!views.length||Math.hypot(p[0]-views[0].eye[0],p[2]-views[0].eye[2])>.28);
      eye=candidates.find(p=>apart(p)&&clearSight(p,target,obstacles,internal))||candidates.find(apart);
    }
    if(eye)views.push({name:subject||g.toward?(g.seat&&!seated?'影音区':g.name):general[index].name,eye,target});
  }
  // An empty, unusually small room may have only one usable standing position.
  if(!views.length&&grid.length){const eye=grid[0],at=world(.86,.22);views.push({name:'房间全景',eye,target:[at[0],1.22,at[1]]});}
  return views;
}
