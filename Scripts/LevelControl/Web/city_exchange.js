/** P1 地块与外部体量交换。图纸只在当前建筑详情中保留，跨建筑不复用文件。 */
function CityExchange(get, apply, detach) {
  'use strict';
  let version=0, file=null, working=false, status='', error=false;
  let values={};
  // 撤销和重做不丢掉本次的输入文件。过时的异步返回不能覆盖已恢复的楼体。
  function invalidate(){
    version++;working=false;status='';error=false;
  }
  function reset(p={}){
    invalidate();file=null;
    values={unit:'auto',axis:'auto',ground:true,x:0,y:0,yaw:0,scale:1,mode:'mass',uvMode:'repair',
      groundH:p.groundCm/100||4.4,floorH:p.floorCm/100||3.4};
  }
  const m=x=>Number((x/100).toFixed(3))+' m';
  const input=(k,label,min,max,step=.05)=>'<label>'+label+'<input type="number" data-mi="'+k+
    '" min="'+min+'" max="'+max+'" step="'+step+'" value="'+esc(String(values[k]))+'"></label>';
  function select(k,label,opts){
    return '<label>'+label+'<select data-mi="'+k+'">'+Object.entries(opts).map(([v,text])=>
      '<option value="'+v+'" '+(values[k]===v?'selected':'')+'>'+text+'</option>').join('')+'</select></label>';
  }
  function profile(mass){
    const total=mass.levelsCm.at(-1);
    const rows=mass.tiers.map((t,i)=>{
      const id=t.fromFloor===t.toFloor?t.fromFloor:t.fromFloor+'–'+t.toFloor;
      const holes=t.regions.reduce((sum,r)=>sum+r.ringsCm.length-1,0);
      return '<button type="button" data-mf="'+t.fromFloor+'" title="剖切至第 '+t.fromFloor+
        ' 层"><b>'+id+'F</b><span>'+m(t.baseCm)+' – '+m(t.topCm)+'</span><em>'+t.regions.length+' 区'+
        (holes?' · '+holes+' 院':'')+'</em></button>';
    }).join('');
    // 回放时没有上传回执。按无重叠的楼板分片求面积，自动扣除内院及退台。
    const area=rings=>rings.reduce((sum,r)=>sum+Math.abs(CityFootprint.area(r)),0)/10000;
    const floor=mass.tiers.reduce((sum,t)=>sum+area(t.fillsCm)*(t.toFloor-t.fromFloor+1),0);
    const info=area(mass.footprintsCm).toFixed(2)+' m² 投影 · '+floor.toFixed(2)+' m² 楼面';
    const edge=mass.referenceBoundaryCm?'按原楼参照对齐':
      '距地界 '+(mass.clearanceCm===5000?'≥ ':'')+m(mass.clearanceCm)+
      (mass.clearanceCm+.1<mass.setbackCm?' · 小于参考退距 '+m(mass.setbackCm):'');
    return '<div class="mx-profile"><strong>'+m(total)+' <i>/</i> '+(mass.levelsCm.length-1)+
      ' F</strong><p>'+info+'<br>'+edge+'</p><div>'+rows+'</div><small>选择高度段查看剖切</small>'+
      '<button type="button" id="ceMassDetach">解除体块约束</button></div>';
  }
  function panel(s,lot,base){
    const actual=lot?.areaM2!=null?lot.areaM2+' m²':'原楼参考';
    return '<section class="mx" id="ceExchange" aria-label="P1 体块设计">'+
      '<div class="mx-title"><b>体块设计</b><small>01 / SITE</small></div>'+
      '<p>'+(lot?'用地 '+actual+'　·　台地 Z '+m(lot.positionCm[2]||0):
      '未绑定用地，按原建筑投影提供参照。'+(base?.padZCm!=null?'地坪 Z '+m(base.padZCm):''))+'</p>'+
      '<div class="mx-row"><button id="ceMassExport" type="button">'+(lot?'导出用地':'导出参照')+
      '　3DM ↓</button><button id="ceMassObj" type="button">OBJ ↓</button></div>'+
      '<p>保留地界和原点。在 MASS 层画封闭实体，底面 Z = 0，单位为米。</p>'+
      '<div class="mx-title"><b>回传模型</b><small>02 / MODEL</small></div>'+
      '<div class="mx-options cd-options">'+select('mode','处理方式',{mass:'体块草图',auto:'精模自动拆件',complete:'完整精模',overlay:'结构与细部'})+
      select('uvMode','精模 UV',{repair:'补缺与修复',keep:'保留原始',retile:'等比平铺 4 m'})+'</div>'+
      '<p id="ceDetailHint"></p>'+
      '<input id="ceMassFile" hidden type="file" accept=".3dm,.obj,.glb,.stl" aria-label="选择体块文件">'+
      '<button type="button" id="ceMassPick"><b>'+(file?'更换模型':'选择文件或拖入试装')+'</b>'+
      '<small>'+(file?esc(file.name):'3DM　OBJ　GLB　STL　/　32 MiB')+'</small></button>'+
      '<details id="ceMassOptions"><summary>对齐、单位与目标层高</summary><div class="mx-options">'+
      select('unit','网格单位',{auto:'自动',m:'米',cm:'厘米',mm:'毫米'})+
      select('axis','朝上轴',{auto:'自动',y:'Y 向上',z:'Z 向上'})+
      input('x','X 偏移 / m',-1000,1000)+input('y','Y 偏移 / m',-1000,1000)+
      input('yaw','旋转 / °',-360,360,1)+input('scale','等比缩放',.0001,10000,.01)+
      input('groundH','首层 / m',2.6,8.5)+input('floorH','标准层 / m',2.5,6)+
      '</div><label class="mx-check"><input type="checkbox" data-mi="ground" '+(values.ground?'checked':'')+
      '>最低面落到台地</label><p>3DM 使用文件单位。默认 OBJ 为米、Z 向上，GLB 为米、Y 向上，STL 为毫米、Z 向上。层高以退台和顶面为准。</p></details>'+
      '<button type="button" id="ceMassAgain" '+(file?'':'hidden')+'>按当前设置重新试装</button>'+
      '<p id="ceMassNote" role="status" aria-live="polite"></p>'+
      (s.detail?CityDetail.summary(s):'')+
      (s.mass?profile(s.mass):'<p>可用多块体量表达裙房、退台、塔楼和内院。体块需水平顶底与竖直外墙，精模可保留斜面和曲面。试装后可撤销。</p>')+
      '</section>';
  }
  function show(){
    const out=$('ceMassNote');
    if(!out)return;
    out.textContent=status;
    out.classList.toggle('mx-error',error);
    out.hidden=!status;
    const root=$('ceExchange');
    root.setAttribute('aria-busy',String(working));
    for(const el of root.querySelectorAll('button,input,select'))el.disabled=working||!online;
    const detail=values.mode!=='mass';
    root.querySelector('[data-mi="uvMode"]').disabled=working||!online||!detail;
    $('ceMassFile').accept=detail?'.3dm,.obj,.glb':'.3dm,.obj,.glb,.stl';
    $('ceDetailHint').textContent=({mass:'封闭体块生成可编辑外墙、楼板和通行楼层。',auto:'识别 MASS 与 DETAIL 图层。没有结构层时按完整精模处理。',complete:'保留原作门窗与楼板，拆分重复网格，核对贴图和碰撞。',overlay:'MASS 生成可编辑结构，DETAIL 保留作者的雨棚、招牌等专属部件。'})[values.mode];
    if(file){
      $('ceMassPick').querySelector('b').textContent='更换模型';
      $('ceMassPick').querySelector('small').textContent=file.name;
      $('ceMassAgain').hidden=false;
    }else $('ceMassPick').querySelector('small').textContent=detail?'3DM　OBJ　GLB　/　32 MiB':'3DM　OBJ　GLB　STL　/　32 MiB';
    if(!online){out.hidden=false;out.textContent='请从本机工作台打开页面以交换模型。';}
  }
  function bind(){
    const root=$('ceExchange');
    if(!root)return;
    $('ceMassExport').onclick=()=>run('3dm');
    $('ceMassObj').onclick=()=>run('obj');
    $('ceMassPick').onclick=()=>$('ceMassFile').click();
    $('ceMassFile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)choose(f);};
    $('ceMassAgain').onclick=()=>run();
    const drop=$('ceMassPick');
    drop.ondragover=e=>{e.preventDefault();drop.classList.add('mx-over');};
    drop.ondragleave=()=>drop.classList.remove('mx-over');
    drop.ondrop=e=>{
      e.preventDefault();drop.classList.remove('mx-over');
      if(online&&!working&&e.dataTransfer.files[0])choose(e.dataTransfer.files[0]);
    };
    for(const el of root.querySelectorAll('[data-mi]'))el.oninput=()=>{
      values[el.dataset.mi]=el.type==='checkbox'?el.checked:el.type==='number'?el.valueAsNumber:el.value;
      if(el.dataset.mi==='mode')show();
    };
    if($('ceMassDetach'))$('ceMassDetach').onclick=()=>{if(detach()){status='已切回参数建筑，可撤销。';error=false;show();}};
    show();
  }
  function choose(f){
    if(working||!online)return;
    if(!/\.(3dm|obj|glb|stl)$/i.test(f.name)||!f.size||f.size>32*1024*1024){
      status='请选择不超过 32 MiB 的 3DM、OBJ、GLB 或 STL 文件。';error=true;show();return;
    }
    file=f;run();
  }
  function read(f){
    return new Promise((resolve,reject)=>{
      const fr=new FileReader();
      fr.onload=()=>resolve(fr.result.split(',')[1]);
      fr.onerror=()=>reject(Error('模型文件无法读取，请重新选择。'));
      fr.readAsDataURL(f);
    });
  }
  async function run(format){
    if(working||!online)return;
    const id=version;
    working=true;error=false;
    const detail=!format&&values.mode!=='mass';
    status=format?'正在提取用地和临街边…':detail?'正在拆分母件，检查 UV、材质和碰撞并生成 FBX…':'正在读取截面、合并体量与装配立面…';show();
    try{
      const ctx=get(),state=JSON.stringify(ctx.state);
      const data={...ctx.info,draftId:ctx.draftId,revision:ctx.revision};
      if(format)Object.assign(data,{action:'export',format});
      else{
        const {unit,axis,ground,x,y,yaw,scale,groundH,floorH}=values;
        if(![x,y,yaw,scale,groundH,floorH].every(Number.isFinite))throw Error('请补齐偏移、比例和目标层高。');
        Object.assign(data,{action:'read',format:file.name.split('.').at(-1).toLowerCase(),data:await read(file),
          options:{unit,axis,ground,xCm:x*100,yCm:y*100,yawDegrees:yaw,scale,
            groundCm:groundH*100,floorCm:floorH*100}});
      }
      if(id!==version)return;
      if(detail)Object.assign(data.options,{mode:values.mode,uvMode:values.uvMode});
      const res=await api(detail?'p1-detail':'massing',data);
      if(id!==version)return;
      if(JSON.stringify(get().state)!==state)throw Error('参数已变化，已保留当前修改。请重新试装。');
      if(format){
        const link=document.createElement('a'),bytes=Uint8Array.from(atob(res.data),c=>c.charCodeAt(0));
        const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
        link.href=url;
        link.download='P1_'+(ctx.state.name||'Site').replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g,'_').slice(0,36)+'_'+res.stamp.slice(0,7)+'.'+format;
        link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
        status='已导出 '+res.areaM2+' m² · '+format.toUpperCase()+'。';
      }else{
        if(detail)CityDetail.put(res.preview);
        const target=CityRecipe.fromMass(ctx.b,ctx.state,res);
        apply(target);
        status=detail?'已处理 '+res.stats.assets+' 个母件，装配 '+res.stats.instances+' 件。':'已试装 '+res.objects+' 个实体。确认效果后写入草案。';
      }
      if(res.warnings?.length)status+=' '+res.warnings.slice(0,4).join(' ');
    }catch(e){
      if(id!==version)return;
      status=e.message;error=true;
    }finally{
      if(id===version){working=false;show();}
    }
  }
  return {panel,bind,reset,invalidate,get pending(){return working;}};
}
