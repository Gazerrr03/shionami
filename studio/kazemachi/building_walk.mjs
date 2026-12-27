// Replay the engine's actual collision paths in both directions, in metres.
// A floor endpoint is accepted only when it is supported, with full headroom.
// Do not snap a failed interaction to the nearest free cell.
import { readFileSync, writeFileSync } from 'node:fs'
import { cityWalk, entrance } from '../engine/city-walk.mjs'
import { segment } from '../engine/city-path.mjs'
import { elevators } from '../engine/city-elevator.mjs'
import { seating } from '../engine/city-cinema.mjs'

const [root='.work/kaze/town',out] = process.argv.slice(2)
const read = name => JSON.parse(readFileSync(root+'/'+name+'.json','utf8'))
const w=read('world'), nav=read('navigation'), walk=cityWalk(w,nav)
const gaps = {}, counts={}, failures=[], measurements={}
const pspace=(h,x,y,z=.121)=>{
  let [u,v,t]=h.center??h.origin
  const c=Math.cos(h.yaw),s=Math.sin(h.yaw)
  return [u+c*x-s*y,t+z,-v-s*x-c*y]
}
function stat(tag,id,ok,detail) {
  const q = counts[tag]??=[0,0]
  q[1]++
  if(ok) q[0]++
  else failures.push([tag,id,detail])
  return !!ok
}
function supported(p, model=walk){
  const y=model.ground(p[0],p[2],p[1])
  return y==null||Math.abs(y-p[1])>.224?null:[p[0],y,p[2]]
}
function replay(points,model=walk){
  if(!points?.length)return false
  let feet=supported(points[0],model)
  if(!feet)return false
  for(let dir of [points.slice(1),points.slice(0,-1).reverse()])for(let q of dir){
    feet=model.move(feet,q[0]-feet[0],q[2]-feet[2])
    if(Math.hypot(feet[0]-q[0],feet[2]-q[2])>.004||Math.abs(feet[1]-q[1])>.225)return false
  }
  return true
}
function route(a,b,model=walk,cell=.158,budget=4300){
  const p=supported(a,model),q=supported(b,model)
  if(!p||!q)return
  const trial=segment(model,p,q,cell,budget)
  if(replay(trial,model))return trial
}
const length=line=>line.slice(1).reduce((sum,p,i)=>sum+Math.hypot(...p.map((x,j)=>x-line[i][j])),0)
const site=kind=>w.precincts.find(q=>q.kind===kind)
function publicRooms(){
  for(const kind of ['elementary','school']){
    const h=site(kind),high=kind==='school',x=high?2.71:-.452,width=high?42.633:39.348
    for(let i=0;i<(high?4:3);++i){
      const p=(u,v)=>pspace(h,x+u,v,.121+3.731*i)
      for(const s of [-1,1])for(let j=0;j<2;j++){
        const id=[h.id,i+1,s,j],cx=s*(.154+.215*j)*width,inner=cx-s*width*.086
        const a=p(0,10.47),b=p(inner,7.05)
        let clear=0
        for(let n=-400;n<=400;n++){
          const dx=n*.01
          if(Math.abs(dx)>width*.102)continue
          if(replay([p(cx+dx,9.38),p(cx+dx,8.135)]))clear++
        }
        gaps[id]=clear
        const hall=route(a,b,walk,.135,8400)
        stat('P01/class',id,hall,clear)
        for(let r=0;r<4;r++)for(let c=-2;c<=2;c++){
          const seat=p(cx+c*1.149-s*.575,2.174+r*1.359-.41)
          stat('P01/desk',[...id,r,c],hall&&(route(b,seat,walk,.105,3800)||route(b,p(cx+c*1.149+s*.575,2.174+r*1.359-.41),walk,.105,3800)))
        }
      }
    }
  }
  const bath=site('onsen'),b=(u,v)=>pspace(bath,u-1.52,v-2.146)
  const sample=(n,f)=>{let ok=0;for(let i=0;i<n;i++)if(supported(f(i)))ok++;return ok}
  gaps.onsen=sample(6437,i=>b(-16.09+i*.005,6.821))
  for(const s of [-1,1])for(const v of [3.432,6.384,9.336,12.288]){
    const a=b(0,.3),q=b(s*v,8.075)
    stat('P02/pool',s*v,gaps.onsen&&route(a,q,walk,.155,13000))
  }
  const clinic=site('clinic'), c=(x,y,z)=>pspace(clinic,x,y,z)
  gaps.ambulance=sample(101,i=>c(17.831+(i-50)*.0529,-.106,.012))
  stat('P03/unload',clinic.id,replay([c(17.831,-3,.012),c(17.831,3)]))
  stat('P03/triage',clinic.id,route(c(17.831,3),c(10,10.8),walk,.139,9200))
  for(let f=1;f<=2;f++)for(const s of [-1,1])for(let i=0;i<2;++i)for(const dx of [-1.34,1.34]){
    const z=.121+3.816*f
    stat('P03/bed',[f,s,i,dx],route(c(.6,11.04,z),c(-3.418+s*(6.079+i*6.711)+dx,3.93,z),walk,.149,12000))
  }
  const cinema=site('cinema')
  for(let i=0;i<10;i++)for(const s of [-1,1]){
    const z=.128+.147*(9-i),y=3.371+1.199*i
    const p=(dx,dy)=>pspace(cinema,1+s*dx,y+dy,z)
    let passed=0
    for(let k=0;k<28;k++){
      const d=.465+k*.0105
      if(replay([p(8.46,d),p(9.48,d)]))passed++
    }
    gaps['cinema/'+i+'/'+s]=passed
    stat('P04/end',[i,s],passed>0)
    for(let j=0;j<11;j++){
      const pos=p(1.306+.666*j,.543)
      stat('P04/row',[i,s,j],replay([p(.36,.543),pos,p(9.48,.543)]))
    }
  }
  const seats=seating(w)
  for(const q of seats.seats.filter(q=>q.cinema)){
    const u=seats.take(q,w.views[0],16/9)
    stat('P04/sit',q.position,u.position.every(Number.isFinite)&&seats.leave()===w.views[0])
  }
}

