import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {place,wallPoint,turn,elevation,clipWall,wallHeight} from '../src/layout.js';
import {roomFinish} from '../src/finishes.js';

const demo=JSON.parse(readFileSync(new URL('../../config/demo.json',import.meta.url)));
const types=JSON.parse(readFileSync(new URL('../../config/types.json',import.meta.url)));
const home={...demo,types};
const get=id=>types.find(t=>t.id===id);

test('Home3D snaps wall ends and maintains metre scale',()=>{
  assert.deepEqual(wallPoint(home,.04,.03),{x:0,y:0});
  assert.deepEqual(wallPoint({walls:[]},2.13,3.26),{x:2.25,y:3.25});
  assert.equal(turn(359),0);
});
test('collision resolution moves furniture out of an occupied footprint',()=>{
  const plan={rooms:[{id:'r',x:0,y:0,width:12,depth:8}],walls:[],types,items:[
    {id:'seat',typeId:'diningChair',x:4,y:4,rotation:0}]};
  const result=place(plan,get('diningChair'),4,4);
  assert.ok(Math.abs(result.x-4)>=get('diningChair').width || Math.abs(result.y-4)>=get('diningChair').depth);
  assert.equal(result.roomId,'r');
});
test('every configured GLB is a valid local binary scene with matching bounds and thumbnail',()=>{
  const assets=new Set(types.flatMap(t=>t.model.asset?[t.model.asset]:[]));
  assert.ok(assets.size>=90);
  for(const name of assets){
    const file=readFileSync(new URL('../public/models/'+name+'.glb',import.meta.url));
    assert.equal(file.toString('ascii',0,4),'glTF');
    assert.equal(file.readUInt32LE(8),file.length);
    const scene=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)));
    assert.ok(scene.meshes[0].primitives.length);
    assert.ok(readFileSync(new URL('../public/models/'+name+'.webp',import.meta.url)).length>60);
  }
  for(const t of types.filter(t=>!t.model.asset)){
    const file=readFileSync(new URL('../public/previews/'+t.model.preview+'.webp',import.meta.url));
    assert.equal(file.toString('ascii',8,12),'WEBP');
  }
  const monitor=home.items.find(i=>i.id==='screen');
  assert.equal(elevation(monitor,get('monitor'),home),get('desk').model.height);
});

test('moving preserves exact heading and a rotation cannot slide the centre out of a collision',()=>{
  const open={rooms:[{id:'r',x:0,y:0,width:12,depth:8}],walls:[],types,items:[]};
  const t=get('diningChair');
  assert.equal(place(open,t,7.2,5,22.5).rotation,22.5);
  const fixed=place(open,t,7.123,5.117,30,'chair',true);
  assert.equal(fixed.x,7.123);
  assert.equal(fixed.y,5.117);
  const blocked={...open,items:[{id:'neighbour',typeId:t.id,x:4,y:4,rotation:0}]};
  assert.throws(()=>place(blocked,t,4,4,30,'chair',true),/转动空间不足/);
});

test('finishes have offline textures and older rooms select an appropriate surface',()=>{
  const finishes=JSON.parse(readFileSync(new URL('../../config/finishes.json',import.meta.url)));
  for(const f of finishes){
    const image=readFileSync(new URL('../public/materials/'+f.id+'.webp',import.meta.url));
    assert.equal(image.toString('ascii',8,12),'WEBP');
  }
  assert.equal(roomFinish({id:'custom',name:'客卫'},finishes).id,'terrazzo');
  assert.equal(roomFinish({id:'entry',name:'走廊'},finishes).id,'limestone');
  assert.equal(roomFinish({id:'bedroom',name:'卧室',floorFinish:'oak'},finishes).id,'oak');
});

test('showcase cushions sit on seats and wall and ceiling fixtures retain real elevations',()=>{
  const scene={...JSON.parse(readFileSync(new URL('../../config/showcase.json',import.meta.url))),types};
  for(const [id,expected] of [['sy-cushion',.40],['sy-pillow-b',.57],['sy-fan',2.12],['sy-art',1.07],['sy-maker',.90]]){
    const item=scene.items.find(i=>i.id===id);
    assert.equal(elevation(item,get(item.typeId),scene),expected,id);
  }
});

test('showcase accessories rest on real surfaces and the editor can stack books on separate boards',()=>{
  const scene={...JSON.parse(readFileSync(new URL('../../config/showcase.json',import.meta.url))),types};
  for(const item of scene.items.filter(i=>get(i.typeId).model.layer==='surface'))
    assert.ok(elevation(item,get(item.typeId),scene)>0,item.id);
  const books=scene.items.find(i=>i.id==='sy-shelf-guides');
  assert.equal(elevation(books,get('books'),scene),.644);
  assert.equal(elevation({...books,shelfLevel:3},get('books'),scene),1.142);
  const other={...books,id:'other-books',shelfLevel:1};
  const rack=scene.items.find(i=>i.id==='sy-bookcase');
  const onlyRack={...scene,items:[rack,books,other]};
  assert.doesNotThrow(()=>place(onlyRack,get('books'),books.x,books.y,books.rotation,books.id,true));
  other.shelfLevel=2;
  assert.throws(()=>place(onlyRack,get('books'),books.x,books.y,books.rotation,books.id,true),/空间不足/);
});

test('room cutaways clip shared walls and mounted art stays against the chosen face',()=>{
  const room={id:'bedroom',x:6,y:2,width:6,depth:5};
  const clipped=clipWall({id:'north',x1:0,y1:2,x2:12,y2:2},room);
  assert.equal(clipped.from,.5);assert.equal(clipped.x1,6);
  assert.equal(wallHeight(clipped,true,room),2.25);
  assert.equal(clipWall({x1:0,y1:0,x2:4,y2:0},room),null);
  const art=place(home,get('terraRelief'),4.23,.09);
  assert.equal(art.wallId,'w1');assert.equal(art.wallSide,1);
  assert.equal(art.y,.06+get('terraRelief').depth/2);
});

test('Home3D attaches a window to the nearest wall at the expected physical centre',()=>{
  const hit=place(home,get('casement'),4.2,.09);
  assert.equal(hit.wallId,'w1');
  assert.equal(hit.y,0);
  assert.ok(Math.abs(hit.x-4.2)<.001);
  assert.throws(()=>place(home,get('doorframe'),4,2),/贴墙/);
});
