// Motion performance for V. Expression channels are part of the portable model.
export function faceRig(root){
  const channels=[],inside=[];
  root.traverse(o=>{
    if(!o.isMesh||o.userData.part!=='head'||!o.morphTargetDictionary)return;
    const ids=o.morphTargetDictionary;
    if(/^Iris|^Eye_/.test(o.name))inside.push(o);
    channels.push([o,ids]);
  });
  return ({blink=0,smile=0,concern=0,x=0,y=0}={},yaw=0)=>{
    const sat=x=>Math.min(1,Math.max(0,x));
    const b=sat(blink),k=(1-b)**2*Math.max(.14,Math.cos(yaw*Math.PI/180));
    const vals={BlinkL:b,BlinkR:b,Smile:sat(smile)*(1-sat(concern)),Concern:sat(concern),
      LookLeft:sat(-x)*k,LookRight:sat(x)*k,LookUp:sat(-y)*k,LookDown:sat(y)*k};
    for(const [o,ids] of channels){
      if('BlinkProfile' in ids)o.morphTargetInfluences[ids.BlinkProfile]=b*o.morphTargetInfluences[ids.Profile];
      for(const [n,w] of Object.entries(vals)){
        if(n in ids)o.morphTargetInfluences[ids[n]]=n==='Smile'&&('BlinkL' in ids||'BlinkR' in ids)?w*(1-b):w;
      }
    }
    for(const o of inside)o.visible=b<.965;
  }
}
