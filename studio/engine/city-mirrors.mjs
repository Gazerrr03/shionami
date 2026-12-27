// One small perspective capture for the closest visible convex traffic mirror.
// The probe is attached to the physical rim, not the player camera. Compute
// reflection rays on the sphere in the fragment shader so parallax continues
// to respond even between updates of the traffic image.
import * as T from 'three'

const skip = new Set(['furniture','props','craft','petals','trees','treeFar','thicket','outline','ridge','detail'])
const range = { medium: 47, garden: 28, woods: 128, shell: 46, covers: 46, doors: 44, trim: 24,
  far: 168, sign: 32, landmark: 143, street: 85, flags: 35, walkers: 39, people: 39, birds: 121 }

export function trafficGlass(renderer, art, batches, signal) {
  const group = batches.find(q => q.id === 'prop/mirror')
  if (!group || new URLSearchParams(location.search).get('mirrors') === 'off') return
  const disks = group.items.map(item => ({
    center: new T.Vector3(.321,-.093,2.689).applyMatrix4(item.m),
    normal: new T.Vector3(0,-1,-.086).transformDirection(item.m),
    size: item.rec[5],
  }))
  const approach = new T.WebGLRenderTarget(656,656, { samples: 2 })
  const distant = new T.WebGLRenderTarget(256,256)
  const camera = new T.PerspectiveCamera(142,1,.072,866)
  const scene = new T.Scene()
  scene.add(art.sky.clone())
  const uniforms = art.material.uniforms
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    defines: { ROAD_PROBE: 1 },
    vertexShader: art.material.vertexShader, fragmentShader: art.material.fragmentShader,
    uniforms: { ...uniforms, ...T.UniformsUtils.clone(T.UniformsLib.lights) },
  })
  const view = new T.Matrix4()
  const lens = new T.Frustum()
  const units = new Map()
  const coord = new T.Vector3(), line = new T.Vector3(), reflected = new T.Vector3(), last = new T.Vector3()
  let chosen, next = -1
  function populate() {
    const at = chosen.center
    // Reuse the exact hull, trees, poses and joinery, but submit only the
    // objects intersecting the road-facing camera. Keep the main draw's
    // culling and picking lists intact, including things behind the player.
    for (const group of batches) {
      const { id, g, layer, items } = group
      if (skip.has(layer) || id === 'prop/mirror') continue
      let copy = units.get(group)
      if (copy) copy.visible = false
      if (!group.mesh.parent.visible) continue
      const radius = range[layer] ?? 853
      let count = 0
      for (const item of items) {
        const d = item.s.center.distanceToSquared(at)
        if (d > (radius + item.s.radius)**2 || (layer==='far' && d < (46+item.s.radius)**2)) continue
        if (!lens.intersectsSphere(item.s)) continue
        if (!copy || count === copy.instanceMatrix.count) {
          if (copy) { copy.removeFromParent(); copy.dispose() }
          const prev = copy?.instanceMatrix.array
          copy = new T.InstancedMesh(g,material,Math.min(items.length,Math.max(8,2*count)))
          if (prev) copy.instanceMatrix.array.set(prev)
          copy.frustumCulled = false
          copy.instanceMatrix.setUsage(T.DynamicDrawUsage)
          units.set(group,copy)
          scene.add(copy)
        }
        copy.setMatrixAt(count++,item.m)
      }
      if (count) {
        copy.visible = true
        copy.count = count
        copy.instanceMatrix.clearUpdateRanges()
        copy.instanceMatrix.addUpdateRange(0, count*16)
        copy.instanceMatrix.needsUpdate = true
      }
    }
  }
  signal.addEventListener('abort',()=>{
    for (const proxy of units.values()) proxy.dispose()
    units.clear()
    approach.dispose()
    distant.dispose()
    material.dispose()
  },{ once:true })
  const rim = new T.Sphere(new T.Vector3(),.413)
  return (eye, frustum, time, reset) => {
    let nearest, min = 21**2
    if (group.mesh.visible) for (const disk of disks) {
      const d = disk.center.distanceToSquared(eye)
      if (d >= min) continue
      rim.center.copy(disk.center)
      if (!frustum.intersectsSphere(rim)) continue
      if (line.subVectors(eye,disk.center).dot(disk.normal) <= .058*Math.sqrt(d)) continue
      min = d
      nearest = disk
    }
    if (!nearest) {
      chosen = null
      uniforms.mirrorCenter.value.w = 0
      return
    }
    line.subVectors(nearest.center,eye).normalize()
    reflected.copy(line).reflect(nearest.normal)
    // At grazing incidence keep the camera on the street side of the glass.
    if (reflected.dot(nearest.normal) < .379) reflected.addScaledVector(nearest.normal,.279).normalize()
    if (nearest===chosen && uniforms.mirrorCenter.value.w && !reset && time<next && reflected.dot(last)>.963) return
    chosen = nearest
    next = time+(min<40 ? .071 : .177)
    last.copy(reflected)
    camera.position.copy(chosen.center).addScaledVector(chosen.normal,-.08)
    camera.lookAt(coord.copy(camera.position).add(reflected))
    camera.updateMatrixWorld()
    view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    lens.setFromProjectionMatrix(view)
    populate()
    const previous = renderer.getRenderTarget()
    const dirty = renderer.shadowMap.needsUpdate
    const buffer = min<42 ? approach : distant
    try {
      renderer.setRenderTarget(buffer)
      renderer.clear()
      renderer.render(scene,camera)
    } finally {
      renderer.setRenderTarget(previous)
      renderer.shadowMap.needsUpdate = dirty
    }
    uniforms.mirrorMap.value = buffer.texture
    uniforms.mirrorCenter.value.set(...chosen.center,chosen.size)
    uniforms.mirrorNormal.value.copy(chosen.normal)
    uniforms.mirrorView.value.copy(view)
  }
}

