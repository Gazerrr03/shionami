// 固定的本地 WASM 解析器。输入来自标准输入，不访问图纸中的路径、插件、脚本或外部引用。
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const base=new URL('../../../Saved/Tools/RoadVectors/dwg/node_modules/@mlightcad/libredwg-web/',import.meta.url);
console.log=console.warn=console.error=()=>{};
const {LibreDwg,Dwg_File_Type}=await import(new URL('dist/libredwg-web.js',base));
const wasm=await LibreDwg.create(fileURLToPath(new URL('wasm/',base)).replaceAll('\\','/'));
const data=fs.readFileSync(0);
const ptr=wasm.dwg_read_data(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),Dwg_File_Type.DWG);
if(!ptr)throw Error('DWG');
const db=wasm.convert(ptr);
const model=db.tables.BLOCK_RECORD?.entries.find(b=>b.name?.toUpperCase()==='*MODEL_SPACE')?.handle;
const rows=[];
const pair=p=>[p.x,p.y];
for(const e of db.entities){
  if(!e.isVisible&&e.isVisible!==undefined)continue;
  if(model&&e.ownerBlockRecordSoftId&&e.ownerBlockRecordSoftId!=='0'&&e.ownerBlockRecordSoftId!==model)continue;
  const a=[e.type,e.layer,e.handle];
  if(e.type==='LINE')rows.push([...a,pair(e.startPoint),pair(e.endPoint)]);
  else if(['LWPOLYLINE','POLYLINE2D','POLYLINE3D'].includes(e.type)){
    const points=e.vertices.map(p=>[...pair(p.position??p.point??p),p.bulge||0]);
    rows.push([...a,points,!!(e.flag & (e.type==='LWPOLYLINE'?512:1))]);
  }else if(e.type==='ARC'||e.type==='CIRCLE')rows.push([...a,pair(e.center),e.radius,e.startAngle,e.endAngle]);
  else if(e.type==='SPLINE')rows.push([...a,e.degree,e.controlPoints.map(pair),e.fitPoints.map(pair),e.knots,e.weights]);
  if(rows.length>20000)throw Error('DWG budget');
}
process.stdout.write(JSON.stringify({units:db.header.INSUNITS,rows}));
