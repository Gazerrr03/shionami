// Model conditioning is pixel-registered to the supplied turnaround. No redrawing,
// perspective generation or additional views. Crop the page marks with a silhouette
// mask, aligning soles and crown. Reference landmarks remain in source pixels.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

const source = 'docs/quest3/references/whale-maid.png'
const output = 'output/quest3/deepseek/inputs'
const file = await readFile(source)
const hash = data => createHash('sha256').update(data).digest('hex')
const info = {source, sha256:hash(file), views:[]}
if (info.sha256 !== '63fae6b4325755a096bb7fb0d3a1df6d82a90d7780463e7eda6d735943190b2b')
  throw Error("Recheck registration before switching sheets.")
await mkdir(output,{recursive:true})
const views = [
 ['front',68,753,390,[[341,262],[246,552],[532,552],[229,643],[550,643],[197,671],[580,671]]],
 ['left',753,1281,959,[[860,257],[1099,552],[1000,643],[1032,671]]],
 ['back',1255,1872,1556,[[1612,261],[1412,548],[1701,548],[1376,671],[1731,671]]]
]
for (const [view,x0,x1,axis,holes] of views) {
  const y0=217, w=x1-x0, h=1224, n=w*h
  const raw={width:w,height:h,channels:4}
  const src=await sharp(file).extract({left:x0,top:y0,width:w,height:h}).ensureAlpha().raw().toBuffer()
  const outline=new Uint8Array(n), keep=new Uint8Array(n)
  // Fine grey registration dashes are lighter than the model's outer ink.
  for(let i=0;i<n;i++) {
    const x=i%w+x0, y=Math.floor(i/w)+y0
    const neighbor=(view==='left'&&x>1240&&y<1030)||(view==='back'&&x<1290&&y>947)
    if(!neighbor && Math.min(src[4*i],src[4*i+1],src[4*i+2])<173)outline[i]=1
  }
  // Select the connected ink of the figure. Close subpixel gaps before tracing.
  const q=new Int32Array(n)
  const flood=(seed,blocked,dest)=>{
    let a=0,b=0
    const push=i=>{if(i>=0 && i<n && !blocked[i] && !dest[i]){dest[i]=1;q[b++]=i}}
    push(seed)
    while(a<b){
      let i=q[a++];if(i%w)push(i-1);if(i%w<w-1)push(i+1);push(i-w);push(i+w)
    }
    return b
  }
  const dilate=(from,r=1)=>{
    const to=new Uint8Array(n)
    for(let i=0;i<n;i++)if(from[i])for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++)to[i+a*w+b]=1
    return to
  }
  const pixel=(x,y)=>(y-y0)*w+x-x0
  const ink=dilate(outline,1)
  const seed=pixel(axis+12,672)
  if(!ink[seed])throw Error('bad ink seed '+view)
  flood(seed,ink.map(x=>1-x),keep)
  // Exterior and isolated interior gaps between the loose locks and the sleeves.
  const cut=new Uint8Array(n)
  flood(0,keep,cut)
  for (const [x,y] of holes)flood(pixel(x,y),keep,cut)
  const trim=dilate(cut)
  for(let i=0;i<n;i++)src[4*i+3]=trim[i]?0:255
  const buf=await sharp(src,{raw}).png().toBuffer()
  const path=output+'/'+view+'.png'
  await writeFile(path,buf)
  info.views.push({view,path,sha256:hash(buf),bounds:[x0,y0,x1,y0+h],axis,baseline:1424})
}
await writeFile(output+'/source.json',JSON.stringify(info,null,2)+'\n')