function liftTests(){
  const sim=elevators(w)
  for(const h of w.precincts.filter(x=>x.elevator)){
    const {door,rise,count}=h.elevator
    const p=(x,y,i)=>pspace({origin:door,yaw:h.yaw},x,y,i*rise)
    const aid=h.kind==='clinic'?'P03':'P01'
    for(let i=1;i<count;i++){
      for(const [f,g] of [[0,i],[i,0]]){
        let feet=p(1.71,0,f)
        let ok=replay([p(-1.125,0,f),feet])&&sim.start(g,feet),u
        if(ok)while((u=sim.tick(1/50))){
          if(Math.abs(u.feet[1]-feet[1])>.092)ok=false
          feet=u.feet
        }
        stat(aid+'/lift',[h.id,f,g],ok&&Math.abs(feet[1]-p(0,0,g)[1])<.004&&replay([feet,p(-1.125,0,g)]))
      }
    }
    for(let i=0;i<count;i++){
      if(h.kind==='clinic'){
        const c=(x,y)=>pspace(h,x,y,.121+i*rise)
        stat('P03/lobby',i,route(i?c(.6,11.04):c(10,10.8),p(1.68,0,i),walk,.157,13000))
      }else{
        const school=h.kind==='school'
        const c=(x,y)=>pspace(h,(school?2.71:-.452)+x,y,.121+i*rise)
        const a=c(0,10.47)
        stat('P01/lobby',[h.id,i],route(a,p(1.66,0,i),walk,.151,12000))
        for(const s of [-1,1]){
          const entry=c(13.893*s-(s>0?.71:0)+1.462,12.243)
          stat('P01/annex',[h.id,i,s],route(a,entry,walk,.151,12000),walk.obstruction(...entry)?.id)
          for(let j=0;j<2;j++){
            const x=s*(7.31+2.073*j)+.39
            const q=c(x,12.132)
            stat('P01/toilet',[h.id,i,s,j],route(a,q,walk,.15,9200),walk.obstruction(...q)?.id)
          }
        }
      }
    }
  }
}

