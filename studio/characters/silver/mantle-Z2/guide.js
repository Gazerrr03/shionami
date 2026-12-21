import * as T from "three";
export const crop=['clear','collar','eyes'];
export const hairParts=['coif','bangs','flow'];
export function clay(){
  return new T.MeshStandardMaterial({color:0xcecfea,metalness:0,roughness:.76,side:T.DoubleSide});
}
export function mount(asset,scene,mode) {
  const wig=new T.Group();
  wig.name="T · static test";
  wig.add(asset);
  const mat=clay(),tone=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false});
  let count=0;
  wig.traverse(o=>{if(o.isMesh){o.material=mat;count+=o.geometry.index.count/3;}});
  if(mode!=="Mix"&&count!==990358)throw Error("Unexpected geometry "+count);
  if(mode==="T"){
  wig.scale.setScalar(.626);
  wig.position.set(-.0003,.999-.626,-.0115);
  }
  wig.studyMaterial=(grey)=>{
    wig.traverse(o=>{if(o.isMesh)o.material=mode==='T'||grey?mat:tone});
  };
  scene.add(wig);
  return wig;
}


// Keep the eyelid-facing locks and the two long front locks. No second rear curtain.
export function keepFront(o) {
  if(o.userData.part==='bangs')return true;
  if(o.userData.part==='coif')return true;
  return /Combed|Outward|Lapel|Nape_crescent|Centre_fall/.test(o.name);
}



