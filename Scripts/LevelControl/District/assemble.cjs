// 在工作台原生参数求解器中建楼。每栋复读一次，检查详情页与落盘的模块、标高和轮廓。
const fs=require('node:fs'), R=require('../Web/city_recipe.js'),F=require('../Web/city_form.js');
const sites=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
let count=0,total=0;const out=fs.openSync(process.argv[3],'w');
fs.writeSync(out,'[');
const palette=[['brick','#A36A55','#855137'],['stone','#BAAB93','#49626A'],['concrete','#C8BDA6','#835037'],
  ['stone','#B5ACA4','#505C6B'],['concrete','#C3C4BF','#58666C']];
for(const s of sites){
  const source=s.src,grade=source.priority,detail=grade==='P2',id=source.faceId;
  const h=source.heightCm,fit=s.fit;
  const site=F.lots.frame(fit);
  const b=R.create(s.id,s.pos,[]);
  b.cityLotId=s.lotId;b.group='武昌 · '+grade;
  const [material,color,accent]=palette[detail?id%3:3+id%2];
  b.name=grade+' · '+source.road+' · '+id;
  const floors=h/300,parapetCm=floors===1?36:floors===2?64:88;
  const floorCm=floors===1?300:Math.round((h-parapetCm-285)/(floors-1));
  const shop=detail&&source.distanceCm<1800&&site.edge.len>600;
  const p=F.normalize({...F.defaults,priority:grade,widthCm:site.widthCm,depthCm:site.depthCm,
    floors,groundCm:h-parapetCm-floorCm*(floors-1),floorCm,parapetCm,corner:'square',
    use:shop?(floors===1?'shop':'mixed'):floors>=12?'office':'home',
    window:shop?'tall':floors>=12?'ribbon':'grid',
    bays:Math.round(site.edge.len/(detail?335:420)),windowHeightCm:180,
    signType:'none',canopy:site.maxPanelCm>=90},fit);
  const state={fit,params:p,name:b.name,style:{material,color,accent},positionCm:s.pos,yawDegrees:s.yaw,nightPercent:0};
  const model=R.solve(state),c=R.compose(b,[],state,model,false);
  c.surveySource=source;
  R.validate(c);
  const reopened=R.solve(R.init(R.scan([c])[0],[c]));
  if(JSON.stringify(reopened.footprints)!==JSON.stringify(c.planFootprintsCm)||JSON.stringify(reopened.parts)!==c.cityModules||c.sizeCm[2]!==h)
    throw Error('详情回读不一致 '+s.id);
  if(model.parts.some(r=>r[0].startsWith('survey/')))throw Error('非原生组件 '+s.id);
  count+=model.parts.length;fs.writeSync(out,(total++?',':'')+JSON.stringify(c));
}
fs.writeSync(out,']');fs.closeSync(out);
console.log('复读通过',total,'栋',count,'个装配件');
