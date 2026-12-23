/* 街坊试排和建筑目录使用同一个多选与共顶校验。 */
window.RoofSelection=(()=>{
  function buttons(host,picked,run){
    const joined=picked.some(c=>c.roofMesh?.members?.length>1);
    const canJoin=picked.length>=2&&picked.every(c=>c.pitchRoof);
    host.hidden=!canJoin&&!joined;
    host.replaceChildren();
    if(host.hidden)return;
    const b=document.createElement('button');
    b.className='wide';
    b.id=host.id==='bpRoofActions'?(joined?'bpSplit':'bpMerge'):(joined?'designSplit':'designMerge');
    b.textContent=joined?'拆为独立屋顶':'合并屋顶 · '+picked.length+' 栋';
    b.onclick=()=>run(picked,!joined);host.append(b);
  }
  async function edit(items,picked,merge){
    const ids=[...new Set(merge?picked.map(c=>c.id):picked.flatMap(c=>c.roofMesh?.members?.length>1?c.roofMesh.members:[]))].sort();
    const src=items.filter(c=>ids.includes(c.id));
    if(ids.length<2||ids.length!==src.length||src.some(c=>c.locked||!c.pitchRoof))throw Error('请选择两栋以上未锁定的坡顶建筑。');
    const put=src.map(c=>({...c,roofGroup:merge?ids:[]}));
    const {meshes}=await api('roof-preview',{items:put.map(({cityModules,citySource,roofMesh,...c})=>c)});
    if(put.some(c=>meshes[c.id]?.members?.length!==(merge?ids.length:1)))throw Error('仅能合并檐高和坡度相同、彼此贴边的建筑。');
    return put.map(c=>({...c,roofMesh:meshes[c.id]}));
  }
  async function commit(picked,merge){
    const version={draftId:draft.draftId,revision:draft.revision,strictRevision:true};
    try{
      const put=await edit(arr(),picked,merge);
      await patch(put,[],version);
      note(merge?'所选建筑已合并屋顶。':'已恢复独立屋顶。');
    }catch(e){note(e.message,true);}
  }
  return {buttons,edit,commit};
})();