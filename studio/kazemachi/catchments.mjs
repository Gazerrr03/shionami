// Street edges carry metres and the original waiting / climb penalty.
// A bus option includes both walking legs and half the actual line period
// as the expected wait for a random arrival. Never count it as walking.
import { readFileSync, writeFileSync } from 'node:fs'
import { buses } from '../engine/city-bus.mjs'
const [dir='.work/kaze/town',file]=process.argv.slice(2)
const load=name=>JSON.parse(readFileSync(dir+'/'+name+'.json'))
const city=load('world'),s=load('streets'),transit=buses(city,s)
const groups={
  fresh:(_,type)=>['market','grocer','convenience'].includes(type),
  clinic:(id,t)=>t==='clinic'&&!id.startsWith('site-'),
  general:id=>id.startsWith('site-clinic-'),
  ...Object.fromEntries(['elementary','school','library','pharmacy','laundry','nursery','bus'].map(k=>[k,(_,t)=>t===k]))
}
const rides=[]
for(const line of transit.lines){
  for(let i=0;i<line.stops.length;i++)for(let j=0;j<line.stops.length;j++)if(i!==j){
    const {seconds}=transit.schedule(line,i,j)
    rides.push({line:line.id,from:line.stops[i].id,to:line.stops[j].id,seconds,wait:line.period/2})
  }
}
const result={revision:load('map').revision,lines:transit.lines.map(l=>[l.id,l.name,l.period]),scenarios:{}}
for(const speed of [1.19,.9]){
  const graph=s.nodes.map(()=>[])
  for(const [a,b,m,t] of s.links){
    const sec=t+m*(1/speed-1/1.19)
    graph[a].push([b,sec]);graph[b].push([a,sec])
  }
  function propagate(seeds) {
    const cost=s.nodes.map(()=>Infinity),dest=[],choice=[],queue=[]
    function put(node,value,label,id){
      if(value>=cost[node])return
      cost[node]=value;dest[node]=label;choice[node]=id
      queue.push(node)
    }
    for(const r of seeds)put(...r)
    for(let i=0;i<queue.length;++i){
      const a=queue[i]
      for(const [b,t]of graph[a])put(b,cost[a]+t,dest[a],choice[a])
    }
    return {cost,dest,choice}
  }
  const summary={},addresses={}
  for(const [kind,take]of Object.entries(groups)){
    const seeds=Object.entries(s.sites).filter(([id,[,t]])=>take(id,t)).map(([id,[n]])=>[n,0,id,null])
    const walk=propagate(seeds)
    const multi=propagate([...seeds,...rides.map(r=>{
      const end=s.sites[r.to][0]
      return [s.sites[r.from][0],walk.cost[end]+r.seconds+r.wait,walk.dest[end],r]
    })])
    const max=kind==='fresh'||kind==='bus'?300:600
    const rows=s.homes.map(h=>{
      const n=s.sites[h.id][0]
      const row={id:h.id,area:h.town,walk:walk.cost[n],to:walk.dest[n],best:multi.cost[n],end:multi.dest[n],bus:multi.choice[n]}
      if(!Number.isFinite(row.walk))throw Error('Unconnected '+kind+' '+h.id)
      ;(addresses[h.id]??={})[kind]=row
      return row
    }).sort((a,b)=>b.walk-a.walk)
    const areas={}
    for(const r of rows.filter(x=>x.walk>max))areas[r.area]=(areas[r.area]??0)+1
    summary[kind]={limit:max,over:rows.filter(x=>x.walk>max).length,overWithBus:rows.filter(x=>x.best>max).length,
      worst:rows[0],areas,median:rows[Math.floor(rows.length/2)].walk}
  }
  console.log(speed,Object.fromEntries(Object.entries(summary).map(([k,v])=>[k,[v.over,v.overWithBus]])))
  result.scenarios[speed]={summary,addresses}
}
if(file)writeFileSync(file,JSON.stringify(result))
