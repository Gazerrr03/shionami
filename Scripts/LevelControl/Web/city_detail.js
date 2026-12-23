/* P1 处理包预览。静态网格和每个构件的姿态分开存储，仅按已校验的摘要读取本地数据。 */
(function(){
  'use strict';
  const cache=new Map(),requests=new Map(),failed=new Map();
  const peek=ref=>ref&&cache.get(ref.digest);
  const complete=s=>s?.detail?.mode==='complete';
  function put(data){
    if(!/^[a-f0-9]{64}$/.test(data?.digest)||data.version!==1||!data.assets.length)throw Error('P1 精模版本无效。');
    data.meshes=new Map(data.assets.map(m=>[m.id,m]));
    cache.set(data.digest,data);failed.delete(data.digest);return data;
  }
  function load(ref){
    if(peek(ref))return Promise.resolve(peek(ref));
    const key=ref.digest;
    if(!requests.has(key)){
      const result=api('p1-geometry',{digest:key}).then(data=>{
        if(data.digest!==key||data.mode!==ref.mode)throw Error('精模已变动，请检查本地资产。');
        return put(data);
      }).catch(e=>{failed.set(key,e.message);throw e;}).finally(()=>requests.delete(key));
      requests.set(key,result);
    }
    return requests.get(key);
  }
  function each(d,mass,fn){
    const [dx,dy]=mass.offsetCm;
    for(const i of d.instances){
      if(!i.visible)continue;
      const [a,b,c]=i.positionCm;
      fn(d.meshes.get(i.asset),a-dx,b-dy,c-d.bottomCm,i.yawDegrees);
    }
  }
  function clay(asset){
    if(asset.verts)return asset.verts;
    const g=asset.geometry,out=new Float32Array(g.faces.length*12);
    let n=0;
    g.faces.forEach((f,i)=>{
      const c=asset.slots[g.materialIndices[i]].role==='glass'?.73:1;
      for(const k of f){
        const p=g.verticesCm[k];
        out[n++]=p[0];out[n++]=p[1];out[n++]=p[2];out[n++]=c;
      }
    });
    asset.verts=out;return out;
  }
  function white(item,add,world){
    const d=peek(item.cityDetail);
    if(!d||!item.cityMassing)return false;
    each(d,item.cityMassing,(a,x,y,z,yaw)=>{
      const rot=((item.yawDegrees||0)+yaw)*Math.PI/180;
      if(a.geometry)add(a.id,world(item,x,y,z),rot,[1,1,1],1,()=>clay(a));
      else add('box',world(item,x,y,z+a.sizeCm[2]/2),rot,a.sizeCm,.9);
    });
    return true;
  }
  function fill(out,model,glass){
    const d=peek(model.detail);
    if(!d)return;
    const levels=model.levelsCm;
    let used=0;
    each(d,model.detailMass,(a,x,y,z,yaw)=>{
      const g=a.geometry,angle=yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
      if(!g||used+g.faces.length>420000){
        if(!glass)out.piece([a.id,'frame','box',x,y,z+a.sizeCm[2]/2,...a.sizeCm,yaw,0]);
        return;
      }
      used+=g.faces.length;
      const slots=a.slots.map(slot=>{
        const value=parseInt(slot.color.slice(1),16);
        return {color:[(value>>16)/255,((value>>8)&255)/255,(value&255)/255],
          role:slot.role==='light'?3:slot.role==='glass'?14:0};
      });
      if(!slots.some(v=>(v.role===14)===glass))return;
      const vv=g.verticesCm.map(([u,v,h])=>[(x+c*u-s*v)*.01,(y+s*u+c*v)*.01,(z+h)*.01]);
      for(let i=0;i<g.faces.length;i++){
        const {role,color}=slots[g.materialIndices[i]];
        if((role===14)!==glass)continue;
        const f=g.faces[i],A=vv[f[0]],B=vv[f[1]],C=vv[f[2]];
        const u=B[0]-A[0],v=B[1]-A[1],w=B[2]-A[2],a=C[0]-A[0],b=C[1]-A[1],t=C[2]-A[2];
        const nx=v*t-w*b,ny=w*a-u*t,nz=u*b-v*a,len=Math.hypot(nx,ny,nz);
        if(len<1e-11)continue;
        const normal=[nx/len,ny/len,nz/len],h=(A[2]+B[2]+C[2])*100/3;
        let floor=1;
        while(floor<levels.length-1&&h>levels[floor]+.01)floor++;
        for(const p of [A,B,C])out.vertex(p[0],p[1],p[2],normal,color,role,floor);
      }
    });
  }
  function summary(s){
    if(!s.detail)return '';
    const d=peek(s.detail),key=s.detail.digest.slice(0,10);
    if(!d)return '<p class="mx-note">'+esc(failed.get(s.detail.digest)||'正在读取本地精模…')+'</p>';
    const a=d.stats;
    let budget=0,proxy=0;
    for(const row of d.instances)if(row.visible){
      const n=d.meshes.get(row.asset).geometry?.faces.length;
      if(!n||budget+n>420000)proxy++;else budget+=n;
    }
    const rows=[['静态网格',a.assets],['装配实例',a.instances],['复用次数',a.reused],['凸碰撞',a.hulls],
                ['三角面',a.triangles.toLocaleString('zh-CN')],['修复 UV',a.repaired]];
    return `<section id="ceDetailReview" class="mx" data-detail="${s.detail.mode}">
      <div class="mx-title"><b>${complete(s)?'完整精模':'体块与细部'}</b><small>${key}</small></div>
      <div class="cd-metrics">${rows.map(([k,v])=>`<span>${k}<b>${v}</b></span>`).join('')}</div>
      <p>${complete(s)?'使用原作的门窗、楼板和内部结构。分层查看按标高估算。':'结构层控制墙面和楼层，独特细节按原坐标叠加。'}
      ${d.portals.length?'入口标记 '+d.portals.length+' 处。':''}${a.textures?'内嵌贴图 '+a.textures+' 张。':'按材质槽匹配本地材质。'}</p>
      ${proxy?'<p class="mx-error">详情预览简化 '+proxy+' 件。UE 保留原网格。</p>':''}
      ${a.stretched?'<p class="mx-error">'+a.stretched+' 面比例超过 4∶1，请复核是否为 Trim 或选用等比平铺。</p>':''}
      <p>${d.imported?'已收到 UE 5.9 导入回执。':'已在本地拆件。写入草案后点「同步到 UE → 一键同步到 UE」自动入库。'}</p>
      </section>`;
  }
  window.CityDetail=Object.freeze({peek,load,put,complete,fill,white,summary,missing:ref=>!peek(ref)&&!failed.has(ref.digest)});
})();
