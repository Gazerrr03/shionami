/* 详情页共享一份异步解码的纹理和母件数据。每个 WebGL 上下文持有自己的采样器。 */
(function(){
  'use strict';
  let loading,roomLoading,kitLoading;
  async function fetchData(rooms=false,kit=false){
    if(!('DecompressionStream' in window))throw Error('本浏览器不支持流解压');
    const script=document.createElement('script');
    script.src='Scripts/LevelControl/Web/'+(kit?'city_marso_data.js':rooms?'city_room_data.js':'city_pbr_data.js');
    try{
      await new Promise((resolve,reject)=>{
        script.onload=resolve;script.onerror=()=>reject(Error('缺少 PBR 预览数据'));
        document.head.append(script);
      });
    }finally{script.remove();}
    const key=kit?'LiveLayoutMarsoData':rooms?'LiveLayoutRoomData':'LiveLayoutPBRData';
    const meta=window[key];
    delete window[key];
    if(meta?.version!==1||(kit?meta.layers!==14:rooms?meta.size!==1024:meta.layers!==4||meta.fp!==512)||meta.bytes>24*1024*1024)
      throw Error('预览版本不匹配');
    const encoded=atob(meta.data);delete meta.data;
    const compressed=new Uint8Array(encoded.length);
    for(let i=0;i<compressed.length;i++)compressed[i]=encoded.charCodeAt(i);
    const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate'));
    const raw=await new Response(stream).arrayBuffer();
    if(raw.byteLength!==meta.bytes)throw Error('预览长度不匹配');
    if(crypto.subtle){
      const sha=await crypto.subtle.digest('SHA-256',raw);
      if([...new Uint8Array(sha)].map(n=>n.toString(16).padStart(2,'0')).join('')!==meta.sha256)
        throw Error('预览校验失败');
    }
    if(rooms)return {size:meta.size,data:new Uint8Array(raw)};
    const bytes=meta.tile*meta.tile*meta.layers*4, long=meta.trim*meta.trim*16;
    if(kit){
      const standard=await load();
      if(!standard||standard.tile!==meta.tile||standard.manifest!==meta.manifest||
        standard.mesh.length/9*8!==raw.byteLength-2*bytes)throw Error('母件版本不匹配');
      const textures=standard.textures.map((tex,i)=>{
        if(i>1)return tex;
        const merged=new Uint8Array(tex.length+bytes);
        merged.set(tex);merged.set(new Uint8Array(raw,i*bytes,bytes),tex.length);
        return merged;
      });
      return {...standard,textures,layers:standard.layers+meta.layers,uv1:new Float32Array(raw,2*bytes),ids:meta.keys};
    }
    meta.textures=[new Uint8Array(raw,0,bytes),new Uint8Array(raw,bytes,bytes),
      new Uint8Array(raw,2*bytes,long),new Uint8Array(raw,2*bytes+long,long)];
    meta.mesh=new Float32Array(raw,2*(bytes+long),meta.meshBytes/4);
    const offset=2*(bytes+long)+meta.meshBytes, page=9*meta.fp*meta.fp*4;
    if(offset+2*page!==raw.byteLength)throw Error('立面贴图长度不匹配');
    meta.facades=[new Uint8Array(raw,offset,page),new Uint8Array(raw,offset+page,page)];
    return meta;
  }
  function load(){
    return loading||=(fetchData().catch(err=>{console.warn('使用快速材质预览',err.message);return null;}));
  }
  function kit(){
    return kitLoading||=(fetchData(false,true).catch(err=>{console.warn('独立材质预览不可用',err.message);return load();}));
  }
  function rooms(){
    return roomLoading||=(fetchData(true).catch(err=>{console.warn('使用简化亮窗',err.message);return null;}));
  }
  function roomTexture(gl,prior,bundle){
    const map=prior||gl.createTexture();
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D,map);
    const size=bundle?.size||1;
    gl.texImage2D(gl.TEXTURE_2D,0,gl.SRGB8_ALPHA8,size,bundle?size*2:1,0,gl.RGBA,gl.UNSIGNED_BYTE,bundle?.data||null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,bundle?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    if(bundle){gl.generateMipmap(gl.TEXTURE_2D);gl.texParameterf(gl.TEXTURE_2D,gl.TEXTURE_MAX_LOD,2);}
    gl.activeTexture(gl.TEXTURE0);
    return map;
  }
  const units=Object.freeze({tileBC:1,tileNRM:2,trimBC:3,trimNRM:4,roomMap:5});
  function upload(gl,prior,bundle){
    const maps=prior||Array.from({length:4},()=>gl.createTexture());
    for(let i=0;i<4;i++){
      const bands=i>=2, target=gl.TEXTURE_2D_ARRAY;
      const w=bundle?(bands?bundle.fp:bundle.tile):1, layers=bundle?(bands?9:bundle.layers):1;
      const fmt=i%2?gl.RGBA8:gl.SRGB8_ALPHA8;
      gl.activeTexture(gl.TEXTURE1+i);
      gl.bindTexture(target,maps[i]);
      const tex=bundle?(bands?bundle.facades[i-2]:bundle.textures[i]):null;
      gl.texImage3D(target,0,fmt,w,w,layers,0,gl.RGBA,gl.UNSIGNED_BYTE,tex);
      gl.texParameteri(target,gl.TEXTURE_WRAP_S,gl.REPEAT);
      gl.texParameteri(target,gl.TEXTURE_WRAP_T,gl.REPEAT);
      gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,bundle?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
      gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      if(bundle){
        gl.generateMipmap(target);
        // 远景限级只在片元着色器给分带取样，墙面保留全 mip。
      }
    }
    gl.activeTexture(gl.TEXTURE0);
    return maps;
  }
  function place(data,bundle,assembly,palettes,marso=false){
    const values=bundle.mesh, [cx,cy]=assembly.center;
    const n=[0,0,0], tex=[0,0,0];
    for(const part of assembly.placements){
      const [start,end]=bundle.parts[part.id];
      const layer=marso&&bundle.uv1?bundle.ids.indexOf(part.id):-1;
      const yaw=part.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
      const [x,y,z]=part.xyz;
      for(let j=start;j<end;j+=9){
        const px=values[j],py=values[j+1],role=values[j+8];
        n[0]=values[j+3]*c-values[j+4]*s;n[1]=values[j+3]*s+values[j+4]*c;n[2]=values[j+5];
        // 固定母件的 A/B 层复用顶点颜色寄存器的前两维传递实际 UV0，无需增大白盒顶点格式。
        const baked=layer>=0&&(role===11||role===12);
        tex[0]=baked?bundle.uv1[j/9*2]:values[j+6];tex[1]=baked?bundle.uv1[j/9*2+1]:values[j+7];
        data.vertex((x-cx+c*px-s*py)*.01,(y-cy+s*px+c*py)*.01,(z+values[j+2])*.01,
          n,role===2?palettes.glass[1]:role===3?palettes.light[1]:tex,baked?20+layer:role,1);
      }
    }
  }
  const encoder=new TextEncoder();
  const table=Uint32Array.from({length:256},(_,value)=>{
    for(let i=0;i<8;i++)value=(value>>>1)^((value&1)?0xEDB88320:0);
    return value;
  });
  // 与 city_building.night_windows 同一 CRC32、用途和门槛。按墙片键保持房间稳定。
  // 旧版整条玻璃与碰撞仍在建筑装配表里。仅在视口切分有效窗格。
  function apertures(rows){
    const posts=new Map(),out=[];
    for(const bar of rows){
      if(bar[1]!=='frame'||!bar[0].endsWith('/post'))continue;
      const root=bar[0].split('/').slice(0,-2).join('/');
      if(!posts.has(root))posts.set(root,[]);
      posts.get(root).push(bar);
    }
    for(const row of rows){
      const [key,role,shape,x,y,z,w,d,h,yaw,level,hit]=row;
      const root=key.slice(0,key.lastIndexOf('/'));
      if(role!=='glass'||shape!=='box'||!hit||!posts.has(root)||key.includes('/balcony/')||w<44||h<75||d>6){out.push(row);continue;}
      const a=yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
      const cuts=posts.get(root).map(b=>{
        const mid=(b[3]-x)*c+(b[4]-y)*s;
        return [mid-b[6]/2,mid+b[6]/2];
      }).sort((a,b)=>a[0]-b[0]);
      let left=-w/2;
      cuts.push([w/2,w/2]);
      cuts.forEach(([right,end],i)=>{
        const shift=(left+right)/2;
        if(right-left>=20)out.push([root+'/b'+i+'/glass',role,shape,x+c*shift,y+s*shift,z,right-left,d,h,yaw,level,hit]);
        left=end;
      });
    }
    return out;
  }
  function panes(rows,id,use,openGround=false){
    const result=[],entries={};
    // 与 city_building.window_plan 同步，以主门独有的门头灯定位局部构件内的中庭窗。
    const door=rows.find(([key])=>key.startsWith('main/f1/part/u-')&&key.endsWith('/downlight'));
    const entry=door?door[0].slice(0,-'downlight'.length):'main/f1/front/';
    for(const row of rows){
      const [key,role,shape,x,y,z,w,d,h,yaw,level,hit]=row;
      if(key.includes('/real/')||openGround&&level===1)continue;
      if(role!=='glass'||shape!=='box'||key.includes('/balcony/')||w<20||h<75||d>6||!hit)continue;
      let seed=0xffffffff;
      for(const byte of encoder.encode(id+'#'+key))seed=(seed>>>8)^table[(seed^byte)&255];
      seed=(~seed)>>>0;
      const retail=level===1&&['mixed','shop'].includes(use)||key.startsWith('shop_400_');
      const variant=retail?(seed&128?6:2):['home','mixed'].includes(use)?(seed&128?4:0):(seed&256?3:1);
      const angle=yaw*Math.PI/180;
      const p={key,x,y,z,w,d,h,seed,variant,c:Math.cos(angle),s:Math.sin(angle)};
      result.push(p);
      if(level===1&&(key.startsWith(entry+'l/')||key.startsWith(entry+'r/'))){
        const side=key[entry.length];
        if(!entries[side]||((x>entries[side].x)===(side==='l')))entries[side]=p;
      }
    }
    const lobby=entries.l||entries.r;
    if(lobby){lobby.variant=5;lobby.seed-=4294967296;}
    if(entries.l&&entries.r&&['office','home'].includes(use))entries.r.variant=7;
    result.sort((a,b)=>a.seed-b.seed||(a.key<b.key?-1:a.key>b.key?1:0));
    result.forEach((p,i)=>{
      const threshold=Math.ceil((2*i+1)*50/result.length)-1;
      p.packed=p.variant*100000+threshold*1000+(p.seed>>>11)%1000;
    });
    return result;
  }
  function stamp(buffer,rows,id,use,openGround=false){
    const buckets=new Map(),a=buffer.raw;
    for(const p of panes(rows,id,use,openGround)){
      // 分桶边界也要覆盖 FBX 与浮点缓冲之间的 0.4 mm 舍入误差。
      for(let k=Math.round((p.z-.04)/10);k<=Math.round((p.z+.04)/10);k++){
        if(!buckets.has(k))buckets.set(k,[]);
        buckets.get(k).push(p);
      }
    }
    const mapped=new Set();
    for(let i=0;i<buffer.used;i+=33){
      if(a[i+9]!==2||Math.abs(a[i+5])>.0001)continue;
      const z=(Math.min(a[i+2],a[i+13],a[i+24])+Math.max(a[i+2],a[i+13],a[i+24]))*50;
      const k=Math.round(z/10);
      for(const p of buckets.get(k)||[]){
        if(Math.abs(z-p.z)>.04||a[i+3]*p.s-a[i+4]*p.c<.9999)continue;
        const x=a[i]*100-p.x,y=a[i+1]*100-p.y;
        if(Math.abs(-x*p.s+y*p.c+p.d*.5)>.04||Math.abs(Math.abs(x*p.c+y*p.s)-p.w*.5)>.04||
           Math.abs(Math.abs(a[i+2]*100-p.z)-p.h*.5)>.04)continue;
        for(let j=i;j<i+33;j+=11){
          a[j+6]=((p.x-a[j]*100)*p.c+(p.y-a[j+1]*100)*p.s<0?-1:1)*p.w*.5;
          a[j+7]=(p.z-a[j+2]*100<0?-1:1)*p.h*.5;
          a[j+8]=p.packed;
          a[j+9]=13;
        }
        mapped.add(p.key);
        break;
      }
    }
    return mapped.size;
  }
  // 材质选择卡直接读取校验过的同一份基础色 mip。高光和法线由三维视口显示。
  let samples;
  async function swatches(root){
    if(!root.querySelector('.ce-materials'))return;
    const data=await load();
    if(!data||!root.isConnected)return;
    if(!samples){
      samples={};
      const canvas=document.createElement('canvas');
      const size=canvas.width=canvas.height=data.tile;
      const ctx=canvas.getContext('2d',{alpha:false});
      ['concrete','metal','stone','brick'].forEach((key,i)=>{
        const pixels=ctx.createImageData(size,size);
        pixels.data.set(data.textures[0].subarray(i*size*size*4,(i+1)*size*size*4));
        for(let j=3;j<pixels.data.length;j+=4)pixels.data[j]=255;
        ctx.putImageData(pixels,0,0);
        samples[key]=canvas.toDataURL();
      });
    }
    for(const [key,url] of Object.entries(samples)){
      const node=root.querySelector('.ce-mat-'+key);
      if(!node)continue;
      node.style.background='center / cover url('+url+')';
      node.title='基础色 · '+(key==='stone'?'2.4':'4')+' m / 周期';
    }
  }
  window.CityPBR=Object.freeze({load,kit,units,place,upload,rooms,roomTexture,stamp,panes,apertures,swatches});
})();
