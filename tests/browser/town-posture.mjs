import assert from 'node:assert/strict'
import { emulate } from './xr.mjs'
import { replayHands } from './hand-trajectory.mjs'

// Exercise the real XR reference space and Three eye cameras, including the
// transition back from a side-lying offset. No map or personal save is needed.
export async function testTownPosture(browser, base) {
  const page = await browser.newPage({ viewport: {width:460, height:320} })
  try {
    const xr = await emulate(page, true)
    const errors = []
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{if(r.url().includes('/models/xr/') && !r.ok()) errors.push(r.url())})
    await page.route('**/posecheck', r => r.fulfill({
      contentType:'text/html', body:'<link rel="icon" href="data:,"><canvas></canvas>',
    }))
    await page.route('**/vr-glass.json', r => r.fulfill({json:{}}))
    await page.goto(base+'posecheck')
    await page.evaluate(async () => {
      const T = await import('/node_modules/three/build/three.module.js')
      const { townHeadset } = await import('/src/town/headset.mjs')
      const canvas = document.querySelector('canvas')
      const renderer = new T.WebGLRenderer({canvas, antialias:false})
      const scene = new T.Scene(), camera = new T.PerspectiveCamera()
      renderer.setSize(460,320)
      const player = {
        feet:[100,23,150], yaw:1.3, clear(){},
        move(a,b,length) { this.translate(b*length,-a*length) },
        translate(x,z){this.feet[0]+=x; this.feet[2]+=z},
        st:{renderer,scene,camera,canvas,size(){},quality:{resolution:{scale:1}}}, atlas:{active:false},
        district:{ui:{sky:'晴昼',canPoint:()=>false,takeOver(){}}},
      }
      const app = townHeadset(player)
      window.part=name=>scene.getObjectByName(name)
      window.renderer=renderer
      window.models = () => {
        const counts = { grips:0, hands:0 }
        scene.traverseVisible(o => {
          if (o.name === 'Town grip' && o.children.length) counts.grips++
          if (o.name === 'Town hand' && o.getObjectByProperty('isSkinnedMesh',true)) counts.hands++
        })
        return counts
      }
      window.yaws = []
      renderer.setAnimationLoop((t,frame) => {
        if (!frame || !app.update(frame,1/60)) return
        app.draw(t,1/60)
        const ref = renderer.xr.getReferenceSpace()
        const input = [...session.inputSources].find(i=>i.handedness==='right')
        const ray = frame.getPose(input.targetRaySpace,ref).transform
        const rig = scene.getObjectByName('WristProjection').parent
        yaws.push(rig.rotation.y)
        const point = new T.Vector3().copy(ray.position).applyMatrix4(rig.matrixWorld)
        window.reading = {
          eyes:renderer.xr.getCamera().cameras.map(eye=>eye.matrixWorld.elements[13]-23),
          pitch:camera.getWorldDirection(new T.Vector3()).y,
          hand:point.y-camera.position.y,
          feet:[...player.feet],
        }
      })
      window.posture = async (height,pitch,roll) => {
        const q = new T.Quaternion().setFromEuler(new T.Euler(pitch,0,roll,'YXZ'))
        const hand = new T.Vector3(.2,-.29,-.42).applyQuaternion(q)
        device.position.set(0,height,0)
        device.quaternion.set(q.x,q.y,q.z,q.w)
        device.controllers.right.position.set(hand.x,height+hand.y,hand.z)
        device.controllers.right.quaternion.set(q.x,q.y,q.z,q.w)
        window.reading = null
        if (renderer.xr.isPresenting) app.recenter()
        else await app.start()
      }
    })
    for (const p of [[1.79,0,0],[1.02,0,0],[.67,1.5,0],[.44,0,-1.5],[1.74,0,0]]) {
      await page.evaluate(p=>posture(...p),p)
      await xr.frames(5)
      const v = await page.evaluate(()=>window.reading)
      assert.equal(v?.eyes.length,2)
      for (const y of v.eyes) assert.ok(Math.abs(y-1.61)<.002)
      assert.ok(Math.abs(v.hand+.29)<.003)
      assert.ok(Math.abs(v.pitch)<.003)
      assert.deepEqual(v.feet,[100,23,150])
    }
    await page.waitForFunction(()=>models().grips === 2,null,{timeout:6000})
    await page.evaluate(()=>{
      yaws.length = 0
      device.controllers.right.updateAxes('thumbstick',.9,0)
    })
    await xr.frames(12)
    await page.evaluate(()=>device.controllers.right.updateAxes('thumbstick',0,0))
    await xr.frames(4)
    const changes = await page.evaluate(()=>yaws.slice(1).map((a,i)=>a-yaws[i]))
    assert.ok(changes.filter(d=>d < -.01 && d > -.03).length >= 8)
    assert.equal(changes.at(-1),0)
    await page.evaluate(()=>{device.primaryInputMode='hand'})
    await xr.frames(9)
    await page.waitForFunction(()=>models().hands === 2,null,{timeout:6000})
    assert.equal(await page.evaluate(()=>models().grips),0)
    await page.evaluate(()=>{device.primaryInputMode='controller'})
    await xr.frames(6)
    await page.waitForFunction(()=>models().grips === 2,null,{timeout:6000})
    assert.equal(await page.evaluate(()=>models().hands),0)
    const gesture = await page.evaluate(replayHands)
    console.log('Tracked gesture replay',gesture)
    assert.ok(gesture.steps>=5 && gesture.radians<-.08 && gesture.largest<.07)
    assert.ok(gesture.stick>.025 && gesture.hand>.025)
    assert.ok(gesture.recovered<.001 && gesture.stationary<.001 && gesture.released<.001)
    assert.deepEqual(errors,[])
    console.log('Tracked Touch pair, continuous yaw, articulated hands, hot swap OK')
    await page.evaluate(()=>session.end())
    console.log('Standing, seated, supine, side-lying and upright again OK')
  } finally {
    await page.close()
  }
}
