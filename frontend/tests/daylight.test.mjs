import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {daylightOpenings} from '../src/daylight.js';

const load=name=>JSON.parse(readFileSync(new URL('../../config/'+name+'.json',import.meta.url)));
const home=load('showcase'),types=new Map(load('types').map(t=>[t.id,t]));

test('every room admits light from its own exterior openings',()=>{
  for(const room of home.rooms){
    const sources=daylightOpenings(home,room,types);
    assert.ok(sources.length>=1&&sources.length<=2,room.name);
    for(const s of sources){
      assert.ok(s.target[0]>room.x&&s.target[0]<room.x+room.width);
      assert.ok(s.target[2]>room.y&&s.target[2]<room.y+room.depth);
      assert.ok(s.area>0&&s.position[1]>s.target[1]);
    }
  }
  const entry=home.rooms.find(r=>r.id==='entry');
  assert.deepEqual(daylightOpenings(home,entry,types).map(s=>s.id),['sy-opening-7']);
  assert.deepEqual(daylightOpenings(home,null,types),[]);
});

test('only a curtain physically across an opening attenuates its light',()=>{
  const room=home.rooms.find(r=>r.id==='bedroom');
  const shade=home.items.find(i=>i.typeId==='curtain'&&i.roomId===room.id);
  const area=(position,x=shade.x)=>daylightOpenings({...home,items:home.items.map(i=>i===shade?{...shade,x,state:{position}}:i)},room,types)[0].area;
  assert.ok(area(0)<area(78)&&area(78)<area(100));
  assert.equal(area(0,0),area(100));
});
