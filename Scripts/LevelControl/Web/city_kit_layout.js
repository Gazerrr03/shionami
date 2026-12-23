/* 由同一份端面契约生成浏览器预览、UE 装配表和 Blender 复核数据。 */
(function (root, make) {
  if(typeof module!=='undefined'&&module.exports)
    module.exports=make(require('./city_kit.js'),require('./city_recipe.js'));
  else root.CityKitLayout=make(root.CityKit,root.CityRecipe);
})(typeof window==='undefined'?null:window,function(K,R){
  'use strict';
  const catalog=K.catalog(),kind='city_kit',round=n=>Math.round(n*1e6)/1e6||0;
  const finishes=Object.freeze({marso:['Marso · 独立 PBR','#FFFFFF'],...R.finishes});
  const finishStyle=k=>k==='marso'?{material:k,color:'#FFFFFF',accent:'#FFFFFF'}:R.style(k);
  const parts=new Map(catalog.parts.map(x=>[x.id,x])),examples=new Map(catalog.examples.map(x=>[x.id,x]));
  const vec=(x,y,yaw,origin)=>{
    const a=yaw*Math.PI/180,s=Math.sin(a),c=Math.cos(a);
    return [round(origin[0]+x*c-y*s),round(origin[1]+y*c+x*s)];
  };
  function hull(xy){
    const order=xy.sort(([a,b],[c,d])=>a-c||b-d);
    const walk=a=>{
      const h=[];
      for(const point of a){
        while(h.length>1) {
          const [x,y]=h.at(-2), [u,v]=h.at(-1);
          if((u-x)*(point[1]-y)-(v-y)*(point[0]-x)>1e-4)break;
          h.pop();
        }
        h.push(point);
      }
      return h.slice(0,-1);
    };
    return walk(order).concat(walk([...order].reverse()));
  }
  function vertices([,,shape,x,y,,w,d,,yaw]){
    const ring=[[-w/2,-d/2],[w/2,-d/2],[-w/2,d/2]];
    if(shape==='box')ring.push([w/2,d/2]);
    return ring.map(([a,b])=>vec(a,b,yaw,[x,y]));
  }
  // 沿弧和折角逐段求凸轮廓。雨棚只计入外包尺寸，避免把可走的街廊误当实墙。
  const rings=new Map();
  for(const part of catalog.parts){
    const chunks=new Map();
    for(const row of part.modules) {
      if(!row[11])continue;
      const side=part.family==='corner'?row[0].split('_')[0]:'body';
      if(!chunks.has(side))chunks.set(side,[]);
      chunks.get(side).push(...vertices(row));
    }
    rings.set(part.id,[...chunks.values()].map(hull));
  }
  function solve(sequence){
    if(!Array.isArray(sequence)||!sequence.length||sequence.length>80)throw Error('一个装配组支持 1–80 件');
    const asm=K.assemble(sequence);
    const pts=asm.modules.flatMap(vertices);
    const axes=[0,1].map(i=>pts.map(p=>p[i]));
    const center=axes.map(a=>round((Math.max(...a)+Math.min(...a))/2));
    const sizeCm=[...axes.map(a=>round(Math.max(...a)-Math.min(...a))),catalog.heightCm];
    if(Math.max(...sizeCm)>40000)throw Error('立面长度超过 400 m，请分组拼接');
    const local=([x,y])=>[round(x-center[0]),round(y-center[1])];
    const footprints=asm.placements.flatMap(p=>rings.get(p.id).map(r=>r.map(([x,y])=>local(vec(x,y,p.yaw,p.xyz)))));
    if(footprints.length>320)throw Error('转角段过多，请分组拼接');
    const modules=asm.modules.map(m=>m.map((v,i)=>i===3||i===4?round(v-center[i-3]):v));
    return {...asm,center,modules,sizeCm,footprints};
  }
  function component({id,sequence,example,positionCm=[0,0,0],yawDegrees=0,style={},name,prior,nightPercent=prior?.cityNight??52},solution){
    if(typeof id!=='string'||!id.length||id.length>96)throw Error('需要稳定装配 ID');
    if(example && sequence)throw Error('样例与自定序列只能选择一项');
    const preset=examples.get(example);
    sequence=sequence||preset?.sequence;
    const m=solution||solve(sequence),finish=style.material||'marso';
    const c={...prior,id,kind,cityVersion:1,editorGroup:prior?.editorGroup||'现代立面',
      editorLabel:(name||preset?.label||'立面拼装').trim().slice(0,42),positionCm:[...positionCm],yawDegrees,
      collision:prior?.collision??true,sizeCm:m.sizeCm,cityStyle:{...finishStyle(finish),...style},
      cityKit:{id:catalog.id,version:catalog.version,sequence:[...sequence]},cityNight:nightPercent,
      cityModules:JSON.stringify(m.modules),planFootprintsCm:m.footprints};
    delete c.elevationCm;
    checkFields(c);
    return c;
  }
  function checkFields(c){
    if('cityNight' in c&&(!Number.isInteger(c.cityNight)||c.cityNight<0||c.cityNight>100))throw Error('夜间亮窗比例须为 0–100 的整数');
    const s=c.cityStyle,k=c.cityKit;
    if(c.kind!==kind||c.cityVersion!==1||k?.id!==catalog.id||k.version!==catalog.version||!s||
       !Object.hasOwn(finishes,s.material)||s.material==='original'||![s.color,s.accent].every(v=>/^#[0-9a-f]{6}$/i.test(v))||
       !Array.isArray(c.positionCm)||c.positionCm.length!==3||!c.positionCm.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e6)||
       !Number.isFinite(c.yawDegrees??0)||Math.abs(c.yawDegrees??0)>360)
      throw Error('立面套件、饰面或位置无效');
  }
  function validate(c){
    checkFields(c);
    const m=solve(c.cityKit.sequence);
    if(JSON.stringify(m.modules)!==c.cityModules||JSON.stringify(m.sizeCm)!==JSON.stringify(c.sizeCm)||
       JSON.stringify(m.footprints)!==JSON.stringify(c.planFootprintsCm))
      throw Error('装配数据已变化，请在立面拼装中重新生成');
  }
  function data(){
    return {...catalog,parts:catalog.parts.map(p=>({...p,rings:rings.get(p.id)})),
      examples:catalog.examples.map(e=>{const a=K.assemble(e.sequence);
        return {...e,placements:a.placements,closed:a.closed,count:a.modules.length};})};
  }
  return Object.freeze({kind,finishes,finishStyle,catalog,parts,examples,solve,component,validate,data});
});
