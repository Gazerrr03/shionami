// Three local cancellation marks. Use a photograph taken on the walk, or
// draw one of the three woodblock views. No address or photo leaves the page.
import { scenePoint } from './city-routes.mjs'

const branches = [
  ['02N416-2', '風待郵便局', '出帆', '海の朝', '今天的船开得很慢，海鸥一直跟到防波堤。'],
  ['05S856-2', '青葉郵便局', '山線', '青葉の坂', '电车过后，树荫下又只剩蝉声。'],
  ['west-472', '西岬分室', '風鈴', '日暮れの岬', '还没到家，就听见了窗边的风铃。'],
]
const key = 'kazemachi.cancellations.1'
const ink = '#234958', vermilion = '#b04130', sheet = '#fbf5e6'
const serif = '"Hiragino Mincho ProN", "Songti SC",serif'
const tau = 2 * Math.PI

function path(c, points, fill) {
  c.beginPath()
  for (const [x, y] of points) c.lineTo(x, y)
  if (fill) { c.fillStyle = fill; c.closePath(); c.fill() } else c.stroke()
}
function circle(c, x, y, r, fill) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  if (fill) { c.fillStyle = fill; c.fill() } else c.stroke()
}
function wave(c, x, y, w, h, count) {
  c.beginPath()
  c.moveTo(x, y)
  const d = w / count
  for (let j=0;j<count;j++) {
    c.quadraticCurveTo(x + d*(j+.5), y+h * (j%2 ? 1 : -1), x+d*(j+1), y)
  }
  c.stroke()
}
function mark(c, branch, name) {
  c.save()
  c.rotate(-.113 + branch*.097)
  c.fillStyle = c.strokeStyle = vermilion
  c.lineWidth = 6
  c.lineCap = 'round'
  c.lineJoin = 'round'
  circle(c, 0, 0, 130)
  c.lineWidth = 2.3
  circle(c, 0, 0, 120)
  c.textAlign = 'center'
  c.font = 'bold 28px ' + serif
  for (let i=0; i<name.length; ++i) {
    c.save()
    c.rotate((i-(name.length-1)/2)*.392)
    c.fillText(name[i], 0, -79)
    c.restore()
  }
  c.lineWidth = 5
  path(c, [[-99,54],[99,54]])
  if (branch === 0) {
    path(c, [[-80,2],[-7,-68],[-7,1],[-80,2]])
    path(c, [[-77,11],[70,11],[48,26],[-52,26],[-77,11]])
    path(c, [[6,2],[6,-51],[43,0],[6,2]])
    circle(c, 59,-38,17)
    wave(c,-85,38,170,9,9)
  } else if (branch === 1) {
    path(c,[[-98,19],[-61,-45],[-24,-11],[19,-63],[87,9]])
    path(c,[[-83,34],[88,34]])
    c.fillStyle = sheet
    c.fillRect(-61,-16,121,44)
    c.strokeRect(-62,-16,121,44)
    for(let i=0;i<5;i++) c.strokeRect(-54+i*23,-6,13,16)
    path(c,[[7,-17],[-10,-26],[9,-37],[24,-28],[7,-17]])
    for (const x of [-43,-23,19,39]) circle(c,x,28,5,vermilion)
  } else {
    c.beginPath()
    c.arc(-9,-9,44,Math.PI*.79,Math.PI*2.21)
    c.stroke()
    path(c,[[-43,18],[28,18]])
    path(c,[[-9,3],[-9,39],[63,18],[71,32],[4,46],[1,37]])
    path(c,[[-41,-14],[-25,-33],[-8,-14],[3,-27],[27,-2]])
    circle(c,8,-35,7,vermilion)
    for(let j=0;j<3;j++) wave(c,47,-31+j*13,41,6,3)
  }
  c.font = 'bold 28px serif'
  c.fillStyle = vermilion
  c.fillText('七　七', 0, 91)
  circle(c,0,81,4,vermilion)
  c.restore()
}

