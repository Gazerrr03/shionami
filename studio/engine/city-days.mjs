// Each household has a different set of places within reach. The three errands
// use the pedestrian network, including slopes and crossings. A fourth leg
// always takes the resident back to their actual front door.
export const lives = {
  tailor: ['裁缝', '明天的第一件衬衫',
    ['tailor', '量袖长', '给常客改一件旧衬衫，留下折边里那排小小的针脚。'],
    ['book stationery', '找纸样', '拐去看看有没有适合描领口的薄纸。'],
    ['laundry', '收衣', '把洗好的布料抱回家，趁天还有光，摊开晾一晾。']],
  baker: ['面包师', '橘子酱的季节',
    ['bakery', '出炉', '一炉小圆面包刚好能赶上早班车。'],
    ['fruit market orchard', '挑果子', '挑一袋皮薄的小橘子，连皮切细，慢慢熬成酱。'],
    ['tea cafe', '试味', '找一杯不加糖的茶，想想什么味道配明早的面包。']],
  cyclist: ['骑行爱好者', '清风送我回去',
    ['bike', '整车', '今天只检查车铃、刹车和车胎，留一段路推着走。'],
    ['promenade canalpark beach', '看水', '听水边的风，认一认哪条岸线适合下一次晨骑。'],
    ['ice fruit', '歇脚', '捎一份凉的，今天的最后一段路慢慢走。']],
  carver: ['木雕师', '给船头的小海鸟',
    ['hardware tool', '磨刀', '替那把小圆凿找一块合手的细磨石。'],
    ['boatworks promenade', '看船', '看看船头的弧线，记下海鸟迎风时尾巴的角度。'],
    ['stationery book', '记样', '添一本口袋大的小册子，趁还记得，把刚才的轮廓画下来。']],
  musician: ['乐手', '潮汐练习曲',
    ['music piano', '排练', '排练前先给大家一个清楚的起拍。'],
    ['record music', '听唱片', '去找一张没有鼓点的唱片，听听乐句之间的空白。'],
    ['promenade garden terrace canalpark', '采风', '把今天听到的潮声或叶声，留给最后四小节。']],
  family: ['家庭住户', '今天轮到我做饭',
    ['grocer market fruit', '买菜', '先去挑时令蔬菜，晚饭的颜色就有了。'],
    ['park canalpark garden square', '散步', '在开阔处绕一圈，再慢慢走回去。'],
    ['tofu fish', '加菜', '带一份新鲜食材，回去煮一锅热汤。']],
  angler: ['钓客', '海风轻的时候',
    ['hardware tool', '理线', '备一只小盒子，把用过的线头全带回来。'],
    ['promenade beach', '看潮', '站在岸上看潮线，今天不急着下竿。'],
    ['fish sushi', '问鱼讯', '回去前，问问清晨上岸的鱼都有哪些。']],
  tea: ['茶师', '新茶会',
    ['tea', '选茶', '先把今天的新茶分成小份。'],
    ['pottery', '看器', '找一只薄胎杯，好让客人看清汤色。'],
    ['candy bakery', '配茶', '捎一件微甜的点心留到茶后。']],
  cook: ['厨师', '写今天的菜单',
    ['fish', '看鱼货', '先看今天有什么鱼，再决定菜单上写什么。'],
    ['market grocer', '配菜', '给今天的主菜配两样本地蔬菜。'],
    ['sushi tavern diner noodle soba', '开饭', '赶到店里，给最后一位客人留一碗热饭。']],
  student: ['学生', '社团招新的前一天',
    ['school', '上学', '从家里出发，把招新海报带到学校。'],
    ['stationery', '补颜料', '放学去找一支可以画出海水颜色的笔。'],
    ['ice bakery candy', '等朋友', '选一点能分着吃的东西，等同路的朋友。']],
  artist: ['画师', '风景的留白',
    ['studio', '收拾画具', '带上小画板和三支常用的笔。'],
    ['garden grove orchard terrace shrine', '写生', '找一片透光的树影，画下风经过的方向。'],
    ['book stationery', '装裱', '给画找张素色的纸，也为明天留一页。']],
  journalist: ['记者', '小城早报',
    ['townhall radio', '取消息', '把这个周末的活动时间记下来。'],
    ['fish cafe square', '街访', '走到街边，听听街坊们这周都在忙什么。'],
    ['post', '寄样报', '给离开这里的老读者寄去这一期小报。']],
  nurse: ['护士', '下班后绕个弯',
    ['clinic care', '交班', '从家到值班的地方，看看一路上哪些店已经开门。'],
    ['florist flower', '买花', '下班后只挑一枝小花，插在餐桌上的玻璃瓶里。'],
    ['bento bakery grocer', '带晚饭', '带份晚饭回去，今晚就早一点休息。']],
  teacher: ['教师', '明天上自然课',
    ['elementary school', '备课', '约好明天让大家带着速写本出门。'],
    ['library book', '查图鉴', '找一本图鉴，查一查沿路开花的树。'],
    ['park garden grove canalpark', '选路线', '走一遍明天的路，挑个能让全班停下来的地方。']],
  camera: ['摄影师', '写给远方的照片',
    ['camera', '取相机', '只带一只定焦镜头，今天多走几步。'],
    ['promenade square station terrace', '取景', '等一个人走进画面，再按下快门。'],
    ['post', '寄照片', '在背面写下拍照的时间，把照片寄给远方的朋友。']],
  gardener: ['园丁', '雨前的庭院',
    ['garden grove orchard park', '巡园', '沿着树冠下的阴影检查新芽。'],
    ['tool hardware', '修剪', '替花剪找一颗小螺丝，旧工具还能用很久。'],
    ['tea fruit cafe', '歇脚', '回程找一处檐下，看天色决定晚上还要不要浇水。']],
  reader: ['爱书人', '读到海边那一页',
    ['library book', '借书', '挑一本在海边发生的故事。'],
    ['cafe tea', '读几页', '找个靠窗的位置，读到第一班船离岸。'],
    ['garden canalpark park grove terrace', '散步', '合上书在户外走一小段，记住刚才那一页。']],
  florist: ['花艺师', '窗边的小花束',
    ['florist flower', '开店', '先剪去老枝，给窗边那束花换水。'],
    ['pottery', '选花器', '看看有没有适合一枝花的细口瓶。'],
    ['bakery candy', '道谢', '带份点心，送给帮忙收店的邻居。']],
}