// Mirror the camera in the fourth reach, not the water texture. Save the
// projection with the capture so the reflected banks stay attached to the
// blades and stones between refreshes. The pool occupies only 23 by 11 m.
export function millPool(renderer, art, batches, signal, river) {
  if (!river || new URLSearchParams(location.search).get('pool') === 'off') return
  const { reach: [x,y,level] } = river
  const center = new T.Vector3(x,level,-y)
  const reach = new T.Sphere(center,12.32)
  const scene = new T.Scene()
  scene.add(art.sky.clone())
  const values = art.material.uniforms
  const material = new T.ShaderMaterial({
    side: T.DoubleSide, defines: { ROAD_PROBE: 1, BROOK_PROBE: 1 },
    uniforms: { ...values, ...T.UniformsUtils.clone(T.UniformsLib.lights) },
    vertexShader: art.material.vertexShader, fragmentShader: art.material.fragmentShader,
  })
  const eye = new T.PerspectiveCamera()
  const lens = new T.Frustum()
  const buffer = new T.WebGLRenderTarget(544,312)
  const mirror = new T.Matrix4().makeScale(1,-1,1).setPosition(0,2*level,0)
  const flip = new T.Matrix4().makeScale(1,-1,1)
  const direction = new T.Vector3(), lastFacing = new T.Vector3(), lastEye = new T.Vector3()
  // Only the permanent backdrop, banks, buildings and moving waterwheel can
  // be seen at the reflection angles from this little channel.
  const distance = { shell: 40, covers: 40, street: 33, detail: 18, roads: 27, landmark: 54,
    coast: 29, medium: 46, garden: 15, flags: 33, props: 12 }
  const items = []
  let next = -1, loaded = false
  function build() {
    for (const batch of batches) {
      const limit = distance[batch.layer]
      if (!limit) continue
      const list = batch.items.filter(v => v.s.radius < 94 &&
        v.s.center.distanceTo(center) <= limit+v.s.radius && (batch.layer!=='props'||batch.id.startsWith('suisha/')))
      if (!list.length) continue
      const clone = new T.InstancedMesh(batch.g,material,list.length)
      clone.frustumCulled = false
      clone.instanceMatrix.setUsage(T.DynamicDrawUsage)
      items.push({ clone,list,owner: batch.mesh.parent })
      scene.add(clone)
    }
    loaded = true
  }
  signal.addEventListener('abort',()=>{
    for (const { clone } of items) clone.dispose()
    items.length = 0
    buffer.dispose()
    material.dispose()
  }, { once: true })
  return (camera, frustum, time, force) => {
    const d = center.distanceTo(camera.position)
    if (camera.position.y <= level || d >= 36 || !frustum.intersectsSphere(reach)) {
      values.poolLevel.value = -1000
      return
    }
    camera.getWorldDirection(direction)
    if (!force && time<next && values.poolLevel.value===level && direction.dot(lastFacing)>.996 &&
        lastEye.distanceToSquared(camera.position)<.067) return
    next = time + (d<16 ? .061 : .151)
    lastEye.copy(camera.position)
    lastFacing.copy(direction)
    values.poolLevel.value = level
    if (!loaded) build()
    eye.projectionMatrix.copy(camera.projectionMatrix)
    eye.projectionMatrix.elements[0]*=.91
    eye.projectionMatrix.elements[5]*=.91
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
    eye.matrixWorld.copy(mirror).multiply(camera.matrixWorld).multiply(flip)
    eye.matrixWorld.decompose(eye.position,eye.quaternion,eye.scale)
    eye.updateMatrixWorld()
    const view = values.poolProjection.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)
    lens.setFromProjectionMatrix(view)
    for (const { clone,list,owner } of items) {
      let count=0
      if (owner.visible) for (const v of list) if (lens.intersectsSphere(v.s)) clone.setMatrixAt(count++,v.m)
      clone.visible = count>0
      clone.count = count
      if (count) clone.instanceMatrix.needsUpdate = true
    }
    const previous = renderer.getRenderTarget()
    const dirty = renderer.shadowMap.needsUpdate
    try {
      renderer.setRenderTarget(buffer)
      renderer.clear()
      renderer.render(scene,eye)
    } finally {
      renderer.setRenderTarget(previous)
      renderer.shadowMap.needsUpdate = dirty
    }
    values.poolMap.value = buffer.texture
  }
}
