import * as T from 'three'

// Build a single, untextured relief from the same KZ buffers as the street
// renderer. Coordinates in the files are east, north, elevation. No second
// download, no furniture, no animated parts and no edits to the street scene.
function relief({ world, buffers, streets, packed }) {
  const positions = [], colors = []
  function vertex(x,h,z,rgb) {
    positions.push(x,h,z)
    colors.push(rgb>>16, (rgb>>8)&255, rgb&255)
  }
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3()
  const u = new T.Vector3(), v = new T.Vector3()
  const light = new T.Vector3(-.44,.79,.43).normalize()
  const transform = new T.Matrix4()
  const homes = new Set(world.houses.filter(h=>h.use === 'home').map(h=>h.id))
  function face(tint, intensity) {
    const red = Math.min(255,(tint>>16)*intensity)
    const green = Math.min(255,((tint>>8)&255)*intensity)
    const blue = Math.min(255,(tint&255)*intensity)
    const color = (red<<16)|(green<<8)|blue
    for (const p of [a,b,c]) vertex(p.x,p.y,p.z,color)
  }
  const base = new T.Matrix4().makeRotationX(-Math.PI/2)
  const scale = new T.Vector3()
  for (const [key,x,y,z,yaw,sx,sy,sz,layer,id] of world.instances) {
    if (!['terrain','roads','landmark','far','water','backdrop'].includes(layer)) continue
    if (layer === 'water' && key === 'bay/water') continue
    const [pack,offset,count,triangles] = world.meshes[key]
    const data = buffers.get(pack)
    const pos = packed ? packed.geo[key].positions : new Float32Array(data,offset,count*6)
    const index = packed ? packed.geo[key].triangles : new Uint32Array(data,offset+count*24,triangles*3)
    const stride = packed ? 3 : 6
    transform.makeRotationZ(yaw).scale(scale.set(sx,sy,sz)).setPosition(x,y,z).premultiply(base)
    const building = layer === 'far' || layer === 'landmark'
    const road = layer === 'roads'
    const roof = layer === 'landmark' ? 0xbb7654 : homes.has(id) ? 0x6686a3 : 0x408888
    const threshold = layer === 'far' ? .02 : building ? .48 : road ? 1.4 : .3
    for (let i=0; i<index.length; i+=3) {
      a.fromArray(pos,index[i]*stride).applyMatrix4(transform)
      b.fromArray(pos,index[i+1]*stride).applyMatrix4(transform)
      c.fromArray(pos,index[i+2]*stride).applyMatrix4(transform)
      u.subVectors(b,a).cross(v.subVectors(c,a))
      if (u.lengthSq() < threshold*threshold) continue
      u.normalize()
      if (building) {
        const top = u.y > .58 && Math.max(a.y,b.y,c.y) > z+2.2
        face(top ? roof : 0xfff1d6, .79 + .31*u.dot(light))
      } else if (layer === 'terrain' || layer === 'backdrop' || Math.abs(u.y) > .42) {
        const ink = road ? 0xf7f4e6 : layer === 'water' ? 0x68bbd0 : layer === 'backdrop' ? 0x8bb69d
          : key.startsWith('shore/') ? 0xe8d7b2 : 0xb9d3bf
        face(ink,.84 + .20*Math.abs(u.dot(light)))
      }
    }
  }
  // Narrow pedestrian links and bridges use graph elevations. Keep them
  // legible even where the visual road is only a painted strip of paving.
  for (const [i,j] of streets.links) {
    const [x,y,h] = streets.nodes[i], [X,Y,H] = streets.nodes[j]
    const d = Math.hypot(X-x,Y-y)
    if (d < .03) continue
    const r = Math.min(.93,d*.33)/d
    const dx = (Y-y)*r, dy = (X-x)*r
    for (const [s,e] of [[0,-1],[1,-1],[0,1],[1,-1],[1,1],[0,1]]) {
      vertex((s?X:x)+e*dx,(s?H:h)+.23,-(s?Y:y)+e*dy,0xfffbee)
    }
  }
  // Abstract each street tree at its surveyed trunk position.
  for (const [key,x,y,h,,sx,sy,sz,layer] of world.instances) {
    if (layer !== 'treeFar') continue
    const box = world.meshes[key][4]
    const r = Math.min(3.6,(box[3]-box[0])*sx*.37)
    const height = Math.min(7.4,box[5]*sz*.82)
    const tint = /somei|sakura/.test(key) ? 0xeabcb8 : 0x549786
    for (let i=0;i<6;i++) {
      const t = i*Math.PI/3
      a.set(x,h+height,-y)
      b.set(x+r*Math.cos(t),h+height*.43,-y+r*Math.sin(t))
      c.set(x+r*Math.cos(t+Math.PI/3),h+height*.43,-y+r*Math.sin(t+Math.PI/3))
      face(tint,.94+Math.cos(t)*.12)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Uint8BufferAttribute(colors,3,true))
  return g
}

// On a headset both eyes share the visible triangle list. Cull in map space
// (the shader moves the whole town, so camera frustum culling is insufficient).
// Each bucket encloses *all* its triangles, including long bridges and quays.
function cityTiles(geometry) {
  const tiles = new Map()
  const xyz = geometry.attributes.position.array
  for (let i=0; i<xyz.length; i+=9) {
    const key = Math.floor(xyz[i]/64) + ',' + Math.floor(xyz[i+2]/64)
    let tile = tiles.get(key)
    if (!tile) {
      tile = { left:Infinity, right:-Infinity, near:Infinity, far:-Infinity, triangles:[] }
      tiles.set(key,tile)
    }
    tile.left = Math.min(tile.left,xyz[i],xyz[i+3],xyz[i+6])
    tile.right = Math.max(tile.right,xyz[i],xyz[i+3],xyz[i+6])
    tile.near = Math.min(tile.near,xyz[i+2],xyz[i+5],xyz[i+8])
    tile.far = Math.max(tile.far,xyz[i+2],xyz[i+5],xyz[i+8])
    tile.triangles.push(i/3)
  }
  const index = new T.BufferAttribute(new Uint32Array(xyz.length/3),1).setUsage(T.DynamicDrawUsage)
  geometry.setIndex(index)
  let lastX, lastZ, lastRadius
  return ({x,z}, r) => {
    if (Math.hypot(x-lastX,z-lastZ) + Math.abs(r-lastRadius) < 12) return
    lastX = x
    lastZ = z
    lastRadius = r
    let count = 0
    for (const t of tiles.values()) {
      const dx = Math.max(t.left-x,x-t.right,0), dz = Math.max(t.near-z,z-t.far,0)
      if (dx*dx + dz*dz > (r+12)**2) continue
      for (const i of t.triangles) {
        index.array[count++] = i
        index.array[count++] = i+1
        index.array[count++] = i+2
      }
    }
    geometry.setDrawRange(0,count)
    index.clearUpdateRanges()
    if (count) index.addUpdateRange(0,count)
    index.needsUpdate = true
  }
}

const paint = color => new T.MeshBasicMaterial({color, side:T.DoubleSide})
function ring(inner,outer,color) {
  const mesh = new T.Mesh(new T.RingGeometry(inner,outer,128),paint(color))
  mesh.rotation.x = -Math.PI/2
  return mesh
}
function tag(name,bg,fg,size) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 112
  const c = canvas.getContext('2d')
  c.font = '650 56px system-ui, sans-serif'
  const w = Math.min(510,Math.ceil(c.measureText(name).width)+64)
  c.fillStyle = bg
  c.beginPath()
  c.roundRect((512-w)/2,5,w,102,49)
  c.fill()
  c.fillStyle = fg
  c.textBaseline = 'middle'
  c.textAlign = 'center'
  c.fillText(name,256,55,448)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const sprite = new T.Sprite(new T.SpriteMaterial({ map, depthTest:false, depthWrite:false, transparent:true }))
  sprite.scale.set(size*512/112,size,1)
  sprite.renderOrder = 64
  return sprite
}

