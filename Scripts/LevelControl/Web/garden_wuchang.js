/* 花园门廊与武昌街区。离线和本机服务同源，按实际网格路径加载一次。 */
(function(root){
  'use strict';
  if(root.GardenWuchang)return;
  const folder='library/kits/garden_wuchang/';
  const pending=new Map(),encoded=new Map();
  let parts,recipes;
  function include(file){
    return new Promise((resolve,reject)=>{
      const tag=document.createElement('script');
      tag.onload=()=>{tag.remove();resolve();};
      tag.onerror=()=>{tag.remove();reject(Error('无法读取构件库 '+file));};
      tag.src=folder+file;
      document.head.append(tag);
    });
  }
  function initialize(index,entries){parts=index;recipes=entries;}
  function has(path){return Object.hasOwn(parts,path);}
  function receive(key,code){encoded.set(key,code);}
  async function unpack(key){
    if(!/^[a-z0-9_]{1,40}$/.test(key))throw Error('网格键无效');
    await include('geo/'+key+'.js');
    if(!encoded.has(key))throw Error('网格文件缺少数据 '+key);
    const binary=atob(encoded.get(key));encoded.delete(key);
    const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    const buf=await new Response(stream).arrayBuffer();
    const [nv,nt]=new Uint32Array(buf,0,2),scale=new Float32Array(buf,8,3);
    const start=20+nv*6;
    if(!nt||!nv||start+nt*(nv<65536?6:12)!==buf.byteLength)throw Error('构件几何长度异常 '+key);
    const points=new Int16Array(buf,20,nv*3);
    const indices=nv<65536?new Uint16Array(buf,start):new Uint32Array(buf.slice(start));
    const positions=new Float32Array(nt*9);
    for(let i=0;i<indices.length;i++){
      const from=indices[i]*3;
      for(let j=0;j<3;j++)positions[i*3+j]=points[from+j]*scale[j];
    }
    return {positions,roles:new Uint8Array(nt)};
  }
  async function load(items){
    const result=new Map();
    await ready;
    await Promise.all(items.map(async c=>{
      const path=c.assetPath||c.meshPath;
      if(!has(path))return;
      const key=parts[path];
      if(!pending.has(key))pending.set(key,unpack(key).catch(e=>{pending.delete(key);throw e;}));
      result.set(c.id,await pending.get(key));
    }));
    return result;
  }
  function catalog(){
    return Object.entries(recipes).map(([key,r])=>({title:r.title,key,entryType:r.entryType,
      parts:r.components.length,package:'builtin',version:'1.0.0',sockets:Object.keys(r.sockets||{})}));
  }
  function design({key,instance,originCm}){
    if(!Object.hasOwn(recipes,key))throw Error('找不到所选构件');
    if(!/^[a-z0-9_-]{1,24}$/.test(instance))throw Error('实例名限 1 到 24 个小写字母、数字、短横线或下划线');
    const components=structuredClone(recipes[key].components);
    for(const c of components){
      c.id='library/'+instance+'/'+c.id.slice(8);
      c.positionCm=c.positionCm.map((v,i)=>v+originCm[i]);
      c.kit={entry:key,version:'1.0.0',package:'builtin'};
    }
    return {components,replaces:[]};
  }
  const ready=include('recipes.js');
  root.GardenWuchang=Object.freeze({initialize,receive,ready,has,load,catalog,design});
})(window);