// Carpenter-bay coordinates at real desks, fixtures and racks, independent
// of the sightseeing waypoints. Upper floors start at the tested landing.
// Access control is a separate design question from physical clearance.
function tenantStations(h){
  const {use,id}=h
  const stations=[]
  function at(tag,x,y,level=0){stations.push([tag,x,y,level])}
  if(['hotel','post','police','bank','townhall','clinic','dental','care','vet','pharmacy','bath'].includes(use)){
    at('counter-staff',-1.86,2.063)
    at('counter-queue',-2.913,.302)
  }
  if(['fire','garage','townhall','police','pharmacy','post','radio','sport','convenience'].includes(use)){
    at('office',-1.478,1.514,1)
    at('files',-2.369,3.452,1)
  }
  switch(use){
    case 'police': at('lost-property',-2.338,-3.32);break
    case 'bank': at('atm',-2.814,-1.979);at('exhibition',-2.034,.518,1);break
    case 'townhall': at('council',-1.48,2.76,2);break
    case 'post': at('parcels',-2.435,3.455);break
    case 'hotel': at('baggage',-3.017,-3.342);break
    case 'fire': at('gear',1.821,-2.378);at('dispatch',-1.875,2.119);break
    case 'garage': at('tools',1.361,-.91);at('repair',-1.018,-2.143);break
    case 'bath':
      at('lockers',1.301,.536)
      at('pool',-.716,1.414,1)
      // Each bay has a fixed low stool and a bucket. Test the occupied
      // seat itself and the boarding position 0.50 m behind its centre.
      for(let i=0;i<4;i++){
        const x=-1.864+.964*(i-1.5), y=-4.009+.945
        stat('C03/stool',[id,i],!supported(entrance(h,x,y,1)))
        at('shower',x,y+.50*9.36/h.dims[1],1)
      }
      for(let i=-1;i<=1;i++){
        const x=2.091-.945,y=-.54+.964*i
        stat('C03/stool',[id,i+5],!supported(entrance(h,x,y,1)))
        at('shower',x-.50*8.64/h.dims[0],y,1)
      }
      break
    case 'nursery':
      // The rear row faces a mural. Check the full aisle between it
      // and the projection of the shoe shelves, including both ends.
      for(let j=-4;j<=4;j++){
        at('cubbies',-2.391+.359*j,(4.017-.395+2.856+.0465)/2)
        at('cubbies',2.094-.78,-.593+.359*j)
      }
      for(let j=-2;j<=2;j++)at('cubbies',-3.099+.359*j,-4.075+.78)
      for(let j=0;j<4;j++)for(const x of [-2.393,-.991])at('nap',x,-2.982+1.776*j,1)
      break
    case 'sports':
      for(const x of [-3.24,-.936,1.38])for(const y of [-2.48,0,2.48])at('tatami',x,y)
      break
    case 'studio': at('paint',-1.49,.193);break
    case 'radio': at('turntable',-1.371,.343);break
    case 'laundry': at('fold',-2.145,2.632);at('sew',-1.853,-3.391,1);break
    case 'convenience': at('stock',-2.528,3.53);break
    case 'sport': at('stock',1.167,-.692);break
  }
  stat('C03/tenant',id,stations.length>0,use)
  const rows=measurements.tenants??={}
  rows[id]=[]
  for(const [tag,x,y,f] of stations){
    const q=entrance(h,x,y,f)
    const start=f?entrance(h,0,3.018,f):entrance(h,0,-3.39)
    const aisle=[start,entrance(h,0,y,f),q]
    const path=(replay(aisle)&&aisle)||route(start,q)||route(start,q,walk,.097,8500)
    const ok=stat('C03/'+tag,[id,f,x,y],path,walk.obstruction(...q)?.id)
    rows[id].push({tag,x,y,f,ok,path})
  }
}

