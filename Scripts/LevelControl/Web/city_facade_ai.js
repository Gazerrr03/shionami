/* 单栋调色和改窗共享选区 AI 协议。结果进入建筑详情的一次撤销记录。 */
function CityFacadeAI(get,change){
  'use strict';
  let step=0,job='',running=false,prompt='',note='',error=false;
  const post=(action,fields)=>api('parcel-ai',{action,...fields});
  const terminate=token=>{if(token)post('cancel',{job:token}).catch(()=>{});};
  function valid(){
    const {s,members}=get();
    return s.mode==='form'&&['P2','P3'].includes(s.params.priority)&&!s.mass&&!s.access&&!s.plan&&!s.detail&&
      !members.some(c=>c.locked||c.generatedBy);
  }
  function cancel(){
    step++;terminate(job);job='';running=false;
  }
  function reset(){cancel();prompt=note='';error=false;}
  function paint(){
    const field=$('cfRequest');
    if(!field)return;
    field.value=prompt;field.disabled=running;
    $('cfRun').disabled=!online;
    $('cfRun').textContent=running?'停止生成':'Codex 调整立面';
    $('cfRun').setAttribute('aria-busy',String(running));
    $('cfNote').textContent=note;
    $('cfNote').classList.toggle('error',error);
    $('cfNote').hidden=!note;
  }
  function panel(){
    if(!valid())return '';
    const p2=get().s.params.priority==='P2';
    return `<section class="ce-block" id="cfAI">
      <div class="ce-sub"><b>AI 立面设计</b><small>${p2?'P2 · 多面构件':'P3 · 整体风格'}</small></div>
      <textarea id="cfRequest" aria-label="立面设计要求" maxlength="800" rows="2" placeholder="${p2?'浅色石板，沿街面布置错层凸窗':'暖砖墙、浅色线脚、格窗，亮窗率 35%'}"></textarea>
      <div class="cf-actions"><button id="cfRun" type="button"></button>${p2?'<button type="button" data-set="tab" data-value="skin">查看构件表 ↗</button>':''}</div>
      <div id="cfNote" role="status" aria-live="polite" hidden></div>
      <div class="ce-help">${!online?'连接本地工作台后可用。':p2?'保留楼体和手工立面，在可用面试装。':'保留楼体，调整材质、颜色、窗型和亮窗率。'}只发送匿名参数和要求。可一次撤回，写入草案后保存。</div>
    </section>`;
  }
  function bind(){
    const field=$('cfRequest');
    if(!field)return;
    field.oninput=()=>{prompt=field.value;};
    $('cfRun').onclick=()=>{
      if(!running)return generate();
      cancel();note='已取消，本栋保持原样。';error=false;paint();
    };
    paint();
  }
  async function generate(){
    const ticket=++step,{s,base,members}=get(),initial=JSON.stringify(s);
    const ready=()=>ticket===step&&get().enabled&&JSON.stringify(get().s)===initial;
    try{
      const b=CityRecipe.compose(base,members,s,CityRecipe.solve(s),false);
      const context=ParcelAI.facadeContext([b]);
      running=true;error=false;note='正在为这栋楼设计立面…';paint();
      const res=await post('start',{context,request:prompt.trim()});
      if(!ready()){terminate(res.job);throw Error('楼体已改变，忽略旧方案。');}
      job=res.job;
      for(;;){
        if(!ready())throw Error('楼体已改变，忽略旧方案。');
        const reply=await post('poll',{job});
        if(!ready())throw Error('楼体已改变，忽略旧方案。');
        if(reply.phase==='running'){await new Promise(ok=>setTimeout(ok,350));continue;}
        job='';running=false;
        if(reply.phase!=='done')throw Error(reply.message||'本次未生成立面。');
        const result=ParcelAI.restyle([b],reply.answer),next=result.buildings[0];
        note=[result.note,...result.rows[0].notes].join(' ');
        change(()=>{
          s.params=next.cityForm;s.style=next.cityStyle;s.nightPercent=next.cityNight;
          if(next.cityEnvelope)s.envelope=next.cityEnvelope;else delete s.envelope;
        },null,true);
        paint();return;
      }
    }catch(e){
      if(ticket!==step)return;
      cancel();error=true;note=e.message||String(e);paint();
    }
  }
  return {panel,bind,reset,cancel,clearNote(){if(!running){note='';error=false;paint();}}};
}