function printView(c, i) {
  // A quiet, continuous horizon under the grain. The hill train and the
  // fishing boats share the same coastline across the three souvenir prints.
  let state = 212121+i*271
  const random = () => (state = state*16807%2147483647)/2147483647
  const palette = [
    ['#49a6cb','#fdf1ca','#407d97','#226182','#ffbd50','#dd5542'],
    ['#5696bd','#e7f6db','#669991','#387367','#f3cf67','#c2422d'],
    ['#ad8793','#fed497','#906484','#60496c','#fdf29c','#bf5345'],
  ]
  const [top, sky, sea, dark, sun, red] = palette[i]
  const grad = c.createLinearGradient(0,0,0,614)
  grad.addColorStop(0,top)
  grad.addColorStop(1,sky)
  c.fillStyle = grad
  c.fillRect(0,0,1920,989)
  circle(c,i===2 ? 908 : 1456,i===2 ? 443 : 274,i===2?145:107,sun)
  for(let k=0;k<7;k++) {
    const x = random()*1820, y=250+random()*236
    c.fillStyle = '#fff7da98'
    c.fillRect(x-180,y,310+random()*282,3+random()*8)
    c.fillRect(x-28,y-12,183+random()*303,6)
    for(let j=0;j<7;j++) {
      const r = Math.sin(j*Math.PI/7)*49 + random()*12
      circle(c,x+28*j,y-r-1,r,'#fff6d5')
    }
  }
  for(let j=0;j<4;j++) {
    const land = Array.from({ length: 151 }, (_, n) => {
      const x = n*13, u=x/1890-.5
      return [x, 653+26*j-128*Math.sin(3.21*u+j*.713)*Math.sin(4.23*u+1.013*j)
        -90*Math.cos(7*u+1.29*j) - 306*Math.pow(u,2) + 17*Math.sin(n*.316) - random()*19]
    })
    path(c, [...land,[1928,970],[0,970]], [sea+'81',sea+'a4',dark+'cc',dark][j])
    if (j>1) {
      for (const [x,y] of land) {
        const h=random()*43
        path(c,[[x-7,y+21],[x,y-h],[x+11,y+18]],dark)
      }
    }
  }
  c.fillStyle=sea
  c.fillRect(0,683,1920,300)
  for (let j=0;j<297;j++) {
    const x=random()*1920, y=692+random()*288
    c.fillStyle = Math.abs(x-(i===2?908:1456))<random()*267 ? sun : random()<.64?sky+'7f':dark+'97'
    c.fillRect(x,y,6+random()*69,random()*5+.6)
  }
  for (let j=0;j<41;j++) {
    const x=j*21+random()*37, y=630+random()*43
    c.fillStyle = j%4===0 ? red : sheet
    c.fillRect(x,y,63,54)
    path(c,[[x-8,y],[x+26,y-19],[x+51,y-16],[x+75,y]],j%3 ? ink : red)
    c.fillStyle=dark
    c.fillRect(x+6,y+8,10,14)
    c.fillRect(x+24,y+8,10,14)
  }
  c.fillStyle = dark
  c.fillRect(0,673,963,19)
  for (let j=0;j<7;j++) {
    c.lineWidth=6-j*.51
    c.strokeStyle=ink
    const x=567+j*67+random()*92, y=122+random()*150
    c.beginPath()
    c.moveTo(x,y)
    c.quadraticCurveTo(x+20,y-1,x+29,y+14)
    c.quadraticCurveTo(x+37,y-5,x+61,y-8)
    c.stroke()
  }
  if(i===0) {
    for(const [x,y,size] of [[601,847,1.16],[1261,765,.553],[1500,781,.379],[1689,799,.471]]) {
      c.save()
      c.translate(x,y);c.scale(size,size)
      c.fillStyle=ink
      c.fillRect(-6,-383,8,381)
      path(c,[[-178,-29],[-17,-367],[-17,-39]],sheet)
      path(c,[[17,-43],[17,-324],[147,-46]],sky)
      path(c,[[-219,-13],[171,-21],[119,10],[-147,16]],red)
      path(c,[[-175,11],[123,8],[86,31],[-117,31]],ink)
      path(c,[[-3,-382],[-77,-374],[-3,-356]],red)
      c.fillStyle=sky
      for (let k=0;k<7;k++) c.fillRect(random()*71-136,34+14*k,106+random()*116,4)
      c.restore()
    }
  } else if(i===1) {
    c.fillStyle=ink
    c.fillRect(0,774,1920,37)
    for(let j=0;j<8;j++) c.fillRect(117+j*275,812,65,160)
    c.save();c.translate(345,0)
    for(let j=0;j<3;j++) {
      const x=j*389
      c.fillStyle='#efe2bb'
      c.fillRect(x,615,377,118)
      c.fillStyle=red
      c.fillRect(x,694,377,51)
      c.fillRect(x,614,377,11)
      c.fillStyle=ink
      c.fillRect(x,599,377,16)
      for(let k=0;k<8;k++) c.fillRect(x+14+k*45,639,36,44)
      for(const k of [45,117,282,340]) circle(c,x+k,755,19,ink)
      c.lineWidth=6
      path(c,[[x+208,605],[x+167,574],[x+227,545],[x+277,574],[x+208,605]])
      c.fillRect(x+109,696,84,3)
    }
    c.restore()
    for(let j=0;j<4;j++) {
      c.fillStyle=ink
      c.fillRect(117+j*537,499,12,314)
      c.fillRect(58+j*537,527,182,8)
    }
    c.fillRect(0,541,1920,6)
    for(let j=0;j<94;j++)circle(c,random()*1920,926+random()*102,random()*49+19,[ink,dark,sea][j%3])
  } else {
    c.strokeStyle = ink
    c.lineWidth = 6
    path(c,[[425,-13],[425,179]])
    c.beginPath()
    c.arc(425,311,146,Math.PI*.783,Math.PI*2.217)
    c.fillStyle = '#ffd79699'
    c.closePath();c.fill();c.stroke()
    for (let j=0;j<3;j++) wave(c,307+j*6,345+j*24,232,22,10)
    circle(c,476,254,44,red)
    c.lineWidth=4
    path(c,[[424,348],[424,46+411],[549,489]])
    c.save();c.translate(542,477);c.rotate(-.473)
    c.fillStyle=sheet
    c.fillRect(-33,0,69,291)
    c.font='bold 36px '+serif
    c.fillStyle=ink
    for(let j=0;j<4;j++) c.fillText('夏の便り'[j],-16,76+47*j)
    c.fillStyle=red
    c.fillRect(-19,30,39,5)
    c.restore()
    for(let j=0;j<3;j++) {
      const x=1368+j*182
      path(c,[[x,869],[x+248,872],[x+201,913],[x+47,905]],ink)
    }
  }
}

