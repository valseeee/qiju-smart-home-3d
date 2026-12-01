import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Texture} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DETAIL_URLS,furnishedScene} from '../src/furnitureMaterials.js';

test('kitchen has a stone counter and a separate steel basin, and bed linen retains its weave',async()=>{
  const types=JSON.parse(readFileSync(new URL('../../config/types.json',import.meta.url)));
  const maps=DETAIL_URLS.map(url=>{
    const bytes=readFileSync(new URL('../public'+url,import.meta.url));
    assert.equal(bytes.subarray(8,12).toString(),'WEBP');
    return new Texture();
  });
  async function materials(id){
    const t=types.find(t=>t.id===id);
    const bytes=readFileSync(new URL('../public/models/'+t.model.asset+'.glb',import.meta.url));
    const original=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    return furnishedScene(original,t,maps).children.map(mesh=>mesh.material);
  }
  const kitchen=await materials('sink'),counter=kitchen.find(m=>m.name==='worktop');
  assert.equal(counter.map,maps[6]);assert.equal(counter.normalMap,maps[7]);assert.equal(counter.roughnessMap,maps[8]);
  assert.ok(kitchen.some(m=>m.metalness>.6&&!m.map));
  const bed=await materials('bed');
  assert.ok(bed.some(m=>m.map===maps[0]&&m.normalMap===maps[1]&&m.roughnessMap===maps[2]));
  assert.ok(bed.some(m=>m.map===maps[3]&&m.normalMap===maps[4]&&m.roughnessMap===maps[5]));
});
