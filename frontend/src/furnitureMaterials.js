import {BufferAttribute,BufferGeometry,Color,DoubleSide,Group,Mesh,MeshStandardMaterial,RepeatWrapping,SRGBColorSpace} from 'three';

// The offline GLBs retain the source kit's face colours. Those colours identify the
// individual parts even on meshes with one glTF material (for example, glass and legs).
const palette={
  d4a76c:'wood',ba925e:'woodDark',a8d3d3:'metal',b2d3c4:'glass',
  ffffff:'white',d6e8de:'enamel',f8ffff:'ivory','2a3535':'iron',
  a5754c:'leather',e87b4d:'fabric',ba623d:'fabricDark','5ce09c':'leaf',
  ffe996:'shade','5e7777':'steel'
};
const textile=/^(bed|lounge|benchCushion|pillow|rug|chairCushion|chairDesk|tableCloth)/;
const glassScreen=/^(television|computerScreen|laptop)/;
const porcelain=/^(toilet|bathtub|bathroomSink|shower)/;
const darkWood=/^(bed|sideTableDrawers|desk|cabinetTelevision|radio|bookcaseOpen|tableCross)/;

export const DETAIL_URLS=['/materials/joinery.webp','/materials/linen.webp'];
export function repeatMap(texture){
  texture.wrapS=texture.wrapT=RepeatWrapping;
  texture.colorSpace=SRGBColorSpace;
  return texture;
}
function finish(asset,hex,wood,linen){
  const part=palette[hex];
  if(/^(pottedPlant|plantSmall[1-3])$/.test(asset)){
    const leaf=parseInt(hex.slice(2,4),16)>parseInt(hex.slice(0,2),16);
    return leaf?{color:'#'+hex,roughness:.68,side:DoubleSide}:{color:'#'+hex,roughness:.84};
  }
  if(asset==='loungeSofaLong'&&['786652','685541'].includes(hex))
    return {color:'#'+hex,map:wood,roughness:.56};
  if(asset==='qijuArchMirror'){
    if(['9fb8b5','c3d5d1'].includes(hex))return {color:'#d2dbd6',metalness:1,roughness:.07};
    return {color:'#a5865c',metalness:.78,roughness:.32};
  }
  if(asset==='qijuTerraRelief')return {color:'#'+hex,roughness:.88};
  if(part==='glass'){
    if(asset==='bathroomMirror')return {color:'#d3dedc',metalness:1,roughness:.09};
    if(/^(kitchenStove|washer|dryer|kitchenFridge|kitchenMicrowave)/.test(asset))
      return {color:'#353e40',metalness:.30,roughness:.16};
    return {color:'#c5ddd5',transparent:true,opacity:asset==='shower'?.26:.39,depthWrite:false,roughness:.12,metalness:.15};
  }
  if(part==='wood'||part==='woodDark'){
    if(/^(plant|pottedPlant)/.test(asset))return {color:asset==='pottedPlant'?'#b78066':'#b49d83',roughness:.87};
    if(/^kitchenCabinetUpper/.test(asset))return {color:'#c9c6ae',roughness:.50};
    const walnut=darkWood.test(asset);
    return {color:part==='woodDark'?(walnut?'#765743':'#a48569'):(walnut?'#92705a':'#c0a488'),
      map:wood,bumpMap:wood,bumpScale:.0038,roughness:.59};
  }
  if(part==='shade')return {color:'#efe5cc',roughness:.83};
  if(part==='leaf')return {color:'#57816a',roughness:.66};
  if(part==='leather')return {color:'#9e755d',roughness:.64};
  if(part==='ivory'||part==='white'){
    if(porcelain.test(asset))return {color:'#edece5',roughness:.22,metalness:.03};
    if(/^kitchen/.test(asset))return {color:'#e0dcd2',roughness:.41};
    if(!textile.test(asset))return {color:'#e7e2d6',roughness:.65};
  }
  if(part==='metal'&&glassScreen.test(asset))return {color:'#242d31',metalness:.24,roughness:.17};
  if(part==='metal'&&/^lamp/.test(asset))return {color:'#948368',metalness:.69,roughness:.37};
  if(part==='metal'||part==='steel')return {color:part==='metal'?'#a9aba7':'#6c7471',metalness:.67,roughness:.35};
  if(part==='enamel')return {color:'#d9ded9',metalness:.18,roughness:.32};
  if(part==='iron')return {color:'#363b39',metalness:.40,roughness:.39};
  if(textile.test(asset)){
    const color=part==='ivory'||part==='white'?'#f0e9db':part==='fabric'?'#af8167':part==='fabricDark'?'#92705e':'#'+hex;
    return {color,map:linen,bumpMap:linen,bumpScale:.0025,roughness:.95};
  }
  return {color:'#'+hex,roughness:.72};
}