function businesses(){
  const stores=new Map(w.instances.filter(r=>r[0].startsWith('rooms/store-')).map(r=>[r[9],r[0].slice(12)]))
  const food=w.houses.filter(h=>['cafe','restaurant'].includes(stores.get(h.id)))
  for(const diameter of [.37,.60,.9144]){
    const model=diameter===.37?walk:cityWalk(w,nav,diameter/2)
    for(const h of food){
      const p=(x,y)=>entrance(h,x,y)
      const old=!w.plans,y=old?3.12:2.893
      const a=p(0,-3.39),b=p(-.79,y)
      const channel=old?[a,p(.34,.214),p(.716,1.049),p(1.631,1.887),p(1.644,y),b]:[a,p(.253,.726),p(.979,1.587),p(1.114,y),b]
      const ok=replay(channel,model)||route(a,b,model,.179,2600)||route(a,b,model,.097,7100)||route(a,b,model,.164,8000)
      stat('C04/staff'+diameter,h.id,ok,model.obstruction(...b)?.id)
      if(diameter===.37){
        for(const x of [-1.821,-.792,.521,1.517]){
          const q=p(x,y)
          stat('C04/prep',h.id,ok&&replay([b,q]),[x,model.obstruction(...q)?.id])
        }
        for(const x of [-1.877,0,.711])stat('C04/guest',[h.id,x],route(a,p(x,x===0?.356:-1.244),model,.16,3300))
      }
    }
  }
  for(const h of w.houses.filter(h=>h.use!=='home')){
    const id=h.id,p=(x,y,i=0)=>entrance(h,x,y,i)
    if(h.use==='hotel'){
      for(let i=1;i<=2;i++){
        const start=p(0,3.018,i)
        for(const [mode,x,y] of [['guest',-1.655,-1.829],['wash',-1.593,1.287],['wc',-3.142,1.177],['tub',-3.111,2.713]]){
          const q=p(x,y,i)
          stat('C01/'+mode,[id,i],route(start,q,walk,.135,4800),walk.obstruction(...q)?.id)
        }
      }
    }
    if(['clinic','vet','dental','care'].includes(h.use)){
      const q=p(-1.208,-.25,1)
      stat('C02/private',id,route(p(0,3.018,1),q),walk.obstruction(...q)?.id)
    }
    if(h.use==='barber'){
      const q=p(-2.267,-1.541)
      stat('C03/shampoo',id,route(p(0,-3.39),q),walk.obstruction(...q)?.id)
    }
    if(h.use==='nursery'){
      const q=p(1.704,-3.49,1)
      stat('C03/child',id,route(p(0,3.018,1),q),walk.obstruction(...q)?.id)
    }
    if(['fire','garage'].includes(h.use)){
      const x=-2.597
      let first=-1,last=-1,run=0,max=0
      for(let j=-190;j<=190;j++){
        const q=p(x+j*.01,-4.679)
        if(supported(q)){run++;max=Math.max(max,run)}
        else run=0
      }
      const width=.01*max*h.dims[0]/8.64+.37
      gaps[id]=width
      stat('C03/garage',id,width>1.97&&replay([p(x,-5.15),p(x,-4.435)]),width)
    }
    if(!h.staffWC && w.plans)tenantStations(h)
    if(h.staffWC){
      const [i,x,y]=h.staffWC,q=pspace(h,x,y,.12+i*3.04)
      const start=i?p(0,3.018,i):p(0,-3.39)
      stat('C03/staff-wc',id,route(start,q)||route(start,q,walk,.097,5400),walk.obstruction(...q)?.id)
    }
  }
}
if(!process.argv.includes('--private')){
  publicRooms()
  liftTests()
  if(process.argv.includes('--services'))businesses()
}
function baselines(){
  for (const h of w.houses.filter(h=>h.use==='home')){
    const foot=(x,y,k=0)=>entrance(h,x,y,k)
    stat('H01/block',h.id,!supported(foot(-3.59,1.969)))
    stat('H01/approach',h.id,route(foot(0,-3.39),foot(-2.95,1.231)))
    stat('H01/cook',h.id,route(foot(0,-3.39),foot(.27,3.154)))
    stat('H05/work',h.id,route(foot(0,-3.39),foot(1.642,-.903)))
    if(h.levels===1)stat('H02/bed',h.id,route(foot(0,-3.39),foot(-2.96,-2.88)))
    for(let k=1;k<h.levels;k++)
      stat('H04/bed',h.id+'/'+k,route(foot(0,3.018,k),foot(-2.837,.911,k)))
  }
}

