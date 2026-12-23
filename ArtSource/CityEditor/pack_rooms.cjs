/* 将工程自己的双室内图集导出为 WebGL 夜景预览缓存。像素方向与 UE 顶端原点一致。 */
'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const assert=require('node:assert/strict'), crypto=require('node:crypto');
const digest=data=>crypto.createHash('sha256').update(data).digest('hex');
const tga=fs.readFileSync(path.join(__dirname,'../RainInteriors/T_InteriorAtlas.tga'));
const full=4096,size=1024,factor=full/size;
const tga2=fs.readFileSync(path.join(__dirname,'../CityInteriorsV2/T_InteriorAtlasV2.tga'));
function decode(tga){
assert.equal(tga[2],10);assert.equal(tga[1],0);
assert.equal(tga.readUInt16LE(12),full);assert.equal(tga.readUInt16LE(14),full);
assert.equal(tga[16],32);assert.equal(tga[17]&16,0);
const top=(tga[17]&32)!==0;
const img=Buffer.alloc(size*size*4),acc=new Float64Array(size*size*4);
const linear=Array.from({length:256},(_,i)=>i<=10?i/3294.6:((i/255+.055)/1.055)**2.4);
const srgb=x=>Math.round(255*(x<=.0031308?x*12.92:1.055*x**(1/2.4)-.055));
let offset=18+tga[0],p=0;
while(p<full*full){
  const tag=tga[offset++],run=1+(tag&127);
  for(let j=0;j<run;j++,p++){
    const x=p%full,y=Math.floor(p/full);
    const o=(Math.floor((top?y:full-1-y)/factor)*size+Math.floor(x/factor))*4;
    acc[o]+=linear[tga[offset+2]];acc[o+1]+=linear[tga[offset+1]];acc[o+2]+=linear[tga[offset]];
    acc[o+3]+=tga[offset+3];
    if(!(tag&128)||j===run-1)offset+=4;
  }
  if(offset>tga.length)throw Error('RLE 数据截断');
}
assert.equal(p,full*full);
for(let i=0;i<img.length;i++)img[i]=i%4===3?Math.round(acc[i]/(factor*factor)):srgb(acc[i]/(factor*factor));
return img;
}
const img=Buffer.concat([decode(tga),decode(tga2)]);
const meta={version:1,size,sourceV2:digest(tga2),bytes:img.length,sha256:digest(img),source:digest(tga),
  data:zlib.deflateSync(img,{level:9}).toString('base64')};
const text='/* 由 ArtSource/CityEditor/pack_rooms.cjs 生成，仅在夜景下加载。 */\nwindow.LiveLayoutRoomData='+JSON.stringify(meta)+';\n';
const file=path.join(__dirname,'../../Scripts/LevelControl/Web/city_room_data.js');
if(process.argv.includes('--check'))assert.equal(digest(Buffer.from(text)),digest(fs.readFileSync(file)));
else{fs.writeFileSync(file+'.pending',text);fs.renameSync(file+'.pending',file);}
console.log(JSON.stringify({size,bytes:meta.bytes,packedBytes:meta.data.length,sha256:meta.sha256}));
