/* 同一条 UE 试装通道。并发输入只合并未发送的最新状态，已发出的旧回执不能覆盖新模型。 */
(function(){
  'use strict';
  window.CityTrial=function(snapshot,notify){
    let current=null;
    const packet=(state,action)=>({action,owner:state.owner,ticket:state.ticket,...state.version});
    async function stop(unloading=false) {
      const state=current;
      if(!state)return;
      current=null;
      clearTimeout(state.poll);clearInterval(state.renew);
      notify('',false);
      const msg=packet(state,'stop');
      if(unloading){
        fetch('/building',{method:'POST',headers:{'Content-Type':'application/json','X-Layout-Token':token},keepalive:true,body:JSON.stringify(msg)}).catch(()=>{});
      }else try {
        if(state.inflight)await state.inflight.catch(()=>{});
        await api('building',msg);
      }catch(_){/* 失联的试装由 UE 端租期复原。 */}
    }
    function fail(state,e) {
      if(state!==current)return;
      stop();notify(e.message||String(e),true);
    }
    async function check(state,renew=false) {
      if(state!==current||state.inflight||!state.ticket)return;
      if(state.checking){
        state.again=true;state.renewNext=state.renewNext||renew;return;
      }
      const ticket=state.ticket;
      state.checking=true;
      try{
        const result=await api('building',packet(state,renew?'keep':'status'));
        if(state!==current||ticket!==state.ticket||state.inflight)return;
        const r=result.report;
        if(r){
          if(!r.ok)throw Error(r.error||'UE 试装失败');
          let desc=r.instances?r.instances+' 个实例':r.painted+' 个材质槽';
          if(r.adInstances||r.adHidden||r.adHosts)desc+=' · 广告 '+r.adInstances+' 块';
          notify('UE 已更新 · '+desc+' · 装配 '+r.buildMs+' ms',false);
        }else{
          if(performance.now()-state.sent>8000)throw Error('UE 未返回试装结果，请检查播放窗口。');
          state.poll=setTimeout(()=>check(state),80);
        }
      }catch(e){
        if(ticket===state.ticket&&!state.inflight)fail(state,e);
      }finally{
        state.checking=false;
        if(state===current&&state.again){
          const keep=state.renewNext;
          state.again=false;state.renewNext=false;clearTimeout(state.poll);check(state,keep);
        }
      }
    }
    async function send(){
      const state=current;
      if(!state)return;
      if(state.inflight){state.next=true;return;}
      clearTimeout(state.poll);
      try{
        const msg={...packet(state,'show'),...snapshot()};
        state.next=false;state.sent=performance.now();
        state.inflight=api('building',msg);
        const r=await state.inflight;
        state.inflight=null;
        if(state!==current)return;
        state.ticket=r.ticket;
        if(state.next)send();
        else state.poll=setTimeout(()=>check(state),40);
      }catch(e){state.inflight=null;fail(state,e);}
    }
    function start(draftId,revision){
      if(!online||current)return;
      const state=current={owner:uid(),version:{draftId,revision},next:false,ticket:null};
      notify('正在联动 NewMap…',false);
      state.renew=setInterval(()=>check(state,true),1800);
      send();
    }
    return Object.freeze({send,start,stop,get active(){return current!==null;}});
  };
  // 不把浏览器的网格路径、材质、碰撞或任意宿主变换透传到 UE。
  window.CityTrial.ads=function(anchorId,rows){
    const split=[],boards=[];
    for(const c of rows){
      if(c.rainSplit)split.push(c.id);
      const owner=c.rainBoard||c.rainSign;
      if(!owner)continue;
      const source=/^\/Game\/AI_layout\/RainLibrary\/SM_RL_Ad_([a-f0-9]{16})\.SM_RL_Ad_\1$/.exec(c.assetPath);
      if(!source)throw Error('广告需要使用已注册的原件库素材');
      boards.push({id:c.id,host:owner.hostId,source:source[1],extra:!!c.rainBoard,
        positionCm:[c.positionCm[0],c.positionCm[1],c.elevationCm??c.positionCm[2]],
        sizeCm:c.sizeCm,yawDegrees:c.yawDegrees??0,mirrorX:c.mirrorX??false});
    }
    return {anchorId,split,boards};
  };
})();
