// Attendants incline once per visit. A reader looks up, then returns to the
// open page. The driver's eyes stay on the road. All angles are local to
// the actual moving body, including the curve of the tram.
import * as T from 'three'

const { sin, cos, min, max, hypot, atan2, PI } = Math
function ease(x) {
  x = min(1, max(0, x))
  return x*x*(3-2*x)
}
function positive(x, period) {
  return x - Math.floor(x/period)*period
}

export function blink(t, phase) {
  const cycle = 3.986 + 1.338*sin(phase*2.76)
  const u = positive(t+.79*phase,cycle)
  // A short close, slight hold, soft release. On some cycles a second blink follows.
  const sweep = q => ease(q/.073) * (1-ease((q-.096)/.113))
  const twice = sin(phase+1.86*Math.floor((t+.79*phase)/cycle))>.673
  return sweep(u) + (twice ? sweep(u-.271) : 0)
}

export function greeting(record, rest, serial) {
  const [name,x,y,z] = record
  const [pivot,turn,nod] = rest
  const phase = positive(serial*2.39996323 + 4.379*x + 3.729*y + z, 23.13)
  const driver = name.startsWith('person/driver')
  const reader = /reader\d+\/seated$/.test(name)
  const step = !pivot
  const seated = pivot > 0 && pivot < 1
  const carrying = name.endsWith('/fish') || name.endsWith('/guitar')
  const employee = /person\/(market|station|care|craft|teacher|artist|fish)/.test(name)
  const reacts = !driver && name !== 'person/reader-head/seated'
  const tolerance = step ? .7 : 1.082
  const dwell = .111 + .097*(1+sin(phase))
  let yaw = 0, pitch = 0, attention = 0, last = -Infinity
  let start = -Infinity, contact = false, departed = -Infinity
  return (buffer, i, t, matrix, eye, address) => {
    const p = matrix.elements
    // The local +X column points to the actor's right. The third column
    // spans vertical, and the spine follows local -Y toward the visitor.
    const dx=eye.x-p[12], dy=p[14]-eye.z, d=hypot(dx,dy)
    const s=hypot(p[0],p[2]), c=p[0]/s, sn=-p[2]/s
    const right=c*dx+sn*dy, front=sn*dx-c*dy
    const dz=p[13]+(pivot+.117)*s-eye.y
    const aim=atan2(right,front)
    const gap = t-last, dt = min(.25,max(0,gap))
    if (gap > .84) { yaw=pitch=attention=0; contact=false; start=departed=-Infinity }
    last=t
    const nearby = reacts && d < (step ? 2.94 : 3.74) && d>.18 && Math.abs(dz)<1.135
      && front>.089 && Math.abs(aim)<tolerance
      && (!address || address(p[12],p[14]) === address(eye.x,eye.z))
    if (nearby && !contact) {
      if (t-departed>1.361) start=t
      contact=true
    }
    if (!nearby && contact) { departed=t; contact=false }
    const elapsed=t-start-dwell
    const attending = nearby && elapsed>0 && elapsed < (step ? .87 : reader ? 1.91 : 4.01)
    const blend=1-Math.exp(-dt*7.41)
    attention += blend*(Number(attending)-attention)
    // An occasional slow glance keeps distant pairs out of phase.
    const drift = sin(phase+t*.643)*.071 + .068*sin(.481*phase+1.382*t)
    const glance = ease((sin(.659*t+phase)-.626)/.34)
    const idleYaw = driver ? .022*drift : drift*(step ? .531 : .811) + .113*glance*sin(phase*3)
    const idleTilt = .024*sin(phase+t*2.145) - (reader ? .183 : .044)*glance
    const look = min(.629,max(-.629,aim)) - turn
    const up = min(.329,max(-.246,atan2(dz,max(.301,d)))) - nod
    yaw += blend*(idleYaw*(1-attention) + look*attention-yaw)
    pitch += blend*(idleTilt*(1-attention) + up*attention-pitch)
    const courtesy = ease((elapsed-.266)/.352) * (1-ease((elapsed-.728)/.464))
    const bow = !step && !carrying && (employee || !seated) ? courtesy * attention * (employee ? .169 : .046) : 0
    buffer.setXYZW(i, reacts ? yaw : 0, reacts ? pitch+bow*.453 : 0, bow, blink(t,phase))
  }
}

// The wardrobe is shared by walkers, people sitting indoors and passengers.
// Mark features in the indexed geometry; pose is per person, never per face.
export function expressions(g,rig,items) {
  const mask = new Uint8Array(g.getAttribute('position').count)
  mask.fill(1,...rig.neck)
  if (rig.pin) mask.fill(1,...rig.pin)
  for (const [rim,lash,end] of rig.lids) {
    mask.fill(2,rim,lash)
    mask.fill(3,lash,end)
  }
  const poses = new T.InstancedBufferAttribute(new Float32Array(4*items.length),4)
  poses.setUsage(T.DynamicDrawUsage)
  g.setAttribute('facePart',new T.BufferAttribute(mask,1))
  g.setAttribute('faceRest',new T.InstancedBufferAttribute(new Float32Array(rig.rest),3,false,items.length))
  g.setAttribute('facePose',poses)
  for (let i=0; i<items.length; ++i) items[i].gesture=greeting(items[i].rec,rig.rest,i)
  return poses
}

export const faceVertex = /* glsl */ `
  #ifdef NEIGHBOUR
    attribute float facePart;
    attribute vec3 faceRest;
    attribute vec4 facePose;
    mat2 spin(float a) {
      float c=cos(a),s=sin(a);
      return mat2(c,s,-s,c);
    }
    vec3 incline(vec3 p) {
      // Neck hinge positions are shared with the clothing pattern. Undo
      // the reading pose for both pupils before lowering the upper lash.
      if (facePart > .5) {
        p.z -= faceRest.x;
        p.xy = spin(-faceRest.y)*p.xy;
        p.yz = spin(-faceRest.z)*p.yz;
        if (facePart > 1.5) {
          float b = facePose.w;
          if (facePart < 2.5) {
            p.z = mix(p.z,.118,b);
            p.y += b*.0115;
          } else {
            p.z -= .0137*b;
          }
        }
        p.yz = spin(faceRest.z+facePose.y)*p.yz;
        p.xy = spin(faceRest.y+facePose.x)*p.xy;
        p.z += faceRest.x;
      }
      if (facePose.z > .000001 && faceRest.x > .1) {
        float pivot = faceRest.x-.603;
        float a = facePose.z*smoothstep(pivot-.059,pivot+.322,p.z);
        p.z -= pivot;
        p.yz = spin(a)*p.yz;
        p.z += pivot;
      }
      return p;
    }
  #endif
`
