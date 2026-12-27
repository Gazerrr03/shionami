// A memory has a physical address at both ends. Take the first step here,
// between the bookshelf and the work table, even in the narrowest homes.
import { entrance } from './city-walk.mjs'
import { streetEntry } from './city-path.mjs'
import { timeLabel } from './city-routes.mjs'

// Optional photo bookmarks. Independent of the address graph, which always
// begins at the visitor's actual feet and traverses all stairs and thresholds.
export function houseViews(world,walk) {
  if(!world.plans)return []
  const views=[]
  function add(lot,key,label,floor,x,y,u,v,height=1.04,fov=65){
    const h=world.houses.find(h=>h.id===lot)
    if(!h||floor>=h.levels)return
    const at=(a,b)=>entrance(h,a*8.64/h.dims[0],b*9.36/h.dims[1],floor)
    const position=at(x,y), target=at(u,v)
    const support=walk.ground(position[0],position[2],position[1])
    if(support==null||Math.abs(support-position[1])>.19)return
    position[1]=support
    target[1]+=height
    views.push({id:'home-'+key,label,lot,position,target,fov})
  }
  const lot='04N565-1'
  add(lot,'entry','桥畔之家 · 玄关',0,-.33,-2.49,.47,-5.981,1.033)
  add(lot,'studio','桥畔之家 · 水车画室',0,-1.275,-.558,-4.52,-3.353,1.134,61)
  add(lot,'hall','桥畔之家 · 回家',0,.12,-4.889,-2.936,-.637,1.147,69)
  add(lot,'supper','桥畔之家 · 楼上餐厅',1,1.372,4.049,-1.707,4.732,.947)
  add(lot,'loft','桥畔之家 · 和室',2,-1.376,2.687,-3.623,-3.895,.718,56)
  add(lot,'bridge','桥畔之家 · 临桥露台',1,0,-6.992,3.278,-11.245,1.384)
  add('00N155-5','flat','西岬 · 高桥邸',0,-.094,-2.336,1.893,1.467,1.072)
  add('07S461-3','alcove','山吹坂 · 石川邸',0,-1.849,.09,-3.102,-1.961,.544,70)
  add('06S802-1','hill','青叶町 · 村上邸',2,-1.05,2.677,-4.14,-3.889,.69,60)
  add('09S222-1','lane','空见丘 · 小川邸',0,-.068,-1.823,2.88,1.317,1.276)
  return views
}

export function shelfView(house) {
  if (house.shelf) return { position: [...house.shelf.position], target: [...house.shelf.target] }
  const target = entrance(house, 1.712, -.152)
  target[1] += 1.529
  return { position: entrance(house, 1.484, -.858), target }
}

export function shelfTrip(house, object, streets, walk, around) {
  const entry = streetEntry(walk, streets, shelfView(house).position)
  if (!entry || entry.node !== streets.sites[house.id][0]) return
  const trip = around(entry).route(object.destination)
  return { ...trip, owner: house.name, memento: object.label }
}

// The prompt belongs to the workbench in front of the visitor. Looking
// through a wall or back at an exit must not advertise a remote shelf.
export function canReadShelf(h, feet, look, walk, item) {
  if (!h || !item || Math.abs(feet[1]-h.origin[2])>.51) return false
  const {position, target}=shelfView(h)
  const dx=target[0]-feet[0], dz=target[2]-feet[2]
  const distance=Math.hypot(dx,dz)
  if (distance>2.15 || dx*look.x+dz*look.z < distance*.67) return false
  const [x,,z]=walk.move(feet,position[0]-feet[0],position[2]-feet[2])
  return Math.hypot(x-position[0],z-position[2])<.02
}

export function keepsakes({ host, city, around, recall, leave, jump, follow, el, button }) {
  const { world, walk, streets } = city
  const items = world.keepsakes
  const read = button(host, 'I　看看书架', 'I　读一段物件背后的往事', toggle, 'townSit townInspect')
  const leaf = el(host, 'div', 'townDirectory townLetter')
  leaf.hidden = read.hidden = true
  const header = el(leaf, 'header')
  const caption = el(header, 'b')
  button(header, '×', 'I　回到房间', () => close(true))
  const text = el(leaf, 'div')
  const foot = el(leaf, 'footer')
  const route = el(foot, 'small')
  const go = button(foot, '出门走走', '从书架旁开始走', () => {
    if (!trip) return
    const saved = trip
    close(false)
    follow(saved)
  }, 'townGo')

  let current, returnTo, trip
  function close(back = false) {
    const previous = returnTo
    read.hidden = leaf.hidden = true
    returnTo = trip = current = null
    if (previous && back) jump(previous)
  }
  function toggle() {
    if (!leaf.hidden) return close(true)
    if (current && !read.hidden) open(current)
  }
  function open(house) {
    const item = items[house.id]
    if (!item) return
    leave()
    returnTo = recall()
    trip = shelfTrip(house, item, streets, walk, around)
    jump(shelfView(house))
    caption.textContent = house.name + '　·　' + item.label
    text.textContent = '「' + item.note + '」'
    route.textContent = trip ? trip.label + '　' + Math.round(trip.metres) + ' m　' + timeLabel(trip.seconds) : ''
    go.hidden = !trip
    leaf.hidden = false
    read.hidden = true
  }
  function update(enable, feet, look) {
    if (!leaf.hidden) return
    current = enable && walk.address(feet[0],feet[2])
    const item = current && items[current.id]
    read.hidden = !canReadShelf(current,feet,look,walk,item)
  }
  // A pointed memory can be read in place, without jumping to the desktop
  // bookmark or opening an HTML dialog outside the headset.
  function inReach(feet) {
    const h = walk.address(feet[0],feet[2])
    if (!h || !items[h.id] || Math.abs(feet[1]-h.origin[2])>.51) return false
    const { target } = shelfView(h)
    return Math.hypot(target[0]-feet[0],target[2]-feet[2]) <= 2.15
  }
  function pointed(feet, hit) {
    const h = walk.address(feet[0],feet[2]), item = h && items[h.id]
    if (!item || hit.part?.[9] !== h.id) return
    const { target } = shelfView(h)
    if (Math.hypot(hit.point.x-target[0], hit.point.y-target[1], hit.point.z-target[2]) > .65) return
    const dx = target[0]-feet[0], dz = target[2]-feet[2]
    const d = Math.hypot(dx,dz) || 1
    if (canReadShelf(h,feet,{x:dx/d,z:dz/d},walk,item)) return item
  }
  return { update, toggle, open, close, inReach, pointed, get active() { return !leaf.hidden } }
}