// One stationary resident and one moving resident. Circumscribe the
// regular player cylinder so the artificial occupant never loses width.
function coUse(){
  const ring=[],R=.185/Math.cos(Math.PI/24)
  for(let n=0;n<24;n++)ring.push(R*Math.cos(n*Math.PI/12),R*Math.sin(n*Math.PI/12),1.74)
  const extra={...nav,'audit/partner':[[0,0,...ring]]}
  const homes=w.houses.filter(h=>h.use==='home')
  const use=(h,tag)=>w.plans[h.id].uses.find(u=>u[0]===tag)
  for(const [hold,targets]of [['welcome',['bag','bench','umbrella']],['cook',['sink']],['sink',['cook']]]){
    const placed=homes.map(h=>{
      const [x,y,z]=use(h,hold)[2]
      return ['audit/partner',x,-z,y,0,1,1,1,'furniture',h.id]
    })
    const model=cityWalk({...w,instances:w.instances.concat(placed)},extra)
    for(const h of homes)for(const tag of targets){
      const [,f,p]=use(h,tag)
      const a=entrance(h,0,f?3.018*h.flight[1]:hold==='welcome'?-4.68:-3.39,f)
      const path=replay([a,p],model)||route(a,p,model,.166,4900)||route(a,p,model,.104,12000)
      stat('life/'+hold+'-'+tag,h.id,path,[model.obstruction(...p)?.id,p])
    }
  }
}