const library=new WeakMap();

// The original double bed has a flat duvet ending under its footboard. A
// folded cotton throw follows the seam, folds over both sides and receives light.
function bedThrow(type,linen){
  const positions=[],normColours=[],uv=[],indices=[];
  const warp=new Color('#d5c6af'),stripe=new Color('#95836b'),cols=32,rows=32;
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const u=i/cols,v=j/rows;
    const x=(u-.5)*1.05,overhang=Math.max(0,Math.abs(x)-.478)/.047;
    const ripple=.010*Math.sin(u*Math.PI*12+.9*Math.sin(v*4))+.004*Math.cos(u*Math.PI*22-v*2);
    const height=.684+ripple-.185*overhang**1.18;
    positions.push(x,height,-.455+v*.26+.007*Math.sin(u*11));
    const colour=([3,5,26,28].includes(j)?stripe:warp);
    normColours.push(colour.r,colour.g,colour.b);
    uv.push(u*type.width*2,v*.26*type.depth*3);
    if(i&&j){const d=j*(cols+1)+i,c=d-1,b=d-(cols+1),a=b-1;indices.push(a,c,d,a,d,b);}
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(positions),3));
  geometry.setAttribute('uv',new BufferAttribute(new Float32Array(uv),2));
  geometry.setAttribute('color',new BufferAttribute(new Float32Array(normColours),3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const throwMesh=new Mesh(geometry,new MeshStandardMaterial({map:linen,bumpMap:linen,bumpScale:.002,roughness:.97,vertexColors:true,side:DoubleSide}));
  throwMesh.castShadow=true;throwMesh.receiveShadow=true;
  return throwMesh;
}
export function furnishedScene(gltf,type,maps){
  const asset=type.model.asset;
  // GLTFLoader caches the source scene. Every placement shares the same geometry
  // and finishes; only a lamp's live emissive material needs its own instance.
  if(library.has(gltf))return library.get(gltf);
  const [wood,linen]=maps.map(repeatMap);
  const group=new Group(), swatch=new Color();
  const materialByColour=new Map();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(source=>{
    if(!source.isMesh)return;
    const raw=source.geometry;
    const {position,normal,color}=raw.attributes;
    if(!color||!normal){group.add(source.clone());return;}
    const uv=new Float32Array(position.count*2),batches=new Map();
    for(let i=0;i<position.count;i++){
      const x=position.getX(i)*type.width,y=position.getY(i)*type.model.height,z=position.getZ(i)*type.depth;
      const nx=Math.abs(normal.getX(i)),ny=Math.abs(normal.getY(i)),nz=Math.abs(normal.getZ(i));
      const top=ny>=nx&&ny>=nz,horizontal=nx>nz?z:x;
      const upright=!top&&type.model.height>Math.max(type.width,type.depth)*.9;
      // Physical metre coordinates keep grain scale consistent across differently sized parts.
      uv[2*i]=(top?x:upright?y:horizontal)*1.35;
      uv[2*i+1]=(top?z:upright?horizontal:y)*2.4;
    }
    for(let offset=0;offset<(raw.index?.count??position.count);offset+=3){
      const a=raw.index?raw.index.getX(offset):offset;
      swatch.fromBufferAttribute(color,a);
      const hex=swatch.getHexString();
      if(!batches.has(hex))batches.set(hex,[]);
      const batch=batches.get(hex);
      for(let j=0;j<3;j++)batch.push(raw.index?raw.index.getX(offset+j):offset+j);
    }
    const coords=new BufferAttribute(uv,2);
    for(const [hex,indices] of batches){
      let material=materialByColour.get(hex);
      if(!material){
        material=new MeshStandardMaterial(finish(asset,hex,wood,linen));
        material.name=palette[hex]==='shade'?'lamp shade':hex;
        materialByColour.set(hex,material);
      }
      const geometry=new BufferGeometry();
      geometry.setAttribute('position',position);geometry.setAttribute('normal',normal);geometry.setAttribute('uv',coords);
      geometry.setIndex(indices);
      const mesh=new Mesh(geometry,material);
      mesh.applyMatrix4(source.matrixWorld);
      mesh.castShadow=!material.transparent;mesh.receiveShadow=true;
      group.add(mesh);
    }
  });
  if(asset==='bedDouble')group.add(bedThrow(type,linen));
  library.set(gltf,group);
  return group;
}