export function miniature(p) {
  const nav = p.atlas
  const board = new T.Group(), disk = new T.Group(), north = new T.Group()
  board.name = 'TownRelief'
  board.add(disk)
  disk.add(north)
  const plinth = new T.Mesh(new T.CylinderGeometry(1.047,1.04,.046,128),paint(0x214659))
  plinth.position.y = -.116
  disk.add(plinth)
  for (const [r,s,color] of [[0,1,0x80c4d2],[1,1.008,0xd8f6ed],[1.041,1.047,0x7fbec5]]) {
    const edge = ring(r,s,color)
    edge.position.y = -.092
    disk.add(edge)
  }
  for (const [i,letter] of ['北','东','南','西'].entries()) {
    const axis = tag(letter,i ? '#234659':'#e75537','#fff',.095)
    axis.position.set(Math.sin(i*Math.PI/2)*1.03,-.06,-Math.cos(i*Math.PI/2)*1.03)
    north.add(axis)
  }
  const center = new T.Vector3()
  const radius = { value:120 }
  const vertical = { value:1 }
  const surface = new T.Mesh(relief(p.city),new T.ShaderMaterial({
    vertexColors:true, side:T.DoubleSide,
    uniforms:{ center:{value:center}, radius, vertical },
    vertexShader:`
      uniform vec3 center;
      uniform float radius, vertical;
      varying vec3 tint;
      varying vec2 plane;
      void main(){
        vec3 point = (position-center)/radius;
        plane = point.xz;
        point.y = max(-.088,point.y*vertical);
        tint = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(point,1.);
      }`,
    fragmentShader:`
      varying vec3 tint;
      varying vec2 plane;
      void main() {
        if (dot(plane,plane)>1.) discard;
        gl_FragColor = sRGBTransferEOTF(vec4(tint,1.));
        #include <colorspace_fragment>
      }`,
  }))
  const showTiles = cityTiles(surface.geometry)
  surface.frustumCulled = false
  surface.name = 'TownBuildingsAndStreets'
  north.add(surface)
  const player = new T.Group()
  const dot = new T.Mesh(new T.SphereGeometry(.032,16,10),paint(0x006ffc))
  const arrow = new T.Mesh(new T.ConeGeometry(.031,.078,3),paint(0x006ffc))
  arrow.rotation.x = -Math.PI/2
  arrow.position.z = -.058
  const circle = ring(0,.044,0xffffff)
  player.add(circle,dot,arrow)
  for (const o of player.children) {
    o.material.transparent = true
    o.material.depthTest = o.material.depthWrite = false
    o.renderOrder = o === circle ? 58 : 59
  }
  north.add(player)
  const pin = new T.Group()
  const stem = new T.Mesh(new T.CylinderGeometry(.008,.008,.128,10),paint(0xff702e))
  stem.position.y = .064
  const cap = new T.Mesh(new T.SphereGeometry(.032,18,12),paint(0xff6728))
  cap.position.y = .145
  pin.add(stem,cap)
  north.add(pin)
  let label, path, zoom = 1, angle = -.44, tilt = .83, stamp = '', bearing = 0
  let panX = 0, panZ = 0, extent = 120, selected, prevMode, labelled
  const temp = new T.Vector3(), gaze = new T.Vector3()
  const bounds = new T.Box2(), mapCenter = new T.Vector2()
  for (const [x,y] of p.city.streets.nodes) bounds.expandByPoint(mapCenter.set(x,-y))
  bounds.getCenter(mapCenter)
  function locate(out,[x,y,z]) {
    const r = radius.value
    return out.set((x-center.x)/r,Math.max(-.082,(y-center.y)*vertical.value/r),(z-center.z)/r)
  }
  function fit() { zoom = 1; panX = panZ = 0; angle = -.44; tilt = .83; stamp = '' }
  function trace(route) {
    if (path) { north.remove(path); path.geometry.dispose(); path.material.dispose(); path = null }
    if (!route?.path.length) return
    const points = route.path.map(q=>locate(new T.Vector3(),q).add(new T.Vector3(0,.018,0)))
    const vertices = []
    for (let i=1;i<points.length;i++) {
      const a = points[i-1], b = points[i]
      const n = new T.Vector3(a.z-b.z,0,b.x-a.x).normalize().multiplyScalar(.0085)
      for (const [p,s] of [[a,1],[b,1],[a,-1],[a,-1],[b,-1],[b,1]])
        vertices.push(p.x+n.x*s,p.y,p.z+n.z*s)
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    const material = new T.ShaderMaterial({
      vertexShader:`varying vec2 plane;
        void main(){ plane=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader:`varying vec2 plane; void main(){
        if(dot(plane,plane)>1.)discard;
        gl_FragColor=vec4(1.,.123,.016,1.);
        #include <colorspace_fragment>
      }`, transparent:true, depthTest:false, depthWrite:false, side:T.DoubleSide,
    })
    path = new T.Mesh(geometry,material)
    path.renderOrder = 55
    north.add(path)
  }
  function update() {
    const target = nav.selected
    if (selected !== target || nav.mode !== prevMode) {
      if (selected !== target) fit()
      selected = target
      prevMode = nav.mode
      stamp = ''
    }
    p.st.camera.getWorldDirection(gaze)
    bearing = Math.atan2(gaze.x,-gaze.z)
    north.rotation.y = nav.mode === '平面' ? 0 : nav.mode === '罗盘' ? bearing : angle
    disk.rotation.x = nav.mode === '沙盘' ? tilt : nav.mode === '罗盘' ? .99 : Math.PI/2
    player.rotation.y = -bearing
    const origin = p.feet
    const next = [nav.version,zoom,panX,panZ].join(',')
    if (stamp !== next) {
      stamp = next
      const route = nav.route()
      const goal = target?.point ?? origin
      const points = [origin,goal,...(route?.path ?? [])]
      const xs = points.map(q=>q[0]), zs = points.map(q=>q[2])
      const x = (Math.min(...xs)+Math.max(...xs))/2, z = (Math.min(...zs)+Math.max(...zs))/2
      extent = Math.max(100,...points.map(q=>Math.hypot(q[0]-x,q[2]-z)*1.26))
      radius.value = T.MathUtils.clamp(extent/zoom,29,1500)
      center.set(x+panX,(origin[1]+goal[1])*.5,z+panZ)
      showTiles(center,radius.value)
      vertical.value = Math.min(.93,radius.value*.012)
      trace(route)
      if (label && labelled !== target) {
        pin.remove(label)
        label.material.map.dispose()
        label.material.dispose()
        label = undefined
      }
      pin.visible = !!target
      if (target) {
        locate(pin.position,goal)
        pin.visible = Math.hypot(pin.position.x,pin.position.z)<1
        if (!label) {
          labelled = target
          label = tag(target.name,'#15394ef5','#fff',.111)
          label.position.y = .245
          pin.add(label)
        }
        label.center.y = nav.mode === '平面' ? -.32 : .5
      }
    }
    locate(player.position,origin).y += .024
    player.visible = Math.hypot(player.position.x,player.position.z)<1
  }
  return {
    board, update, fit,
    overview() {
      panX += mapCenter.x-center.x
      panZ += mapCenter.y-center.z
      zoom = extent/(bounds.max.distanceTo(mapCenter)*1.08)
      stamp = ''
    },
    get tilt() { return tilt },
    get radius() { return radius.value },
    get rotation() { return north.rotation.y },
    get bearing() { return bearing },
    resize(factor) { zoom = extent/T.MathUtils.clamp(radius.value/factor,29,1500) },
    drag(dx,dy,pan) {
      if (nav.mode === '沙盘' && !pan) {
        angle += dx*2.8
        tilt = T.MathUtils.clamp(tilt + dy*1.6,.4,1.44)
      } else {
        temp.set(-dx,0,-dy/Math.sin(disk.rotation.x)).applyAxisAngle(T.Object3D.DEFAULT_UP,-north.rotation.y)
        panX += temp.x*radius.value
        panZ += temp.z*radius.value
      }
    },
    dispose() {
      board.removeFromParent()
      board.traverse(o => {
        if (!o.isSprite) o.geometry?.dispose()
        o.material?.map?.dispose()
        o.material?.dispose()
      })
    },
  }
}
