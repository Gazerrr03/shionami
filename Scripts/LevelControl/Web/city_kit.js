/* Metro Facade v1 · Sensei 模块化立面。
 * 单位 cm，+X 沿墙前进，-Y 朝街。每件原点是入口接缝的墙厚中心、地面标高。
 * modules 使用 CityForm 的 [key,role,shape,x,y,z,w,d,h,yaw,floor,collision]。
 * 母件统一正比例，不靠镜像或缩放拼接。纯数据，无 DOM、网络或外部资源依赖。
 */
(function (root,factory) {
  'use strict';
  const api=factory();
  if (root) root.CityKit=api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})(typeof window!=='undefined'?window:null,function () {
  'use strict';
  const id='metro_facade', type='wall_360', H=360, half=10, maxModules=12000;
  const rad=a=>a*Math.PI/180, cos=a=>Math.cos(rad(a)), sin=a=>Math.sin(rad(a));
  const round=x=>Math.round(x*1e9)/1e9 || 0;
  const angle=a=>round(((a+180)%360+360)%360-180);
  const clone=value=>JSON.parse(JSON.stringify(value));
  function port(name,x,y,yaw) {
    return {id:name,xyz:[round(x),round(y),0],normal:[round(cos(yaw)),round(sin(yaw)),0],
            up:[0,0,1],type};
  }

  // 同一端面约定约束所有尺寸及样式变化。末端件仅有入口。
  function part(key,label,family,out,make,extra={}) {
    const modules=[],ports=[port('in',0,0,180)];
    if (out) ports.push(port('out',...out));
    function emit(name,role,shape,x,y,w,d,z0,z1,yaw,hit) {
      if (!(w>.2 && d>.2 && z1-z0>.2 && z0>=0 && z1<=H))
        throw Error('构件尺寸异常 '+key+'/'+name);
      modules.push([name,role,shape,round(x),round(y),round((z0+z1)/2),
        round(w),round(d),round(z1-z0),angle(yaw),1,hit]);
    }
    function box(name,role,x0,x1,y0,y1,z0,z1,hit=true) {
      emit(name,role,'box',(x0+x1)/2,(y0+y1)/2,x1-x0,y1-y0,z0,z1,0,hit);
    }
    make(box,emit);
    return {id:key,master:id+'_kit_'+key+'_v01',label,family,modules,ports,...extra};
  }

  function solid(width) {
    return part('wall_'+width,width/100+' m 实墙','wall',[width,0,0],box=>{
      box('base','base',0,width,-half,half,0,36);
      box('body','wall',0,width,-half,half,36,H);
      // 接口两端留出净边。装饰缝和压顶只接触外露面。
      box('toe','frame',5,width-5,-13,-10,29,34,false);
      box('reveal','trim',5,width-5,-15,-10,314,320,false);
      for (let x=100; x<width; x+=100)
        box('joint_'+x,'frame',x-1,x+1,-11,-10,36,314,false);
    });
  }

  function windowBay(style,label,sill,head,count,jamb,post,crossbars) {
    return part(style+'_400',label,'window',[400,0,0],box=>{
      const tall=style==='tall', curtain=style==='curtain';
      const w=(400-jamb*2-post*(count-1))/count;
      box('base','base',0,400,-10,10,0,sill);
      box('head','wall',0,400,-10,10,head,H);
      box('jamb_l','wall',0,jamb,-10,10,sill,head);
      box('jamb_r','wall',400-jamb,400,-10,10,sill,head);
      box('sill','trim',jamb-4,404-jamb,-18,-10,sill-6,sill,false);
      box('hood','frame',jamb-4,404-jamb,-22,-10,head,head+7,false);
      for (let i=0;i<count;i++) {
        const k='bay_'+i+'_', a=jamb+i*(w+post), b=a+w;
        if (i) {
          box(k+'post',tall?'wall':'frame',a-post,a,tall?-10:-8,tall?10:6,sill,head);
          if (curtain||tall) {
            const x=a-post/2;
            box(k+'fin','trim',x-2,x+2,-19,tall?-10:-8,sill,head,false);
          }
        }
        // 玻璃完整连片，横梃只贴外侧，既不穿出也不多算碰撞。
        box(k+'glass','glass',a,b,-3,1,sill,head);
        for (let j=0;j<crossbars.length;j++) {
          const z=crossbars[j];
          box(k+'rail_'+j,'frame',a,b,-9,-3,z-2.5,z+2.5,false);
        }
      }
    },{opening:{sillCm:sill,headCm:head,panes:count}});
  }

  function shop() {
    return part('shop_400','4 m 沿街商铺 · 双开门洞','entry',[400,0,0],box=>{
      box('lintel','base',0,400,-10,10,280,H);
      box('beam','door',110,290,-10,10,250,280);
      box('marquee','sign',12,388,-18,-10,290,350,false);
      box('strip','light',20,380,-20,-18,295,300,false);
      box('canopy','trim',66,334,-106,-10,269,280,false);
      box('lip','frame',66,334,-111,-106,266,280,false);
      box('downlight','light',74,326,-99,-93,266,269,false);
      for (const right of [false,true]) {
        const k=right?'r_':'l_';
        const put=(key,role,a,b,y0,y1,z0,z1,hit=true)=>
          box(k+key,role,right?400-b:a,right?400-a:b,y0,y1,z0,z1,hit);
        put('jamb','base',0,12,-10,10,0,280);
        put('plinth','base',12,100,-10,10,0,23);
        put('display','glass',12,100,-4,1,23,280);
        put('rail','frame',12,100,-10,-4,218,224,false);
        put('cove','light',14,98,1,6,266,273,false);
        put('portal','door',100,110,-10,10,0,280);
        put('light','light',103,107,-13,-10,26,232,false);
      }
    },{door:{offsetCm:200,widthCm:180,heightCm:250}});
  }

  function doorway() {
    return part('door_200','2 m 单元入口 · 亮窗','entry',[200,0,0],box=>{
      box('head','wall',0,200,-10,10,306,H);
      box('transom','glass',40,160,-3,1,246,306);
      box('beam','door',40,160,-13,10,238,246);
      for (const x of [0,168]) box('side_'+x,'wall',x,x+32,-10,10,0,306);
      for (const x of [32,160]) box('post_'+x,'door',x,x+8,-13,10,0,306);
      box('hood','trim',24,176,-45,-10,306,314,false);
      box('address','accent',174,193,-13,-10,127,167,false);
      box('sconce','light',177,190,-15,-13,157,164,false);
    },{door:{offsetCm:100,widthCm:120,heightCm:238}});
  }

  function pier() {
    return part('pier_100','1 m 竖肋壁柱','trim',[100,0,0],box=>{
      box('core','wall',0,100,-10,10,0,H);
      box('base','base',10,90,-23,-10,0,40);
      box('crown','trim',10,90,-23,-10,320,342,false);
      for (const x of [22,47,72]) box('fin_'+x,'frame',x,x+6,-20,-10,40,320,false);
    });
  }

  function endCap() {
    return part('end_50','0.5 m 末端收口','end',null,box=>{
      box('wall','wall',0,44,-10,10,0,H);
      box('cap','frame',44,50,-13,13,0,H);
      box('edge','trim',39,44,-13,-10,0,H,false);
    });
  }

  // 以中心线、两端的半折角和剖面厚度求真斜接。梯形是一个矩形和两个直角楔。
  // 正厚度向内，外表面较长。各面只在公共边界接触，不用相交盒子盖缝。
  function strip(emit,key,x,y,yaw,length,left,right) {
    const u=cos(yaw),v=sin(yaw);
    function place(name,role,shape,t,s,w,d,z0,z1,roll,hit) {
      emit(key+name,role,shape,x+t*u-s*v,y+t*v+s*u,w,d,z0,z1,yaw+roll,hit);
    }
    return (name,role,outer,inner,z0,z1)=>{
      const a=outer*Math.tan(rad(left)), b=inner*Math.tan(rad(left));
      const c=length-inner*Math.tan(rad(right)), d=length-outer*Math.tan(rad(right));
      const s=(outer+inner)/2, depth=inner-outer;
      place(name,role,'box',(b+c)/2,s,c-b,depth,z0,z1,0,true);
      // wedge 局部直角在 (-X,-Y)，左端绕 Z 旋转 90°，交换平面两轴。
      if (left) place(name+'_l',role,'wedge',(a+b)/2,s,depth,b-a,z0,z1,90,true);
      if (right) place(name+'_r',role,'wedge',(c+d)/2,s,d-c,depth,z0,z1,0,true);
    };
  }

  function roundCorner() {
    const R=200, n=16, arc=90/n, span=2*R*sin(arc/2);
    return part('round_r200','R2 m 圆弧转角 · 90°','corner',[R,R,90],(_,emit)=>{
      for (let i=0;i<n;i++) {
        const a=i*arc;
        const make=strip(emit,'c'+i+'_',R*sin(a),R*(1-cos(a)),a+arc/2,span,arc/2,arc/2);
        // 弦与半径垂直距离修正，使内外半径在每一个节点都恰为 190、210。
        const d=half*cos(arc/2), g=3*cos(arc/2);
        if (i===0 || i===n-1) make('return','wall',-d,d,0,H);
        else {
          make('sill','base',-d,d,0,60);
          make('head','wall',-d,d,304,H);
          if (i===5 || i===10) make('post','frame',-d,d,60,304);
          else make('pane','glass',-g,g,60,304);
        }
      }
    },{radiusCm:R,segments:n,turnDeg:90});
  }

  function chamfer() {
    return part('chamfer_200','2 m 转角 · 45° 斜面','corner',[200,200,90],(_,emit)=>{
      strip(emit,'start_',0,0,0,50,0,22.5)('wall','wall',-10,10,0,H);
      const mid=strip(emit,'diag_',50,0,45,150*Math.SQRT2,22.5,22.5);
      mid('sill','base',-10,10,0,60);
      mid('glass','glass',-3,3,60,304);
      mid('head','wall',-10,10,304,H);
      strip(emit,'end_',200,150,90,50,22.5,0)('wall','wall',-10,10,0,H);
    },{cutCm:150,turnDeg:90});
  }

  function turn45() {
    return part('turn_45','45° 转向接头','corner',[100,50,45],(_,emit)=>{
      const a=strip(emit,'lead_',0,0,0,50,0,22.5);
      const b=strip(emit,'tail_',50,0,45,50*Math.SQRT2,22.5,0);
      for (const make of [a,b]) {
        make('base','base',-10,10,0,36);
        make('wall','wall',-10,10,36,314);
        make('trim','trim',-10,10,314,320);
        make('head','wall',-10,10,320,H);
      }
    },{turnDeg:45});
  }

  const parts=[
    solid(100),solid(200),solid(400),
    windowBay('ribbon','4 m 横向带窗',128,278,3,25,6,[]),
    windowBay('tall','4 m 竖向长窗',48,314,3,42,38,[264]),
    windowBay('grid','4 m 格栅窗',78,298,4,28,8,[154,226]),
    windowBay('curtain','4 m 玻璃幕窗',22,336,4,16,8,[263]),
    shop(),doorway(),pier(),roundCorner(),chamfer(),turn45(),endCap()
  ];
  const examples=[
    {id:'straight_run',label:'连续开间',sequence:[
      'wall_100','grid_400','wall_200','tall_400','pier_100','ribbon_400','wall_400','end_50']},
    {id:'corner_shop',label:'街角商铺',sequence:[
      'pier_100','shop_400','round_r200','curtain_400','door_200','wall_100','end_50']},
    {id:'commercial_street',label:'折角商业街',sequence:[
      'wall_200','ribbon_400','shop_400','pier_100','chamfer_200','curtain_400','shop_400',
      'turn_45','tall_400','door_200','grid_400','end_50']},
    {id:'return_court',label:'围合庭院',sequence:[
      'shop_400','grid_400','round_r200','wall_200','door_200','chamfer_200',
      'ribbon_400','curtain_400','round_r200','wall_400','chamfer_200']}
  ];
  const byId=new Map(parts.map(p=>[p.id,p]));
  function catalog() {
    return clone({id,version:1,unit:'cm',heightCm:H,thicknessCm:half*2,parts,examples});
  }

  const eps=1e-6;
  function place([x,y,z],base,yaw) {
    return [round(base[0]+x*cos(yaw)-y*sin(yaw)),
            round(base[1]+x*sin(yaw)+y*cos(yaw)),round(base[2]+z)];
  }
  function direction(port) {
    const [x,y,z]=port.normal;
    if (port.type!==type || z!==0 || Math.abs(Math.hypot(x,y)-1)>eps ||
        port.up[0]!==0 || port.up[1]!==0 || port.up[2]!==1)
      throw Error('立面接口法向、类型或上方向不匹配');
    return round(Math.atan2(y,x)*180/Math.PI);
  }

  // 外包矩形先排除普通直排，再对候选棱柱检验所有边的分离轴。
  function prism([,,shape,x,y,z,w,d,h,yaw]) {
    const local=[[-w/2,-d/2],[w/2,-d/2],[-w/2,d/2]];
    if (shape==='box') local.splice(2,0,[w/2,d/2]);
    const ring=local.map(([a,b])=>[x+a*cos(yaw)-b*sin(yaw),y+a*sin(yaw)+b*cos(yaw)]);
    return {ring,low:z-h/2,high:z+h/2};
  }
  function separated(a,b) {
    return a.some(([x,y],i)=>{
      const [u,v]=a[(i+1)%a.length], tol=eps*Math.hypot(u-x,v-y);
      return b.every(([s,t])=>(u-x)*(t-y)-(v-y)*(s-x)<=tol);
    });
  }
  function bounds(block) {
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    for (const p of block) for (const [x,y] of p.ring) {
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    return {block,x0,x1,y0,y1};
  }
  function intersect(a,b) {
    if (a.x0>=b.x1-eps || b.x0>=a.x1-eps || a.y0>=b.y1-eps || b.y0>=a.y1-eps) return false;
    return a.block.some(u=>b.block.some(v=>
      u.low<v.high-eps && v.low<u.high-eps && !separated(u.ring,v.ring) && !separated(v.ring,u.ring)));
  }

  function assemble(sequence) {
    if (!Array.isArray(sequence) || !sequence.length) throw Error('请选择至少一个立面构件');
    const modules=[],placements=[],occupied=[],counts=new Map();
    const first=port('in',0,0,180);
    let out=port('out',0,0,0),closed=false;
    for (const id of sequence) {
      if (!out || closed) throw Error('末端收口或闭环之后不能再接续构件');
      const part=byId.get(id);
      if (!part) throw Error('未知立面构件，序号 '+(placements.length+1));
      if (modules.length+part.modules.length>maxModules) throw Error('立面装配超过 12000 个模块');
      const [input,output]=part.ports;
      if (input.id!=='in' || input.type!==out.type || (output && output.id!=='out'))
        throw Error('入口与出口不兼容 '+id);
      const yaw=round((direction(out)+180-direction(input)+360)%360);
      const xyz=place(input.xyz.map(n=>-n),out.xyz,yaw);
      const n=1+(counts.get(id)||0);
      counts.set(id,n);
      const world=part.modules.map(([key,role,shape,x,y,z,w,d,h,local,floor,hit])=>[
        id+'_'+n+'_'+key,role,shape,...place([x,y,z],xyz,yaw),w,d,h,angle(yaw+local),floor,hit]);
      const block=bounds(world.map(prism));
      const index=occupied.findIndex(other=>intersect(block,other));
      if (index>=0) throw Error('立面发生交叉 '+id+' 与第 '+(index+1)+' 件 '+placements[index].id);
      occupied.push(block);
      modules.push(...world);
      placements.push({id,xyz,yaw});
      out=null;
      if (output) {
        const [x,y]=place(output.xyz,xyz,yaw);
        out=port('out',x,y,yaw+direction(output));
        closed=Math.hypot(x,y)<eps && Math.abs(out.normal[0]-1)<eps;
      }
    }
    return {modules,placements,closed,ports:closed?[]:out?[first,out]:[first]};
  }

  return Object.freeze({catalog,assemble});
});
