// 仅合并尚未发送的试排。一次只让一个请求进入 UE，等真实回执后再取最新版本。
export function createRoadSync({send,accept,fail,refresh,delay=420}){
 let latest=null,timer=null,running=false
 function update(key){
  if(latest?.key===key)return
  clearTimeout(timer)
  timer=null
  latest=key==null?null:{key,ready:false,done:false}
  if(!latest)return
  timer=setTimeout(()=>{
   timer=null
   latest.ready=true
   pump()
  },delay)
 }
 async function pump(){
  const job=latest
  if(running||!job?.ready||job.done)return
  running=true
  job.done=true
  refresh()
  try{
   const answer=await send()
   if(job===latest)accept(answer)
  }catch(error){
   // 正在求解的新试排可能已撤销旧票据。回执不明时则停下，不自动重发。
   if(latest&&(job===latest||!['INVALID_PREVIEW','EXPIRED_PREVIEW','SUPERSEDED','STALE_BASE'].includes(error.code))){
    update(null)
    fail(error)
   }
  }finally{
   running=false
   refresh()
   pump()
  }
 }
 return {update,get pending(){return running||!!latest&&!latest.done},get running(){return running}}
}
