/* 由本工程材质源生成 WebGL 采样缓存。所有导出数据均在本机，不改贴图或 uasset。
   用法 node ArtSource/CityEditor/pack_preview.cjs <UE 验证副本的 Saved/CityEditor> [--check] */
'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const crypto=require('node:crypto'),assert=require('node:assert/strict');
const {PNG}=require('pngjs');
const root=path.resolve(__dirname,'../..'), staging=path.resolve(process.argv[2]||path.join(root,'Saved/CityEditor'));
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const json=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''));
const sources={}, slab=(w,h,n)=>Buffer.alloc(w*h*4*n), layers=4;
const tile=256,trim=128,colors=slab(tile,tile,layers),packed=slab(tile,tile,layers);
const bands=slab(trim,trim*4,1),micro=slab(trim,trim*4,1);
const linear=Array.from({length:256},(_,i)=>i<=10?i/3294.6:((i/255+.055)/1.055)**2.4);
const srgb=x=>Math.round(255*(x<=.0031308?x*12.92:1.055*x**(1/2.4)-.055));
const clamp=x=>Math.round(Math.min(255,Math.max(0,x)));
const file=path.join(root,'Scripts/LevelControl/Web/city_pbr_data.js');
const refresh=process.argv.includes('--refresh-facades');
const brick=refresh?null:json(path.join(staging,'PreviewMaps/sources.json'));
const concrete=refresh?null:json(path.join(staging,'Finishes/PBRChannels.json')).T_CE_Concrete_ORM;
function source(f,hash){
  const data=fs.readFileSync(f),key=path.basename(f);
  if(hash)assert.equal(digest(data),hash,key);
  sources[key]=digest(data);
  return PNG.sync.read(data,{skipRescale:false});
}
function reduce(p,type,index,w,h,color,params){
  assert.equal(p.width*h,p.height*w);
  const step=p.width/w;
  assert.ok(Number.isInteger(step)&&step>=1);
  const k=1/(step*step);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let r=0,g=0,b=0;
    for(let j=0;j<step;j++){
      let start=((y*step+j)*p.width+x*step)*4;
      for(let i=0;i<step;i++,start+=4){
        if(type===0){
          r+=linear[p.data[start]];g+=linear[p.data[start+1]];b+=linear[p.data[start+2]];
        }else{r+=p.data[start];g+=p.data[start+1];b+=p.data[start+2];}
      }
    }
    const o=4*(index*w*h+y*w+x);
    if(type===0){color[o]=srgb(r*k);color[o+1]=srgb(g*k);color[o+2]=srgb(b*k);}
    if(type===1){
      // 在切线空间做平均和归一化。保留 DirectX 方向，UV 的 V 轴已在 FBX 导出时转换。
      r=r*k-127.5;g=g*k-127.5;b=b*k-127.5;
      const scale=127.5/Math.max(.0001,Math.hypot(r,g,b));
      params[o]=clamp(r*scale+127.5);params[o+1]=clamp(g*scale+127.5);
    }
    if(type===2){color[o+3]=clamp(r*k);params[o+2]=clamp(g*k);params[o+3]=clamp(b*k);}
  }
}
const rain=name=>path.join(root,'ArtSource/RainCrossing/Surfaces/T_Rain_'+name+'.png');
if(refresh){
  // 未改的室内旧板、原始母件 B 层继续沿用已签收的离线数据，避免依赖旧导出目录。
  const old=JSON.parse(fs.readFileSync(file,'utf8').split('window.LiveLayoutPBRData=')[1].trim().slice(0,-1));
  const bytes=zlib.inflateSync(Buffer.from(old.data,'base64'));
  assert.equal(digest(bytes),old.sha256);
  let offset=0;
  for(const a of [colors,packed,bands,micro]){bytes.copy(a,0,offset,offset+a.length);offset+=a.length;}
  for(const [name,hash] of Object.entries(old.sources))if(!name.startsWith('T_FP_'))sources[name]=hash;
}else for(const [i,suffix] of ['BC','N','ORM'].entries()){
  const tileP=source(rain('Tile_'+suffix));
  const base=i===0?source(path.join(root,'ArtSource/City/T_City_Concrete.png')):i===1?tileP:
    source(path.join(staging,'Finishes/T_CE_Concrete_ORM.png'),concrete.sha256);
  reduce(base,i,0,tile,tile,colors,packed);
  reduce(tileP,i,1,tile,tile,colors,packed);
  reduce(source(rain('Sidewalk_'+suffix)),i,2,tile,tile,colors,packed);
  const id=i===0?'B':suffix,entry=brick[id];
  assert.equal(entry.srgb,!i);
  assert.equal(entry.asset,digest(fs.readFileSync(path.join(root,'Content',entry.source.slice(6)+'.uasset'))));
  reduce(source(path.join(staging,'PreviewMaps/Brick_'+id+'.png'),entry.sha256),i,3,tile,tile,colors,packed);
  reduce(source(rain('Trim_'+suffix)),i,0,trim,trim*4,bands,micro);
}
// 0 层为原始母件，1–4 是物理墙面，5–8 是逐材质收边。共用原 3、4 号纹理单元。
const fp=512,face=slab(fp,fp,9),props=slab(fp,fp,9);
for(const [src,dst] of [[bands,face],[micro,props]]){
  assert.equal(trim*4,fp);
  for(let i=0;i<fp*fp;i++)src.copy(dst,i*4,(i>>2)*4,(i>>2)*4+4);
}
for(const [i,kind] of ['Concrete','Metal','Stone','Brick'].entries()){
  for(const [j,group] of ['','Trim'].entries())for(const [k,channel] of ['BC','N','ORM'].entries()){
    const f=path.join(__dirname,'FacadePBR','Maps','T_FP_'+kind+group+'_'+channel+'.png');
    reduce(source(f),k,1+i+4*j,fp,fp,face,props);
  }
}
const manifest=json(path.join(__dirname,'FacadeMeshes.json'));
const parts={},triangles=[],roles={LL_Glazing:2,LL_Lumina:3};
for(const [id,part] of Object.entries(manifest.assets)){
  const raw=Buffer.from(part.referenceZlib64,'base64');
  const data=JSON.parse(zlib.inflateSync(raw).toString('utf8'));
  const offset=triangles.length;
  assert.equal(data.faces.length,part.triangles);
  for(const [slot,channel,coords,uv,normals] of data.faces){
    const mat=part.slots[slot];
    const role=mat==='LL_Facade_AB'?(channel?12:11):roles[mat];
    assert.ok(role);
    for(let j=0;j<3;j++)triangles.push(...coords[j],...normals[j],...uv[j],role);
  }
  parts[id]=[offset,triangles.length];
}
assert.ok(triangles.every(Number.isFinite));
assert.equal(triangles.length,2864*3*9);
const mesh=Buffer.from(new Float32Array(triangles).buffer);
const bytes=Buffer.concat([colors,packed,bands,micro,mesh,face,props]);
const meta={version:1,tile,trim,layers,parts,fp,meshBytes:mesh.length,bytes:bytes.length,sha256:digest(bytes),meshHash:digest(mesh),
  sources,manifest:digest(fs.readFileSync(path.join(__dirname,'FacadeMeshes.json')))};
const encoded=zlib.deflateSync(bytes,{level:9}).toString('base64');
const src='/* LiveLayout59 · 由 ArtSource/CityEditor/pack_preview.cjs 生成。进入详情才读取。 */\n'+
  'window.LiveLayoutPBRData='+JSON.stringify({...meta,data:encoded})+';\n';
if(process.argv.includes('--check'))assert.equal(digest(Buffer.from(src)),digest(fs.readFileSync(file)));
else{
  fs.writeFileSync(file+'.pending',src);
  fs.renameSync(file+'.pending',file);
}
console.log(JSON.stringify({triangles:triangles.length/27,packedBytes:encoded.length,gpuBytes:bytes.length,
  materials:layers,parts:Object.keys(parts).length,inputs:Object.keys(sources).length,sha256:meta.sha256}));
