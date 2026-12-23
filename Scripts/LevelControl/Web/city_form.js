/* 城市建筑的可复用构件。编辑器与 UE 消费同一组局部厘米坐标。
 * 局部 -Y 为临街面。形体原点是包围盒中心，楼体原点是底面中心。
 * [稳定键, 材质角色, 形体, x, y, z, 宽, 深, 高, yaw, 楼层, 碰撞]
 */
(function (root, factory) {
  'use strict';
  const node=typeof module!=='undefined' && module.exports;
  const api = factory(node?require('./city_footprint.js'):root?.CityFootprint,
    node?require('./city_access.js'):root?.CityAccess,
    node?require('./city_plan.js'):root?.CityPlan,
    node?{apply:(...args)=>require('./city_facade_finish.js').apply(...args)}:root?.CityFacadeFinish);
  if (root) root.CityForm = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : null, function (lots,access,plan,finish) {
  'use strict';
  // 招牌由共享母件按行程组字。英文用固定 5×7 字格，汉字采本机 16×16 字格；装配表保存最终笔画。
  const latin={
    A:[14,17,17,31,17,17,17],B:[30,17,17,30,17,17,30],C:[15,16,16,16,16,16,15],
    D:[30,17,17,17,17,17,30],E:[31,16,16,30,16,16,31],F:[31,16,16,30,16,16,16],
    G:[15,16,16,23,17,17,15],H:[17,17,17,31,17,17,17],I:[31,4,4,4,4,4,31],
    J:[7,2,2,2,2,18,12],K:[17,18,20,24,20,18,17],L:[16,16,16,16,16,16,31],
    M:[17,27,21,21,17,17,17],N:[17,25,21,19,17,17,17],O:[14,17,17,17,17,17,14],
    P:[30,17,17,30,16,16,16],Q:[14,17,17,17,21,18,13],R:[30,17,17,30,20,18,17],
    S:[15,16,16,14,1,1,30],T:[31,4,4,4,4,4,4],U:[17,17,17,17,17,17,14],
    V:[17,17,17,17,17,10,4],W:[17,17,17,21,21,21,10],X:[17,17,10,4,10,17,17],
    Y:[17,17,10,4,4,4,4],Z:[31,1,2,4,8,16,31],0:[14,17,19,21,25,17,14],
    1:[4,12,4,4,4,4,14],2:[14,17,1,2,4,8,31],3:[30,1,1,14,1,1,30],
    4:[2,6,10,18,31,2,2],5:[31,16,16,30,1,1,30],6:[14,16,16,30,17,17,14],
    7:[31,1,2,4,8,8,8],8:[14,17,17,14,17,17,14],9:[14,17,17,15,1,1,14],' ':[0,0,0,0,0,0,0]
  };
  const characters=new Map();
  function han(ch){
    if(characters.has(ch))return characters.get(ch);
    let bits=globalThis.LL59_SIGN_GLYPHS?.[ch];
    if(!bits&&typeof document!=='undefined'){
      const paper=document.createElement('canvas');paper.width=paper.height=16;
      const ctx=paper.getContext('2d',{willReadFrequently:true});
      ctx.font='16px SimSun, "Microsoft YaHei", sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(ch,8,8);const data=ctx.getImageData(0,0,16,16).data;
      bits=Array.from({length:16},(_,j)=>Array.from({length:16},(_,i)=>data[(i+j*16)*4+3]>=78?'1':'0').join(''));
    }
    if(!bits||!bits.some(v=>v.includes('1')))throw Error('本机无法生成招牌字形 '+ch+'，请在工作台或建筑 MCP 中操作。');
    characters.set(ch,bits);return bits;
  }
  function lettering(text){
    const big=/[\u4e00-\u9fff]/.test(text);
    const chars=[...text.toUpperCase()].map(ch=>{
      if(!latin[ch])return han(ch);
      const rows=latin[ch].map(n=>n.toString(2).padStart(5,'0'));
      return big?['0000000000',...rows.flatMap(row=>Array(2).fill(row.replace(/./g,'$&$&'))),'0000000000']:rows;
    });
    return Array.from({length:big?16:7},(_,j)=>chars.map(c=>c[j]).join(big?'00':'0'));
  }
  const defaults = Object.freeze({
    widthCm: 2400, depthCm: 1650, floors: 6, groundCm: 440, floorCm: 340,
    use: 'mixed', corner: 'round', corners: 'left', radiusCm: 320,
    window: 'grid', bays: 6, windowRatio: .72, sillCm: 78, windowHeightCm: 210,
    entryWidthCm: 220, entryOffsetCm: 0, recess: 'none', recessCm: 220,
    annex: 'none', annexWidthCm: 800, annexDepthCm: 500, annexFloors: 2,
    parapetCm: 90, canopy: true
  });
  const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
  const round = x => Math.round(x * 1000) / 1000 || 0;
  const radians = angle => angle * Math.PI / 180;
  const wall = 20;
  const detailLimit = 12000;
  const overflow = Symbol('detailLimit');

  // 返回前左、前右、后右、后左的切角距离。四个整数的次序与外轮廓一致。
  function cuts(p) {
    const r = p.corner === 'square' ? 0 : p.radiusCm;
    return [p.corners === 'right' ? 0 : r, p.corners === 'left' ? 0 : r,
            p.corners === 'all' ? r : 0, p.corners === 'all' ? r : 0];
  }
  function recessed(p, ground) {
    return p.recess === 'both' || p.recess === (ground ? 'arcade' : 'balcony');
  }
  function floorTop(p, f) {
    return round(p.groundCm + (f - 1) * p.floorCm);
  }
  // 最浅的 120 cm 步廊也要能容纳柱脚和门套之间的角色胶囊。
  function facingDepth(setback, offset) {
    const relief = setback>0 && offset<0 ? clamp((setback-109)/21,.5,1) : 1;
    return setback + offset*relief;
  }
  // 以临街面的切线和进深为局部轴。凸地块只要检查两个深度截面即可保证中间全程在墙内。
  function roomRange(site,face,s,depth,center){
    if(site?.room)return site.room(face,s+depth,center);
    let left=face.from+6,right=face.to-6;
    if(site)for(const side of site.faces){
      if(side===site.edge)continue;
      const slope=side.u*site.edge.v-side.v*site.edge.u;
      for(const d of [s+20,s+depth]){
        const h=side.inside(face.at(0,d))-26;
        if(Math.abs(slope)<1e-7){if(h<0)return null;}
        else if(slope>0)left=Math.max(left,-h/slope);
        else right=Math.min(right,-h/slope);
      }
    }
    return left<right?[left,right]:null;
  }
  // 每个矩形都是一个共享方块。先合并同行连续像素，再合并相同宽度的相邻行。
  function strokes(rows){
    const rects=[];
    let last=new Map();
    for(const [y,bits] of rows.entries()){
      const next=new Map();
      for(const run of bits.matchAll(/1+/g)){
        const x=run.index,w=run[0].length,id=x+'/'+w;
        let box=last.get(id);
        if(box)box.h++;
        else {box={x,y,w,h:1};rects.push(box);}
        next.set(id,box);
      }
      last=next;
    }
    return rects;
  }
  // 铺装边同时预留入口净宽、两侧门垛。若圆角切掉直墙，门与开间随直墙收拢。
  function normalize(input = {},fit=null,mass=null) {
    const raw = input || {};
    if(mass?.authored){
      // 完整精模含落地窗框、百叶和雨棚细边，不把这些投影当成待安装的 20 cm 参数墙。
      const levels=mass.levelsCm,n=levels.length-1;
      return normalize({...raw,periodRoof:undefined,facadeFinish:undefined,priority:'P1',interior:'facade',signType:'none',canopy:false,corner:'square',
        annex:'none',recess:'none',widthCm:mass.widthCm,depthCm:mass.depthCm,floors:n,groundCm:levels[1],
        floorCm:n>1?(levels[n]-levels[1])/(n-1):raw.floorCm,parapetCm:0});
    }
    const site = mass ? lots.massFrame(mass) : fit ? lots.frame(fit) : null;
    const p = {};
    if(!mass&&['gable','spire','shed','mansard','lantern'].includes(raw.periodRoof))p.periodRoof=raw.periodRoof;
    if(raw.facadeFinish==='street')p.facadeFinish='street';
    function size(key, min, max, integer = false) {
      const v = raw[key];
      const n = typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN;
      const val = Number.isFinite(n) ? n : defaults[key];
      p[key] = round(clamp(integer ? Math.round(val) : val, min, max));
    }
    function choice(key, allowed) {
      p[key] = allowed.includes(raw[key]) ? raw[key] : defaults[key];
    }
    size('widthCm', 500, 15000);
    size('depthCm', 500, 15000);
    if(site){p.widthCm=site.widthCm;p.depthCm=site.depthCm;}
    size('floors', 1, 40, true);
    size('groundCm', 260, 850);
    size('floorCm', 250, 600);
    if(mass){
      p.floors=mass.levelsCm.length-1;
      p.groundCm=round(mass.levelsCm[1]);
      if(p.floors>1)p.floorCm=round((mass.levelsCm.at(-1)-mass.levelsCm[1])/(p.floors-1));
    }
    choice('use', ['mixed', 'shop', 'office', 'home']);
    choice('corner', ['square', 'chamfer', 'round']);
    if(site)p.corner='square';
    choice('corners', ['left', 'right', 'front', 'all']);
    const nx = ['left', 'right'].includes(p.corners) ? 1 : 2;
    const ny = p.corners === 'all' ? 2 : 1;
    size('radiusCm', 40, Math.min(4000, Math.floor((p.widthCm - 280) / nx),
                                 Math.floor((p.depthCm - 280) / ny)));
    const [fl, fr, br, bl] = cuts(p);
    choice('recess', ['none', 'balcony', 'arcade', 'both']);
    if(mass)p.recess='none';
    size('recessCm', 120, Math.min(1200, p.depthCm - br - 240));
    if(site && p.recess!=='none' && !lots.frontage(site,p.recessCm)){
      if(!lots.frontage(site,120))p.recess='none';
      else{
        let lo=120,hi=Math.floor(p.recessCm);
        while(lo<hi){
          const mid=Math.ceil((lo+hi)/2);
          if(lots.frontage(site,mid))lo=mid;
          else hi=mid-1;
        }
        p.recessCm=lo;
      }
    }
    const siteFront=site && lots.frontage(site,p.recess==='none'?0:p.recessCm);
    const left = site ? -Math.floor(siteFront.to*1000)/1000 : -p.widthCm / 2 + Math.max(fl, wall);
    const right = site ? -left : p.widthCm / 2 - Math.max(fr, wall);
    const front = right - left;
    choice('window', ['grid', 'ribbon', 'curtain', 'tall', 'solid']);
    size('bays', 1, Math.min(24, Math.floor(front / 120)), true);
    size('windowRatio', .3, .95);
    const available = (mass?Math.min(...mass.levelsCm.slice(1).map((z,i)=>z-mass.levelsCm[i])):
      p.floors === 1 ? p.groundCm : p.floorCm) - 46;
    size('sillCm', 0, Math.min(200, available - 50));
    size('windowHeightCm', 50, Math.min(800, available - p.sillCm));
    size('entryWidthCm', 100, Math.min(800, front - 72));
    const half = p.entryWidthCm / 2;
    size('entryOffsetCm', left + half + 36, right - half - 36);
    choice('annex', ['none', 'left', 'right', 'back']);
    if(site)p.annex='none';
    const recess = (recessed(p, true) || (p.floors > 1 && recessed(p, false))) ? p.recessCm : 0;
    const span = p.annex === 'back' ? p.widthCm - Math.max(bl, wall) - Math.max(br, wall)
      : p.annex === 'left' ? p.depthCm - Math.max(fl, recess) - bl
      : p.annex === 'right' ? p.depthCm - Math.max(fr, recess) - br : 10000;
    size('annexWidthCm', 180, Math.min(10000, span));
    size('annexDepthCm', 250, 6000);
    size('annexFloors', 1, p.floors, true);
    size('parapetCm', 0, 160);
    if(mass)p.parapetCm=0;
    if (p.parapetCm > 0) p.parapetCm = Math.max(1, p.parapetCm);
    p.canopy = typeof raw.canopy === 'boolean' ? raw.canopy : defaults.canopy;
    // 老草案不补字段，入口和外观保持原有装配。仅显式分级启用新模块。
    if(['P1','P2','P3'].includes(raw.priority))p.priority=raw.priority;
    if(mass)p.priority='P1';
    if(p.priority==='P1'){
      p.interior=['lobby','shop','facade'].includes(raw.interior)?raw.interior:'lobby';
      if(p.interior!=='facade'){
        const room=roomRange(site,siteFront||makeSides(p).front,recessed(p,true)?p.recessCm:0,204);
        const x0=room&&Math.max(left+30,room[0]),x1=room&&Math.min(right-30,room[1]);
        if(!room||x1-x0<110.01)p.interior='facade';
        else{
          p.entryWidthCm=round(clamp(p.entryWidthCm,110,x1-x0-.005));
          const min=x0+p.entryWidthCm/2,max=x1-p.entryWidthCm/2;
          const jamb=Math.min(36,(front-p.entryWidthCm)/2);
          const center=clamp(p.entryOffsetCm,left+jamb+p.entryWidthCm/2,right-jamb-p.entryWidthCm/2);
          p.entryOffsetCm=round(clamp(center,min,max));
        }
      }
    }
    if(p.priority==='P1'||p.priority==='P2'){
      p.signType=['none','fascia','blade','billboard'].includes(raw.signType)?raw.signType:
        p.priority==='P2'?'fascia':'none';
      const width=typeof raw.signWidthCm==='number'||typeof raw.signWidthCm==='string'&&raw.signWidthCm.trim()
        ?Number(raw.signWidthCm):NaN;
      p.signWidthCm=round(clamp(Number.isFinite(width)?width:480,80,2400));
      const text=typeof raw.signText==='string'?raw.signText:'';
      p.signText=text.replace(/[^A-Za-z0-9\u4e00-\u9fff ]/g,'').trim().slice(0,10).trim()||'NOVA';
    }
    return p;
  }

  // 同一份轮廓用于俯视选中、约束检查及 slab 分拆。quarter 的边界与 UE 16 段扇形一致。
  function outline(p) {
    const a = p.widthCm / 2, b = p.depthCm / 2;
    const ring = [], edgeKeys = [], corners = [];
    for (const [index, r] of cuts(p).entries()) {
      const sx = [-1, 1, 1, -1][index], sy = [-1, -1, 1, 1][index];
      const yaw = [180, 270, 0, 90][index];
      const x = sx * (a - r), y = sy * (b - r);
      const n = p.corner === 'round' ? 16 : 1;
      if (r) {
        corners.push({index, x, y, sx, sy, yaw, r});
        for (let i = 0; i <= n; ++i) {
          const t = radians(yaw + i * 90 / n);
          ring.push([round(x + r * Math.cos(t)), round(y + r * Math.sin(t))]);
          if (i < n) edgeKeys.push('corner'+index+'/'+i);
        }
      } else ring.push([round(x), round(y)]);
      edgeKeys.push(['front','right','back','left'][index]);
    }
    return {ring, edgeKeys, corners};
  }

  // 墙段按逆时针排列。t 沿墙面前进，s 为向室内的距离。
  function side(angle, x, y, from, to, name) {
    const c = Math.round(Math.cos(radians(angle))), s = Math.round(Math.sin(radians(angle)));
    return {angle, from, to, name,
      at(t, depth) { return [x + t * c - depth * s, y + t * s + depth * c]; }};
  }
  function makeSides(p) {
    const [fl, fr, br, bl] = cuts(p);
    const a = p.widthCm / 2, b = p.depthCm / 2;
    return {
      front: side(0, 0, -b, -a + Math.max(fl, wall), a - Math.max(fr, wall), 'front'),
      right: side(90, a, 0, -b + fr, b - br, 'right'),
      back: side(180, 0, b, -a + Math.max(br, wall), a - Math.max(bl, wall), 'back'),
      left: side(-90, -a, 0, -b + bl, b - fl, 'left')
    };
  }

  // 附楼的轴线在选面图、楼板及立面装配中共享。
  function wingRange(p,sides) {
    if(p.annex==='none')return null;
    const attached=sides[p.annex],b=p.depthCm/2;
    let {from,to}=attached;
    if (recessed(p, true) || (p.floors > 1 && recessed(p, false))) {
      if (attached === sides.right) from = Math.max(from, -b + p.recessCm);
      if (attached === sides.left) to = Math.min(to, b - p.recessCm);
    }
    const start=(from + to - p.annexWidthCm) / 2;
    return {attached,start,end:start+p.annexWidthCm};
  }

  function assemble(p, tier, site=null, circulation=null, layout=null, fit=null, skins=null) {
    const a = p.widthCm / 2, b = p.depthCm / 2;
    const [fl, fr, br, bl] = cuts(p);
    const {ring, edgeKeys, corners} = site
      ? {ring:site.ring,edgeKeys:site.faces.map(e=>'edge'+e.index),corners:[]} : outline(p);
    const mass=site?.mass;
    const walk=circulation&&access.plan(site,p,circulation);
    function throughWindow(face){
      return walk?walk.open(floor,face.regionIndex??site.edge.regionIndex):floor===1&&openGround;
    }
    const footprints = mass?mass.footprintsCm:fit?.survey?.sections||[ring], sides = makeSides(p);
    let section=site;
    let floorParts=mass?site.floorParts:site && footprints.flatMap(lots.floorPieces);
    if(site)sides.front=lots.frontage(site,p.recess==='none'?0:p.recessCm);
    const heightCm = mass?mass.levelsCm.at(-1):floorTop(p, p.floors);
    const parts = [],remarks=[];
    let floor = 1, prefix = 'main/', lo = 0, hi = 0;
    const retail = ['mixed', 'shop'].includes(p.use);
    const openGround=p.priority==='P1'&&(p.interior==='lobby'||p.interior==='shop');
    let passage=null;
    let style = p.window,explicitWindow=false;
    const {attached,start,end}=wingRange(p,sides)||{};
    const annexDepth = p.annexDepthCm;
    if (attached) {
      footprints.push([attached.at(start, -annexDepth), attached.at(end, -annexDepth),
                       attached.at(end, 0), attached.at(start, 0)].map(q => q.map(round)));
    }

    function add(key, role, shape, x, y, z, w, d, h, yaw, collision) {
      if (w <= .201 || d <= .201 || h <= .201) return;
      if (parts.length >= detailLimit) throw overflow;
      parts.push([prefix + key, role, shape, round(x), round(y), round(z), round(w), round(d),
                  round(h), round((yaw+540)%360-180), floor, collision]);
    }
    function box(key, role, x1, x2, y1, y2, z1, z2, hit = false) {
      add(key, role, 'box', (x1+x2)/2, (y1+y2)/2, (z1+z2)/2,
          x2-x1, y2-y1, z2-z1, 0, hit);
    }
    function panel(face, key, role, t1, t2, s1, s2, z1, z2, hit = false) {
      if(fit?.survey){
        s1=Math.max(s1,-site.maxPanelCm);
        s2=Math.max(s2,-site.maxPanelCm);
      }
      const xy = face.at((t1+t2)/2, (s1+s2)/2);
      add(key, role, 'box', xy[0], xy[1], (z1+z2)/2, t2-t1, s2-s1, z2-z1, face.angle, hit);
    }
    function cornerBlock(c, key, role, z1, z2, hit = true, inset = 0) {
      const r = c.r - inset * 2;
      // 仅缩放三角柱会让斜面仍停在原平面，内衬必须同时向圆心平移。
      const center = c.r / 2 - inset * .75;
      add(key, role, p.corner === 'chamfer' ? 'wedge' : 'quarter',
          c.x + c.sx * center, c.y + c.sy * center,
          (z1+z2)/2, r, r, z2-z1, c.yaw, hit);
    }
    function slab(tag, role, z1, z2) {
      if(site){
        const pieces=walk?access.slabs(section,walk.cores,floor,tag==='roof'):floorParts;
        pieces.forEach(({shape,x,y,w,d,angle},i)=>
          add(tag+'/band'+i,role,shape,x,y,(z1+z2)/2,w,d,z2-z1,angle,true));
        return;
      }
      const rf = Math.max(fl, fr);
      box(tag+'/center', role, -a, a, -b+rf, b-br, z1, z2, true);
      if (rf) box(tag+'/front', role, -a+fl, a-fr, -b, -b+rf, z1, z2, true);
      if (br) box(tag+'/back', role, -a+bl, a-br, b-br, b, z1, z2, true);
      for (const c of corners) cornerBlock(c, tag+'/c'+c.index, role, z1, z2);
    }
    function kerb(tag, poly, z, h) {
      // 按转角一半求相邻段内缘交点。两端用直角楔块拼成斜切口，避免折角压面。
      if (h <= 0) return;
      const depth = 16;
      const segments = poly.map(([x,y],i) => {
        const [x2,y2] = poly[(i+1)%poly.length];
        const dx=x2-x, dy=y2-y, len=Math.hypot(dx,dy);
        return {x,y,len,u:dx/len,v:dy/len,yaw:Math.atan2(dy,dx)*180/Math.PI};
      });
      const ends = segments.map((b,i) => {
        const a = segments.at(i-1);
        const offset=depth*(a.u*b.v-a.v*b.u)/(1+a.u*b.u+a.v*b.v);
        return fit?.survey?clamp(offset,0,Math.min(a.len,b.len)/2):offset;
      });
      segments.forEach(({x,y,len,u,v,yaw},i)=>{
        const l = ends[i], r = ends[(i+1)%poly.length];
        const place = (key,shape,t,w,d,angle) =>
          add(tag+'/'+edgeKeys[i]+'/'+key,'roof',shape,x+u*t-v*depth/2,y+v*t+u*depth/2,
              z+h/2,w,d,h,angle,true);
        place('l','wedge',l/2,depth,l,yaw+90);
        place('span','box',(l+len-r)/2,len-l-r,depth,yaw);
        place('r','wedge',len-r/2,r,depth,yaw);
      });
    }

    // 多层商业首层保留挑高橱窗。单层商铺直接套用窗台、净高和开间宽度。
    function opening() {
      let sill = p.sillCm, height = p.windowHeightCm;
      if (retail && floor===1 && p.floors>1) {
        sill = 18;
        height = Math.min(340, hi - lo - sill - 36);
      }
      const sillZ = lo + Math.min(sill, hi-lo-68);
      return [sillZ, Math.min(sillZ + height, hi - 12)];
    }

    // 真正的窗台、窗侧墙垛、过梁与内退玻璃。背衬保留凹深，玻璃不与其他表面共面。
    function facade(face, key, t0, t1, s, count, front = false) {
      const span = t1-t0;
      const ground = floor === 1;
      const commercial = retail && ground;
      const through = throughWindow(face);
      if(walk&&through)key='real/'+key;
      // 用整条通梃替代逐窗短梃，仅精简非临街次要细节。保留所有碰撞、原窗格坐标及亮窗分区键。
      const economy = p.priority==='P3'&&!front&&(!site||face.u<=.55);
      const solid = ground ? 'base' : 'wall';
      // 狭窄地块的凸窗先保留墙体和玻璃净尺寸，再按剩余退距剪短窗眉、遮阳条。
      const depth=offset=>Math.max(site&&s<0?-section.setbackCm:-Infinity,facingDepth(s,offset));
      const part = (id,role,u,v,d0,d1,z0,z1,hit=false) =>
        panel(face,key+'/'+id,role,u,v,depth(d0),depth(d1),z0,z1,hit);
      if (style === 'solid' || span < 100) {
        part('panel', solid, t0,t1,0,wall,lo,hi,true);
        if (style === 'solid' && span > 250 && front && !commercial)
          part('joint', 'trim',t0,t1,-3,0,hi-22,hi-16);
        return;
      }

      const [low, high] = opening();
      const n = Math.max(1, Math.min(count, Math.floor(span/100)));
      const coarse = !ground && !front && tier >= 2 && !explicitWindow;
      const band = style === 'curtain' || style === 'ribbon' || coarse;
      const rich = tier === 0 || (tier <= 1 && front) || ground;
      const bay = span/n;
      const ratio = commercial && p.floors>1 ? .90 : p.windowRatio;
      const pier = bay * (1-ratio);
      const edge = pier/2;
      part('sill', solid, t0,t1,0,wall,lo,low,true);
      part('lintel', solid, t0,t1,0,wall,high,hi,true);
      part('left', solid, t0,t0+edge,0,wall,low,high,true);
      part('right', solid, t1-edge,t1,0,wall,low,high,true);
      if(!through)part('inside','inner',t0+edge,t1-edge,wall-4,wall-1,low,high);
      if (band)
        part('glass','glass',t0+edge,t1-edge,6,9,low,high,true);
      if (!economy&&(style === 'ribbon' || commercial || (front && tier <= 1))) {
        part('hood','trim',t0+11,t1-11,-7,0,high,high+6);
        if (low-lo >= 5) part('edge','frame',t0+11,t1-11,-6,0,low-5,low);
      }
      const dress=commercial&&!through&&!economy;
      if (dress && band) part('strip','light',t0+edge,t1-edge,10,16,high-8,high-3);
      const commonBar=economy&&rich&&n>1;
      if(commonBar&&style==='curtain'){
        const z=high-Math.min(55,(high-low)*.25);
        part('transom','frame',t0+edge,t1-edge,-6,0,z-3,z+3);
      }
      if(commonBar&&!band&&style==='grid'&&high-low>90&&bay-pier>=55)
        part('transom','frame',t0+edge,t1-edge,-3,0,high-40,high-35);
      for (let j=0;j<n;j++) {
        const x = t0+j*bay;
        const l = x+(j===0 ? edge : pier/2);
        const r = x+bay-(j===n-1 ? edge : pier/2);
        const bayKey = 'b'+j+'/';
        if (j>0) {
          if (band) {
            part(bayKey+'post', 'frame',x-pier/2,x+pier/2,-5,6,low,high);
            if(through)part(bayKey+'return','frame',x-pier/2,x+pier/2,9,wall,low,high);
            if (front && (commercial || style==='curtain') && tier<2)
              part(bayKey+'blade','trim',x-2.4,x+2.4,-14,-5,low,high);
          } else {
            part(bayKey+'pier',solid,x-pier/2,x+pier/2,0,through?wall:wall-4,low,high,true);
          }
        }
        if (!band) part(bayKey+'glass','glass',l,r,6,9,low,high,true);
        if (dress && !band) part(bayKey+'strip','light',l,r,10,16,high-8,high-3);
        if (rich && !band && r-l >= 55) {
          const center = style==='tall' ? l+(r-l)*.27 : (l+r)/2;
          part(bayKey+'bar','frame',center-2.4,center+2.4,0,6,low,high);
          if (!commonBar&&style === 'grid' && high-low>90)
            part(bayKey+'divider','frame',l,r,-3,0,high-40,high-35);
        }
        if (rich && front && style==='tall' && l-4>=t0+11)
          part(bayKey+'blade','accent',l-4,l,-13,0,low,high);
        if (!commonBar&&rich && style==='curtain') {
          const transom = high-Math.min(55,(high-low)*.25);
          part(bayKey+'bar','frame',l,r,0,6,transom-3,transom+3);
        }
        if (dress && r-l>80 && high-low>84) {
          // 橱窗陈列台与挑高灯槽在真实玻璃背后，绝不侵入入口。
          part(bayKey+'display','accent',l+(r-l)*.15,r-(r-l)*.15,10,16,low+11,low+48);
          part(bayKey+'cap','light',l+(r-l)*.12,r-(r-l)*.12,10,16,low+48,low+50);
        }
      }
    }

    // 入口封闭时使用实体门扇防穿帮。开放入口只加侧垛，不在门洞后铺玻璃或视差片。
    function threshold(face,from,to,s,left,right,cap,enterable){
      const depth=d=>Math.max(site?-site.setbackCm:-Infinity,facingDepth(s,d));
      const trim=(id,role,x0,x1,d0,d1,z0,z1,hit=false)=>
        panel(face,'priority/'+id,role,x0,x1,depth(d0),depth(d1),z0,z1,hit);
      const center=(left+right)/2;
      if(!enterable){
        trim('closed/leaf','door',left,right,5,wall,lo,cap,true);
        if(p.priority==='P3')return;
        trim('closed/mullion','frame',center-2,center+2,-1,5,lo,cap);
        for(const [k,u,v,handle] of [['left',left+5,center-4,center-10],['right',center+4,right-5,center+10]]){
          trim('closed/'+k+'/pane','glass',u,v,2,5,lo+25,cap-9);
          trim('closed/'+k+'/pull','accent',handle-1.6,handle+1.6,-5,2,lo+83,lo+140);
          trim('closed/'+k+'/kick','trim',u,v,1,5,lo+5,lo+19);
        }
      }
      if(face!==sides.front)return;
      for(const [k,a,b] of [['left',left-21,left-10],['right',right+10,right+21]]){
        trim('storefront/'+k+'/reveal','trim',a,b,-17,-13,lo,cap);
        trim('storefront/'+k+'/guide','light',a+4,b-4,-18,-17,lo+22,cap-18);
        trim('storefront/'+k+'/back','frame',a+1,b-1,-13,0,lo,cap);
      }
      // 封闭展示面只占侧窗下口，在门垛与外墙之间独立布置。
      if(!enterable)for(const [k,x,y] of [['left',from+12,left-30],['right',right+30,to-12]]){
        if(y-x<116)continue;
        const l=(x+y)/2-Math.min(116,(y-x)*.41),r=x+y-l;
        const part=(id,role,a,b,y0,y1,z0,z1)=>trim('display/'+k+'/'+id,role,a,b,y0,y1,lo+z0,lo+z1);
        part('case','frame',l,r,-18,-14,28,78);
        for(const [i,t] of [l+9,r-9].entries())part('mount'+i,'trim',t-4,t+4,-14,6,39,64);
        part('insert','accent',l+4,r-4,-19,-18,33,73);
        part('lip','light',l+4,r-4,-20,-19,68,71);
        for(let i=0;i<3;i++){
          const u=l+(r-l)*(.22+i*.28);
          part('groove'+i,'trim',u-2,u+2,-20,-19,38,60);
        }
      }
    }
    function interior(face,s){
      const center=p.entryOffsetCm,shop=p.interior==='shop';
      const key='priority/'+p.interior+'/';
      const part=(id,role,u,v,d0,d1,z0,z1,hit=false)=>
        panel(face,key+id,role,u,v,s+d0,s+d1,lo+z0,lo+z1,hit);
      // 先保证从门洞向室内 1.8 米的直行净空。遇到斜墙，逐段缩短室内陈设范围。
      let end=Math.max(204,Math.min(940,p.depthCm-br-s-28)),range;
      for(;;){
        range=roomRange(site,face,s,end,center);
        if(range&&range[0]<=center-55+.001&&range[1]>=center+55-.001)break;
        if(end<=204)return;
        end=Math.max(204,end-32);
      }
      const [L,R]=range,H=hi-lo;
      const lamp=(n,x,z0,z1)=>{
        part('ceiling/'+n+'/track','frame',x-9,x+9,z0,z1,H-5,H);
        part('ceiling/'+n+'/line','light',x-6,x+6,z0+4,z1-4,H-6,H-5);
      };
      lamp('entry',center,37,Math.min(end-8,450));
      const span=R-L,placeRight=R-center>=center-L;
      // 低矮或极浅的门厅将柜台靠后，入口至最靠前柜面始终不小于 1.8 米。
      const depth=clamp(end-180,24,62),y1=Math.min(end,605),y0=y1-depth;
      const lateral=placeRight?R-center:center-L;
      const off=lateral>235&&end>370;
      if(mass&&off)passage=lots.courtPassage(site,face,center);
      if(passage){
        // 贯通走廊两端各留半级过渡。室内面层高出地坪 3 cm，退距不足时不向街道外伸。
        const reach=Math.min(30,site.setbackCm-.5);
        if(reach>=18)panel(face,'court/streetSill','floor',center-p.entryWidthCm/2,center+p.entryWidthCm/2,
          -reach,0,0,1.5,true);
        panel(passage.face,'court/yardSill','floor',passage.t-80,passage.t+80,-30,0,0,1.5,true);
      }
      const gap=passage?100:75;
      const width=off?Math.min(260,lateral-gap-25):Math.min(235,span-10);
      const x=off?center+(placeRight?1:-1)*(gap+width/2):clamp(center,L+width/2+3,R-width/2-3);
      const x0=x-width/2,x1=x+width/2;
      const desk=shop?'checkout/':'reception/';
      part(desk+'plinth','frame',x0+4,x1-4,y0+3,y1-3,0,10,true);
      part(desk+'body','base',x0+2,x1-2,y0+2,y1-2,10,100,true);
      part(desk+'top','trim',x0,x1,y0,y1,100,106,true);
      part(desk+'inlay','accent',x0+7,x1-7,y0+1,y0+2,23,92);
      part(desk+'edge','light',x0+7,x1-7,y0,y0+1,88,92);
      part(desk+'terminal','frame',x-14,x+14,y0+8,y0+15,106,125);
      part(desk+'screen','glass',x-12,x+12,y0+7,y0+8,109,123);
      if(shop)for(const sign of [-1,1]){
        const t=x+sign*(width*.32),id=sign<0?'L':'R';
        part(desk+'stand'+id,'frame',t-10,t+10,y0+3,y0+21,106,110);
        part(desk+'stock'+id,'accent',t-7,t+7,y0+5,y0+18,110,sign<0?131:139);
      }
      // 大开间用带深度的服务核心筒收住后景。两侧留 1.6 m 绕行，最窄后场过道按 1.1 m 校验。
      // 仅允许走廊两侧布置核心筒，避免从主门看见内院门却走不过去。
      const roomWidth=passage?lateral-270:span-320;
      if(!walk?.cores.length&&end>=914&&roomWidth>=560){
        const width=Math.min(roomWidth,1230),half=width/2;
        const mid=passage?center+(placeRight?1:-1)*(110+half):(L+R)/2;
        const base=end-145;
        const core=(id,role,x0,x1,y0,y1,z0,z1,hit=false)=>
          part('core/'+id,role,mid+x0,mid+x1,base+y0,base+y1,z0,z1,hit);
        core('shaft','wall',-half,half,0,145,0,H,true);
        core('base','frame',-half,half,-4,0,0,18);
        core('head','trim',-half,half,-9,0,H-37,H-7);
        core('cove','light',-half+7,half-7,-10,-4,H-41,H-37);
        const top=Math.min(241,H-50);
        for(const sign of [-1,1]){
          const t=sign*half*.53,id=sign<0?'left/':'right/';
          core(id+'reveal','frame',t-99,t+99,-9,0,0,top+9);
          core(id+'doorL','door',t-90,t-1,-12,-9,0,top);
          core(id+'doorR','door',t+1,t+90,-12,-9,0,top);
          core(id+'indicator','light',t-12,t+12,-11,-9,top+1,top+6);
          const k=t-sign*115;
          core(id+'plate','accent',k-7,k+7,-3,0,97,143);
          core(id+'call','light',k-4,k+4,-4,-3,117,125);
          if(shop){
            core(id+'viewL','glass',t-71,t-21,-15,-12,127,171);
            core(id+'viewR','glass',t+21,t+71,-15,-12,127,171);
          }
        }
      }else if(!passage&&end>y1+140){
        const l=Math.max(L,x-width*.7),r=Math.min(R,x+width*.7);
        part('backdrop/panel','wall',l,r,end-11,end,0,H,true);
        part('backdrop/band','accent',l+4,r-4,end-13,end-11,122,204);
        for(let i=0;i<5;i++){
          const t=l+(r-l)*(i+1)/6;
          part('backdrop/rib'+i,'trim',t-2,t+2,end-16,end-13,128,197);
        }
        part('backdrop/wash','light',l+4,r-4,end-18,end-13,204,209);
      }
      // 商铺货架或门厅柱廊。陈设沿通道两侧布置，保留中央净宽及柜台前的空间。
      for(const sign of [-1,1]){
        const space=sign<0?center-L:R-center;
        if(space<144||end<300)continue;
        const col=center+sign*Math.min(space-34,240);
        const stop=Math.min(y0-128,end-45,480);
        if(stop<220)continue;
        const tag=sign<0?'left/':'right/';
        lamp(tag+'aisle',col,57,stop);
        // 侧翼采用可重复展岛或双人座，不在狭小铺面强塞整套陈设。
        if(space>=636&&stop>=288){
          const count=Math.min(3,1+Math.floor((space-636)/293));
          for(let i=0;i<count;i++){
            const axis=center+sign*(468+293*i);
            const wing=(id,role,l,r,a,b,z0,z1,hit=false)=>part(tag+(shop?'island':'lounge')+i+'/'+id,
              role,axis+l,axis+r,a,b,z0,z1,hit);
            const endY=Math.min(stop,425);
            if(shop){
              wing('kick','frame',-44,44,150,endY,0,10,true);
              wing('plinth','base',-48,48,147,endY+3,10,82,true);
              wing('edge','light',-49,49,146,endY+4,82,84);
              wing('top','trim',-50,50,145,endY+5,84,90,true);
              for(let j=0;j<3;j++){
                const c=145+(endY-140)*(j+.5)/3;
                wing('pod'+j,'wall',-35,35,c-22,c+22,90,99,true);
                wing('box'+j,'accent',-24,24,c-14,c+14,99,125+(i+j)%3*14);
              }
            }else{
              wing('sofa','base',-46,46,150,endY,0,27,true);
              wing('back','wall',sign>0?24:-46,sign>0?46:-24,150,endY,27,94,true);
              for(let j=0;j<3;j++){
                const step=(endY-150)/3;
                wing('cushion'+j,'accent',sign>0?-46:-24,sign>0?24:46,150+j*step+1,150+(j+1)*step-1,27,47,true);
              }
              wing('armA','trim',-46,46,145,150,27,67,true);
              wing('armB','trim',-46,46,endY,endY+5,27,67,true);
            }
          }
        }
        if(shop){
          const u=col-27,v=col+27;
          part(tag+'case','base',u,v,145,stop,0,25,true);
          part(tag+'spine','frame',col-3,col+3,145,stop,25,164,true);
          for(let j=0;j<3;j++){
            const z=25+j*46;
            part(tag+'shelf'+j,'trim',u,v,145,stop,z,z+5,true);
            part(tag+'edge'+j,'light',u,v,144,145,z+1,z+4);
            for(let n=0;n<3;n++){
              const k=145+(stop-145)*(n+.5)/3;
              const t=col-sign*15;
              part(tag+'stock'+j+'/'+n,n===1?'accent':'wall',t-8,t+8,k-8,k+8,z+5,z+25+(n+j)%3*5);
            }
          }
          part(tag+'cap','trim',u,v,145,stop,164,170,true);
        }else{
          const k=stop-24;
          part(tag+'column','wall',col-18,col+18,k-18,k+18,0,H-6,true);
          part(tag+'flute','trim',col-10,col+10,k-20,k-18,0,H-6);
          part(tag+'foot','base',col-22,col+22,k-22,k+22,0,16,true);
          part(tag+'strip','light',col-3,col+3,k-21,k-20,28,H-22);
        }
      }
    }
    // 招牌使用真实背板、安装件和共享的几何发光笔画。极小退距时改为门楣嵌装。
    function signLayout(face,s,left,right,cap,from,to){
      if(!p.signType||p.signType==='none'||face!==sides.front||floor!==1)return null;
      // 分段内收后招牌的锚点也必须落在入口所在的那段墙上。
      if(from!==face.from||to!==face.to)face={...face,from,to};
      const reach=site?site.setbackCm:200,span=face.to-face.from;
      const total=heightCm-16,available=reach+s;
      // 步廊后墙上的竖招只占首层，避免穿过上层楼板和临街柱头。
      const bladeTop=s>0?hi-18:total;
      let type=p.signType;
      if(type==='blade'&&(Math.min(bladeTop-250,p.signWidthCm)<80||available<85))
        type='fascia';
      if(type==='billboard'&&(total<360||reach<44))type='fascia';
      if(type!==p.signType)remarks.push('外挑空间或净高不足，招牌已改用门楣灯箱。');
      const pocket=type==='fascia'&&available<30;
      const limit=pocket?right-left+18:span-12;
      const w=Math.min(limit,p.signWidthCm);
      if(type==='blade'){
        const offset=s>0?60:14;
        const x=(left-face.from>face.to-right)?face.from+offset:face.to-offset;
        const h=Math.min(p.signWidthCm,bladeTop-250);
        const projection=Math.min(150,available-3);
        return {type,x,w:projection-28,h,top:250+h,base:250,mount:s,depth:projection};
      }
      const x=pocket?p.entryOffsetCm:clamp(p.entryOffsetCm,face.from+6+w/2,face.to-6-w/2);
      if(type==='billboard'){
        const base=Math.min(hi+48,total-112);
        const h=Math.min(total-base,Math.max(108,w*.52));
        return {type,x,w,h,base,top:base+h,mount:0};
      }
      const top=hi-1;
      const h=Math.max(12,Math.min(top-cap-1,Math.max(50,Math.min(116,w*.24))));
      return {type,pocket,x,w,base:top-h,top,h,mount:s};
    }
    function installSign(face,board,cap,left,right){
      const {type,w,h,x,base,top,mount,pocket}=board;
      const key='priority/sign/'+type+'/';
      const item=(tag,role,u,v,s0,s1,z0,z1)=>
        panel(face,key+tag,role,u,v,mount+s0,mount+s1,z0,z1);
      const actual=type==='blade'?h:w;
      if(actual<p.signWidthCm-.01)
        remarks.push('受临街面、退距或高度限制，招牌实际尺寸为 '+round(actual)+' cm。');
      let small=false;
      function letteringParts(mask,cell){
        // add 会忽略过薄的几何。先校验最细笔画，不允许只剩粗笔或空灯箱。
        if(!Number.isFinite(cell)||cell<=.201)
          throw Error('招牌空间不足以保留完整笔画，请减少字数或增大板面。');
        const runs=strokes(mask);
        if(!runs.length)throw Error('无法生成有效招牌文字，请更换文字后再试。');
        if(cell<.8&&!small){
          small=true;
          remarks.push('招牌有小于 8 mm 的细笔画，远处可能难以辨认，建议减少字数或增大板面。');
        }
        return runs;
      }
      if(type==='blade'){
        const start=-board.depth,end=-28;
        item('blade','sign',x-7,x+7,start,end,base,top);
        item('head','trim',x-8,x+8,start,end,top,top+3);
        item('shoe','accent',x-8,x+8,start,end,base-4,base);
        item('nose','light',x-4,x+4,start-2,start,base+3,top-3);
        // 两面使用相反的纵深轴排字。每字保持正立，从上到下阅读。
        const chars=[...p.signText],step=(h-10)/chars.length;
        for(const [j,ch] of chars.entries()){
          if(ch===' ')continue;
          const mask=lettering(ch),cols=mask[0].length;
          const cell=Math.min((w-8)/cols,step*.84/mask.length);
          const center=top-5-(j+.5)*step,mid=(start+end)/2;
          for(const [i,r] of letteringParts(mask,cell).entries()){
            const u=mid+(r.x-cols*.5)*cell,v=u+cell*r.w;
            const z1=center+(mask.length*.5-r.y)*cell,z0=z1-r.h*cell;
            item('letterA/'+j+'/'+i,'light',x+7,x+8.6,u,v,z0,z1);
            item('letterB/'+j+'/'+i,'light',x-8.6,x-7,2*mid-v,2*mid-u,z0,z1);
          }
        }
        for(const [n,z] of [base+12,top-12].entries()){
          item('arm'+n,'frame',x-4,x+4,end,0,z-4,z+4);
          item('plate'+n,'trim',x-8,x+8,-3,0,z-10,z+10);
        }
        return;
      }
      const large=type==='billboard',u=x-w/2,v=x+w/2;
      const back=pocket?5:large?-25:-15,front=pocket?1.6:large?-38:-24;
      const rim=Math.min(large?7:4,h*.10,w*.06);
      item('case','frame',u,v,front+.8,back,base,top);
      item('face','sign',u+rim,v-rim,front,front+.8,base+rim,top-rim);
      item('lower','accent',u+rim,v-rim,front-.4,front+.8,base,base+rim);
      const mask=lettering(p.signText),cols=mask[0].length;
      const cell=Math.min((w-2*rim)*.91/cols,(h-2*rim)*.8/mask.length);
      const center=(top+base)/2;
      for(const [i,r] of letteringParts(mask,cell).entries()){
        const x0=x+(r.x-cols*.5)*cell,z1=center+(mask.length*.5-r.y)*cell;
        item('letter/'+i,'light',x0,x0+r.w*cell,front-(pocket?1.2:2),front,z1-r.h*cell,z1);
      }
      if(pocket){
        // 在零退距的地块内借用门楣厚度，不把招牌推到道路或相邻建筑上。
        item('fillL','base',left-10,u,0,5,cap,hi);
        item('fillR','base',v,right+10,0,5,cap,hi);
        item('fillB','base',u,v,0,5,cap,base);
        item('fillT','base',u,v,0,5,top,hi);
      }else if(large){
        // 竖撑落到楼板边梁，广告面外侧留出两盏短悬臂洗墙灯。
        for(const [i,t] of [x-w*.31,x+w*.31].entries()){
          const z=Math.min(base,hi-8);
          item('upright'+i,'trim',t-5,t+5,back,back+7,z-5,top);
          item('foot'+i,'frame',t-6,t+6,back+7,0,z-5,z+5);
          item('lamp'+i,'light',t-9,t+9,front-4,front+1,top-6,top-2);
        }
        item('rail','frame',u,v,back+7,back+11,top-14,top-8);
      }else{
        for(const [i,t] of [x-w*.31,x+w*.31].entries())
          item('anchor'+i,'trim',t-4,t+4,back,0,center-4,center+4);
      }
    }
    function portal(face, tag, from, to, s, center, clear, shops, bays, balcony = false) {
      const left = center-clear/2, right = center+clear/2;
      const split = Math.max(1,bays-1);
      const before = Math.round((left-from)*split / Math.max(1, to-from-clear));
      facade(face, tag+'/l', from,left-10,s,Math.max(1,before),true);
      facade(face, tag+'/r', right+10,to,s,Math.max(1,split-before),true);
      const cap = Math.min(hi-15,lo+(balcony ? 226 : shops ? 296 : 264));
      const board=balcony?null:signLayout(face,s,left,right,cap,from,to);
      const custom=face===sides.front&&floor===1&&(p.priority==='P1'||p.priority==='P2');
      const slot = (id,role,x1,x2,d1,d2,z1,z2,hit=false) =>
        panel(face,tag+'/'+id,role,x1,x2,facingDepth(s,d1),facingDepth(s,d2),z1,z2,hit);
      // 门洞净宽等于 clear。门框自成两段墙垛，避免与相邻窗框或分缝重叠。
      slot('beam',balcony ? 'wall' : 'base',left-10,right+10,board?.pocket?5:0,wall,cap,hi,true);
      slot('jambL','door',left-10,left,-9,wall,lo,cap,true);
      slot('jambR','door',right,right+10,-9,wall,lo,cap,true);
      if(!board?.pocket)slot('head','door',left-10,right+10,-9,0,cap,cap+10);
      if (balcony) return;
      if(p.priority){
        threshold(face,from,to,s,left,right,cap,openGround);
        if(face===sides.front&&openGround)interior(face,s);
        if(board)installSign(face,board,cap,left,right);
      }
      slot('downlight','light',left+8,right-8,1,10,cap-3,cap);
      if (shops) {
        const signH = Math.min(90,hi-cap-26,hi-(style==='solid'?lo:opening()[1])-6);
        if (signH>=12&&!custom) {
          slot('sign','sign',from+3,to-3,-14,0,hi-signH,hi);
          slot('signStrip','light',from+8,to-8,-16,-14,hi-7,hi-3);
        }
        if (p.use==='shop') {
          slot('leftLight','light',left-7,left-3,-12,-9,lo+19,cap-24);
          slot('rightLight','light',right+3,right+7,-12,-9,lo+19,cap-24);
        }
      } else if (p.use==='office') {
        // 办公入口使用深门框，门框全部落在净宽外。
        slot('pilasterL','trim',left-10,left,-21,-9,lo,cap-25);
        slot('pilasterR','trim',right,right+10,-21,-9,lo,cap-25);
      } else {
        slot('address','accent',right+1,right+9,-16,-9,lo+98,lo+154);
        slot('sconce','light',right+2,right+8,-18,-16,lo+138,lo+152);
      }
      if (p.canopy) {
        const x0 = Math.max(from, left-90), x1 = Math.min(to,right+90);
        const reach = Math.min(170, clear*.62,site && !s ? site.setbackCm-5 : Infinity);
        if(reach<24)return;
        // 雨棚在街廊内收短，保证首层入口净高。
        const front = s>0 ? -Math.min(s-45,reach) : -reach;
        const level = Math.max(p.priority?lo+226:0,Math.min(hi-20,cap+9));
        if(board?.type==='fascia'&&board.base<level+14)return;
        if(board?.type==='blade'&&board.x>x0-9&&board.x<x1+9)return;
        if(board?.type==='billboard'&&board.base<level+18)return;
        slot('canopy','trim',x0,x1,front,-16,level,level+13);
        slot('support','trim',left-8,right+8,-16,-9,level,level+13);
        slot('drip','frame',x0,x1,front-4,front,level-6,level+13);
        slot('glow','light',x0+8,x1-8,front+8,front+15,level-3,level);
      }
    }

    // 局部立面仍复用原墙窗、门洞与室内入口。未指定的墙段沿用原始键和装配顺序。
    function drawFace(face,key,from,to,s,count,front=false,door=null) {
      const draw=(tag,u,v,depth,n,opening,piece,pad=0)=>{
        const previous=style,explicit=explicitWindow,bottom=lo,top=hi;
        if(piece){
          if(piece.window!=='inherit')style=piece.window;
          else if(style==='solid'&&(piece.kind==='bay'||piece.kind==='window'))style='grid';
          explicitWindow=explicit||piece.window!=='inherit'||piece.kind==='window'||piece.kind==='bay';
          lo+=pad;hi-=pad;
        }
        try{
          if(opening)portal(face,tag,u,v,depth,opening.center,opening.clear,opening.shops,n,opening.balcony);
          else facade(face,tag,u,v,depth,n,front);
        }finally{style=previous;explicitWindow=explicit;lo=bottom;hi=top;}
      };
      const edit=skins?.get(prefix,key);
      if(!edit)return draw(key,from,to,s,count,door);
      explicitWindow=edit.window!=='inherit';
      style=explicitWindow?edit.window:p.window;
      try {
        return skins.draw(edit,{key,face,from,to,s,count,door,lo,hi,floor,section,walk,passage,remarks,
          through:throughWindow(face),draw,put:(...args)=>panel(face,...args)});
      }finally{style=p.window;explicitWindow=false;}
    }

    // 内凹前墙是真实后移的整段窗墙。地面保留连续通道，二层及以上增设栏杆和落地门。
    function gallery(setback) {
      const box=(key,role,x0,x1,y0,y1,z0,z1,hit=false)=>
        panel(sides.front,key,role,x0,x1,y0+b,y1+b,z0,z1,hit);
      const x0 = sides.front.from, x1 = sides.front.to;
      const porch = floor===1;
      const span = x1-x0;
      const count = Math.max(1,Math.round(span/(porch ? 445 : 198)));
      if (porch) {
        const margin = Math.min(p.entryOffsetCm-x0,x1-p.entryOffsetCm)-p.entryWidthCm/2;
        const block = Math.min(40,Math.max(18,setback*.14),margin-9);
        const clear = p.entryWidthCm/2 + block/2 + 8;
        for (let i=0; i<=count; i++) {
          const x = x0+block/2+(span-block)*i/count;
          if (Math.abs(x-p.entryOffsetCm) < clear) continue;
          const id = 'arcade/p'+i+'/';
          box(id+'foot','base',x-block/2,x+block/2,-b+4,-b+4+block,lo,lo+22,true);
          box(id+'shaft','wall',x-block*.39,x+block*.39,-b+4+block*.11,-b+4+block*.89,lo+22,hi-24,true);
          box(id+'cap','trim',x-block/2,x+block/2,-b+4,-b+4+block,hi-24,hi-14);
        }
        box('arcade/eave','trim',x0,x1,-b,-b+37,hi-14,hi);
        box('arcade/glow','light',x0+12,x1-12,-b+50,-b+56,hi-4,hi);
      } else {
        const bottom = lo+11, top=lo+105;
        box('balcony/foot','frame',x0,x1,-b+3,-b+17,lo,bottom,true);
        box('balcony/handrail','rail',x0,x1,-b+3,-b+17,top,top+7,true);
        box('balcony/infill','glass',x0+3,x1-3,-b+9,-b+11,bottom,top,true);
        for (let i=0; i<=count; i++) {
          const x = x0+3+(span-6)*i/count;
          box('balcony/post'+i,'rail',x-3,x+3,-b+4,-b+9,bottom,top,true);
        }
        if (p.use==='home' && tier<2) {
          box('balcony/lip','accent',x0,x1,-b-3,-b+3,lo,lo+6);
        }
      }
    }

    function cornerGlass(c,key,low,high){
      // 真实首层使用 3 cm 玻璃薄片。外边按楼板的 16 段弧弦内退 6 cm，避免实心扇柱占满室内。
      const count=p.corner==='round'?16:1;
      const half=radians(45/count),depth=c.r*Math.cos(half)-6;
      const length=2*depth*Math.tan(half);
      for(let i=0;i<count;i++){
        const yaw=c.yaw+90*(i+.5)/count,t=radians(yaw);
        add(key+(i?'/facet'+i:'')+'/glass','glass','box',
          c.x+(depth-1.5)*Math.cos(t),c.y+(depth-1.5)*Math.sin(t),(low+high)/2,
          length,3,high-low,yaw+90,true);
      }
    }
    function cornerPanel(c, setback) {
      const key = 'corner'+c.index;
      if (floor===1 && setback && c.sy<0) {
        // 首层切角处撤去落地墩，围护从侧墙切点折回门面，保留街角步行区。
        const y0 = -b+setback;
        const y1 = Math.max(c.y, y0);
        const xa = c.x + c.sx*(c.r-wall);
        const xb = c.x + c.sx*wall;
        box(key+'/wing','base',Math.min(xa,xb),Math.max(xa,xb),y1,y1+wall,lo,hi,true);
        // 回墙放在切线外侧，避开中央的门与柱。
        const sx = c.sx;
        box(key+'/return','base',Math.min(c.x,c.x+sx*wall),Math.max(c.x,c.x+sx*wall),
            Math.min(y0,y1),Math.max(y0,y1)+wall,lo,hi,true);
        return;
      }
      if (style === 'solid' || c.r < 80) {
        cornerBlock(c,key+'/wall',floor===1?'base':'wall',lo,hi);
      } else {
        const [low, high] = opening();
        cornerBlock(c,key+'/spandrel',floor===1?'base':'wall',lo,low);
        const through=floor===1&&openGround;
        if(through)cornerGlass(c,key,low,high);
        else{
          cornerBlock(c,key+'/glass','glass',low,high);
          cornerBlock(c,key+'/liner','inner',low+2,high-2,false,8);
        }
        cornerBlock(c,key+'/head','wall',high,hi);
        const n = tier>=2 ? 1 : Math.min(6,Math.max(1,Math.ceil(c.r/175)));
        for (let i=1;i<n;i++) {
          const angle = c.yaw + (p.corner==='round' ? Math.round(16*i/n)*90/16 : 45);
          let x = c.x + Math.cos(radians(angle))*c.r;
          let y = c.y + Math.sin(radians(angle))*c.r;
          if (p.corner === 'chamfer') {
            x = c.x + c.sx*c.r*i/n; y = c.y + c.sy*c.r*(1-i/n);
          }
          if(through){
            x-=7.5*Math.cos(radians(angle));y-=7.5*Math.sin(radians(angle));
          }
          add(key+'/m'+i,'frame','box',x,y,(high+low)/2,7,10,high-low,angle+90, false);
        }
      }
      // 当阳台深于切角时，补上角块与后移窗墙之间的封板。
      if (setback > c.r && c.sy < 0) {
        const xi = c.x+c.sx*wall;
        box(key+'/cap','wall',Math.min(c.x,xi),Math.max(c.x,xi),c.y,-b+setback+wall,lo,hi,true);
      }
    }

    function sidePanel(face, setback) {
      let t0 = face.from, t1 = face.to;
      if (setback && ((face===sides.left && (!fl || floor===1)) ||
                      (face===sides.right && (!fr || floor===1)))) {
        // 步廊向街巷开敞，阳台两端用实体板封口。
        const left = face===sides.left;
        if (floor > 1) {
          const x0 = left ? -a : a-wall;
          box(face.name+'/cheek','wall',x0,x0+wall,-b,-b+setback,lo,hi,true);
        }
        if (left) t1 = Math.min(t1,b-setback);
        else t0 = Math.max(t0,-b+setback);
      }
      const width = Math.max(210,(sides.front.to-sides.front.from)/p.bays);
      const faces = (tag,u,v) => {
        const n = clamp(Math.round((v-u)/width),1,tier>=2?4:tier===1?12:24);
        drawFace(face,tag,u,v,0,n);
      };
      if (face !== attached || floor > p.annexFloors) {
        faces(face.name,t0,t1);
      } else {
        faces(face.name+'/l',t0,start);
        faces(face.name+'/r',end,t1);
        // 附楼和主楼只留一层共墙，首层预留内门。
        const mid = (start+end)/2;
        const gap = Math.min(90,(end-start)/2-28);
        if (floor===1) {
          panel(face,'join/left','inner',start,mid-gap,0,wall,lo,hi,true);
          panel(face,'join/right','inner',mid+gap,end,0,wall,lo,hi,true);
          panel(face,'join/head','inner',mid-gap,mid+gap,0,wall,lo+219,hi,true);
        } else panel(face,'join/panel','wall',start,end,0,wall,lo,hi,true);
      }
    }

    // 任意凸地块。每条边沿自己的局部轴安装，斜切端面在内角平分线相接。
    function lotWalls(setback){
      const solid=floor===1?'base':'wall';
      const front=sides.front;
      for(const face of section.faces){
        const {index,len,from,to,angle}=face;
        const key='edge'+index+'/';
        const end=(name,t,w,d,yaw)=>{
          const [x,y]=face.at(t,wall/2);
          add(key+name,solid,'wedge',x,y,(lo+hi)/2,w,d,hi-lo,yaw,true);
        };
        end('start',from/2,wall,from,angle+90);
        end('end',(len+to)/2,len-to,wall,angle);
        if(face===section.edge){
          // 入口内收时，回墙从完整实墙一端接回门面，不伸进净门洞。
          panel(face,key+'left',solid,from,front.start,0,wall,lo,hi,true);
          panel(face,key+'right',solid,front.end,to,0,wall,lo,hi,true);
          if(setback){
            panel(face,key+'returnL',solid,front.start-wall,front.start,wall,setback+wall,lo,hi,true);
            panel(face,key+'returnR',solid,front.end,front.end+wall,wall,setback+wall,lo,hi,true);
          }
          continue;
        }
        const span=to-from;
        if(floor===1&&passage?.face===face){
          const t=passage.t;
          const d=drawFace(face,key+'court',from,to,0,clamp(Math.round(span/300),2,16),true,
            {center:t,clear:160,shops:false,balcony:true})||0;
          panel(face,key+'courtLight','light',t-71,t+71,d+1,d+9,lo+223,lo+226);
          continue;
        }
        if(span<100 && span>5 && style!=='solid'){
          // 连续弧面用窄竖框分片。玻璃有实体厚度，避免每个短弦都生成一个房间。
          const [low,high]=opening();
          panel(face,key+'sill',solid,from,to,0,wall,lo,low,true);
          panel(face,key+'head',solid,from,to,0,wall,high,hi,true);
          const through=throughWindow(face);
          panel(face,(walk&&through?'real/':'')+key+'curve','glass',from,to,4,12,low,high,true);
          if(!through)panel(face,key+'liner','inner',from,to,16,19,low,high);
        }else{
          const bay=Math.max(210,(front.to-front.from)/p.bays);
          drawFace(face,'edge'+index,from,to,0,clamp(Math.round(span/bay),1,tier>=2?4:tier===1?12:24));
        }
      }
    }

    function extension(z, top, last) {
      const wing = attached;
      const u0 = start+wall, u1 = end-wall;
      prefix = 'annex/f'+floor+'/';
      panel(wing,'slab','floor', start,end,-annexDepth,0,z,lo,true);
      if (last) panel(wing,'roof','roof',start,end,-annexDepth,0,top-16,top,true);
      const xy0 = wing.at(start,0), xy1 = wing.at(end,0);
      const faces = [side(wing.angle-90, ...xy0, 0,annexDepth,'sideL'),
                     side(wing.angle+90, ...xy1, -annexDepth,0,'sideR')];
      // 附楼的侧边从主楼延伸到外缘，两端与临街面相接。
      for (const f of faces) {
        const bays = clamp(Math.round(annexDepth/315),1,tier>=2 ? 3 : 14);
        drawFace(f,f.name,f.from,f.to,0,bays);
      }
      const frontBays = clamp(Math.round((u1-u0)/295),1,tier>=2 ? 4 : 18);
      if (floor===1 && u1-u0>=260) {
        drawFace(wing,'front',u0,u1,-annexDepth,frontBays,true,
          {center:(u0+u1)/2,clear:Math.min(210,u1-u0-94),shops:retail});
      } else drawFace(wing,'front',u0,u1,-annexDepth,frontBays);
      if (last && p.parapetCm) {
        // 附楼不在与主楼共墙的一侧重复女儿墙。
        const h = top+p.parapetCm;
        panel(wing,'top/front','roof',start,end,-annexDepth,-annexDepth+16,top,h,true);
        panel(wing,'top/left','roof',start,start+16,-annexDepth+16,0,top,h,true);
        panel(wing,'top/right','roof',end-16,end,-annexDepth+16,0,top,h,true);
      }
    }

    for (floor=1; floor<=p.floors; ++floor) {
      prefix = 'main/f'+floor+'/';
      if(mass){
        section=floor===1?site:site.sections.find(t=>floor<=t.toFloor);
        floorParts=section.floorParts;
      }
      const z = mass?mass.levelsCm[floor-1]:floor===1 ? 0 : floorTop(p,floor-1);
      const top = mass?mass.levelsCm[floor]:floorTop(p,floor);
      const cap=mass?floor===section.toFloor:floor===p.floors;
      lo = z+(floor===1?3:18);
      hi = top-(cap?16:0);
      slab('slab','floor',z,lo);
      if (cap) {
        slab('roof','roof',hi,top);
        kerb('parapet',ring,top,p.parapetCm);
      }
      if(walk)for(const c of walk.cores)access.assemble(mass,c,floor,add);
      // 退台以上的外墙按当前截面独立装配。入口始终属于首层。
      if(mass&&!section.edge){lotWalls(0);continue;}
      const entry=skins?.get(prefix,'front');
      const setback = recessed(p,floor===1)&&(!entry||entry.kind==='plain') ? p.recessCm : 0;
      const front = sides.front;
      if (floor===1) {
        drawFace(front,'front',front.from,front.to,setback,p.bays,true,
          {center:p.entryOffsetCm,clear:p.entryWidthCm,shops:retail});
      } else if (setback) {
        drawFace(front,'front',front.from,front.to,setback,p.bays,true,
          {center:p.entryOffsetCm,clear:Math.min(148,p.entryWidthCm),shops:false,balcony:true});
      } else drawFace(front,'front',front.from,front.to,0,p.bays,true);
      if (floor>1) {
        // 层间腰线和店招在外挑楼板处断开，不让一整条饰带穿过阳台。
        const decks=entry?.items?.filter(f=>f.kind==='project')||[];
        const t=pct=>front.from+(front.to-front.from)*pct/100;
        for(let j=0;j<=decks.length;j++){
          const u=j?t(decks[j-1].endPct):front.from,v=j<decks.length?t(decks[j].startPct):front.to;
          const tag=decks.length?'/gap'+j:'';
          if (p.use==='shop') {
            panel(front,'fascia'+tag,'sign',u,v,-8,0,z+1,z+17);
            panel(front,'fascia/light'+tag,'light',u+10,v-10,-10,-8,z+11,z+14);
          } else if (p.use==='mixed' && floor===2) {
            panel(front,'transfer'+tag,'trim',u,v,-19,0,z+1,z+17);
          } else if (p.use==='office' && !setback) {
            panel(front,'reveal'+tag,'frame',u,v,-5,0,z+6,z+12);
          }
        }
      }
      if (setback) gallery(setback);
      if(site){lotWalls(setback);continue;}
      for (const c of corners) cornerPanel(c,setback);
      for (const f of [sides.left,sides.right,sides.back]) sidePanel(f,setback);
      if (attached && floor <= p.annexFloors) {
        const last = floor===p.annexFloors;
        hi = top-(last?16:0);
        extension(z,top,last);
      }
    }
    const result={parts, footprints, heightCm,remarks};
    if(walk){
      access.furnish(parts,walk.cores);
      result.access=walk;
      if(walk.shadow.length)remarks.push('未连通的独立楼翼继续使用视差窗。');
    }
    if(passage){
      result.courtEntranceCm=[...passage.face.at(passage.t,0),passage.face.angle].map(round);
      remarks.push('首层直通内院，内院门净宽 1.6 m。');
    }else if(openGround&&mass&&site.faces.some(f=>f.courtIndex)){
      remarks.push('入口与内院之间没有足够的直行空间，保留院墙。可调整入口偏移。');
    }
    if(mass)result.levelsCm=mass.levelsCm;
    if(site){
      const face=sides.front;
      result.entranceCm=[...face.at(p.entryOffsetCm,recessed(p,true)?p.recessCm:0),face.angle].map(round);
      result.siteAreaM2=site.areaM2;
    }
    skins?.furnish(parts,remarks);
    if(layout)plan.assemble(layout,{params:p,mass,access:circulation,fit},result);
    if(p.facadeFinish==='street')remarks.push(...finish.apply(result.parts,p,{site,tier,skins,limit:detailLimit}));
    skins?.paint(result.parts);
    return result;
  }

  function build(raw = {},fit=null,mass=null,circulation=null,layout=null,faces=[],pieces=[],zones=[]) {
    if(circulation&&!mass)throw Error('楼层通行计划缺少 P1 体块。');
    const params = normalize(raw,fit,mass);
    const custom=[faces,pieces,zones].some(rows=>!Array.isArray(rows)||rows.length)
      ? (typeof module!=='undefined'&&module.exports?require('./city_skins.js'):window.CitySkins) : null;
    const state={params,fit,mass,access:circulation,plan:layout};
    if(mass?.authored){
      if(custom){
        custom.validate(faces,state);
        custom.validateParts(pieces,zones,state);
      }
      if(circulation||layout)throw Error('请保留完整精模的自有交通空间。');
      return {params,parts:[],footprints:mass.footprintsCm,levelsCm:mass.levelsCm,heightCm:mass.levelsCm.at(-1),
              entranceCm:mass.portalCm,notes:[]};
    }
    const site=mass ? lots.massFrame(mass) : fit && lots.frame(fit);
    const p = params;
    const notes = [];
    if(p.priority==='P1'&&p.interior==='facade'&&raw?.interior!=='facade')
      notes.push('地块内部无法留出 1.10 米净宽的入口和前厅，已改用封闭临街面。');
    if(p.signWidthCm!=null&&raw?.signWidthCm!=null&&+raw.signWidthCm!==p.signWidthCm)
      notes.push('招牌尺寸已调整为 '+p.signWidthCm+' cm。');
    if(p.signType&&p.signType!=='none'&&raw?.signText!=null&&raw.signText!==p.signText)
      notes.push('招牌仅保留 1 至 10 个汉字、字母、数字或空格，当前文字为「'+p.signText+'」。');
    const labels = {
      widthCm:'主体宽度', depthCm:'主体进深', floors:'层数', groundCm:'首层高度',
      floorCm:'标准层高', radiusCm:'切角尺寸', bays:'开间数', windowRatio:'窗宽比例',
      sillCm:'窗台高度', windowHeightCm:'窗高', entryWidthCm:'门洞宽度',
      entryOffsetCm:'门洞偏移', recessCm:'内收深度', annexWidthCm:'附楼沿墙宽度',
      annexDepthCm:'附楼外伸', annexFloors:'附楼层数', parapetCm:'女儿墙高度'
    };
    for (const key of Object.keys(labels)) {
      const prior = raw?.[key];
      if (prior == null || (typeof prior==='number' && Math.abs(prior-p[key])<.001)) continue;
      const unit = key.endsWith('Cm') ? ' cm' : '';
      notes.push(labels[key]+'已调整为 '+p[key]+unit+'。');
    }
    if (p.floors===1 && recessed(p,false)) notes.push('内收阳台从二层起生效。');
    // 优先保证正面与近地细节。楼层与开间特别多时先合并侧后立面线脚。
    const budget = (p.bays + Math.min(24,Math.ceil(p.depthCm/245))) * 2 * p.floors
      + (p.annex==='none' ? 0 : (p.annexWidthCm + 2*p.annexDepthCm) / 315 * p.annexFloors);
    const initial = budget > 2100 ? 2 : budget > 980 ? 1 : 0;
    for (let tier=initial; tier<=2; ++tier) {
      try {
        const {remarks,...result} = assemble(p,tier,site,circulation,layout,fit,custom?.prepare(faces,state,pieces,zones));
        notes.push(...remarks);
        if (tier) notes.push('高密度楼体已合并侧后立面细节，保留正面开间和通道。');
        return {params, ...result, notes};
      } catch (err) {
        if (err !== overflow) throw err;
      }
    }
    throw new Error('建筑构件数超出 12,000，请减少层数或开间。');
  }
  return Object.freeze({defaults, normalize, build,lots,access,plan,makeSides,outline,wingRange});
});
