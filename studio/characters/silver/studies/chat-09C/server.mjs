import {createServer} from 'node:http'
import {readFile,access} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {provider,startModel,streamText} from '../../../../../server/model.mjs'
import {messages,unpack} from './persona.mjs'
import {modes} from '../relationship-08C/relationship.mjs'

process.chdir(fileURLToPath(new URL('../../../../../',import.meta.url)))
const assets=new Map()
for(const filename of ['work.mp4','lift.mp4','agree.mp4','return.mp4','original.png','light.png','sea.png']){
  const local='.local/silver-09C/'+filename
  const path=await access(local).then(()=>local,()=>new URL('preview/'+filename,import.meta.url))
  await access(path)
  assets.set('/'+filename,[path,filename.endsWith('.mp4')?'video/mp4':'image/png'])
}
for(const [path,name,type] of [['/','chat.html','text/html'],['/chat.js','chat.js','text/javascript'],['/chat.css','chat.css','text/css']])
  assets.set(path,[new URL(name,import.meta.url),type+'; charset=utf-8'])

const port=5199,host='127.0.0.1:'+port,origin='http://'+host
const model=provider({COMPANION_LOCAL:'1'})
if(!model?.local)throw Error('请先安装仓库的本地 Qwen 模型。')
let stop,ready=false
const api=createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
  const reply=(status,data={})=>{
    if(res.destroyed)return
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
    res.end(JSON.stringify(data))
  }
  if(req.headers.host!==host || (req.headers.origin&&req.headers.origin!==origin))return reply(403)
  const route=req.url
  if(req.method==='GET'&&route==='/status')return reply(200,{name:model.name,ready:ready&&!model.offline,
    roles:Object.entries(modes).map(([id,{name,note}])=>({id,name,note}))})
  if(req.method==='GET'&&assets.has(route)){
    try{
      const [file,type]=assets.get(route),buf=await readFile(file)
      const r=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
      const from=r?Number(r[1]):0,to=r?.[2]?Math.min(buf.length-1,Number(r[2])):buf.length-1
      if(from>to)return reply(416)
      if(r)res.setHeader('Content-Range','bytes '+from+'-'+to+'/'+buf.length)
      res.writeHead(r?206:200,{'Content-Type':type,'Accept-Ranges':'bytes','Content-Length':to-from+1})
      return res.end(buf.subarray(from,to+1))
    }catch{return reply(404)}
  }
  if(route!=='/ask'||req.method!=='POST')return reply(404)
  if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')return reply(403)
  const abort=new AbortController()
  res.on('close',()=>{if(!res.writableEnded)abort.abort()})
  let prompt
  try{
    const parts=[]
    let size=0
    for await(const part of req){
      if((size+=part.length)>32768)return reply(413)
      parts.push(part)
    }
    prompt=messages(JSON.parse(Buffer.concat(parts).toString()))
  }catch{return reply(400)}
  try{
    let raw=''
    const stream=req.headers.accept==='application/x-ndjson'
    if(stream)res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8'})
    for await(const piece of streamText(model,prompt,abort.signal)){
      raw+=piece
      if(stream && !raw.includes('<think>') && !/^\s*\[[^\]]*$/.test(raw) && raw.replace(/^\s*\[\w+\]/,'').trim()){
        res.write(JSON.stringify({partial:unpack(raw).text})+'\n')
      }
    }
    const answer=unpack(raw)
    ready=true
    if(stream)res.end(JSON.stringify(answer)+'\n')
    else reply(200,answer)
  }catch(e){
    if(abort.signal.aborted)return
    if(res.headersSent)res.end(JSON.stringify({error:'interrupted'})+'\n')
    else reply(503,{error:'暂时没能收到本机模型的回答，请重试。'})
  }
})
api.on('error',err=>{console.error(err.code);stop?.();process.exit(1)})
api.listen(port,'127.0.0.1',async()=>{
  stop=await startModel(model)
  console.log('白银画室 '+origin)
  try{
    for await(const ignored of streamText(model,[{role:'user',content:'请只回复好'}],new AbortController().signal)){}
    ready=true
    console.log('本地模型已就绪')
  }catch{console.warn('预热未完成，可在页面重试')}
})
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{api.close();stop?.();process.exit(0)})
