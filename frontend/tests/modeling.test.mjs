import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {place,wallPoint,turn,elevation} from '../src/layout.js';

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
  assert.ok(assets.size>=50);
  for(const name of assets){
    const file=readFileSync(new URL('../public/models/'+name+'.glb',import.meta.url));
    assert.equal(file.toString('ascii',0,4),'glTF');
    assert.equal(file.readUInt32LE(8),file.length);
    const scene=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)));
    assert.ok(scene.meshes[0].primitives.length);
    assert.ok(readFileSync(new URL('../public/models/'+name+'.webp',import.meta.url)).length>60);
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

test('Home3D attaches a window to the nearest wall at the expected physical centre',()=>{
  const hit=place(home,get('casement'),4.2,.09);
  assert.equal(hit.wallId,'w1');
  assert.equal(hit.y,0);
  assert.ok(Math.abs(hit.x-4.2)<.001);
  assert.throws(()=>place(home,get('doorframe'),4,2),/贴墙/);
});
