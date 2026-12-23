/* 灯箱只写宿主配方。编辑原楼时暂时拆出灯箱作预览，用户修改的宿主才真正换成无字外壳。 */
(function(){
  'use strict';
  const L=RainLibrary,W=RainWorkbench;
  const rad=x=>x*Math.PI/180,fix=x=>Math.round(x*1000)/1000, m=x=>fix(x/100);
  const edgeNames=['正面','右侧','背面','左侧'];
  let gallery;
  function sources(){
    if(!gallery){
      const items=L.signs().sort((a,b)=>a.art.localeCompare(b.art)||Number(a.curved)-Number(b.curved));
      gallery=[...new Map(items.reverse().map(x=>[x.art,x])).values()].reverse();
    }
    return gallery;
  }
  function nextRows(rows,anchor,s){
    if(s.rainRestore)rows=W.apply(rows,L.split(rows,anchor,null));
    if(s.rainEdits)rows=W.apply(rows,L.split(rows,anchor,s.rainEdits));
    return rows;
  }
  function originalRows(rows,anchor,s,preview){
    rows=nextRows(rows,anchor,s);
    if(preview&&L.signs(anchor,rows).length){
      // 锁定楼栋可以浏览原状，但不会产生可提交的拆分。
      if(!rows.some(c=>c.locked||c.generatedBy))rows=W.apply(rows,L.split(rows,anchor,{}));
    }
    return rows;
  }
  function attached(b,s){
    if(!s.boards?.length)return [];
    return L.attached({...b,id:b.anchorId,cityBoards:s.boards});
  }
  function edge(b,side){
    const [w,d]=b.sizeCm,ring=b.footprints?.[0]||[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];
    const direction=ring.reduce((s,v,i)=>s+ring.at(i-1)[0]*v[1]-ring.at(i-1)[1]*v[0],0)>=0?1:-1;
    let best;
    for(let i=0;i<ring.length;i++){
      const p=ring.at(i-1),q=ring[i],dx=(q[0]-p[0])*direction,dy=(q[1]-p[1])*direction;
      const len=Math.hypot(dx,dy);
      if(len<.1)continue;
      const yaw=Math.atan2(dy,dx),score=Math.cos(yaw-Math.PI*side/2)*2+len/Math.hypot(w,d);
      if(!best||best.score<score)best={score,len,yaw,x:(p[0]+q[0])*.5,y:(p[1]+q[1])*.5};
    }
    if(!best)throw Error('找不到可用外墙，请检查建筑占地。');
    return best;
  }
  function locate(b,item,side,source,fresh){
    const face=edge(b,side),pad=source.sizeCm[1]/2+28;
    const width=Math.max(10,Math.min(source.widthCm,face.len*.82,(b.sizeCm[2]-65)*.6*source.widthCm/source.heightCm));
    if(fresh){
      item.widthCm=fix(width);item.heightCm=Math.max(5,fix(width*source.heightCm/source.widthCm));
    }
    const z=fresh?Math.max(10,Math.min(Math.max(268,(b.params?.groundCm||460)-item.heightCm-30),b.sizeCm[2]-item.heightCm-40)):item.offsetCm[2];
    item.offsetCm=[fix(face.x+pad*Math.sin(face.yaw)),fix(face.y-pad*Math.cos(face.yaw)),fix(z)];
    item.yawDegrees=fix(face.yaw*180/Math.PI);
  }
  const keyOf=row=>row.key||row.id;
  const message=text=>'<div class="ce-help">'+esc(text)+'</div>';
  // 使用与材质预览相同的透视投影，鼠标射线落到灯箱平面。局部坐标和相机均以米为单位。
  const dot=(a,b)=>a.reduce((sum,n,i)=>sum+n*b[i],0);
  const minus=(a,b)=>a.map((n,i)=>n-b[i]);
  const plus=(a,b,k)=>a.map((n,i)=>n+b[i]*k);
  const distance=(a,b)=>Math.hypot(...minus(a,b));
  function billboard(b,obj,project){
    const c=obj.component,[x,y,z]=minus(c.positionCm,b.positionCm);
    const a=rad(-b.yawDegrees),yaw=rad(c.yawDegrees-b.yawDegrees);
    const pos=[(x*Math.cos(a)-y*Math.sin(a))*.01,(y*Math.cos(a)+x*Math.sin(a))*.01,(z+c.sizeCm[2]/2)*.01];
    const along=[Math.cos(yaw),Math.sin(yaw),0],out=[along[1],-along[0],0],up=[0,0,1];
    const origin=plus(pos,out,c.sizeCm[1]/200),center=project(...origin);
    const width=c.sizeCm[0]/200,height=c.sizeCm[2]/200;
    const at=(u,v)=>project(...plus(plus(origin,along,u),up,v));
    const pts=[at(-width,-height),at(width,-height),at(width,height),at(-width,height)];
    return {obj,origin,center,pts,at,along,out,width,height};
  }
  function unproject(width,height,pixels,camera){
    const {focus,offset,eyeVec,rightVec,upVec,perspective}=camera;
    return ([sx,sy],plane)=>{
      const x=(sx-width/2)/pixels-offset[0],y=(height/2-sy)/pixels-offset[1];
      const vec=plus(rightVec.map(n=>n*x),upVec,y);
      const start=plus(focus,vec,1),dir=plus(eyeVec,vec,-perspective);
      const facing=dot(dir,plane.out);
      if(Math.abs(facing)<.025)return null;
      const depth=dot(minus(plane.origin,start),plane.out)/facing;
      const delta=minus(plus(start,dir,depth),plane.origin);
      return {x:dot(delta,plane.along),z:delta[2],depth,facing};
    };
  }
  function endpoint(center,to,w,h){
    const dir=minus(to,center),len=Math.hypot(...dir);
    if(len<.001)return null;
    const length=clamp(Math.min(w,h)*.12,56,86);
    const p=plus(center,dir,length/len);
    if(p[0]<30||p[0]>w-30||p[1]<65||p[1]>h-40)return plus(center,dir,-length/len);
    return p;
  }
  function arrow(ctx,center,tip,color,label,active){
    const [x,y]=minus(tip,center),len=Math.hypot(x,y);
    ctx.save();ctx.translate(...center);ctx.rotate(Math.atan2(y,x));
    ctx.lineCap='round';
    const trace=(ink,size)=>{
      ctx.strokeStyle=ink;ctx.lineWidth=size;
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(len-9,0);ctx.stroke();
    };
    trace('#13181d',active?9:7);trace(color,active?5.5:3.5);
    ctx.beginPath();ctx.moveTo(len+2,0);ctx.lineTo(len-14,8);ctx.lineTo(len-14,-8);
    ctx.closePath();ctx.lineWidth=2;ctx.strokeStyle='#13181d';ctx.stroke();ctx.fillStyle=color;ctx.fill();
    ctx.restore();
    const tx=tip[0]-x*.34+(Math.abs(x)<Math.abs(y)?-24:0);
    const ty=tip[1]-y*.34+(Math.abs(x)>=Math.abs(y)?-16:0);
    ctx.fillStyle=active?color:'#151a20';ctx.fillRect(tx-16,ty-9,32,18);
    ctx.fillStyle=active?'#101415':color;ctx.fillText(label,tx,ty+.5);
  }
  window.CityAds=function(get,change,refresh,queue){
    let chosen,side=0,art='sign08',failure='',loading=false,active,requested=false;
    let allBoards=[],gizmo,drag,listeners,canvas,hover;
    function reset(id){
      clearGizmo();
      chosen=id;side=0;art='sign08';active=null;failure='';requested=!!id;allBoards=[];
    }
    function load(){
      if(loading||L.ready||failure)return;
      loading=true;
      W.ready().catch(e=>{failure=e.message;}).finally(()=>{
        loading=false;if(get().live)refresh(true);
      });
    }
    function stamp(){
      const {s:state,enabled,children}=get();
      const s=staged(state);
      if(!s)return '';
      if(enabled||s.boards?.length||children.length)load();
      return JSON.stringify([enabled&&L.ready,s.rainEdits,s.rainRestore,s.boards]);
    }
    function preview(target){
      const {s:state,base,members,children,enabled}=get(),s=staged(state),orig=s.mode==='original';
      let rows=orig?members.concat(children.filter(c=>c.rainSign)):[];
      if(L.ready){
        if(orig&&(s.rainEdits||s.rainRestore||enabled))rows=originalRows(rows,base.anchorId,s,enabled);
        const extras=attached(target,s);
        rows=rows.concat(extras.filter(c=>!c.hidden).map(c=>c.component));
        if(enabled){
          const originals=orig?L.signs(base.anchorId,rows):[];
          allBoards=[...originals,...extras];
          active=allBoards.find(c=>keyOf(c)===chosen)||allBoards[0];
          if(requested&&active)aim();
        }
      }else if(orig||s.boards?.length)rows=rows.concat(children.filter(c=>c.rainBoard));
      return rows;
    }
    function apply(diff){
      const {s,base,children}=get();
      if(s.mode!=='original'||(!s.rainRestore&&!s.rainEdits))return diff;
      const rows=nextRows(diff.put.concat(children.filter(c=>c.rainSign)),base.anchorId,s);
      const keep=new Set(rows.map(x=>x.id));
      return {put:rows,remove:children.filter(c=>c.rainSign&&!keep.has(c.id)).map(c=>c.id)};
    }
    function aim(){
      const {view,s}=get();
      if(!active||!view)return;
      view.reset('orbit');view.az=rad(active.component.yawDegrees-s.yawDegrees);view.tilt=.065;
      view.cut=0;$('ceFloor').value='0';requested=false;view.request();
    }
    function select(id){
      chosen=id;requested=true;refresh(true);
    }
    function panel(quick){
      if(!L.ready){
        load();
        return '<div id="adPanel" class="ce-block">'+message(failure||'正在读取霁川灯箱…')+
          (failure?'<button data-ad="retry">重新读取</button>':'')+'</div>'+quick;
      }
      const {s,base,children,members}=get(),orig=s.mode==='original';
      const rows=orig?nextRows(members.concat(children.filter(c=>c.rainSign)),base.anchorId,s):[];
      const originals=orig?L.signs(base.anchorId,rows):[];
      const attachedHere=attached({...base,positionCm:s.positionCm,yawDegrees:s.yawDegrees},s);
      const all=[...originals,...attachedHere];
      allBoards=all;
      active=all.find(row=>keyOf(row)===chosen)||all[0];
      if(active)chosen=keyOf(active);
      const list=all.map((row,i)=>`<option value="${esc(keyOf(row))}"${row===active?' selected':''}>${String(i+1).padStart(2,'0')}　${row.hidden?'[隐藏] ':''}${row.key?'＋ ':''}${esc(row.name)} · ${m(row.component.positionCm[2]-s.positionCm[2])} m</option>`).join('');
      const count=all.filter(c=>!c.hidden).length;
      const gallery=sources(),options=(name)=>gallery.map(c=>`<option value="${c.art}"${c.art===name?' selected':''}>${esc(c.name)}${c.curved?' · 弧形':''}</option>`).join('');
      let html=`<div id="adPanel"><div class="ce-block"><div class="ce-sub"><b>楼体广告</b><small>${count} / ${all.length} 可见</small></div>`;
      if(active){
        const obj=active,newOne=!!obj.key;
        const field=(key,text,v,u='m',min=-10000,max=10000)=>`<label>${text}<span><input aria-label="${text}" data-ad-field="${key}" type="number" step="${u==='°'?1:.01}" value="${u==='°'?fix(v):m(v)}" min="${min}" max="${max}"><i>${u}</i></span></label>`;
        html+=`<div class="ad-nav"><button data-ad="prev" aria-label="上一块">‹</button><select id="adUnit" aria-label="选择广告">${list}</select><button data-ad="next" aria-label="下一块">›</button></div>
          <div class="ad-inspect"><div class="ad-image">${W.art(obj.art)}</div><div><small>${newOne?'新增挂件':obj.curved?'原楼弧屏':'原楼灯箱'}</small>
          <select id="adArt" aria-label="更换画面">${options(obj.art)}</select><div class="ad-actions"><button data-ad="focus">正对</button><button data-ad="toggle" aria-pressed="${!obj.hidden}">${obj.hidden?'显示':'隐藏'}</button><button data-ad="${newOne?'delete':'reset'}">${newOne?'移除':'复原'}</button></div></div></div>
          ${obj.hidden?'':'<div class="ad-guide"><b>拖动定位</b><span><i>→</i>沿墙　<i>↑</i>高度　▣ 自由移动</span><small>Shift 吸附 10 cm　·　Esc 取消</small></div>'}
          <div class="ad-dims">${field('widthCm','画面宽',obj.widthCm,'m',.05,500)}${field('heightCm','画面高',obj.heightCm,'m',.05,500)}
          ${field(0,newOne?'局部 X':'横向偏移',obj.offsetCm[0])}${field(1,newOne?'局部 Y':'前后偏移',obj.offsetCm[1])}
          ${field(2,newOne?'离地高度':'竖向偏移',obj.offsetCm[2])}${field('yawDegrees',newOne?'局部朝向':'世界朝向',obj.yawDegrees,'°',-360,360)}</div>
          <div class="ad-tail"><button data-ad="ratio">匹配画幅</button>${newOne?'<button data-ad="align">对齐下方立面</button>':'<button data-ad="restore">复原全楼原广告</button>'}</div>
          ${message(newOne?'坐标相对楼底中心。移动或旋转建筑时，广告跟随。':'偏移以原灯箱底边中心为零点。更换画面会保留外框大小。')}`;
      }else html+=message('这栋楼还没有独立广告。选择下方画面和立面，即可添加。');
      html+=`</div><div class="ce-block"><div class="ce-sub"><b>添加画面</b><small>${gallery.length} 款</small></div>
        <div class="ad-gallery">${gallery.map(c=>`<button data-ad="art" data-art="${c.art}" title="${esc(c.name)}" aria-label="${esc(c.name)}" aria-pressed="${c.art===art}">${W.art(c.art)}</button>`).join('')}</div>
        <div class="ad-add"><select id="adSide" aria-label="安装立面">${edgeNames.map((n,i)=>`<option value="${i}"${i===side?' selected':''}>${n}</option>`).join('')}</select><button data-ad="add" id="adAdd">＋ 安装到本栋</button></div>
        </div></div>`+quick;
      return html;
    }
    function update(s,rec,values){
      if(rec.key){
        const target=s.boards.find(o=>o.key===rec.key);
        if(values===null){s.boards=s.boards.filter(o=>o!==target);if(!s.boards.length)delete s.boards;}
        else Object.assign(target,values);
      }else{
        s.rainEdits??={};
        const base=rec.id;
        const wasReset=s.rainEdits[base]===null;
        const initial=wasReset?{offsetCm:[0,0,0],hidden:false,replacementId:null,widthCm:rec.widthCm,heightCm:rec.heightCm,yawDegrees:rec.yawDegrees}:s.rainEdits[base];
        s.rainEdits[base]=values===null?null:{...initial,...values};
      }
    }
    function modify(values,key,again=true,rec=active){
      if(rec)change(()=>update(get().s,rec,values),key,again);
    }
    // 中间帧只改临时配方。松手提交一次，取消时编辑历史和原始灯箱拆分保持不变。
    function staged(s){
      if(!drag?.next||s!==drag.state)return s;
      const draft={...s,boards:s.boards?.map(item=>({...item})),rainEdits:s.rainEdits&&{...s.rainEdits}};
      update(draft,drag.rec,{offsetCm:drag.next});
      return draft;
    }
    function bind(){
      const el=$('adPanel');
      if(!el){clearGizmo();return;}
      connect(get().view.canvas);
      const selected=el.querySelector('[data-art][aria-pressed=true]');
      if(selected)selected.parentNode.scrollTop=selected.offsetTop;
      el.oninput=e=>{
        const k=e.target.dataset.adField;
        if(!k)return;
        const n=e.target.valueAsNumber;
        if(!Number.isFinite(n)||n<+e.target.min||n>+e.target.max)return;
        let v=k==='yawDegrees'?n:fix(n*100);
        if('012'.includes(k)){const t=[...active.offsetCm];t[+k]=v;modify({offsetCm:t},'ad'+k,false);}
        else modify({[k]:v},'ad'+k,false);
      };
      el.onchange=e=>{
        const node=e.target;
        if(node.id==='adUnit')select(node.value);
        if(node.id==='adSide')side=+node.value;
        if(node.id==='adArt'){
          const item=sources().find(x=>x.art===node.value);
          modify(active.key?{sourceId:item.id}:{replacementId:item.art===active.sourceArt?null:item.id},null);
        }
        if(node.dataset.adField&&(!Number.isFinite(node.valueAsNumber)||node.valueAsNumber<+node.min||node.valueAsNumber>+node.max))refresh();
      };
      el.onclick=e=>{
        const btn=e.target.closest('[data-ad]');if(!btn)return;
        const k=btn.dataset.ad;
        if(k==='retry'){failure='';refresh();return;}
        const {s,view,base}=get(),b=view.b||base;
        if(k==='prev'||k==='next'){
          const pick=$('adUnit'),n=pick.options.length;
          select(pick.options[(pick.selectedIndex+n+(k==='prev'?-1:1))%n].value);return;
        }
        if(k==='focus'){aim();return;}
        if(k==='toggle'){modify({hidden:!active.hidden});return;}
        if(k==='reset'||k==='delete'){modify(null);return;}
        if(k==='restore'){
          change(()=>{delete s.rainEdits;s.rainRestore=true;},null,true);return;
        }
        if(k==='ratio'){
          const src=sources().find(c=>c.art===active.art);
          modify({heightCm:Math.max(5,Math.min(50000,fix(active.widthCm*src.heightCm/src.widthCm)))});return;
        }
        if(k==='art'){
          art=btn.dataset.art;
          el.querySelectorAll('[data-art]').forEach(n=>n.setAttribute('aria-pressed',String(n===btn)));return;
        }
        if(k==='align'){
          const item={...active},src=sources().find(c=>c.art===active.art);
          locate(b,item,side,src,false);requested=true;modify({offsetCm:item.offsetCm,yawDegrees:item.yawDegrees});return;
        }
        if(k==='add'){
          change(()=>{
            if(s.boards?.length>=64)throw Error('单栋最多可附加 64 块广告。');
            const src=sources().find(c=>c.art===art);
            const item={key:uid(),sourceId:src.id,hidden:false};
            locate(b,item,side,src,true);
            // 同一面顺序加装时，从低到高排布，避免互相覆盖。
            for(const prior of (s.boards||[]).filter(q=>!q.hidden).sort((a,b)=>a.offsetCm[2]-b.offsetCm[2])){
              const [x,y,z]=prior.offsetCm;
              if(Math.hypot(x-item.offsetCm[0],y-item.offsetCm[1])<(item.widthCm+prior.widthCm)/2&&
                item.offsetCm[2]<z+prior.heightCm+12&&item.offsetCm[2]+item.heightCm+12>z)item.offsetCm[2]=fix(z+prior.heightCm+12);
            }
            if(item.offsetCm[2]+item.heightCm>b.sizeCm[2]+1)throw Error('该立面已排满，请改选其他立面或先调整现有广告。');
            (s.boards??=[]).push(item);chosen=item.key;requested=true;
          },null,true);
          $('ceFields').scrollTop=0;
        }
      };
    }
    function clearGizmo(){
      if(!canvas)return;
      listeners.abort();
      if(drag&&canvas.hasPointerCapture(drag.pointer))canvas.releasePointerCapture(drag.pointer);
      canvas.style.removeProperty('cursor');
      delete canvas.dataset.adGizmo;
      const {view}=get();
      if(view)view.adBounds=null;
      canvas=null;drag=null;gizmo=null;hover=null;
    }
    function screen(e){
      const r=canvas.getBoundingClientRect();
      return [(e.clientX-r.left)*canvas.clientWidth/r.width,(e.clientY-r.top)*canvas.clientHeight/r.height];
    }
    function axisAt(point){
      if(!gizmo?.x)return '';
      const v=minus(point,gizmo.center);
      if(Math.hypot(...v)<14)return 'center';
      for(const axis of ['x','z']){
        const d=minus(gizmo[axis],gizmo.center);
        const t=clamp(dot(v,d)/dot(d,d),0,1);
        if(distance(point,plus(gizmo.center,d,t))<11)return axis;
      }
      return '';
    }
    function pick(point){
      let nearest,depth=-Infinity;
      for(const plane of gizmo?.planes||[]){
        const hit=gizmo.ray(point,plane);
        if(!hit||hit.facing<=0||hit.depth<depth||Math.abs(hit.x)>plane.width||Math.abs(hit.z)>plane.height)continue;
        nearest=plane;depth=hit.depth;
      }
      return nearest;
    }
    function stop(e){e.preventDefault();e.stopImmediatePropagation();}
    function start(e){
      const {s,view,enabled,base,members}=get();
      if(!enabled||!gizmo||drag||!e.isPrimary||e.button!==0)return;
      const point=screen(e),axis=axisAt(point);
      if(!axis){
        const plane=pick(point);
        if(!plane)return;
        stop(e);canvas.focus({preventScroll:true});
        // 直接点画面切换广告时保留当前斜视角。列表和“正对”仍可重置镜头。
        chosen=keyOf(plane.obj);requested=false;
        refresh(false);view.request();
        return;
      }
      stop(e);canvas.focus({preventScroll:true});
      const rec=active;
      let angle=rad(rec.yawDegrees);
      if(!rec.key){
        // 原楼的偏移是相对未旋转的安装轴，新增灯箱则直接按建筑局部坐标编辑。
        const host=members.find(c=>c.id===rec.hostId||c.rainClone&&c.id===c.rainClone+'/'+rec.hostId);
        const saved=L.signs(base.anchorId,members).find(r=>r.id===rec.id);
        const delta=host?.rainSplit?.edits?.[rec.id]?.yawDelta||0;
        angle=rad(rec.yawDegrees-(saved?.yawDegrees??rec.yawDegrees)+delta);
      }
      drag={...gizmo,axis,pointer:e.pointerId,start:point,state:s,rec,dir:[Math.cos(angle),Math.sin(angle)]};
      view.adBounds??=view.bounds;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor='grabbing';view.request();
    }
    function move(e){
      if(!get().enabled)return;
      if(!drag){
        if(e.buttons||!gizmo)return;
        const point=screen(e),axis=axisAt(point);
        const cursor=axis==='x'?'ew-resize':axis==='z'?'ns-resize':axis?'move':pick(point)?'pointer':'grab';
        if(canvas.style.cursor!==cursor)canvas.style.cursor=cursor;
        if(hover!==axis){hover=axis;get().view.request();}
        return;
      }
      if(drag.pointer!==e.pointerId)return;
      stop(e);
      const {start,center,axis,dir,ray,plane,rec}=drag;
      let delta=minus(screen(e),start);
      if(!drag.next&&Math.hypot(...delta)<2)return;
      // 先在屏幕中沿箭头约束，再反投影。近大远小或俯视时也不会串到另一轴。
      if(axis!=='center'){
        const d=minus(drag[axis],center);
        delta=d.map(n=>n*dot(delta,d)/dot(d,d));
      }
      const hit=ray(plus(center,delta,1),plane);
      if(!hit||hit.facing<=0)return;
      const [x,y,z]=rec.offsetCm;
      const snap=(v,base)=>e.shiftKey?Math.round((base+v)/10)*10-base:v;
      const along=axis==='z'?0:snap(hit.x*100,x*dir[0]+y*dir[1]);
      const up=axis==='x'?0:snap(hit.z*100,z);
      const next=[x+along*dir[0],y+along*dir[1],z+up].map((n,i)=>Math.abs(n-rec.offsetCm[i])<.001?rec.offsetCm[i]:fix(n));
      if(next.some(n=>!Number.isFinite(n)||Math.abs(n)>1e6))return;
      if(drag.next&&next.every((n,i)=>n===drag.next[i]))return;
      drag.next=next;drag.delta=[along,up];drag.snap=e.shiftKey;
      const option=$('adUnit')?.selectedOptions[0];
      if(option){
        const height=rec.component.positionCm[2]+next[2]-rec.offsetCm[2]-drag.state.positionCm[2];
        option.textContent=option.textContent.replace(/· [\d.-]+ m$/,'· '+m(height)+' m');
      }
      for(let i=0;i<3;i++){
        const field=$('adPanel')?.querySelector('[data-ad-field="'+i+'"]');
        if(field)field.value=m(next[i]);
      }
      queue();
    }
    function finish(commit){
      if(!drag)return;
      const {next,rec,pointer,state}=drag;
      drag=null;hover=null;
      if(canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);
      canvas.style.cursor='grab';
      const {view,enabled,s}=get();
      if(!enabled||s!==state)return;
      if(commit&&next?.some((n,i)=>n!==rec.offsetCm[i]))modify({offsetCm:next},null,true,rec);
      else if(next){refresh(false);queue();}
      view.request();
    }
    function connect(node){
      if(canvas===node)return;
      clearGizmo();canvas=node;listeners=new AbortController();
      const on=(el,type,fn)=>el.addEventListener(type,fn,{capture:true,signal:listeners.signal});
      on(node,'pointerdown',start);on(node,'pointermove',move);
      on(node,'pointerup',e=>{if(e.pointerId===drag?.pointer){move(e);finish(true);}});
      for(const type of ['lostpointercapture','pointercancel'])on(node,type,e=>{if(e.pointerId===drag?.pointer)finish(false);});
      on(node,'wheel',e=>{if(drag)stop(e);});
      on(node,'dblclick',e=>{if(axisAt(screen(e))||pick(screen(e)))stop(e);});
      on(window,'keydown',e=>{
        if(!drag)return;
        if(e.key==='Escape'){stop(e);finish(false);}
        else if(e.ctrlKey||e.metaKey||e.key.toLowerCase()==='f')stop(e);
      });
      on(window,'blur',()=>finish(false));
      const dialog=node.closest('dialog');
      if(dialog)on(dialog,'close',()=>{if(!dialog.open)clearGizmo();});
    }
    function overlay(w,h,dpr,pixels,camera,project){
      const {view,enabled}=get();
      if(!enabled||!active||!view.b||!canvas){
        gizmo=null;if(canvas)delete canvas.dataset.adGizmo;
        return;
      }
      const planes=allBoards.filter(obj=>!obj.hidden).map(obj=>billboard(view.b,obj,project));
      const plane=planes.find(q=>keyOf(q.obj)===keyOf(active))||billboard(view.b,active,project);
      const {center,pts,at}=plane,ray=unproject(w,h,pixels,camera);
      const x=endpoint(center,at(1,0),w,h),z=endpoint(center,at(0,1),w,h);
      const visible=!active.hidden&&ray(center,plane)?.facing>.035&&x&&z;
      gizmo={center,x:visible?x:null,z:visible?z:null,plane,planes,ray};
      const targets=planes.filter(q=>ray(q.center,q)?.facing>.035).map(q=>({id:keyOf(q.obj),center:q.center.map(fix)}));
      canvas.dataset.adGizmo=JSON.stringify({id:keyOf(active),center:center.map(fix),x:gizmo.x?.map(fix)??null,
        z:gizmo.z?.map(fix)??null,drag:drag?.axis||'',targets});
      const ctx=view.labels.getContext('2d');ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.beginPath();for(const p of pts)ctx.lineTo(...p);ctx.closePath();
      if(active.hidden)ctx.setLineDash([4,4]);
      ctx.strokeStyle='#14191d';ctx.lineWidth=3;ctx.stroke();
      ctx.strokeStyle=active.hidden?'#f28c51':'#ffdf10';ctx.lineWidth=1.7;ctx.stroke();
      const x1=Math.max(...pts.map(p=>p[0])),y1=Math.min(...pts.map(p=>p[1]));
      const text=(active.hidden?'已隐藏　':visible?'':'请正对广告　')+active.name;
      ctx.font='bold 11px "Microsoft YaHei", sans-serif';
      const len=ctx.measureText(text).width+18;
      const tx=clamp(Math.max(x1+18,center[0]+26),8,w-len-8);
      // 窄灯箱的名称要避开横轴标签，斜视时沿横轴投影调整引线高度。
      const labelLimit=visible?Math.min(center[1],x[1])-56:y1-31;
      const ty=clamp(Math.min(y1-31,labelLimit),54,h-36);
      ctx.beginPath();ctx.moveTo(...pts[2]);ctx.lineTo(tx+8,ty+10);ctx.stroke();
      ctx.fillStyle='#181d21';ctx.fillRect(tx,ty,len,21);ctx.fillStyle='#ffe100';
      ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(text,tx+9,ty+11);
      if(visible){
        ctx.textAlign='center';ctx.setLineDash([]);
        const axis=drag?.axis||hover;
        arrow(ctx,center,x,'#ffe100','沿墙',axis==='x');
        arrow(ctx,center,z,'#57c8ff','高度',axis==='z');
        const [cx,cy]=center;
        ctx.fillStyle='#14191e';ctx.fillRect(cx-11,cy-11,22,22);
        ctx.fillStyle=axis==='center'?'#ffe100':'#fff';ctx.fillRect(cx-8,cy-8,16,16);
        ctx.fillStyle='#14191e';ctx.fillRect(cx-3,cy-3,6,6);
        if(drag?.delta){
          const [u,v]=drag.delta;
          const dist=n=>(n<-.05?'':'+')+(n/100).toFixed(2)+' m';
          const status='沿墙 '+dist(u)+'   高度 '+dist(v)+(drag.snap?'   10 cm':'');
          const width=ctx.measureText(status).width+22;
          const px=clamp(cx,width/2+6,w-width/2-6),py=clamp(cy+40,72,h-40);
          ctx.fillStyle='#151b20';ctx.fillRect(px-width/2,py-12,width,24);
          ctx.fillStyle='#fff';ctx.fillText(status,px,py);
        }
      }
      ctx.restore();
    }
    return {panel,bind,apply,stamp,preview,overlay,reset,select};
  };
})();
