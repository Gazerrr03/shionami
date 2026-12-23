const $=id=>document.getElementById(id)
const names={local:'支路',secondary:'次干路',arterial:'主干路'}
const info={local:'两侧步道',secondary:'两侧骑行道',arterial:'宽幅步道'}
function swatch([width,bike,walk],index){
 const d=50/(width+2*(bike+walk)),x=walk*d,y=bike*d
 const center=25,lane=(50-2*x-2*y)/(2*(index+1))
 let stripes=''
 for(let i=1;i<=index;i++)for(const sign of [1,-1])stripes+=`<path d="M${center+sign*lane*i} 0V34" stroke="#fff" stroke-width="1" stroke-dasharray="5 4"/>`
 return `<svg viewBox="0 0 50 34" aria-hidden="true"><rect width="50" height="34" fill="#d5d3c6"/>
 <rect x="${x}" width="${50-2*x}" height="34" fill="#b36e59"/><rect x="${x+y}" width="${50-2*x-2*y}" height="34" fill="#575f65"/>
 <path d="M24 0V34M26 0V34" stroke="#ffe300" stroke-width="1"/>${stripes}</svg>`
}
export function createDock(presets,select,tool){
 const dock=document.createElement('div')
 dock.id='roadDock'
 dock.hidden=true
 dock.innerHTML=`<b>快速铺路</b>${Object.entries(presets).map(([key,values],i)=>{
  const span=(values[0]+2*(values[1]+values[2]))/100
  return `<button data-quick="${key}" title="${names[key]} · ${info[key]}　${i+4}">${swatch(values,i)}<span>${names[key]}<small>${span} m</small></span></button>`
 }).join('')}<i></i><button id="quickUpgrade" title="按当前路型改造街段　U"><svg class="icon" viewBox="0 0 24 24"><path d="M4 8h16l-5-5M20 16H4l5 5"/></svg>升级</button>
 <button id="quickRemove" title="点按删除街段，可撤销　X"><svg class="icon" viewBox="0 0 24 24"><path d="M4 8h16M9 8V4h6v4M6 8l1 13h10l1-13M10 12v5m4-5v5"/></svg>拆路</button>`
 $('viewport').after(dock)
 dock.onclick=e=>{
  const b=e.target.closest('button')
  if(b?.dataset.quick)select(b.dataset.quick)
  else if(b?.id==='quickUpgrade')tool('upgrade')
  else if(b?.id==='quickRemove')tool('remove')
 }
 return (on,key,action,disabled)=>{
  dock.hidden=!on
  dock.inert=disabled
  for(const b of dock.querySelectorAll('[data-quick]'))b.setAttribute('aria-pressed',b.dataset.quick===key)
  $('quickUpgrade').setAttribute('aria-pressed',action==='upgrade')
  $('quickRemove').setAttribute('aria-pressed',action==='remove')
 }
}
