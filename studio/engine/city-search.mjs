// Search across the street graph, including residential doors. Keep original
// spelling for display and route ids. Fold common readings only for lookup.
const kindNames = {
  home:'住宅 住户 人家 民宅 家 邸', bakery:'面包店 烘焙 蛋糕店', bank:'银行 取款',
  barber:'理发店 美容 美发', bath:'澡堂 浴场 钱汤 洗澡', bento:'便当 盒饭',
  bike:'单车店 自行车店 租车', book:'书店 买书 本屋', bus:'公交站 巴士站 公交车 汽车站',
  cable:'缆车 索道', cafe:'咖啡店 咖啡馆 咖啡厅', camera:'照相馆 相机店 摄影', candy:'糖果 甜品 和果子',
  care:'养老 护理', cinema:'电影院 影院 看电影', clinic:'医院 诊所 看病 门诊',
  convenience:'便利店 超市 便利商店', court:'球场', dental:'牙医 牙科 口腔',
  diner:'餐馆 食堂 餐厅', elementary:'小学 学校', ferry:'渡轮 轮渡 码头 船',
  field:'运动场', fire:'消防局 消防站', fish:'鱼店 鱼市 鲜鱼 海鲜 水产',
  florist:'花店 鲜花', flower:'花店 花园', fruit:'水果 水果店', garage:'修车 汽修 汽车',
  garden:'花园 庭院 花园公园', grocer:'超市 杂货店 菜店 蔬菜 生鲜', grove:'树林 林地',
  hardware:'五金店', hotel:'旅馆 旅店 酒店 住宿 宾馆', ice:'冰淇淋 冰激凌 刨冰',
  laundry:'洗衣店 洗衣房', library:'图书馆 看书 借书', market:'市场 菜市场 朝市 集市 鱼市 渔港',
  matsuri:'祭典 庙会', mill:'水车', music:'乐器店 音乐', noodle:'面馆 面店 乌冬',
  nursery:'幼儿园 托儿所', observatory:'天文台 观星', onsen:'温泉 泡汤 泡澡',
  orchard:'果园', pagoda:'宝塔', park:'公园', pharmacy:'药局 药房 药店 买药',
  piano:'钢琴 琴行', police:'警察局 派出所 交番', post:'邮局 邮便 寄信',
  pottery:'陶器 陶艺', promenade:'海边 散步道 海岸', ramen:'拉面 面馆',
  record:'唱片店 音乐', repair:'修理 维修', school:'高中 学校 中学 高校',
  shrine:'神社 参拜 寺庙', soba:'荞麦 面馆', square:'广场', station:'车站 火车站 电车站 驿站',
  stationery:'文具店', studio:'画室 工作室', surf:'冲浪', sushi:'寿司 鲜鱼',
  tailor:'裁缝 服装店 衣服', tavern:'酒馆 居酒屋 酒吧', tea:'茶馆 茶店 茶屋',
  tofu:'豆腐店', tool:'工具店 五金', townhall:'市政厅 役所 政府', vet:'兽医 宠物医院',
  wind:'风铃店', estate:'主角家 橘宅 橘家', beach:'海滩 沙滩 海边', ashiyu:'足汤 泡脚',
  kobo:'工坊 手作', canalpark:'公园 运河', hanabi:'烟花 花火', boats:'船', boatworks:'船厂',
  platform:'电车站 站台 车站', terrace:'露台 观景台', suikinkutsu:'水琴窟', ford:'浅滩 渡口',
  yagura:'高台 祭典', wood:'树林 森林 林地', farm:'田园 农场 菜园',
  sports:'运动 体育', sport:'运动 体育', stair:'阶梯 台阶', radio:'电台 广播',
}
const groups = [
  ['商店 店铺 商铺 购物 买东西 逛街 逛店 买点东西 商场', 'florist flower pottery fruit grocer fish hardware tool camera music record kobo bike repair tailor book stationery market bakery convenience wind piano tofu studio candy tea'],
  ['餐厅 吃饭 餐馆 饭店 美食 餐饮 吃东西', 'diner soba ramen sushi cafe bento tavern noodle tea bakery candy ice'],
  ['买菜 生鲜 超市', 'fruit grocer market fish convenience tofu'],
  ['交通 车站', 'station bus cable ferry platform'],
  ['医疗 看病', 'clinic care dental pharmacy'],
  ['公园 散步', 'park grove orchard garden canalpark promenade beach square'],
]
const folding = Object.fromEntries(Array.from('風図書館町駅魚藥薬局麺麵櫻桜橋湯濱浜學校會醫院舖門東廣場電車邊海邸屋來買壽絲楽郵便燈銀商業街區點島龍裏沢澤鉄櫃應').map((k,i) =>
  [k, '风图书馆町站鱼药药局面面樱樱桥汤滨滨学校会医院铺门东广场电车边海邸屋来买寿丝乐邮便灯银商业街区点岛龙里泽泽铁柜应'[i]]))
