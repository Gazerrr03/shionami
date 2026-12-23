/* 室内平面上的家具示意。尺寸和定位均为楼层局部厘米，既不修改平面，也不进入 UE 实体表。 */
(function(root,factory){
  'use strict';
  if(typeof module!=='undefined'&&module.exports)module.exports=factory();
  else root.CityPlanSymbols=factory();
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const paper='#fafcfa',pad='#dce4e2';
  const rect=(x,y,w,h,r=0,fill=paper)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'"/>';
  const path=d=>'<path fill="none" d="'+d+'"/>';
  const circle=(x,y,r)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'"/>';
  const shift=(x,y,body)=>'<g transform="translate('+x+' '+y+')">'+body+'</g>';
  const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const chair=rect(-22,-21,44,42,7,pad)+path('M-19 12Q0 17 19 12');
  const screen=rect(-26,14,52,6,1,pad)+path('M-8 25H8M0 20V25')+rect(-18,39,36,12,2);
  const basin=rect(10,10,46,40,6)+circle(33,30,3)+path('M33 4V17');
  const cooker=rect(174,7,58,46,3)+circle(190,30,10)+circle(215,30,8);
  const catalog={};
  function item(name,w,h,body){catalog[name]={name,w,h,body};}
  function seats(w,n,d){
    const side=repeat(n,i=>shift((i+.5)*w/n,23,chair));
    return side+'<g transform="translate('+w+' '+(d+86)+') rotate(180)">'+side+'</g>'+
      rect(0,43,w,d,7);
  }
  function bed(w){
    return rect(0,0,w,207,4)+rect(0,0,w,7,2,pad)+
      (w>=140?rect(10,14,w/2-16,38,7)+rect(w/2+6,14,w/2-16,38,7):rect((w-68)/2,14,68,38,7))+
      path('M0 63H'+(w-26)+'L'+w+' 89M0 76H'+(w-13));
  }
  function sofa(n){
    const w=60*n+28;
    return rect(0,0,w,82,8)+rect(2,14,12,66,4,pad)+rect(w-14,14,12,66,4,pad)+
      repeat(n,i=>rect(14+60*i,14,60,66,6));
  }
  function shelf(n,display=false){
    return rect(0,0,60*n,55)+repeat(n,i=>shift(60*i,0,
      (i?path('M0 0V55'):'')+(display?rect(10,12,40,31,1,pad):path('M0 0L60 55M60 0L0 55'))));
  }
  item('desk',140,115,rect(0,0,140,65)+shift(70,0,screen)+shift(70,93,chair));
  item('bench',280,115,rect(0,0,280,65)+path('M140 0V65')+repeat(2,i=>shift(70+140*i,0,screen+shift(0,93,chair))));
  item('counter',174,118,shift(86,22,'<g transform="rotate(180)">'+chair+'</g>')+
    rect(0,51,174,67,5)+path('M0 104H174')+rect(61,74,50,7,1,pad)+rect(16,65,22,28,2));
  item('till',120,110,shift(62,22,'<g transform="rotate(180)">'+chair+'</g>')+rect(0,50,120,60,2)+rect(12,58,29,42,2,pad)+
    rect(64,66,35,13,2)+path('M0 88H120'));
  item('board',268,192,seats(268,4,106));
  item('meeting',204,176,seats(204,3,90));
  item('dining',145,166,seats(145,2,80));
  item('double',160,207,bed(160));
  item('single',100,207,bed(100));
  item('sofa',208,82,sofa(3));
  item('loveseat',148,82,sofa(2));
  item('lounge',84,78,rect(0,0,84,78,9)+rect(11,14,62,63,6));
  item('console',150,38,rect(0,0,150,38)+rect(25,10,100,7,1,pad)+path('M66 23H84M75 17V23'));
  item('kitchen',240,60,rect(0,0,240,60)+basin+path('M68 0V60M164 0V60')+cooker);
  item('pantry',145,60,rect(0,0,145,60)+basin+path('M68 0V60')+rect(101,9,34,38,4,pad));
  item('basin',66,57,rect(0,0,66,57,3)+basin);
  item('wc',42,69,rect(0,0,42,17,3)+path('M4 17V47C4 75 38 75 38 47V17Z')+
    '<ellipse cx="21" cy="43" rx="11" ry="16"/>');
  item('shower',90,90,rect(0,0,90,90,2)+path('M0 0L90 90M0 90L90 0')+circle(45,45,5));
  item('washer',62,62,rect(0,0,62,62,1)+circle(31,31,22)+path('M0 56H62'));
  item('rack',180,55,shelf(3));
  item('locker',120,55,shelf(2));
  item('display',180,55,shelf(3,true));
  item('case',120,55,shelf(2,true));

  // 从整组到精简组逐项尝试。办公区和仓储可重复，住宅只放对应的标志性家具。
  const recipes=[
    [/会议|洽谈|讨论|会谈|培训/,['board meeting dining','console']],
    [/前台|接待|接洽|咨询|服务台|大堂|门厅/,['counter till','loveseat lounge']],
    [/收银|结账/,['till','case']],
    [/开放办公|办公区|工位|联合办公/,['bench desk','bench desk','bench desk','bench desk','rack locker']],
    [/办公室|经理|书房|工作室|保安|值班|打印|文印/,['desk','locker','lounge']],
    [/卧|儿童房|客房|睡房/,['double single','rack locker']],
    [/卫|厕所|洗手|浴室/,['wc','basin','shower']],
    [/茶水|水吧/,['pantry','locker']],
    [/厨房|后厨|备餐/,['kitchen pantry','locker']],
    [/洗衣|家政|保洁|清洁/,['washer','basin']],
    [/客厅|起居|会客|休息/,['sofa loveseat lounge','console','lounge']],
    [/等候|候客/,['loveseat lounge','loveseat lounge','lounge']],
    [/餐厅|餐区|咖啡/,['dining','pantry']],
    [/展厅|展陈|展示|卖场|营业|商铺|零售|店面|商店|展销|体验/,['display case','display case','display case','display case']],
    [/仓|储物|储藏|衣帽|库房|设备|机房|档案|试衣|资料|行李|备货/,['rack locker','rack locker','rack locker','rack locker']]
  ];
  function frame([x,y],[u,v]){
    const len=Math.hypot(u-x,v-y);
    return {x,y,c:(u-x)/len,s:(v-y)/len,len};
  }
  // 有向矩形以中心、局部轴和半长宽存储。用四条分离轴判断，不以轴对齐包围盒代替斜墙。
  function box({x,y,c,s},a,b,w,h){
    return {x:x+c*a-s*b,y:y+s*a+c*b,c,s,u:w/2,v:h/2};
  }
  function overlaps(a,b,gap=0){
    const x=b.x-a.x,y=b.y-a.y,c=Math.abs(a.c*b.c+a.s*b.s),s=Math.abs(a.c*b.s-a.s*b.c);
    return Math.abs(x*a.c+y*a.s)<a.u+b.u*c+b.v*s+gap &&
      Math.abs(y*a.c-x*a.s)<a.v+b.u*s+b.v*c+gap &&
      Math.abs(x*b.c+y*b.s)<b.u+a.u*c+a.v*s+gap &&
      Math.abs(y*b.c-x*b.s)<b.v+a.u*s+a.v*c+gap;
  }
  function inside({x,y},ring){
    let inRoom=false;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const [a,b]=ring[i],[u,v]=ring[j];
      if((b>y)!==(v>y)&&x<a+(u-a)*(y-b)/(v-b))inRoom=!inRoom;
    }
    return inRoom;
  }
  function obstacles(walls){
    const blocks=[],portals=[];
    for(const wall of walls){
      const g=frame(wall.a,wall.b);
      if(!g.len)continue;
      const half=(wall.thicknessCm||12)/2;
      blocks.push(box(g,g.len/2,0,g.len,2*half));
      for(const d of wall.doors||[]){
        // 门两侧均留可进入的带状净空。内侧覆盖门扇扫过的整块正方形。
        const extra=Math.max(0,d.widthCm-110);
        blocks.push(box(g,d.offsetCm,d.swing*extra/2,d.widthCm+22,2*(half+120)+extra));
        portals.push(box(g,d.offsetCm,0,d.widthCm,1));
      }
    }
    return {blocks,portals};
  }
  function place(level){
    if(!level?.rooms?.length)return [];
    const placed=[],{blocks,portals}=obstacles(level.walls||[]);
    for(const room of level.rooms){
      // 灰空间按展岛和公共动线布置家具，由 CityGrayDrawing 绘制。
      if(room.zone)continue;
      const recipe=recipes.find(([re])=>re.test(room.name))?.[1];
      if(!recipe||room.ring.length<3)continue;
      const n=room.ring.length,ring=room.ring.slice();
      const area=ring.reduce((a,[x,y],i)=>a+x*ring[(i+1)%n][1]-y*ring[(i+1)%n][0],0)/2;
      if(area<0)ring.reverse();
      const cx=ring.reduce((a,p)=>a+p[0],0)/n,cy=ring.reduce((a,p)=>a+p[1],0)/n;
      const edges=ring.map((p,i)=>frame(p,ring[(i+1)%n])).filter(g=>g.len>0);
      const border=edges.map(g=>box(g,g.len/2,0,g.len,14));
      const entries=portals.filter(p=>border.some(b=>overlaps(p,b,3)));
      // 多门空间另留穿行带，防止过厅中间被长桌横断。
      if(entries.length>1)for(const p of entries){
        const g=frame([p.x,p.y],[cx,cy]);
        if(g.len)border.push(box(g,g.len/2,0,g.len+76,76));
      }
      let used=0;
      for(const group of recipe){
        let best;
        for(const name of group.split(' ')){
          const {w,h}=catalog[name];
          if(used+w*h>Math.abs(area)*.48)continue;
          const table=['board','meeting','dining'].includes(name);
          const service=name==='counter'||name==='till';
          let score=-Infinity;
          for(const g of edges){
            if(g.len<w+26)continue;
            const middle=(cy-g.y)*g.c-(cx-g.x)*g.s;
            // 柜台椅背后留出员工空间。过窄时在有侧向入口的一侧退回贴墙布局。
            const inset=table?[middle,68+h/2]:service?[58+h/2,26+h/2]:[14+h/2,26+h/2];
            const side=Math.max(0,(g.len-w)/2-14);
            for(const depth of inset)for(const delta of [0,-side,side,-side/2,side/2]){
              if(service&&depth<h/2+58&&side+Math.abs(delta)<56)continue;
              const b=box(g,g.len/2+delta,depth,w,h);
              // 中心位于室内且家具不碰轮廓，凹角也不能跨越。保留家具间距和进门通路。
              if(!inside(b,ring)||border.some(q=>overlaps(q,b,4))||
                 blocks.some(q=>overlaps(q,b,5))||placed.some(q=>overlaps(q,b,26)))continue;
              const dist=Math.hypot(cx-b.x,cy-b.y);
              const merit=table?-dist:Math.min(dist,200)*.24-Math.abs(delta)*.13+(service?depth:-depth);
              if(merit>score){best={...b,name,room:room.id};score=merit;}
            }
          }
          if(best)break;
        }
        if(best){placed.push(best);used+=4*best.u*best.v;}
      }
    }
    return placed;
  }
  const fmt=n=>Math.round(n*10000)/10000;
  function draw(level,scale){
    if(!Number.isFinite(scale)||scale<.065)return '';
    const items=place(level);
    if(!items.length)return '';
    const size=fmt(Math.min(9,Math.max(.7,.92/scale)));
    const opacity=fmt(Math.min(.83,.37+scale*1.45));
    return '<g data-ip-furniture="" pointer-events="none" aria-hidden="true" transform="scale(1 -1)" stroke="#546a70" fill="'+
      paper+'" stroke-width="'+size+'" stroke-linejoin="round" stroke-linecap="round" opacity="'+opacity+'">'+
      items.map(b=>'<g data-ip-symbol="'+b.name+'" transform="translate('+fmt(b.x)+' '+fmt(b.y)+') rotate('+
        fmt(Math.atan2(b.s,b.c)*180/Math.PI)+') translate('+(-b.u)+' '+(-b.v)+')">'+catalog[b.name].body+'</g>').join('')+'</g>';
  }
  return Object.freeze({draw,place});
});
