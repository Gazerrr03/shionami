// Run only in a disposable XR page. The device supplies both views and the
// clock. Supply a reproducible hand path without touching the headset pose.
// Record the rig after the real game's move, collision and rotation code ran.
export async function replayHands() {
  const rig = window.part('WristProjection').parent
  const session = window.renderer.xr.getSession()
  const frame = window.XRFrame.prototype
  const previous = Object.getOwnPropertyDescriptor(session,'inputSources')
  const joint = frame.getJointPose, pose = frame.getPose
  const positions = new Map()
  let sources = []
  const hand = side => {
    const hand = new Map()
    for (const name of ['thumb-tip','middle-finger-tip','index-finger-tip','wrist']) {
      const space = {name,side}
      hand.set(name,space)
      positions.set(space,space)
    }
    return {handedness:side,hand,targetRaySpace:hand.get('wrist'),targetRayMode:'tracked-pointer'}
  }
  const pad = handedness => ({handedness,gamepad:{axes:[0,0,0,0],buttons:[]},targetRayMode:'tracked-pointer',
    targetRaySpace:right.hand.get('wrist')})
  const right=hand('right'), left=hand('left')
  const stick=pad('left')
  let pinch=false, x=0, y=0, lost=false
  function read(space,ref) {
    if (lost) return null
    const h=this.getViewerPose(ref)
    if (!h) return null
    const offset = space.name==='index-finger-tip' ? .08 : space.name==='middle-finger-tip' ? pinch ? .012 : .06 : 0
    const point = rig.position.clone().set(space.side==='left'?-.2:.2+x,
      -.25+offset+(space.side==='left'?y:0),-.32)
    point.applyQuaternion(h.transform.orientation).add(h.transform.position)
    return {transform:{position:point,orientation:h.transform.orientation},radius:.008,emulatedPosition:false}
  }
  const feet = () => document.querySelector('.streetView')?.dataset.feet?.split(',').map(Number) ?? rig.position.toArray()
  const frames = (n,ms=0) => new Promise(resolve => {
    const angles=[]
    let start
    function next(t) {
      start ??= t
      angles.push(rig.rotation.y)
      if (angles.length>=n && t-start>=ms) resolve(angles)
      else session.requestAnimationFrame(next)
    }
    session.requestAnimationFrame(next)
  })
  try {
    Object.defineProperty(session,'inputSources',{get:()=>sources,configurable:true})
    frame.getJointPose=function(s,r){return positions.has(s)?read.call(this,s,r):joint.apply(this,arguments)}
    frame.getPose=function(s,r){return positions.has(s)?read.call(this,s,r):pose.apply(this,arguments)}
    sources=[stick,right]
    await frames(5)
    const before=feet()
    pinch=true
    const still=await frames(5,210)
    x=.10
    stick.gamepad.axes[3]=-.65
    const yaw=await frames(10,330)
    stick.gamepad.axes[3]=0
    lost=true
    await frames(3)
    const after=feet()
    lost=false
    x=-.09
    const drift=await frames(6,220)
    pinch=false
    x=0
    sources=[left,pad('right')]
    await frames(4)
    pinch=true
    await frames(5,190)
    y=.13
    await frames(8,260)
    pinch=false
    await frames(4)
    const end=feet()
    await frames(5,150)
    const distance = (a,b) => Math.hypot(a[0]-b[0],a[2]-b[2])
    const sweep=yaw.slice(1).map((v,i)=>Math.atan2(Math.sin(v-yaw[i]),Math.cos(v-yaw[i])))
    const span = a => Math.max(...a)-Math.min(...a)
    return {stationary:span(still),steps:sweep.filter(v=>v<-.0001).length,
      radians:sweep.reduce((a,b)=>a+b,0),largest:Math.max(...sweep.map(Math.abs)),
      recovered:span(drift),stick:distance(before,after),hand:distance(after,end),released:distance(end,feet())}
  } finally {
    frame.getJointPose=joint
    frame.getPose=pose
    if (previous) Object.defineProperty(session,'inputSources',previous)
    else delete session.inputSources
  }
}
