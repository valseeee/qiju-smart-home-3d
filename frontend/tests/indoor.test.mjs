import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {indoorViews} from '../src/indoorViews.js';

const read=id=>JSON.parse(readFileSync(new URL('../../config/'+id+'.json',import.meta.url)));
const types=read('types'),home={...read('showcase'),types};
const living=home.rooms.find(r=>r.id==='living');

test('all six furnished rooms have two distinct interior views and the television can be seen from the actual seat',()=>{
  const before=JSON.stringify(home);
  for(const room of home.rooms){
    const views=indoorViews(home,room);
    assert.equal(views.length,2,room.name);
    assert.notDeepEqual(views[0].eye,views[1].eye);
    for(const {eye:[x,y,z],target} of views){
      assert.ok(x>room.x&&x<room.x+room.width&&z>room.y&&z<room.y+room.depth);
      assert.ok(y>=1.1&&y<1.7&&target.every(Number.isFinite));
    }
  }
  const seated=indoorViews(home,living)[1],tv=home.items.find(i=>i.typeId==='tv'&&i.roomId===living.id);
  const sofa=home.items.find(i=>i.typeId==='chaiseSofa');
  assert.equal(seated.name,'沙发看电视');
  assert.deepEqual([seated.target[0],seated.target[2]],[tv.x,tv.y]);
  assert.ok(Math.hypot(seated.eye[0]-sofa.x,seated.eye[2]-sofa.y)<.20);
  assert.equal(seated.eye[1],types.find(t=>t.id===sofa.typeId).model.supportHeight+.75);
  assert.equal(JSON.stringify(home),before);
});

test('moving or removing the real furniture updates the sightline and its label',()=>{
  const items=home.items.map(i=>i.roomId==='living'&&i.typeId==='tv'?{...i,y:i.y+.2}:i);
  const old=indoorViews(home,living)[1],newView=indoorViews({...home,items},living)[1];
  assert.ok(Math.abs(newView.target[2]-old.target[2]-.2)<1e-6);
  const withoutSofa=items.filter(i=>i.typeId!=='chaiseSofa');
  const alt=indoorViews({...home,items:withoutSofa},living)[1];
  assert.equal(alt.name,'影音区');assert.equal(alt.eye[1],1.54);
});

test('a custom room respects rotated cabinets and interior partitions, and a full room offers no camera',()=>{
  const room={id:'constructor',name:'茶室',x:3,y:1,width:4,depth:4};
  const cabinet={id:'cupboard',width:2,depth:.65,model:{height:2}};
  const plan={rooms:[room],items:[],types:[cabinet],walls:[]};
  const preferred=indoorViews(plan,room)[0].eye;
  const item={id:'stored',typeId:cabinet.id,x:preferred[0],y:preferred[2],rotation:37,roomId:room.id};
  const wall={id:'divider',x1:6.47,y1:1.1,x2:6.47,y2:4.9};
  const changed=indoorViews({...plan,items:[item],walls:[wall]},room);
  assert.equal(changed.length,2);
  for(const {eye:[x,,z]} of changed){
    const dx=x-item.x,dz=z-item.y,angle=37*Math.PI/180;
    const a=Math.abs(dx*Math.cos(angle)+dz*Math.sin(angle))-1;
    const b=Math.abs(-dx*Math.sin(angle)+dz*Math.cos(angle))-.325;
    assert.ok(Math.hypot(Math.max(0,a),Math.max(0,b))>=.159);
    assert.ok(Math.abs(x-wall.x1)>.22);
  }
  assert.deepEqual(indoorViews({...plan,types:[{...cabinet,width:20,depth:20}],items:[item]},room),[]);
  assert.deepEqual(indoorViews(plan,undefined),[]);
});