const topics = {
  '商店与工坊': 'florist flower pottery fruit grocer fish hardware tool camera music record kobo bike repair tailor book stationery market bakery convenience wind piano tofu studio',
  '饮食与旅宿': 'sushi cafe ice tea candy bento diner tavern noodle ramen soba hotel',
  '生活与照护': 'barber clinic laundry care pharmacy dental vet bath onsen ashiyu estate',
  '公共事务': 'bank townhall police fire post radio',
  '水岸与交通': 'bus cable ferry platform promenade station boatworks garage beach surf hanabi ford',
  '教育与文化': 'nursery school elementary library cinema observatory shrine pagoda yagura matsuri mill',
  '坂道与小景': 'stair',
  '公园与运动': 'park square field grove orchard court terrace garden canalpark sport sports wood farm suikinkutsu',
}
export const chapters = Object.keys(topics)
const category = new Map(Object.entries(topics).flatMap(([title, kinds]) => kinds.split(' ').map(k => [k, title])))

export function destinations(streets, index) {
  const places = []
  for (const [id, [node, kind, label]] of Object.entries(streets.sites)) {
    if (kind === 'home' || !Number.isFinite(index.time[node])) continue
    const section = category.get(kind) ?? '其他'
    const query = [id, label, section, kind, streets.visits?.get(id)?.title, streets.visits?.get(id)?.action].join(' ').normalize('NFKC').toLowerCase()
    places.push({ id, kind, section, label, query, seconds: index.time[node] })
  }
  return places.sort((a, b) => a.seconds - b.seconds)
}

export function makeDay(home, streets, around, index = around(home.id)) {
  const [role, title, ...tasks] = lives[home.activity]
  const selected = new Set([home.id])
  const places = destinations(streets, index)
  const trips = []
  let from = home, start = index
  for (const [kinds, what, note] of tasks) {
    const options = new Set(kinds.split(' '))
    let best = Infinity, goal
    for (const place of places) {
      if (!options.has(place.kind) || selected.has(place.id)) continue
      // Prefer the next errand on the way back to the resident's own district.
      const seconds = start.time[streets.sites[place.id][0]]
      const score = seconds + place.seconds * (trips.length === 0 ? 0 : .42)
      if (score < best) { best = score; goal = place }
    }
    if (!goal) continue
    selected.add(goal.id)
    trips.push({ ...start.route(goal.id), from: from.label ?? home.name, what, note })
    start = around(goal.id)
    from = goal
  }
  trips.push({ ...start.route(home.id), from: from.label ?? home.name,
    what: '回家', note: '沿着熟悉的路回家，到门前可以进屋看看。' })
  return { role, title, trips, total: trips.reduce((n, leg) => n + leg.seconds, 0) }
}
