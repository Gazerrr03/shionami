const smooth=x=>{let t=Math.max(0,Math.min(1,x));return t*t*(3-2*t)}
function state(k,i){
 const t=i/30
 const rise=(a,b)=>smooth((t-a)/(b-a)),pulse=(a,b,c,d)=>rise(a,b)*(1-rise(c,d))
 let nod=pulse(.46,1.87,3.24,4.67)
 let arc=pulse(.32,1.69,3.4,4.64)
 let hold=pulse(.74,1.22,3.30,3.76)
 let q={Tender07:0,Joy02:0,Shy09:0,Aside:0, warmth:0,yaw:0,pitch:0,roll:0}
 if(k==='B'){
  q.Tender07=arc;q.yaw=12*nod;q.pitch=4.9*nod;q.roll=-9.5*arc
 }else if(k==='C'){
  q.Joy02=hold
  q.Tender07=(1-hold)*pulse(.24,.88,3.72,4.61)
  q.yaw=-7.4*nod;q.roll=4.8*nod;q.pitch=6.6*nod+1.4*pulse(1.36,1.73,1.77,2.53)
 }else{
  const settle=pulse(.12,1.34,3.7,4.92)
  q.Contact09=settle;q.Meet09=pulse(.1,1.18,3.8,4.94);q.Shy09=pulse(1.51,2.31,2.94,3.66)
  q.Brow09=.81*pulse(.49,1.85,3.25,4.52)+.19*pulse(1.22,1.88,1.91,2.72)
  q.Tender07=settle*(1-q.Shy09)
  q.yaw=17.6*settle;q.pitch=4.15*settle
  q.roll=-16.1*settle;q.warmth=pulse(1.31,2.34,3.07,4.03)
 }
 return q
}
const poses=Object.fromEntries(['B','C','D'].map(k=>[k,Array.from({length:150},(_,i)=>state(k,i))]))
function extend(k,i){
 let t=i/30
 const rise=(a,b)=>smooth((t-a)/(b-a)),p=(a,b,c,d)=>rise(a,b)*(1-rise(c,d))
 let s={warmth:0,yaw:0,roll:0,pitch:0,Resolve:0,Worry:0,Distant:0,LidClose:0,OrientLeft:0,OrientRight:0}
 if(k==='E'){
  s.Resolve=p(.43,1.36,3.62,4.68)
  s.pitch=4.9*p(.64,1.58,3.56,4.66)
  s.Tender07=.56*p(.02,.4,.48,.95)
 }else if(k==='F'){
  s.Worry=.87*p(.42,1.7,3.6,4.72)+.13*p(1.1,1.62,1.85,2.43)
  s.roll=5.5*p(.8,1.94,3.34,4.56)
  s.pitch=5.1*p(.47,1.77,3.23,4.42)
  s.OrientLeft=.54*p(.3,.55,1.46,2.05)
 }else if(k==='G'){
  s.Distant=p(.37,1.3,3.47,4.72)
  s.yaw=9.2*p(.81,1.89,3.43,4.63)
  s.pitch=-4.6*p(.61,1.73,3.58,4.73)
  s.OrientRight=.91*p(.49,.76,3.26,3.72)
 }else if(k==='H'){
  s.QuietEyes=p(.79,1.23,3.64,4.1)
  s.QuietSmile=p(.91,1.76,3.95,4.86)
  s.pitch=3.45*p(.64,1.64,3.48,4.48)+1.55*p(.79,1.21,1.24,1.93)
  s.roll=-1.8*p(.82,1.82,3.31,4.53)
  s.yaw=2.1*p(.5,1.45,3.45,4.87)
 }else{
  const alert=p(.81,1.41,3.50,4.69)
  const turn=p(.82,1.66,2.75,3.68),body=p(1.04,1.98,2.98,4.05),breath=p(.13,1.72,2.08,4.65)
  const settle=p(1.42,1.9,2.9,3.55)
  s.Tender07=.68*p(.0,.58,.76,1.12)
  s.Resolve=alert
  s.yaw=-24.4*turn+2.55*settle
  s.pitch=2.8*alert-2.55*turn+2.2*p(2.68,3.03,3.14,3.72)
  s.roll=2.45*turn-1.25*body
  s.OrientLeft=p(.65,.83,1.26,1.87)+.28*settle
  s.OrientRight=.98*p(2.52,2.76,3.13,3.65)
  s.LidClose=p(2.78,2.908,2.94,3.106)
  s.body=[.9*breath,-11.3*body,-1.1*body]
  s.shrug=1.75*breath
  s.reach=3.3*body
  s.Drape=.42*p(.06,.78,3.83,4.83)+.58*p(.77,1.42,2.93,3.94)
  s.TrailIn=.62*p(.86,1.28,1.29,1.79)+.25*p(3.47,3.85,3.92,4.56)
  s.TrailOut=.32*p(1.57,1.90,1.95,2.43)+.86*p(2.76,3.2,3.24,3.79)
 }
 return s
}
for(let k of ['E','F','G','A','H'])poses[k]=Array.from({length:150},(_,i)=>extend(k,i))
function candidate(k,i) {
 const t=i/30,r=(a,b)=>smooth((t-a)/(b-a)),hold=(a,b,c,d)=>r(a,b)*(1-r(c,d))
 let s={warmth:0,pitch:0,roll:0,yaw:0}
 if (k==='F2'){
  const turn=hold(.44,1.55,3.63,4.72),close=hold(2.93,3.067,3.10,3.31)
  s.Knit=.93*hold(.31,1.28,3.71,4.54)+.07*hold(.75,1.14,1.39,2.0)
  s.KnitLids=hold(.59,1.38,3.78,4.49)*(1-close)
  s.FirmLine=hold(.45,1.10,3.88,4.65)
  s.OrientRight=.56*hold(.52,1.42,3.54,4.52)*(1-close)
  s.LidClose=close
  s.yaw=-8.6*turn
  s.roll=-2.15*turn
  s.pitch=3.6*turn+.76*hold(2.9,3.14,3.21,3.62)
 } else {
  s.Tender07=.46*hold(.0,.36,.47,1.15)
  s.LevelLine=hold(.44,1.19,3.86,4.84)
  s.StillBrow=hold(.55,1.55,3.78,4.78)
  s.StillEyes=hold(.68,1.58,3.63,4.77)
  s.pitch=.54*hold(.68,1.7,3.51,4.68)
 }
 return s
}
for(const k of ['F2','G2'])poses[k]=Array.from({length:150},(_,i)=>candidate(k,i))
// 06B. Attention, a small lean, then one nod. Absolute head angles in degrees.
function attend(i){
 const t=i/30,r=(a,b)=>smooth((t-a)/(b-a)),p=(a,b,c,d)=>r(a,b)*(1-r(c,d))
 const focus=p(.12,.63,2.35,2.96),lean=p(.39,1.48,3.13,4.61),
       tilt=p(.28,1.18,2.02,2.74),breath=p(.06,1.24,1.57,2.64),
       nod=p(2.09,2.49,2.52,2.99),rise=p(2.6,3.02,3.04,3.55),
       blink=p(2.20,2.36,2.47,2.68),smile=p(2.31,3.07,3.69,4.91)
 const pitch=2.4*lean+1.25*tilt+8.85*nod-2.65*rise+.94*smile
 return {
   body:[6.9*lean+1.24*nod,-3.55*lean-.65*breath,-1.65*lean+.75*nod],
   pitch,roll:-7.2*tilt+.9*nod+1.9*smile,yaw:-5.3*tilt-1.7*lean+2.4*smile,
   shrug:1.32*breath-.56*nod+.44*smile,reach:1.8*lean,
   warmth:0,StillEyes:.67*focus*(1-blink),StillBrow:.51*focus,LevelLine:.54*focus,
   OrientRight:(.41*tilt+.11*lean)*(1-blink),
   AttendUp:Math.max(0,pitch*.064)*(1-blink),QuietEyes:blink,QuietSmile:.88*smile,
   Drape:.18*p(.18,1.02,3.32,4.87)+.04*p(2.31,2.72,2.78,3.28),
   FloatB:.29*p(.24,.71,.98,1.53)+.36*p(.06,.79,3.5,4.85)+.60*p(2.13,2.52,2.62,3.15),
   TrailIn:.33*p(.4,1.17,1.2,1.89)+.09*p(3.15,3.54,3.7,4.5),
   TrailOut:.28*p(2.03,2.49,2.53,3.09)+.13*p(3.52,4.21,4.33,4.94)
 }
}
poses.N=Array.from({length:150},(_,i)=>attend(i))

module.exports = poses
if (require.main === module) process.stdout.write(JSON.stringify(poses) + '\n')