function apartmentTests(){
  const extra={...nav, 'audit/seat':[[0,0,-.225,-.225,.836,.225,-.225,.836,.225,.225,.836,-.225,.225,.836]]}
  const displaced=w.instances.filter(r=>!r[0].startsWith('life/kitchen/'))
  // Pull the chair collisions away from their original positions. Keep the
  // table (the first block), its full envelope, and all other users present.
  for(const r of w.instances)if(r[0].startsWith('life/kitchen/')){
    extra[r[0]]=[nav[r[0]][0]]
    displaced.push(r)
    for(const [,p] of w.plans[r[9]].pulled)displaced.push(['audit/seat',...p,r[4],1,1,1,'furniture',r[9]])
  }
  const pulled=cityWalk({...w,instances:displaced},extra,.30)
  measurements.night=[]
  measurements.routes={}
  let done=0
  for(const house of w.houses.filter(h=>h.use==='home')){
    if(++done%100===0)console.log(done,'homes',failures.length,'issues')
    const id=house.id,plan=w.plans[id]
    const at=(x,y,i)=>entrance(house,x,y,i)
    const [sx,sy]=house.flight,lower=at(0,-3.39)
    const landing=i=>i?at(0,3.018*sy,i):lower
    const starts=[at(0,-4.68),lower]
    for(let i=0;i<house.levels-1;i++){
      const q=[landing(i),at(0,-3.39*sy,i),at(3.35*sx,-3.39*sy,i),at(3.35*sx,3.018*sy,i+1),landing(i+1)]
      stat('H04/stair',[id,i],replay(q))
      starts.push(...q.slice(1))
    }
    // Try the designed hall, then the room's threshold before searching.
    function via(i,tag,p,model){
      const uv=([x,,z])=>[(x-house.origin[0])*Math.cos(house.yaw)+(-z-house.origin[1])*Math.sin(house.yaw),
        (-z-house.origin[1])*Math.cos(house.yaw)-(x-house.origin[0])*Math.sin(house.yaw)]
      const xy=(x,y)=>pspace(house,x,y,.12+3.04*i)
      const start=landing(i)
      if(!supported(p,model)||!supported(start,model))return
      const [x,y]=uv(p)
      const names=tag.startsWith('bed')||tag==='storage'||tag==='read'?['bed-in']:tag==='wc'?['wc-entry']:[]
      for (const mode of [...names,'direct']){
        const door=plan.uses.find(u=>u[0]===mode&&u[1]===i)?.[2]
        const [a,b]=door?uv(door):[x,y]
        const line=[start,xy(0,b),xy(a,b),xy(x,b),p]
        if(replay(line,model))return line
        if(door){
          const turn=[start,xy(0,b),door,p]
          if(replay(turn,model))return turn
        }
      }
      return route(start,p,model,.156,3200)??route(start,p,model,.109,8400)
    }
    for(const [tag,i,p] of plan.uses){
      const path=via(i,tag,p,walk)
      stat('home/'+tag,[id,i],path,[walk.obstruction(...p)?.id,p])
      if(path&&['04N565-1','00N155-5','07S461-3','06S802-1'].includes(id)){
        const lead=starts.slice(0,2+i*4)
        ;(measurements.routes[id]??=[]).push([tag,i,lead.concat(path.slice(1))])
      }
      if(tag==='wc'&&!i){
        const trip=via(0,tag,p,pulled)
        stat('H01/pulled-60cm',id,trip,[pulled.obstruction(...p)?.id])
      }
      if(tag==='bed-foot'){
        const wc=plan.uses.find(u=>u[0]==='wc'&&u[1]===i)[2]
        const left=via(i,tag,p,walk),right=via(i,'wc',wc,walk)
        // The shared hall joins the two thresholds. Do not send a night
        // walk back to the staircase simply because that is the survey start.
        const gate=plan.uses.find(u=>u[0]==='bed-in'&&u[1]===i)[2]
        const door=plan.uses.find(u=>u[0]==='wc-entry'&&u[1]===i)[2]
        const head=route(p,gate,walk,.17,1400),tail=route(door,wc)
        const middle=route(gate,door,walk,.185,2100)
        const inner=head&&tail&&middle?[...head,...middle,...tail]:null
        const night=[route(p,wc,walk,.212,1400),inner,left&&right?[...left.reverse(),...right]:null]
          .filter(Boolean).sort((a,b)=>length(a)-length(b))[0]
        stat('H04/night',[id,i],night)
        if(night)measurements.night.push([id,i,+length(night).toFixed(2)])
      }
    }
    for(const [i,p] of plan.pans){
      const u=[p[0],p[1]-1.012,p[2]]
      stat('H01/block',[id,i],walk.obstruction(...u)?.id==='water/wc')
    }
  }
}
if(!process.argv.includes('--public')){
  if(w.plans){
    if(process.argv.includes('--services'))coUse()
    apartmentTests()
  }else baselines()
}
console.log(counts,'screen/ambulance',gaps.onsen,gaps.ambulance,failures.slice(0,3))
if(out)writeFileSync(out,JSON.stringify({revision:read('map').revision,counts,failures,gaps,measurements}))
if(process.argv.includes('--strict')&&failures.length)process.exitCode=1
