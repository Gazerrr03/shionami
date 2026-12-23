// 当前街坊采用局部厘米坐标，朝上为北。三个视图共用求解器产出的宗地和轮廓。
export const planX = x => 68 + x * .08, planY = y => 450 - y * .08
export const fromPlan = (x,y) => [Math.round((x-68)/.08), Math.round((450-y)/.08)]
export const nameOf = key => key === 'zone-east' ? '东段' : '西段'
const rect=(x,y,w,h,fill,stroke='none',a='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" ${a}/>`;
const line=(x,y,X,Y,stroke,w=1,dash='')=>`<path d="M${x} ${y}L${X} ${Y}" stroke="${stroke}" stroke-width="${w}" stroke-dasharray="${dash}" fill="none"/>`;
const txt=(x,y,t,size=15,fill='#40584d',w=500)=>`<text x="${x}" y="${y}" fill="${fill}" text-anchor="middle" font-size="${size}" font-weight="${w}">${t}</text>`;
const dot=(x,y,r,c,b='none')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${b}"/>`;
const tree=(x,y,r=13)=>'<g data-scene-layer="greenery">'+dot(x+3,y+4,r,'#465e391f')+dot(x,y,r,'#cdd8c1','#82a07c')+dot(x-2,y-2,r*.69,'#c3d1af')+dot(x,y,1.9,'#6b8b70')+'</g>';
function label(x,y,name,color='#1d1f20',width=125){
 return rect(x-width/2,y-18,width,30,color,'none','rx="0"')+txt(x,y+3,name,14,'white',600)
}
function handle(x,y,k){
 return `<g data-drag="${k}">${dot(x,y,16,'#ffe300')}${dot(x,y,10,'#171819','#171819')}${line(x-4,y-2,x+4,y-2,'#fff',1.7)}${line(x-4,y+2,x+4,y+2,'#fff',1.7)}<circle class="draghit" cx="${x}" cy="${y}" r="18" fill="transparent"/></g>`
}
const defs=`<defs><pattern id="plot" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M16 0H0V16" stroke="#91a596" stroke-opacity=".29" fill="none"/></pattern><pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 10L10 0" stroke="#a19780" stroke-width="1.3"/></pattern><pattern id="walk" width="25" height="13" patternUnits="userSpaceOnUse"><path d="M25 0H0V13" stroke="#bdc2b6" fill="none"/></pattern></defs>`;
// 河岸样区的直路与地界一起投影，车行带和两侧人行带直接取自原道路系统。
function street(road){
 if(!road)return ''
 const path=poly=>poly.map(([x,y])=>[planX(x),planY(y)].join(',')).join(' ')
 const fill=(points,color,stroke='none')=>`<polygon points="${path(points)}" fill="${color}" stroke="${stroke}"/>`
 const [a,b]=[road.aCm,road.bCm],cy=planY(a[1]),cx=planX((a[0]+b[0])/2)
 if(!road.outerCm){
  // 兼容尚未重启的首版服务。用原始断面宽度标示中心线，精确边界由路网模块返回。
  return '<g data-road="edge-main">'+line(planX(a[0]),cy,planX(b[0]),cy,'#dfdfd3',
   (road.carriagewayCm+road.sidewalkLeftCm+road.sidewalkRightCm)*.08)+
   line(planX(a[0]),cy,planX(b[0]),cy,'#b7bcbe',road.carriagewayCm*.08)+
   txt(cx,cy+6,'沿 河 路',17,'#485d56',600)+'</g>'
 }
 const y1=Math.min(...road.outerCm.map(([,y])=>planY(y)))
 const y2=Math.max(...road.outerCm.map(([,y])=>planY(y)))
 const w=road.carriagewayCm*.08
 let s=rect(-400,y1,1800,y2-y1,'#dfdfd3')+rect(-400,cy-w/2,1800,w,'#b7bcbe')
 s+='<g data-road="edge-main">'+fill(road.outerCm,'#dfdfd3','#a1aea2')+fill(road.outerCm,'url(#walk)')+
  fill(road.roadCm,'#b7bcbe','#7e8c84')+line(planX(a[0]),cy,planX(b[0]),cy,'white',2,'24 14')
 return s+rect(cx-85,cy-16,170,33,'#b7bcbe')+txt(cx,cy+6,'沿 河 路',17,'#485d56',600)+'</g>'
}
function context(road,network){
 // 工作区可跨越原河岸样区。底网覆盖可平移范围，河道保留原岸线，两端按已有底图范围渐隐。
 const extent=network||!road?[-360000,-360000,720000,720000]:[-800,-620,2600,2000]
 let s='<g data-scene-layer="ground">'+rect(...extent,'#f6f7f7')+rect(...extent,'url(#plot)')+'</g>'
 if(!road)return s
 if(network){
  const gradient=(id,color)=>'<linearGradient id="'+id+'">'+[0,.13,.87,1].map(t=>'<stop offset="'+t+'" stop-color="'+color+'" stop-opacity="'+(t===0||t===1?0:1)+'"/>').join('')+'</linearGradient>'
  s+='<defs>'+gradient('reach','#b8d0d5')+gradient('bank','#6aa1a1')+'</defs>'
  s+='<path d="M-500 -96C-114 -72 328 21 720 -14S1190 -44 1500 14V165Q1110 145 842 142L153 142Q60 142 -500 40Z" fill="url(#reach)" stroke="url(#bank)" stroke-width="3"/>'
 }else s+='<path d="M-500 -500H1500V165Q1110 145 842 142L153 142Q60 142 -500 40Z" fill="#b8d0d5" stroke="#6aa1a1" stroke-width="4"/>'
 for(let i=0;i<38;i++){let x=(i*181)%1080-38,y=6+(i*47)%111;s+=line(x,y,x+17+i%6*5,y,'#deefeb',1.6)}
 s+=txt(492,82,'青 川 河',23,'#477b84',600)+txt(558,82,'→',20,'#477b84');
 s+=rect(-150,149,1300,75,'#dfe6d1')+rect(-150,174,1300,27,'#f8f5e9','#bac7af')+rect(-150,174,1300,27,'url(#walk)');
 for(let i=0;i<18;i++){let x=13+i*58;if(x<482||x>566)s+=tree(x,158,11+(i%3))}s+=rect(500,195,48,40,'#f8f5e9')+txt(293,193,'滨 水 步 道',14);
 if(!network){
 s+=street(road)
 for (let x of [95,176,249,323,411,477,581,656,743,825,908])s+=tree(x,467,10)+tree(x+24,566,11);
 for(let i=0;i<15;i++){let x=8+i*70;s+=rect(x,592+i%3*6,63,180,'#d4d8cc','#a5ae9e')+line(x+7,609+i%3*6,x+56,609+i%3*6,'#b4bcaf',2)}
 for(let x of [0,940])s+=rect(x,226,60,224,'#d5dad1')+line(x+30,226,x+30,449,'white',1.6,'12 9');
 }
 s+='<g data-protect="老铺">' +rect(68,226,144,224,'#e7e2d5','#a49d89')+rect(68,226,144,224,'url(#hatch)')+rect(82,268,112,55,'#c5c2b4','#7b8174')+rect(82,323,32,36,'#c5c2b4','#7b8174')+rect(82,359,112,76,'#d0ccb9','#7b8174')+line(82,397,194,397,'#93917f',2)+label(140,397,'老铺 · 锁定','#6d695a',104)+tree(166,341,14);
 s+='</g><g data-protect="通河巷">'+rect(500,226,48,224,'#faf7eb','#b4b5a5')+rect(500,226,48,224,'url(#walk)')+line(524,449,524,205,'#333637',2.5,'6 6')+'<path d="M515 217l9-13 9 13" stroke="#333637" stroke-width="3" fill="none"/>'+rect(512,263,24,137,'#faf7eb')+`<g transform="rotate(-90 524 332)">${txt(524,337,'通河巷  ·  6 m',15,'#313336',600)}</g>`;
 s+='</g><path d="M956 96l10-40 10 40-10-6Z" fill="#386866"/>'+txt(966,48,'N',15,'#386866',600);
 s+=line(76,98,236,98,'#396867',3)+line(76,94,76,102,'#396867',2)+line(236,94,236,102,'#396867',2)+txt(156,89,'20 m',14,'#396867');
 return s
}
function facade(x,y,w,p,wall,edge){
 const ground=(p.groundHeightCm??420)*.08, upper=(p.upperHeightCm??330)*.08
 const h=ground+upper*(p.floors-1)
 let s=rect(x,y-h,w,h,wall,edge)+rect(x+4,y-ground+4,w-8,ground-4,'#455a54',edge);
 const cols=Math.max(2,Math.floor(w/21));
 for(let i=0;i<cols;i++)s+=rect(x+7+i*(w-10)/cols,y-26,(w-10)/cols-4,22,i===0?'#28423e':'#a4bab1');
 for(let f=1;f<p.floors;f++){
   let yy=y-ground-upper*f;
   s+=line(x,yy+upper,x+w,yy+upper,edge,.7);
   for(let i=0;i<cols;i++){let xx=x+5+i*(w-6)/cols;s+=rect(xx,yy+5,(w-6)/cols-4,15,'#51655f',edge)+line(xx+2,yy+7,xx+2,yy+17,'#b3c3bb',1.1)}
 }
 return s+rect(x-1,y-h-3,w+2,4,edge)
}

function elevation(){
 let s=rect(-500,-450,2000,1700,'url(#plot)')+rect(-500,437,2000,29,'#cad1c5')+line(-300,436,1300,436,'#262829',3)
 for(let y=402.4,i=1;i<=8;i++,y-=26.4)
  s+=line(63,y,949,y,'#bbc7bb',1,'4 4')+txt(32,y+5,'+'+(4.2+3.3*(i-1)).toFixed(1),14)
 return s+txt(39,188,'米',14)+txt(500,97,'沿 河 路    /    南 立 面',22,'#547467',600)+
   txt(500,129,'首层 4.2 m    ·    标准层 3.3 m',15)+
   '<g data-protect="老铺">'+facade(78,436,122,{floors:2},'#c7c8b9','#747867')+label(141,499,'老铺 · 锁定','#6d695a',105)+'</g>'+
   txt(524,474,'巷',15)+txt(524,493,'6 m',13)
}

// 水平投影与竖向挤出分离，遮挡由远到近绘制。
function volume(x,y,w,d,rules,color,edge,shade){
 const h=(rules.groundHeightCm+(rules.floors-1)*rules.upperHeightCm)*.08
 const wallY=.61*y+188, pointX=x+(.36*(y-338))
 const roofY=wallY-h
 const side=`<path d="M${pointX} ${wallY}l${-.36*d} ${-.61*d}v${-h}l${.36*d} ${.61*d}Z" fill="${shade}" stroke="${edge}"/>`
 const roof=`<g transform="matrix(1 0 .36 .61 ${pointX} ${roofY})">`+
   rect(0,-d,w,d,color,edge)+rect(5,5-d,w-10,d-10,'none',shade,'stroke-width="2"')+
   rect(8,11-d,w*.44,18,shade,edge)+line(w-9,-d+10,w-9,-14,shade,1.4)+'</g>'
 return side+facade(pointX,wallY,w,rules,color,edge)+roof
}
function survey(points,split,pointer){
 const path=(pts,c,w)=>`<polyline points="${pts.map(([x,y])=>[planX(x),planY(y)].join(',')).join(' ')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/>`
 let s=path(points,'#fff',8)+path(points,'#135a9c',4)
 if(pointer&&points.length)s+=path([points.at(-1),pointer],'#135a9c',1.8)
 if(split)s+=path(split.rightCm,'#d86727',4)
 for(const [x,y] of points)s+=dot(planX(x),planY(y),5,'white','#135a9c')
 if(split){
  const [x,y]=split.pointCm, X=planX(x),Y=planY(y)
  s+=`<path d="M${X} ${Y-9}l9 9-9 9-9-9z" fill="#ffe300" stroke="#18191a" stroke-width="2"/>`+label(X,Y-22,`${(split.atCm/100).toFixed(2)} m`,'#175485',92)
 }
 return s
}
function parcelGroup(item,front,volumeView,rules,palette,selected){
 const [color,edge,shade]=palette
 const [[x0],[x1]]=item.parcelCm
 const x=planX(x0), w=(x1-x0)*.08
 const mark=selected===item.parcelId?'#145f97':edge
 let s=''
 if(!front){
  s+=rect(x,226,w,224,'transparent',mark,'stroke-width="1.25" stroke-dasharray="5 4"')
  if(!item.footprintCm)s+=txt(x+w/2,350,+((x1-x0)/100).toFixed(1)+'m',13,edge)
 }
 if(item.footprintCm){
  const [[a,b],,[c,d]]=item.footprintCm
  const X=planX(a),Y=planY(d), W=(c-a)*.08,H=(d-b)*.08
  if(front)s+=facade(X,436,W,rules,color,mark)
  else{
   s+=rect(X+5,Y+7,W,H,'#445a3629')+rect(X,Y,W,H,color,mark,'stroke-width="1.4" class="hit"')
   if(!volumeView){
    s+=rect(X+4,Y+5,W-8,H-11,'none',shade)+line(X+4,Y+H-14,X+W-4,Y+H-14,edge,1.2)
    s+=txt(X+W/2,Y+H/2+2,rules.floors+'F',16,mark,600)
    s+=`<path d="M${planX(item.doorCm[0])-5} ${Y+H+8}l5-7 5 7Z" fill="${mark}"/>`
    if(Y>291)s+=tree(X+W/2,Y-21,10)
   }
  }
 }
 if(item.parcelId===selected)s+=rect(x+2,front?209:228,w-4,front?227:220,'#008ae614','#1469a3','stroke-width="3"')
 return `<g data-item="${item.parcelId}">${s}</g>`
}
export function renderScene({project,road,view,zone,trial,comparing,tool,points=[],split,pointer,selected,network}){
 const front=view==='front', mass=view==='mass', preview=comparing?null:trial
 const areas=project.areas.filter(a=>a.kind==='lotGroup')
 if(mass)areas.reverse()
 let ground=front?elevation():context(road,network), top='',tags='',handles=''
 if(mass&&road)top+='<g data-protect="老铺">'+volume(82,435,112,76,{floors:2,groundHeightCm:420,upperHeightCm:330},'#d5d3bd','#797c69','#a6a88f')+'</g>'
 for(const area of areas){
  const key=area.id, hi=key===zone, pending=key===preview?.areaId
  const p=pending?preview:project.results[key], built=!!p?.metrics.buildingCount
  const [[x0],[x1]]=area.polygonCm, x=planX(x0),w=(x1-x0)*.08
  const palette=p?.issues?.length?['#f4c4a2','#932d12','#c16d44']:pending?['#e7e0ab','#49452d','#b9ad77']:['#a6cbbb','#315b4d','#769e8e']
  const accent=hi?'#17181a':'#849d8f'
  ground+=`<g data-area="${key}">`
  ground+=front?rect(x,201,w,235,hi?'#fff3a64d':'#f6f6ef33',accent,'stroke-dasharray="6 5"'):
    rect(x,226,w,224,hi?'#faf8df':'#f2f3ef')+rect(x,226,w,224,'url(#plot)')
  top+=`<g data-area="${key}">`
  const items=p?.generated||[]
  for(const item of mass?[...items].reverse():items){
   ground+=parcelGroup(item,front,mass,p.rules,palette,selected)
   if(mass&&item.footprintCm){
    const [[a,b],,[c,d]]=item.footprintCm
    top+=`<g data-item="${item.parcelId}">${volume(planX(a),planY(b),(c-a)*.08,(d-b)*.08,p.rules,palette[0],item.parcelId===selected?'#1469a3':palette[1],palette[2])}</g>`
   }
  }
  top+='</g>'
  if(!p||front&&!built)ground+=txt(x+w/2,front?376:349,p?'仅地界':comparing?'留白':area.locked?'已锁定':tool==='road'?'临街用地':'点选此段',17,'#688073')
  if(!front){
   if(area.locked)ground+=rect(x,226,w,224,'url(#hatch)','none','opacity=".5"')
   if(hi)ground+=rect(x+2,228,w-4,220,'none','#ffe300','stroke-width="6"')
   ground+=rect(x+1,227,w-2,222,'none',accent,`stroke-width="${hi?3:1.8}" stroke-dasharray="${hi?'none':'7 4'}"`)
  }
  ground+='</g>'
  const title=`${nameOf(key)}  ·  ${area.locked?'锁定':(x1-x0)/100+' m'}`
  tags+=`<g data-scene-layer="labels" data-area="${key}">${label(x+w/2+(mass?63:0),mass?506:front?499:250,title,hi?'#1d1f20':'#565e5c',119)}</g>`
  if(!comparing&&hi&&built&&tool==='building'&&!mass&&!area.locked)
   handles=front?handle(x+w/2,436-p.metrics.heightCm*.08-2,'floors'):handle(x+w/2,planY(p.generated[0].footprintCm[2][1]),'depthCm')
 }
 if(mass){
  const projectGround=body=>`<g transform="matrix(1 0 .36 .61 -121.68 188)">${body}</g>`
  // 滨河地块在新街坊北面。先画远景老铺，避免它覆盖近景高楼的屋顶。
  if(network?.includes('data-building-id=')){
   ground=projectGround(ground)+top+projectGround(network)
   if(!zone)tags=''
  }else ground=projectGround(ground+(network||''))+top
 }else if(!front&&network)ground+=network
 return defs+ground+tags+handles+(tool==='line'&&view==='plan'?survey(points,split,pointer):'')
}

// 仅在拖动期间标注待求解的边界，不以浏览器图形代替内核的最终结果。
export function guide(area,view,params,rule){
 if(view==='mass')return ''
 const [[a],[b]]=area.polygonCm, x=planX(a), w=(b-a)*.08
 const h=view==='front'?(rule.groundHeightCm+(params.floors-1)*rule.upperHeightCm):params.depthCm
 const y=view==='front'?436-h*.08:planY(params.streetSetbackCm+h)
 return rect(x,y,w,h*.08,'#ffe30025','#171819','pointer-events="none" stroke-width="2" stroke-dasharray="6 5"')+
   label(x+w/2,y-21,+(h/100).toFixed(2)+' m','#171819',78)+handle(x+w/2,y,view==='front'?'floors':'depthCm')
}
