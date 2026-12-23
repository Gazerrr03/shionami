/* 最高层屋面。范围由顶层楼板轮廓确定，平面、三维、UE 共用厘米制实例。 */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.CityRoof=api;
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const must=(ok,msg)=>{if(!ok)throw Error(msg);};
  const round=n=>Math.round(n*1000)/1000||0;
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  const rad=Math.PI/180;
  const colors={
    dark:'env_metal_39454A',rim:'env_metal_87928F',wood:'env_oak_A57950',
    floor:'env_stone_B3AFA2',gravel:'env_concrete_777F80',
    lawn:'env_concrete_49765C',moss:'env_concrete_74956B'
  };
  function defaults(mode='garden'){
    must(mode==='garden'||mode==='equipment','请选择屋顶花园或设备层。');
    const garden=mode==='garden';
    return {mode,direction:'auto',setbackCm:120,aisleCm:160,count:4,heightCm:garden?60:180,
      coverage:80,offsetX:0,offsetY:0,material:garden?'stone':'metal',color:garden?'#C4C0AB':'#79848A',
      canopy:true,seats:true,screen:true,pipes:true};
  }
  function validate(r){
    must(r&&typeof r==='object'&&!Array.isArray(r),'缺少屋顶配置。');
    const fields=defaults(r.mode);
    must(Object.keys(r).length===Object.keys(fields).length&&Object.keys(fields).every(k=>Object.hasOwn(r,k)),
      '屋顶配置字段不完整，请重新选择屋顶类型。');
    const garden=r.mode==='garden';
    must(garden||r.mode==='equipment','屋顶类型无效。');
    must(['auto','x','y'].includes(r.direction),'屋面排布方向无效。');
    for(const [key,title,min,max] of [['setbackCm','屋面退距（cm）',60,600],['aisleCm','通道宽度（cm）',90,360],
      ['count',garden?'花池数量':'机组数量',1,24],['heightCm',garden?'花池高度（cm）':'机组高度（cm）',garden?35:110,garden?100:300],
      ['coverage','占用比例（%）',35,100],['offsetX','X 偏移（%）',-100,100],['offsetY','Y 偏移（%）',-100,100]]){
      must(Number.isInteger(r[key])&&r[key]>=min&&r[key]<=max,title+'应为 '+min+' 到 '+max+' 的整数。');
    }
    must(['concrete','metal','stone','brick','oak'].includes(r.material),'屋顶材质无效。');
    must(typeof r.color==='string'&&/^#[0-9A-Fa-f]{6}$/.test(r.color),'屋顶颜色应为六位色号。');
    must(['canopy','seats','screen','pipes'].every(k=>typeof r[k]==='boolean'),'屋顶附件选项应为开或关。');
    return r;
  }
  function frame(yaw){
    const c=Math.cos(yaw*rad),s=Math.sin(yaw*rad);
    return {yaw,c,s,local:([x,y])=>[x*c+y*s,y*c-x*s],at:(x,y)=>[x*c-y*s,x*s+y*c]};
  }
  const range=(poly,i)=>[Math.min(...poly.map(p=>p[i])),Math.max(...poly.map(p=>p[i]))];
  const listEdges=ring=>ring.map(([x,y],i)=>{
    const [X,Y]=ring[(i+1)%ring.length];
    return y<=Y?[x,y,X,Y]:[X,Y,x,y];
  });
  // 按逐条水平带扫过的整段边界留退距。只测四角会把小天井和退台凹口包在平台内。
  function strips(edges,avoid,low,high,pad){
    const cuts=[],points=[],mid=(low+high)*.5;
    for(const [x,y,X,Y] of edges){
      if(y>high+pad||Y<low-pad)continue;
      const dx=Y===y?0:(X-x)/(Y-y);
      if(y<=mid&&Y>mid)points.push(x+(mid-y)*dx);
      const a=x+Math.max(0,low-pad-y)*dx,b=X-Math.max(0,Y-high-pad)*dx;
      cuts.push([Math.min(a,b)-pad,Math.max(a,b)+pad]);
    }
    for(const [l,b,r,t] of avoid)if(t>=low&&b<=high)cuts.push([l,r]);
    cuts.sort((a,b)=>a[0]-b[0]);
    points.sort((a,b)=>a-b);
    const out=[];
    for(let i=0;i+1<points.length;i+=2){
      let start=points[i];const end=points[i+1];
      for(const [a,b] of cuts){
        if(a>=end)break;
        if(a>start)out.push([start,a]);
        start=Math.max(start,b);
      }
      if(start<end)out.push([start,end]);
    }
    return out;
  }
  // 双排共用检修带或园路。大屋面可设置两组，保证每个单元有直接面对通道的一边。
  function spacing(r){
    const garden=r.mode==='garden';
    const side=garden?12:r.screen?20:12;
    const back=garden?12:side+(r.pipes?28:0);
    const front=garden?(r.canopy?18:0)+(r.seats?48:3):8; // 无坐凳时仍需避开压顶外挑。
    const band=front+(garden?56:108)+back;
    const pitch=garden?152:184;
    const gap=garden?32:56;
    return {garden,side,front,back,band,pitch,gap,scale:Math.sqrt(r.coverage/100)};
  }
  function angles(poly,direction){
    if(direction!=='auto')return [direction==='x'?0:90];
    // 自动方向也尝试沿最长斜边排布，避免旋转后只剩狭小的正交矩形。
    let span=0,axis=0;
    for(const [x,y,X,Y] of listEdges(poly)){
      const length=Math.hypot(X-x,Y-y);
      if(length>span){span=length;axis=(Math.atan2(Y-y,X-x)/rad+45)%90-45;}
    }
    return Math.abs(axis)<.5?[0,90]:[0,90,round(axis),round(axis+90)];
  }
  function place(regions,blocks,r,s){
    let best=null;
    for(const region of regions)for(const angle of angles(region[0],r.direction)){
      const f=frame(angle),pad=r.setbackCm+.12;
      const rings=region.map(loop=>loop.map(f.local)),edges=rings.flatMap(listEdges);
      const avoid=blocks.map(poly=>{
        const pts=poly.map(f.local),[x,X]=range(pts,0),[y,Y]=range(pts,1);
        return [x-18,y-18,X+18,Y+18];
      });
      const [x,X]=range(rings[0],0),[y,Y]=range(rings[0],1);
      const width=X-x-2*pad,depth=Y-y-2*pad;
      if(width*s.scale<2*s.side+s.pitch||depth*s.scale<r.aisleCm+s.band)continue;
      // 每次仅评估极大空矩形。候选先比较可容纳数量，再优先连续屋面、较长路径与紧凑单元。
      const w=Math.min(176,Math.ceil(width/8)),h=Math.min(176,Math.ceil(depth/8));
      const dx=width/w,dy=depth/h,x0=x+pad,y0=y+pad;
      const hist=new Int32Array(w+1),row=new Uint8Array(w);
      for(let j=0;j<h;j++){
        row.fill(0);
        for(const [a,b] of strips(edges,avoid,y0+dy*j,y0+dy*(j+1),pad-.02)){
          const i=Math.max(0,Math.ceil((a-x0-1e-6)/dx)),k=Math.min(w,Math.floor((b-x0+1e-6)/dx));
          if(k>i)row.fill(1,i,k);
        }
        for(let i=0;i<w;i++)hist[i]=row[i]?hist[i]+1:0;
        const stack=[];
        for(let i=0;i<=w;i++){
          let start=i;
          while(stack.length&&stack.at(-1)[1]>hist[i]){
            const [left,bars]=stack.pop();start=left;
            const fullW=dx*(i-left),fullD=dy*bars,W=fullW*s.scale,D=fullD*s.scale;
            const columns=Math.floor((W-2*s.side)/s.pitch);
            if(columns<1||D<r.aisleCm+s.band)continue;
            for(let banks=1;banks<=Math.min(4,r.count);banks++){
              const lanes=Math.ceil(banks/2);
              const extra=s.garden?(r.canopy?18:0):s.side;
              if(D<r.aisleCm*lanes+s.band*banks+(banks%2)*extra)break;
              const count=Math.min(r.count,banks*columns);
              if(count<banks||best&&count<best.count)continue;
              const per=(W-2*s.side)/Math.ceil(count/banks);
              const ideal=s.garden?408:282;
              const quality=Math.log(W*D)+.16*Math.log(W/D)-.13*Math.abs(Math.log(per/ideal))-
                (banks===1&&count>1 ? .18 : 0)-(banks%2===1&&banks>1 ? .14 : 0)-.05*(lanes-1);
              if(best&&count===best.count&&quality<=best.quality+1e-8)continue;
              const [ox,oy]=f.local([r.offsetX,r.offsetY]);
              const cx=x0+dx*(i+left)/2+(fullW-W)*clamp(ox,-100,100)/200;
              const cy=y0+dy*(j+1-bars/2)+(fullD-D)*clamp(oy,-100,100)/200;
              best={f,W,D,count,quality,banks,lanes,ax:cx-W/2,ay:cy-D/2};
            }
          }
          if(hist[i]&&(!stack.length||stack.at(-1)[1]<hist[i]))stack.push([start,hist[i]]);
        }
      }
    }
    must(best,'顶层连续屋面放不下构件和通道，请减少边缘退距、增大占用比例，或尝试自动方向。');
    return best;
  }


  // 仅用标准盒实例。共同铺地覆盖整块净空，独立的硬景和设备按真实高度接在铺地上。
  function build(roof,fit,spacing,base,n){
    const {f,W,D,ax,ay,count,banks,lanes}=fit;
    const {side,back,front,garden}=spacing;
    const {aisleCm:aisle,heightCm:height}=roof;
    const body='env_'+roof.material+'_'+roof.color.slice(1).toUpperCase();
    const prefix='main/f'+n+'/crown/',rows=[],paths=[],deck=2;
    const pos=(x,y)=>f.at(ax+x,ay+y).map(round);
    const rect=(x,y,w,d)=>[pos(x,y),pos(x+w,y),pos(x+w,y+d),pos(x,y+d)];
    // x / y 是部件中心，z 为底面至楼板顶面的距离，yaw 为相对园路的角度。
    function box(key,role,x,y,z,w,d,h,hit=false,yaw=0){
      const [X,Y]=pos(x,y);
      rows.push([prefix+key,role,'box',X,Y,round(base+z+h/2),round(w),round(d),round(h),
        round((f.yaw+yaw+540)%360-180),n,hit]);
    }
    const {dark,rim,wood,floor,gravel,lawn,moss}=colors;
    box('deck',garden?floor:gravel,W/2,D/2,0,W,D,deck);
    function path(id,y){
      paths.push(rect(0,y,W,aisle));
      box(id+'walk',garden?wood:floor,W/2,y+aisle/2,deck,W,aisle,1.2);
      for(const k of [0,1])box(id+'edge'+k,garden?dark:'accent',W/2,y+(k?aisle-6:6),deck+1.2,W,4,.5);
      // 盖板接缝错开花池压顶，不切断通行面。
      const num=clamp(Math.round(W/(garden?144:220)),2,42);
      for(let i=1;i<num;i++)box(id+'joint'+i,gravel,W*i/num,y+aisle/2,deck+1.2,1.1,aisle-18,.4);
      if(!garden||!roof.canopy)return;
      const count=clamp(Math.floor(W/1250),1,3);
      for(let j=0;j<count;j++){
        const c=id+'shade'+j+'/',center=W*(j+.5)/count;
        const width=Math.min(W/count-28,666),depth=aisle+18;
        for(let i=0;i<2;i++){
          const v=y+aisle/2+depth*(i-.5);
          for(let k=0;k<2;k++){
            const x=center+(width-21)*(k-.5);
            box(c+'shoe'+i+k,dark,x,v,deck,15,15,14,true);
            box(c+'post'+i+k,dark,x,v,deck+14,10,10,234,true);
          }
          box(c+'beam'+i,dark,center,v,deck+248,width,12,16,true);
          box(c+'line'+i,'light',center,v,deck+247,width-46,2,.9);
        }
        const slats=Math.max(5,Math.floor(width/28));
        for(let i=0;i<slats;i++){
          const x=center+((i+.5)/slats-.5)*width;
          box(c+'slat'+i,wood,x,y+aisle/2,deck+264,8,depth+14,12,true);
        }
      }
    }
    function bed(id,x,y,sign,w,d){
      // 种植槽只做地被材质与池壁，保留后续种植系统的空位。
      const toe=deck+6,lip=deck+height-6;
      box(id+'kick',dark,x,y,deck,w-8,d-8,6,true);
      box(id+'body',body,x,y,toe,w,d,lip-toe,true);
      for(let k=0;k<2;k++){
        box(id+'rail'+k,floor,x,y+(k-.5)*(d-4),lip,w+4,8,6,true);
        box(id+'end'+k,floor,x+(k-.5)*(w-4),y,lip,8,d-12,6,true);
      }
      const bay=clamp(Math.ceil(w/190),1,4);
      for(let k=0;k<bay;k++){
        const inner=(w-12)/bay;
        box(id+'bed'+k,k%2?moss:lawn,x+(k+.5-bay/2)*inner,y,lip,inner,d-12,7+(k%3)*3);
      }
      box(id+'light','light',x,y-sign*(d/2-3.4),deck+3,w-24,1.2,1);
      if(!roof.seats)return;
      const center=y-sign*(d/2+24),length=Math.min(220,w-16);
      for(let i=0;i<2;i++)box(id+'foot'+i,dark,x+(i-.5)*(length-30),center,deck,8,32,40,true);
      for(let i=0;i<3;i++)box(id+'seat'+i,wood,x,center+14*(i-1),deck+40,length,13,5,true);
    }
    function fan(id,cx,cy,z,r){
      // 十二边形风圈共用同一网格，金属护栅与机壳隔开，避免共面闪烁。
      for(let i=0;i<12;i++){
        const a=30*i;
        box(id+'r'+i,rim,cx+Math.sin(a*rad)*r,cy-Math.cos(a*rad)*r,z-6,
          2*r*Math.tan(Math.PI/12),3,6,false,a);
      }
      for(let k=-3;k<=3;k++){
        const y=k*(r-3)/4;
        box(id+'bar'+(k+3),rim,cx,cy+y,z-3,2*Math.sqrt((r-1)*(r-1)-y*y),1.5,1.6);
      }
      box(id+'hub',rim,cx,cy,z-6,r*.49,r*.49,3,false,45);
    }
    function unit(id,x,y,sign,w,d){
      const z=deck+height,face=y-sign*d/2;
      box(id+'foot',gravel,x,y,deck,w+10,d+8,10,true);
      for(let k=0;k<2;k++)box(id+'skid'+k,dark,x,y+(k-.5)*(d-28),deck+10,w+6,10,8,true);
      box(id+'body',body,x,y,deck+18,w,d,height-26,true);
      box(id+'top',dark,x,y,z-8,w+4,d+4,2,true);
      const n=w>230&&count<=10?2:1;
      for(let k=0;k<n;k++){
        const cx=x+(k+.5-n/2)*w/n,r=Math.min(.415*d,.415*w/n,74);
        fan(id+'fan'+k+'/',cx,y,z,r);
      }
      const vent=w*.68,grille=height-52,fa=x-(w-vent)/2+7;
      box(id+'vent',dark,fa,face-sign,deck+31,vent,2,grille);
      const strips=clamp(Math.floor(grille/17),5,11);
      for(let k=0;k<strips;k++)box(id+'louver'+k,rim,fa,face-4*sign,deck+31+grille*k/strips,
        vent-4,4,.62*grille/strips);
      const panel=x+w/2-(w-vent-7)/2;
      box(id+'panel',rim,panel,face-sign,deck+31,w-vent-16,2,grille);
      box(id+'handle',dark,panel-7,face-3.5*sign,deck+31+grille*.32,3,3,14);
      box(id+'mark','accent',panel,face-2.5*sign,deck+31+grille*.72,16,1,7);
    }
    function utility(id,y,sign,centres,w,d){
      const start=Math.max(20,centres[0]-w/2),end=Math.min(W-20,centres.at(-1)+w/2);
      const rear=y+sign*d/2,bar=rear+sign*17;
      const runs=Math.max(2,Math.ceil((end-start)/212));
      for(let k=0;k<=runs;k++)box(id+'rail'+k,dark,start+3+(end-start-6)*k/runs,bar,deck,6,25,13,true);
      for(let i=0;i<2;i++){
        const y0=bar+sign*(i?6:-6),l=Math.abs(y0-rear)-4;
        box(id+'pipe'+i,i?rim:'accent',(start+end)/2,y0,deck+13,end-start,8,8,true);
        for(let k=0;k<centres.length;k++){
          const x=centres[k]+(i?10:-10);
          // 回水支管抬高，跨过供水主管再接入机壳。
          const z=deck+35+i*14;
          box(id+'riser'+k+'_'+i,rim,x,y0,deck+21,8,8,z-(deck+21)+8,true);
          box(id+'link'+k+'_'+i,rim,x,rear+sign*l/2,z,8,l,8,true);
        }
      }
    }
    function screen(id,x,y,w,turn){
      const h=height+16,n=Math.max(1,Math.ceil(w/245)),grade=clamp(Math.round(h/20),6,14);
      const outward=(turn?x-W/2:y-D/2)<0?-1:1;
      const put=(key,role,t,z,b,d,H,offset=0)=>box(id+key,role,x+(turn?outward*offset:t),y+(turn?t:outward*offset),deck+z,b,d,H,true,turn?90:0);
      for(let i=0;i<=n;i++)put('post'+i,dark,4+i*(w-8)/n,0,8,8,h,-2);
      put('cap',rim,w/2,h,w,12,4);
      for(let i=0;i<grade;i++){
        const dy=(h-16)/grade;
        put('slat'+i,body,w/2,12+dy*i,w,4,dy*.61,4);
      }
    }
    const extra=garden?(roof.canopy?18:0):side;
    const band=(D-lanes*aisle-(banks%2)*extra)/banks;
    let index=0,y=0,bank=0;
    for(let lane=0;lane<lanes;lane++){
      const paired=bank+1<banks;
      const edge=y+(paired?band:extra);
      path('path'+lane+'/',edge);
      for(const sign of paired?[-1,1]:[1]){
        const start=sign===1?edge+aisle:edge;
        const qty=Math.ceil((count-index)/(banks-bank));
        const pitch=(W-2*side)/qty;
        const w=Math.min(garden?635:342,pitch-spacing.gap);
        const d=Math.min(garden?242:215,band-front-back);
        const center=start+sign*(front+d/2);
        const centres=Array.from({length:qty},(_,i)=>side+pitch*(.5+i));
        for(const x of centres){
          index++;
          (garden?bed:unit)((garden?'bed':'unit')+index+'/',x,center,sign,w,d);
        }
        if(!garden&&roof.pipes)utility('service'+bank+'/',center,sign,centres,w,d);
        if(!garden&&roof.screen){
          const begin=sign===1?start:start-band;
          for(let k=0;k<2;k++)screen('end'+bank+'_'+k+'/',k?W-7:7,begin+16,band-32,true);
        }
        bank++;
      }
      y=edge+aisle+band;
    }
    if(!garden&&roof.screen){
      screen('south/',6,7,W-12,false);
      screen('north/',6,D-7,W-12,false);
    }
    return {rows,paths,platform:rect(0,0,W,D)};
  }
  function apply(model,state,roof){
    if(roof==null)return model;
    const r=validate(roof),p=model.params||state.params,n=p.floors;
    must(['P1','P2'].includes(p.priority),'请先将屋顶所在建筑设为 P1 或 P2。');
    must(!state.mass?.authored&&state.detail?.mode!=='complete','完整精模沿用原始屋面，请在源模型中修改。');
    const baseCm=state.mass?.levelsCm.at(-1)??model.heightCm;
    const regions=state.mass?state.mass.tiers.at(-1).regions.map(x=>x.ringsCm):[[model.footprints[0]]];
    const blocks=(model.access?.cores||[]).filter(c=>c.high>=n).flatMap(c=>[c.expanded,c.front]);
    const s=spacing(r),fit=place(regions,blocks,r,s),notes=[];
    const {rows,platform,paths}=build(r,fit,s,baseCm,n);
    if(fit.count<r.count)notes.push('受顶层净空限制，已排入 '+fit.count+' / '+r.count+(s.garden?' 组花池。':' 台机组。'));
    must(model.parts.length+rows.length<=12000,'屋顶和建筑合计超过 12,000 个模块，请减少屋顶数量或楼体开间。');
    model.parts.push(...rows);
    model.roof={rings:regions.flat(),baseCm,count:fit.count,requested:r.count,rows,notes,platform,paths};
    if(model.notes)model.notes.push(...notes);
    return model;
  }
  return Object.freeze({defaults,validate,apply});
});
