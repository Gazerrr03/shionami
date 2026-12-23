/* 灰空间示意。铺装锚定整层坐标原点，跨区连续。展示家具只画在平面图上。 */
(function(root,factory){
  'use strict';
  if(typeof module!=='undefined'&&module.exports)module.exports=factory();
  else root.CityGrayDrawing=factory();
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const types=Object.freeze({
    stone:{name:'石材',color:'#e4eeec',ink:'#587f7e'},
    wood:{name:'木地板',color:'#f5e8d4',ink:'#986e45'},
    soft:{name:'软地坪',color:'#e7eaf3',ink:'#697c9a'},
    outline:{name:'虚线',color:'#ffffff',ink:'#638381'}
  });
  const fmt=n=>Math.round(n*1000)/1000;
  const esc=t=>String(t).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
  function defs(scale){
    if(!Number.isFinite(scale)||scale<=0)return '';
    // 缩小时去掉过细纹样，保留底色。缝宽和点径使用屏幕像素控制。
    const pattern=(key,w,h,d)=>{
      const t=types[key];
      return '<pattern id="ipFloor-'+key+'" patternUnits="userSpaceOnUse" width="'+w+'" height="'+h+'">'+
        '<rect width="'+w+'" height="'+h+'" fill="'+t.color+'"/><g stroke="'+t.ink+'" stroke-width="'+fmt(.72/scale)+
        '" fill="none" opacity=".16">'+d+'</g></pattern>';
    };
    return pattern('stone',100,100,scale<.066?'':'<path d="M0 100V0H100V100Z"/>')+
      pattern('wood',192,80,scale<.095?'':'<path d="M0 0H192M0 40H192M0 80H192M48 0V40M144 40V80"/>')+
      pattern('soft',40,40,scale<.14?'':'<path d="M10 10h.1M30 30h.1" stroke-linecap="round" stroke-width="'+fmt(1.6/scale)+'"/>');
  }

  // 展岛、咨询台及休闲组均使用实际厘米尺寸。原点在组合中心。
  const paper='#fcfdfb',inlay='#d4e1df';
  const rect=(x,y,w,h,r=2,fill=paper)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'"/>';
  const disc=(x,y,r,fill=paper)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>';
  const line=d=>'<path fill="none" d="'+d+'"/>';
  const pair=(x,y,r,body)=>'<g transform="translate('+x+' '+y+') rotate('+r+')">'+body+'</g>';
  const seat=rect(-22,-21,44,42,8,inlay)+line('M-16 -12Q0 -16 16 -12');
  const register=rect(-18,-12,36,23,2,inlay)+line('M-12 4H12');
  const chaise=rect(-62,-34,124,68,9)+rect(-54,-27,54,42,6,inlay)+rect(0,-27,54,42,6,inlay);
  const terminal=rect(-29,-14,58,7,2,inlay)+line('M-10 -5H10')+rect(-20,4,40,15,1);
  const workstation=rect(-122,-63,244,126,3)+line('M-122 0H122M0 -63V63')+
    [-61,61].map(x=>pair(x,33,0,terminal)+pair(x,-33,180,terminal)+pair(x,88,180,seat)+pair(x,-88,0,seat)).join('');
  const kits={
    island:[236,104,rect(-118,-52,236,104,5)+rect(-105,-39,75,78,3,inlay)+
      rect(-16,-32,53,64)+rect(49,-32,53,64)+line('M10 -19V18M76 -19V18')],
    plinth:[216,126,rect(-108,-63,216,126,3)+disc(-46,0,45,inlay)+disc(-46,0,23)+rect(17,-37,71,74)],
    case:[136,72,rect(-68,-36,136,72,3)+rect(-54,-21,47,42,2,inlay)+rect(7,-21,47,42,2,inlay)],
    exhibit:[164,164,disc(0,0,82)+disc(0,0,68,inlay)+rect(-27,-27,54,54,1)],
    demo:[228,198,rect(-114,-47,228,94,47)+rect(-60,-14,120,28,6,inlay)+
      [-51,51].map(x=>disc(x,78,21)+disc(x,-78,21)).join('')],
    desk:[256,140,rect(-128,-70,256,77,12)+line('M-128 -50H128')+pair(-62,-22,0,register)+
      pair(-62,49,180,seat)+pair(62,49,180,seat)+pair(62,-22,0,register)],
    till:[144,122,rect(-72,-61,144,68,4)+rect(-59,-51,29,47,1,inlay)+pair(20,-28,0,register)+pair(20,40,180,seat)],
    kiosk:[116,96,rect(-58,-48,116,51,4)+pair(0,-22,0,register)+pair(0,27,180,seat)],
    pos:[76,60,rect(-38,-30,76,60,4)+register+line('M-30 -22H30')],
    lounge:[262,198,pair(-55,63,0,chaise)+pair(-55,-63,180,chaise)+disc(27,0,30)+
      rect(75,-33,56,66,8)+rect(79,-26,34,52,6,inlay)],
    bench:[160,62,rect(-80,-31,160,62,12)+line('M-65 -11H65M-65 11H65')],
    office:[244,218,workstation]
  };
  function program(name){
    if(/收银|结账/.test(name))return ['till','kiosk','pos'];
    if(/前台|迎宾|接待|服务台|门厅|大堂|咨询/.test(name))return ['desk','till','kiosk'];
    if(/休息|等候|会客|洽谈|休闲|客厅|起居|交流/.test(name))return ['lounge','bench'];
    if(/办公|工位|工作室/.test(name))return ['office','desk'];
    if(/体验|互动|演示|餐|咖啡/.test(name))return ['demo','lounge','exhibit','bench'];
    if(/展厅|展陈|画廊|展览|美术/.test(name))return ['plinth','exhibit','plinth','bench'];
    if(/展销|展示|卖场|营业|商铺|零售|店面|商店|陈列/.test(name))return ['island','island','plinth','case'];
    return ['bench'];
  }

  // 在最长边的局部坐标系内排岛。外缘、凹角、墙和动线都作线段与外扩矩形的相交测试。
  function intersects([x,y],[X,Y],left,bottom,right,top){
    if(Math.max(x,X)<left||Math.min(x,X)>right||Math.max(y,Y)<bottom||Math.min(y,Y)>top)return false;
    const dx=X-x,dy=Y-y;
    return Math.abs(dx*(top+bottom-y-Y)-dy*(right+left-x-X))<=Math.abs(dx)*(top-bottom)+Math.abs(dy)*(right-left);
  }
  function inside(x,y,poly){
    let hit=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const [a,b]=poly[i],[u,v]=poly[j];
      if((b>y)!==(v>y)&&x<a+(u-a)*(y-b)/(v-b))hit=!hit;
    }
    return hit;
  }
  function place(room,scale,lines=[],walls=[]){
    if(!(scale>=.065)||!Number.isFinite(scale)||!room?.zone||room.ring.length<3)return [];
    const ring=room.ring,n=ring.length,set=program(room.name);
    let len=0,c=1,s=0,area=0,cx=0,cy=0;
    for(let j=0;j<n;j++){
      const [x,y]=ring[j],[X,Y]=ring[(j+1)%n],d=Math.hypot(X-x,Y-y);
      cx+=x/n;cy+=y/n;area+=x*Y-X*y;
      if(d>len){len=d;c=(X-x)/d;s=(Y-y)/d;}
    }
    if(c<0||c===0&&s<0){c=-c;s=-s;}
    const local=([x,y])=>[x*c+y*s,y*c-x*s],poly=ring.map(local);
    const xs=poly.map(p=>p[0]),ys=poly.map(p=>p[1]);
    const x0=Math.min(...xs),y0=Math.min(...ys),w=Math.max(...xs)-x0,h=Math.max(...ys)-y0;
    const front=set[0]==='desk'||set[0]==='till';
    const limit=front?1:Math.min(28,Math.ceil(Math.abs(area)/1000000));
    if(w<160||h<125||limit<1)return [];
    const blocked=[];
    for(const line of lines||[])for(let j=1;j<line.length;j++)blocked.push([local(line[j-1]),local(line[j]),68]);
    for(const wall of walls||[]){
      const a=local(wall.a),b=local(wall.b),dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);
      blocked.push([a,b,38+(wall.thicknessCm||12)/2]);
      if(l)for(const d of wall.doors||[]){
        const p=[a[0]+dx*d.offsetCm/l,a[1]+dy*d.offsetCm/l];
        blocked.push([p,p,d.widthCm+24]);
      }
    }
    const [wide,high]=[0,1].map(k=>(Math.max(...ring.map(p=>p[k]))-Math.min(...ring.map(p=>p[k])))*scale);
    const textW=Array.from(room.name).reduce((a,ch)=>a+(ch.charCodeAt(0)<128?7:12),12);
    const label=high>=35&&wide>=textW,showArea=label&&wide>=60&&high>=62;
    const halfW=(label?Math.max(showArea?58:0,textW)+6:26)/2/scale,halfH=(showArea?22:12)/scale;
    const pieces=[];
    function tryOne(x,y,index,margin){
      const X=x*c-y*s,Y=x*s+y*c;
      if(!inside(x,y,poly))return;
      for(let k=0;k<set.length;k++){
        const name=set[(index+k)%set.length],[W,H]=kits[name],u=W/2,v=H/2;
        if(Math.abs(X-cx)<halfW+Math.abs(c)*u+Math.abs(s)*v&&
           Math.abs(Y-cy)<halfH+Math.abs(c)*v+Math.abs(s)*u)continue;
        if(pieces.some(p=>Math.abs(p.a-x)<p.u+u+96&&Math.abs(p.b-y)<p.v+v+96))continue;
        const touches=(a,b,m)=>intersects(a,b,x-u-m,y-v-m,x+u+m,y+v+m);
        if(poly.some((a,j)=>touches(a,poly[(j+1)%n],margin))||blocked.some(([a,b,m])=>touches(a,b,m)))continue;
        pieces.push({a:x,b:y,x:X,y:Y,c,s,u,v,name});return;
      }
    }
    // 大厅保留疏朗的中轴，较窄的店面尝试两端，空间不足时省略家具。
    const nx=Math.max(1,Math.min(8,Math.round(w/460))),ny=Math.max(1,Math.min(8,Math.round(h/380)));
    const cells=[];
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)cells.push([i,j]);
    cells.sort(([a,b],[x,y])=>(a+b)%2-(x+y)%2);
    for(const [i,j] of cells){
      tryOne(x0+(i+.5)*w/nx,y0+(j+.5)*h/ny,i+2*j,60);
      if(pieces.length>=limit)break;
    }
    if(!pieces.length)for(const name of set){
      const [W,H]=kits[name],inset=name==='pos'?24:36,a=W/2+inset,b=H/2+inset,k=set.indexOf(name);
      for(const [x,y] of [[a,h/2],[w-a,h/2],[w/2,h-b],[w/2,b],[a,h-b],[w-a,b]]){
        tryOne(x0+x,y0+y,k,inset-4);
        if(pieces.length>=Math.min(limit,2))break;
      }
      if(pieces.length)break;
    }
    return pieces;
  }
  function draw(room,scale,selected,showFurniture,lines,walls){
    if(!Object.hasOwn(types,room.zone)||!(scale>0)||!Number.isFinite(scale))return '';
    const type=types[room.zone],u=1/scale,points=room.ring.map(([x,y])=>x+','+(-y)).join(' ');
    const fill=room.zone==='outline'?'transparent':'url(#ipFloor-'+room.zone+')';
    let out='<g data-ip-label="'+esc(room.id)+'" data-ip-zone="'+room.zone+'"><title>'+esc(room.name)+' · 灰空间 · '+type.name+'</title>'+
      '<polygon points="'+points+'" fill="'+fill+'" stroke="'+(selected?'#866200':type.ink)+'" stroke-opacity="'+(selected?1:.76)+
      '" stroke-width="'+fmt((selected?1.9:.95)*u)+'" stroke-dasharray="'+fmt(6*u)+' '+fmt(5*u)+'" stroke-linejoin="round"/>';
    if(selected)out+='<path d="M'+points+'Z" fill="#ffdc00" opacity=".24"/>';
    const items=showFurniture?place(room,scale,lines,walls):[];
    if(items.length)out+='<g data-ip-furniture="" pointer-events="none" aria-hidden="true" transform="scale(1 -1)" stroke="#546d70" fill="'+
      paper+'" stroke-width="'+fmt(Math.max(.6,.95*u))+'" stroke-linejoin="round" stroke-linecap="round" opacity=".8">'+
      items.map(b=>'<g data-ip-symbol="'+b.name+'" transform="translate('+fmt(b.x)+' '+fmt(b.y)+') rotate('+
        fmt(Math.atan2(b.s,b.c)*180/Math.PI)+')">'+kits[b.name][2]+'</g>').join('')+'</g>';
    return out+'</g>';
  }
  return Object.freeze({types,defs,draw,place});
});