export function frame(destination, branch, picture, note, impressions, cancel) {
  const c=destination.getContext('2d')
  const [,name,,title]=branches[branch]
  c.save()
  c.fillStyle=sheet
  c.fillRect(0,0,2048,1366)
  c.save()
  c.translate(64,64)
  c.beginPath()
  c.rect(0,0,1920,968)
  c.clip()
  if(picture) {
    const s=Math.max(1920/picture.width,968/picture.height)
    c.drawImage(picture,(1920-picture.width*s)/2,(968-picture.height*s)/2,picture.width*s,picture.height*s)
  } else printView(c,branch)
  c.restore()
  c.fillStyle=ink
  c.font='bold 58px '+serif
  c.fillText('風待町',64,1136)
  c.font='bold 32px '+serif
  c.fillText(picture ? '散歩の一枚' : title,67,1198)
  c.font='500 21px sans-serif'
  c.fillText('K A Z E M A C H I     /     0'+(branch+1),68,1272)
  c.strokeStyle='#b49b76'
  c.lineWidth=2
  c.beginPath()
  c.moveTo(418,1097);c.lineTo(418,1276);c.stroke()
  c.fillStyle=ink
  const chars=Array.from(note.replace(/\s+/g,' ').trim())
  if (chars.length <= 15) {
    c.font='bold 67px '+serif
    c.fillText(chars.join(''),485,1202,1083)
  } else {
    c.font='38px '+serif
    for(let i=0;i<2;i++) c.fillText(chars.slice(i*28,i*28+28).join(''),485,1159+i*71,1083)
  }
  c.font='22px '+serif
  c.fillText('風 景 印　　'+name,487,1294)
  c.save()
  c.translate(1841,1185)
  if (cancel) {
    mark(c,branch,name)
    c.strokeStyle=vermilion
    c.lineWidth=3.5
    for (let j=0;j<4;j++) wave(c,-209,-39+22*j,109,9,5)
  } else {
    c.lineWidth=2
    c.strokeStyle='#9ca698'
    c.setLineDash([8,8])
    circle(c,0,0,118)
    c.textAlign='center'
    c.fillStyle='#6c857b'
    c.font='36px '+serif
    c.fillText('風景印',0,14)
  }
  c.restore()
  let r=324327
  for(let i=0;i<impressions;i++) {
    r=(r*48271)%2147483647
    const x=(r%2048)
    r=(r*48271)%2147483647
    c.fillStyle=i%2?'#fff7d833':'#63432913'
    c.fillRect(x,r%1366,1.5,1.5)
  }
  c.restore()
}

