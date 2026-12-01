// Derive inward-facing daylight from the user's actual wall openings, in plan metres.
const inside=(r,x,y)=>x>=r.x&&x<=r.x+r.width&&y>=r.y&&y<=r.y+r.depth;

export function daylightOpenings(home,room,types){
  if(!room)return [];
  const curtains=home.items.filter(i=>i.roomId===room.id&&types.get(i.typeId)?.model.device==='curtain');
  const sources=[];
  for(const item of home.items){
    const type=types.get(item.typeId),m=type?.model;
    if(!m?.mount)continue;
    const w=home.walls.find(w=>w.id===item.wallId);
    if(!w)continue;
    const dx=w.x2-w.x1,dz=w.y2-w.y1,len=Math.hypot(dx,dz);
    if(!len)continue;
    let nx=-dz/len,nz=dx/len;
    const centreX=room.x+room.width/2,centreZ=room.y+room.depth/2;
    if((centreX-item.x)*nx+(centreZ-item.y)*nz<0){nx=-nx;nz=-nz;}
    if(!inside(room,item.x+.16*nx,item.y+.16*nz))continue;
    if(home.rooms.some(r=>inside(r,item.x-.16*nx,item.y-.16*nz)))continue;
    let transmission=1;
    for(const c of curtains){
      const sx=c.x-item.x,sz=c.y-item.y,along=Math.abs((sx*dx+sz*dz)/len);
      const overlap=Math.max(0,Math.min(type.width,types.get(c.typeId).width,(type.width+types.get(c.typeId).width)/2-along))/type.width;
      if(Math.abs(sx*nx+sz*nz)<.48&&overlap>0)transmission*=1-overlap*.79*(1-(c.state?.position??100)/100);
    }
    const height=m.sill+m.height/2;
    const reach=Math.min(3.8,Math.max(1.15,(centreX-item.x)*nx+(centreZ-item.y)*nz));
    sources.push({id:item.id,area:type.width*m.height*transmission*(m.mount==='door'?.63:1),
      position:[item.x+.12*nx,height,item.y+.12*nz],target:[item.x+reach*nx,Math.max(.28,height-.63),item.y+reach*nz]});
  }
  return sources.sort((a,b)=>b.area-a.area).slice(0,2);
}
