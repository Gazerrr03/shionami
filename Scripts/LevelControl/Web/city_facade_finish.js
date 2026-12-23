/* 临街精修。按已生成的窗口和实体构件安装压条、泛水、遮阳与入口收口。
 * 只在装配表上操作，所有尺寸为厘米。保持主轮廓、玻璃面积键、开启层与碰撞。
 */
(function(root,factory){
  'use strict';
  const api=factory();
  if(root)root.CityFacadeFinish=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const round=n=>Math.round(n*1000)/1000||0;
  const radians=n=>Math.PI*n/180;
  const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
  const bottom=r=>r[5]-r[8]/2, top=r=>r[5]+r[8]/2;
  const name=/^(main|annex)\/f(\d+)\/(?:real\/)?((?:front|left|right|back|sideL|sideR|edge\d+)(?:\/court)?(?:\/[lr])?(?:\/(?:before|after|gap\d+|inset\/[lr]))?|part\/u-[a-z][a-z0-9_]{0,11}(?:\/[lr]){0,2})\/((?:b\d+\/)?(?:sill|lintel|panel|glass|bar|divider|post|pier|return|left|right|transom|strip|display|cap|hood|edge|blade|joint))$/;
  const local=(r,origin)=>{
    const a=radians(origin[9]),u=Math.cos(a),v=Math.sin(a);
    const x=r[3]-origin[3],y=r[4]-origin[4];
    return [x*u+y*v,y*u-x*v];
  };

  // 基准面选用实际局部盒子的外表面。正深度朝室内，斜街、退台和附楼共用。
  function panel(row,tag,role,x0,x1,y0,y1,z0,z1){
    const a=radians(row[9]),u=Math.cos(a),v=Math.sin(a),x=(x0+x1)/2,y=(y0+y1-row[7])/2;
    const key=row[0].replace(/^(main|annex)\/(f\d+)\/(?:real\/)?/,'$1/$2/finish/');
    return [key+'/'+tag,role,'box',round(row[3]+x*u-y*v),round(row[4]+x*v+y*u),
            round((z0+z1)/2),round(x1-x0),round(y1-y0),round(z1-z0),row[9],row[10],false];
  }

  // 仅为有可能相遇的近邻做四轴投影。保留自带招牌、原有雨棚、开窗和室内施工图。
  function bounds(row){
    const a=radians(row[9]),u=Math.cos(a),v=Math.sin(a);
    const w=row[6]/2,d=row[7]/2,x=row[3],y=row[4];
    const dx=Math.abs(u)*w+Math.abs(v)*d,dy=Math.abs(v)*w+Math.abs(u)*d;
    return {x,y,w,d,u,v,dx,dy,z0:bottom(row),z1:top(row),floor:row[10],arc:row[2]==='quarter'&&w===d};
  }
  function clash(a,b){
    const x=b.x-a.x,y=b.y-a.y,e=.015;
    if(a.z1<=b.z0+e||b.z1<=a.z0+e||Math.abs(x)>=a.dx+b.dx-e||Math.abs(y)>=a.dy+b.dy-e)return false;
    if(b.arc){
      // 圆角的外框会包住弧外空间。用原 16 段弦的外法线剔除贴在弦外的收边。
      const qx=-x+(b.u-b.v)*b.w,qy=-y+(b.v+b.u)*b.w;
      for(const {u,v} of chords){
        const nx=b.u*u-b.v*v,ny=b.u*v+b.v*u;
        const extent=a.w*Math.abs(nx*a.u+ny*a.v)+a.d*Math.abs(ny*a.u-nx*a.v);
        if(qx*nx+qy*ny-extent>=b.w*2*halfCos-e)return false;
      }
    }
    const c=Math.abs(a.u*b.u+a.v*b.v),s=Math.abs(a.u*b.v-a.v*b.u);
    return Math.abs(a.u*x+a.v*y)<a.w+b.w*c+b.d*s-e&&Math.abs(a.u*y-a.v*x)<a.d+b.d*c+b.w*s-e&&
           Math.abs(b.u*x+b.v*y)<b.w+a.w*c+a.d*s-e&&Math.abs(b.u*y-b.v*x)<b.d+a.d*c+a.w*s-e;
  }
  function blockers(rows){
    const map=new Map();
    function visit(a,add){
      for(let i=Math.floor((a.x-a.dx)/320);i<=Math.floor((a.x+a.dx)/320);i++)
        for(let j=Math.floor((a.y-a.dy)/320);j<=Math.floor((a.y+a.dy)/320);j++){
          const id=(a.floor*512+i)*512+j;
          const list=map.get(id);
          if(add){
            if(list)list.push(a);else map.set(id,[a]);
          }else if(list?.some(b=>clash(a,b)))return true;
        }
      return false;
    }
    for(const r of rows){
      // 楼板平面并未超出本层墙根。主体顶板、楼板仅与收口面相接。
      if(r[0].includes('/slab/')||r[0].includes('/roof/')||r[0].includes('/priority/sign/glyph'))continue;
      visit(bounds(r),true);
    }
    return batch=>{
      const list=batch.map(bounds);
      if(list.some((a,i)=>visit(a,false)||list.slice(0,i).some(b=>clash(a,b))))return false;
      list.forEach(a=>visit(a,true));
      return true;
    };
  }

  // 陈列原件位于玻璃后 10–16 cm，旧背板与 15–15.5 cm 处的视差片相交。
  // 只收紧无碰撞陈列件，灯槽贴在上口，陈列底座落在窗台，保留各窗稳定 ID。
  function dress(group){
    const {memo}=group;
    for(const [key,r] of memo){
      if(r[11])continue;
      const tag=key.split('/').at(-1);
      if(!['strip','display','cap'].includes(tag))continue;
      const stem=key.substring(0,key.length-tag.length);
      const glass=memo.get(stem+'glass')||memo.get('glass');
      if(!glass)continue;
      const a=radians(r[9]),u=Math.cos(a),v=Math.sin(a);
      const lip=tag==='cap',light=tag==='strip';
      // 保证透视片前至少 6 mm 净距，防止镜面或斜角穿片。
      const step=(light?4.7:4.25)-local(r,glass)[1];
      r[3]=round(r[3]-v*step);r[4]=round(r[4]+u*step);
      r[7]=light?3.6:lip?4.6:4;
      if(light){
        r[8]=2.3;r[5]=round(top(glass)-1.15);r[6]=round(Math.max(5,r[6]-10));
      }else{
        r[1]=lip?'trim':'frame';
        r[6]=round(Math.min(lip?192:187,r[6]*(lip ? .79 : .8)));
        r[8]=lip?2:16;r[5]=round(bottom(glass)+(lip?17:8));
      }
    }
  }

  // 以已存在的梃与竖框切分余下净宽。窗扇位置、视差片分区与亮窗散列不受影响。
  function freeRanges(lo,hi,cuts){
    const slots=[];
    for(const [l,r] of cuts.sort((a,b)=>a[0]-b[0])){
      if(l>lo+.5)slots.push([lo,Math.min(l,hi)]);
      lo=Math.max(lo,r);
      if(lo>=hi)return slots;
    }
    if(hi>lo+.5)slots.push([lo,hi]);
    return slots;
  }
  function aperture(g,row,p,emit){
    const {ground,rank,primary,level}=g;
    const w=row[6],h=row[8],lo=bottom(row),hi=top(row);
    if(w<36||h<64||row[7]!==3)return;
    const upright=[],cross=[];
    for(const [key,r] of g.memo){
      if(r[1]!=='frame'||!/(^|\/)(bar|post|transom|divider)$/.test(key))continue;
      const [x,y]=local(r,row);
      if(x-r[6]/2>w/2-.01||x+r[6]/2< -w/2+.01)continue;
      if(r[8]>h*.6)upright.push([x-r[6]/2,x+r[6]/2]);
      else if(y+r[7]/2> -7.48)cross.push([bottom(r),top(r),x-r[6]/2,x+r[6]/2]);
    }
    const ranges=freeRanges(-w/2,w/2,upright);
    const curb=ground&&(p.use==='shop'||p.use==='mixed');
    const pitch=!primary?250:ground?(curb?168:176):level>3?336:p.use==='home'?176:220;
    for(let j=0;j<ranges.length;j++){
      const [l,r]=ranges[j],span=r-l;
      if(span<28)continue;
      const prefix='p'+j+'_';
      const pieces=[];
      function put(tag,role,x0,x1,z0,z1){
        pieces.push(panel(row,prefix+tag,role,x0,x1,-6,0,z0,z1));
      }
      const count=clamp(Math.ceil(span/pitch),1,10);
      const framed=ground&&primary&&w>=165;
      const foot=framed?(curb?9:6):0,cap=framed?5:0;
      if(framed){
        put('foot','frame',l,r,lo,lo+foot);
        put('head','frame',l,r,hi-cap,hi);
      }
      const inZ=lo+foot,endZ=hi-cap;
      // 高挑橱窗在 2.3–2.7 米处换扇。若有原有上亮子则沿用。
      const rail=ground&&primary&&h>=266&&p.window!=='grid'&&!cross.length;
      const transom=clamp(lo+h*.79,lo+230,Math.min(lo+270,hi-22));
      if(rail)put('transom','frame',l,r,transom-2.7,transom+2.7);
      function mullion(name,x0,x1){
        const cuts=cross.filter(t=>t[2]<x1&&t[3]>x0).map(t=>t.slice(0,2));
        if(rail)cuts.push([transom-2.7,transom+2.7]);
        const sections=freeRanges(inZ,endZ,cuts);
        sections.forEach(([z0,z1],k)=>put(name+'_'+k,'frame',x0,x1,z0,z1));
      }
      for(let i=1;i<count;i++){
        const x=l+i*span/count;
        mullion('m'+i,x-2.5,x+2.5);
      }
      if(framed&&primary){
        if(!j)mullion('l',l,l+3.5);
        if(j===ranges.length-1)mullion('r',r-3.5,r);
      }
      // 高层只补过宽的玻璃。低层沿原有窗格设置不同开度的外遮阳，不遮挡开放楼层。
      if(pieces.length)emit(rank+(count>1?-5:6),pieces);
      if(!ground&&primary&&level<=6&&h>125&&span>93&&!cross.length&&!row[0].includes('/real/')){
        let hash=0;
        for(const c of row[0]+j)hash=(Math.imul(31,hash)+c.charCodeAt(0))>>>0;
        hash=Math.imul(hash^(hash>>>16),0x9e3779b1)>>>0;
        if(hash%5>=2)continue;
        const width=span/count,slot=(hash>>>8)%count;
        const x0=l+slot*width+3,x1=x0+width-6,stop=hi-h*(.16+.23*(hash>>>16)/65535);
        if(width<83||width>250)continue;
        emit(rank+4,[panel(row,prefix+'blind','inner',x0,x1,-4.5,-2.3,stop,hi),
                     panel(row,prefix+'weight','trim',x0-.3,x1+.3,-5,-1.8,stop-2.3,stop)]);
      }
    }
  }

  function cladding(g,p,emit){
    const {memo,level,rank,ground,primary,reach}=g;
    if(reach<2)return;
    const lintel=memo.get('lintel'),sill=memo.get('sill'),solid=memo.get('panel');
    if(lintel&&lintel[6]>115){
      const lo=bottom(lintel),hi=top(lintel),w=lintel[6];
      const strip=(id,role,x0,x1,y0,y1,z0,z1)=>panel(lintel,id,role,x0,x1,y0,y1,z0,z1);
      // 高窗上沿的金属通风格栅，避免压住原招牌和雨棚。短段独立收边。
      const screened=primary&&(ground&&p.use!=='home'||level===p.floors&&level>2);
      if(screened&&reach>=10&&hi-lo>=30){
        const z0=lo+9,z1=z0+Math.min(hi-lo-13,ground?38:24);
        const blades=clamp(Math.floor((z1-z0)/7),2,4);
        const cut=ground&&p.signType==='fascia'?Math.max(16,(p.signWidthCm-p.entryWidthCm)/2+2):16;
        const from=-w/2+(g.side==='front/r'?cut:16),to=w/2-(g.side==='front/l'?cut:16);
        const n=to-from<74?0:clamp(Math.round((to-from)/486),1,8);
        for(let k=0;k<n;k++){
          const x0=from+(to-from)*k/n+1.25;
          const x1=from+(to-from)*(k+1)/n-1.25;
          const pieces=[strip('grille'+k,'inner',x0,x1,-3,0,z0,z1)];
          for(let i=0;i<blades;i++){
            const z=z0+(i+.5)*(z1-z0)/blades;
            pieces.push(strip('fin'+k+'_'+i,i===blades-1?'trim':'frame',x0+3,x1-3,-9.5,-3,z-1,z+1));
          }
          emit(rank+5,pieces);
        }
      }
      // 层间收口顶端保留一条金属阴影缝，饰面板留出实际端头。
      if(hi-lo>=18&&primary&&(!ground||hi-lo>60)){
        emit(rank+2,[strip('shadow','inner',-w/2+1,w/2-1,-1.7,0,hi-4,hi-1)]);
      }
      if(hi-lo>92&&primary){
        const n=clamp(Math.round(w/180),1,16);
        const z0=lo+(screened&&reach>=10?49:8);
        const pieces=[];
        for(let i=1;i<n;i++){
          const x=(i/n-.5)*w;
          pieces.push(strip('joint'+i,'frame',x-.72,x+.72,-1.3,0,z0,hi-5));
        }
        if(pieces.length)emit(rank+20,pieces);
      }
    }
    if(sill&&sill[8]>12&&sill[6]>88){
      const z=bottom(sill),x=sill[6]/2-1;
      if(ground){
        // 石基底与铺地交界。靠近门口留出门套和侧墙围合。
        const depth=Math.min(reach,4),upper=z+Math.min(sill[8]-6,13);
        emit(rank,[panel(sill,'plinth','frame',-x,x,-depth,0,z,upper),
                   panel(sill,'flash','trim',-x,x,-depth,0,upper,upper+1)]);
      }else if(primary&&sill[8]>32&&reach>=12&&memo.get('edge')){
        const ledge=memo.get('edge'),end=ledge[6]/2;
        emit(rank+10,[panel(ledge,'drip','frame',-end,end,-5,0,top(sill)-4.5,top(sill)-1)]);
      }
    }
    if(solid&&solid[6]>115&&solid[8]>80&&reach>=4){
      const w=solid[6],lo=bottom(solid),n=clamp(Math.round(w/155),1,16);
      const hi=memo.has('joint')?bottom(memo.get('joint')):top(solid);
      if(hi-lo<20)return;
      const pieces=[panel(solid,'reveal','frame',-w/2+1,w/2-1,-2,0,lo+1,hi-1)];
      for(let i=0;i<n;i++){
        const x0=(i/n-.5)*w,x1=((i+1)/n-.5)*w;
        pieces.push(panel(solid,'panel'+i,ground?'wall':'base',x0+1.1,x1-1.1,-4,-2,lo+3,hi-5));
      }
      emit(rank,pieces);
    }
    // 钢立梃超过结构常用宽度时，宽面改为带暗槽的独立饰板，不改变原净开窗或碰撞。
    for(const [key,r] of memo){
      const post=key.endsWith('/post');
      if(!(post||key.endsWith('/pier')||key==='left'||key==='right')||r[8]<85)continue;
      const w=r[6],lo=bottom(r)+1.5,hi=top(r)-1.5;
      const depth=post?5:0;
      if(w>=32&&reach>=depth+4&&primary){
        const blade=memo.has(key.replace(/\/post$/,'/blade'))&&post;
        const pieces=[];
        for(const [i,[a,b]] of (blade?[[-w/2+3,-4],[4,w/2-3]]:[[-w/2+3,w/2-3]]).entries()){
          pieces.push(panel(r,'cover'+i,post?'base':ground?'wall':'base',a,b,-3.5,0,lo,hi));
        }
        emit(rank+7,pieces);
      }else if(w>=10&&reach>=depth+9&&primary&&ground&&!post){
        emit(rank+7,[panel(r,'stop','frame',-w/2+2,w/2-2,-6,0,lo,hi),
                     panel(r,'inlay','trim',-1,1,-8,-6,lo+1,hi-1)]);
      }
    }
  }

  const halfCos=Math.cos(Math.PI/64);
  const chords=Array.from({length:16},(_,i)=>{
    const angle=(i+.5)*90/16;
    return {angle,u:Math.cos(radians(angle)),v:Math.sin(radians(angle))};
  });
  function dressCurve(r,emit,site){
    // 对齐圆角母件的弦段。避开原竖梃，弧边不再用平直压条穿过角部。
    if(!/^main\/f\d+\/(?:real\/)?corner\d+\/(glass|head)$/.test(r[0])||r[10]>3||
       r[6]<145||r[6]!==r[7]||r[8]<8||site&&site.setbackCm<=4.1)return;
    const t=radians(r[9]),radius=r[6],u=Math.cos(t),v=Math.sin(t);
    const cx=r[3]-(u-v)*radius*.5,cy=r[4]-(u+v)*radius*.5;
    const head=r[0].endsWith('/head');
    if(head&&r[10]>1)return;
    const width=head?radius*2*Math.sin(Math.PI/64):4.25;
    const lo=bottom(r),hi=head?lo+5:top(r);
    const batch=[];
    chords.forEach(({angle,u:a,v:b},i)=>{
      if(!head&&i%4!==1)return;
      const x=cx+radius*halfCos*(u*a-v*b),y=cy+radius*halfCos*(u*b+v*a);
      const axis=[r[0],r[1],'box',x,y,0,width,0,0,round(r[9]+angle+90),r[10],false];
      const piece=panel(axis,'arc'+i,head?'trim':'frame',-width/2,width/2,-4,0,lo,hi);
      if(head)batch.push(piece);
      else emit(r[10]===1?4:26,[piece]);
    });
    if(batch.length)emit(16,batch);
  }

  function arrival(row,emit){
    const id=row[0],w=row[6],d=row[7],a=-w/2,b=w/2,lo=bottom(row),hi=top(row);
    const put=(...args)=>panel(row,...args);
    if(/\/(?:front|part\/u-\w+)\/canopy$/.test(id)&&w>140&&d>52&&lo>=225.5){
      // 雨棚底板距既有灯带保留 4 cm 通槽。铝板、压条和两侧包边均落在雨棚投影内。
      const low=Math.min(lo-221,4),y0=19,y1=d-4;
      const pieces=[put('pan','frame',a+5,b-5,y0,y1,lo-1.8,lo)];
      const count=clamp(Math.round(w/44),3,14);
      for(let i=1;i<count;i++){
        const x=a+(w-10)*i/count+5;
        pieces.push(put('slat'+i,'trim',x-1.3,x+1.3,y0+1,y1-1,lo-low,lo-1.8));
      }
      for(const x of [a+2,b-2]){
        pieces.push(put(x<0?'endL':'endR','frame',x-1.7,x+1.7,1,d-1,lo-low,lo));
      }
      emit(-24,pieces);
    }else if(/\/arcade\/p\d+\/shaft$/.test(id)&&w>12&&hi-lo>120){
      const x=w/2;
      emit(-6,[put('shoe','frame',-x,x,-1.8,0,lo,lo+9),
               put('reveal','frame',-x+2,-x+5,-1.4,0,lo+9,hi-3),
               put('neck','frame',-x,x,-1.8,0,hi-3,hi)]);
    }else if(id.endsWith('/arcade/eave')&&w>120&&d>10){
      emit(-7,[put('lip','frame',a,b,0,d,lo-2,lo)]);
    }else if(/\/parapet\/(?:front|back|left|right|edge\d+)\/span$/.test(id)&&w>=96&&row[8]>=15){
      // 女儿墙内侧压顶，不增加整栋高度，不外扩地界。
      emit(59,[put('cap','frame',a+2,b-2,d,d+3.5,hi-7,hi)]);
    }
  }

  function generate(rows,p,options){
    const site=options.site,levelOfDetail=options.tier||0;
    const groups=new Map(),jobs=[],displays=[];
    const emit=(score,batch)=>jobs.push({score,batch});
    for(const row of rows){
      if(row[2]==='quarter')dressCurve(row,emit,site);
      if(row[2]!=='box')continue;
      const parts=row[0].match(name);
      if(!parts){arrival(row,emit);continue;}
      const [,owner,f,side,key]=parts,level=+f,ground=level===1;
      // 窗框与商铺跟随实体墙，不跟随入口坐标。real/ 透窗与封闭窗使用相同外装。
      const id=row[0].slice(0,-key.length);
      let g=groups.get(id);
      if(!g){
        const piece=side.startsWith('part/')&&options.skins?.piece(side.split('/')[1].slice(2));
        const front=owner==='main'&&(side.startsWith('front')||piece?.id==='front');
        const recessed=piece?(piece.kind==='walk'||piece.kind==='balcony'):
          front&&(p.recess==='both'||p.recess===(ground?'arcade':'balcony'));
        const reach=recessed?Math.min(22,Math.max(0,(piece?.depthCm??p.recessCm)-109)):
          site?Math.min(22,Math.max(0,site.setbackCm-(piece?.kind==='bay'?piece.depthCm:0)-.1)):22;
        const rank=front?(ground?0:level<=3?10:level===p.floors?27:24):(ground?34:46);
        g={primary:front,side,level,ground,rank,reach,memo:new Map()};
        groups.set(id,g);
      }
      g.memo.set(key,row);
    }
    for(const g of groups.values()){
      const {ground,level,primary,memo}=g;
      if(ground)displays.push(g);
      if(!primary&&level>(levelOfDetail?1:2))continue;
      if(primary&&level>6&&level!==p.floors){
        if(levelOfDetail||p.window!=='ribbon')continue;
      }
      for(const [key,row] of memo)if(row[1]==='glass'&&row[11]&&key.endsWith('glass'))aperture(g,row,p,emit);
      if(level<=6||level===p.floors)cladding(g,p,emit);
    }
    return {jobs:jobs.sort((a,b)=>a.score-b.score),displays};
  }

  function apply(parts,p,options={}){
    if(p.facadeFinish!=='street'||!parts.length||options.site?.mass?.authored)return [];
    if(parts.some(r=>/^(main|annex)\/f\d+\/finish\//.test(r[0])))return [];
    const limit=Math.min(12000,options.limit??12000);
    const max=p.priority==='P3'?Math.min(112,Math.ceil(26+parts.length*.07)):p.priority==='P1'?390:p.priority==='P2'?264:216;
    const budget=Math.max(0,Math.min(max,limit-parts.length,Math.ceil(90+parts.length*.18)));
    if(!budget)return ['已达到实例上限，未增加外装实例。'];
    const {jobs,displays}=generate(parts,p,options);
    let count=0,limited=false;
    const clear=blockers(parts);
    for(const {batch} of jobs){
      if(count+batch.length>budget){limited=true;continue;}
      if(!batch.every(r=>r[6]>.2&&r[7]>.2&&r[8]>.2&&r[0].length<=80)||!clear(batch))continue;
      parts.push(...batch);
      count+=batch.length;
    }
    if(count)displays.forEach(dress);
    const note=limited?'，已优先保留入口和近地细节':'';
    return [count?'临街精修新增 '+count+' 个共享实例'+note+'。':'目前可用位置或实例额度不足，未增加外装实例。'];
  }
  return Object.freeze({apply});
});