export function letters({host,world,el,button,canvas}) {
  if(!branches.every(([id])=>world.serviceRooms?.some(s=>s.id===id)))return
  const desks=branches.map(([id])=>scenePoint(world.serviceRooms.find(s=>s.id===id).path.at(-1)))
  let near=-1, saved, current=-1, usePhoto=false, pressed=false
  const found=new Set()
  try {
    for(const id of JSON.parse(localStorage.getItem(key)||'[]'))if(desks[id])found.add(id)
  } catch { /* collection is also usable without browser storage */ }
  const prompt=button(host,'I　写明信片','I　坐到书写台边，盖一枚当地的风景印',toggle,'townSit townInspect townWrite')
  const panel=el(host,'div','townDirectory townPost')
  panel.hidden=prompt.hidden=true
  const top=el(panel,'header')
  const title=el(top,'b')
  button(top,'×','收好明信片',close)
  const print=el(panel,'canvas')
  print.width=2048
  print.height=1366
  print.setAttribute('aria-label','明信片预览')
  const note=el(panel,'textarea')
  note.setAttribute('aria-label','明信片寄语')
  note.maxLength=56
  note.rows=2
  note.addEventListener('input',paint)
  note.addEventListener('keydown',e=>{
    if(e.key==='Escape' && !e.isComposing) {e.preventDefault();close()}
  })
  const notes=branches.map(b=>b[4])
  const hint=el(panel,'small')
  const foot=el(panel,'footer')
  const source=button(foot,'换成留影','在本局的版画与路上的照片之间切换',()=>{usePhoto=!usePhoto;paint()})
  const stamp=button(foot,'盖邮戳','给这张卡片盖上当地风景印',()=>{
    pressed=true
    found.add(current)
    try {localStorage.setItem(key,JSON.stringify([...found]))} catch { /* local session */ }
    paint()
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      print.animate([{transform:'scale(.982)'},{transform:'scale(1)'}],{duration:198})
  })
  button(foot,'保存明信片','仅在本机保存，不会发送',()=>{
    const suffix=branches[current][1]
    print.toBlob(blob=>{
      if(!blob)return
      const a=document.createElement('a')
      a.download='風待町・'+suffix+'.png'
      a.href=URL.createObjectURL(blob)
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    })
  },'townGo')

  function paint(){
    if(current<0)return
    const [,name,icon]=branches[current]
    title.textContent=name+'　·　'+icon
    notes[current]=note.value
    frame(print,current,usePhoto?saved:null,note.value,7000,pressed)
    source.hidden=!saved
    source.textContent=usePhoto?'换成版画':'换成留影'
    stamp.textContent=pressed?'已盖印':'盖邮戳'
    stamp.disabled=pressed
    hint.textContent='风景印 '+found.size+' / 3　'+(saved?'照片与寄语仅留在本次漫游。':'沿途按 J，选「留影」即可把照片带来。')
  }
  function close(){
    panel.hidden=true
    current=-1
    canvas.focus()
  }
  function toggle(){
    if(!panel.hidden){close();return true}
    if(near<0 || prompt.hidden)return false
    current=near
    usePhoto=!!saved
    pressed=false
    note.value=notes[current]
    prompt.hidden=true
    panel.hidden=false
    paint()
    return true
  }
  function keep(){
    saved??=document.createElement('canvas')
    const s=Math.min(1,2160/canvas.width,2160/canvas.height)
    saved.width=Math.round(canvas.width*s)
    saved.height=Math.round(canvas.height*s)
    saved.getContext('2d').drawImage(canvas,0,0,saved.width,saved.height)
  }
  function update(free,p){
    near=free?desks.findIndex(q=>Math.abs(p[1]-q[1])<.5&&Math.hypot(p[0]-q[0],p[2]-q[2])<2.49):-1
    if(!panel.hidden&&near!==current)close()
    prompt.hidden=!panel.hidden||near<0
  }
  return {close,toggle,keep,update,get active(){return !panel.hidden}}
}