function fold(value) {
  return Array.from(String(value ?? '').normalize('NFKC').toLowerCase(), ch => folding[ch] ?? ch)
    .join('').replace(/[^\p{L}\p{N}]/gu,'')
}
export function searchTerm(input) {
  const normalized = fold(input).replace(/^(请问|请|能不能|可以|帮我|给我|带我|我想要|我想|我要|想要|想|导航到|导航|去的地方是|去处是|去|找一下|找找|找个|找一家|找|搜一下|搜索|搜|附近的|附近有没有|附近有|附近|最近的|最近|这里有|有没有|哪里有|一家|一个|看看|查一下)+/u,'')
    .replace(/^风待町的?(?=.{2,})/u,'')
    .replace(/(在哪里|在哪儿|在哪|怎么走|有哪些|有没有|逛逛|好吗|吧|吗|呢|一下)+$/u,'')
  return normalized.replace(/上店|商电|商点|上电/g,'商店').replace(/咖非/g,'咖啡')
}
const digit = '零一二三四五六七八九'
function spokenId(s) {
  return s.replace(/[零一二三四五六七八九幺两〇]/g, n => ({幺:'1',两:'2',〇:'0'})[n] ?? digit.indexOf(n))
    .replace(/(\d)恩(?=\d)/g,'$1n').replace(/(\d)艾斯(?=\d)/g,'$1s').replace(/[号栋户]/g,'')
}
export function placeIndex(world, streets) {
  const byId = new Map(world.houses.map(h => [h.id,h]))
  return Object.entries(streets.sites).map(([id,[node,kind,label]]) => {
    const h = byId.get(id)
    const name = h?.name || label
    const district = h?.district || ''
    const tags = kindNames[kind]?.split(' ') ?? []
    const aliases = groups.filter(([,members]) => members.split(' ').includes(kind)).flatMap(([words]) => words.split(' '))
    return { id, node, kind, label, name, district, type: tags[0] ?? '地点',
      code: fold(id), term: fold(name), area: fold(district),
      words: [...new Set([...tags, ...aliases, label, kind, streets.visits?.get(id)?.title].filter(Boolean).map(fold))] }
  })
}

// One missing, substituted or extra character, allowing common short ASR
// errors. Exact categories and substrings win before this fallback runs.
function nearWord(s,t) {
  if (Math.abs(s.length-t.length)>1 || Math.min(s.length,t.length)<2) return false
  let i=0, j=0, misses=0
  while (i<s.length && j<t.length) {
    if (s[i] === t[j]) { i++; j++; continue }
    if (++misses > 1) return false
    if (s.length >= t.length) i++
    if (t.length >= s.length) j++
  }
  return misses + s.length-i + t.length-j <= 1
}
function score(p, q) {
  if (!q) return 1
  const id = spokenId(q)
  if (p.term === q || id === p.code) return 0
  if (p.words.includes(q)) return 1
  if (p.term.includes(q) || p.code.includes(q) || (/\d/.test(id) && p.code.includes(id))) return 2
  if (p.area === q || p.words.some(w => w.includes(q))) return 3
  return Infinity
}
export function matching(places, input) {
  const q = searchTerm(input)
  if (!q && input.trim()) return []
  let results = []
  for (const p of places) {
    if (!q && p.kind === 'home') continue
    const part = p.area && q.includes(p.area) ? q.replace(p.area,'').replace(/^的/,'') : q
    const rank = score(p,part)
    if (Number.isFinite(rank)) results.push({p,rank})
  }
  if (!results.length && q.length >= 3 && !/\d/.test(q)) {
    results = places.filter(p => [p.term,...p.words].some(w => nearWord(q,w))).map(p => ({p,rank:4}))
  }
  return results.sort((a,b) => a.rank-b.rank || a.p.seconds-b.p.seconds ||
    a.p.direct-b.p.direct || a.p.name.localeCompare(b.p.name,'zh')).map(r => r.p)
}
