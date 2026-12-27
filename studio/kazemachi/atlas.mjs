// Publish a stand-alone field guide. The HTML carries real section rasters,
// compact walking data, and (optionally) a set of postcards from the engine.
import { readFileSync, existsSync, writeFileSync, renameSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { once } from 'node:events'
import { publicPaths } from '../engine/city-path.mjs'
import { withPlatforms } from '../engine/city-ride.mjs'
import { routeIndex } from '../engine/city-routes.mjs'
import { destinations } from '../engine/city-days.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const kaze = join(root,'.work/kaze')
const data = join(kaze,'town')
const read = path => JSON.parse(readFileSync(path,'utf8'))
const revision = read(join(data,'map.json')).revision
const sketch = process.argv.includes('--sketch')
const folder = join(kaze,'fieldbook',sketch?'sketch':revision.slice(0,16))
const galleries = join(kaze,'fieldbook',revision.slice(0,16),'postcards')
const meta = read(join(folder,'plates.json'))
if (revision !== meta.revision || !meta.contours?.shima) throw Error('Please run relief.py for this edition first')
const text = file => readFileSync(new URL(file,import.meta.url),'utf8')
const image = (file,type='webp') => 'data:image/'+type+';base64,'+readFileSync(file).toString('base64')
const world = read(join(data,'world.json'))
const streets = publicPaths(world,withPlatforms(world,read(join(data,'streets.json'))))
const from = routeIndex(streets)
const stops = new Map(world.views.map(v => [v.id,v]))
const sights = [
  ['windroad','風鈴坂','西岬','风铃店门外有两条路。沿白色护栏下坡，走到弯道的反光镜旁，海就从屋檐底下露出来了。','azur'],
  ['fish','漁港朝市','西港','等天刚亮就去竞拍台。留意冰面上的银鱼，顺路看看系船的缆绳和堤顶的小灯。','morning'],
  ['station','風待町駅','海线','钟楼下有售票机和检票口。过平交道，到靠海的站台等一班绿色电车。','azur'],
  ['ginza','風待銀座','商店街','在灯笼底下挑一家店。饱餐之后再往上走，经过唱片、纸品和陶器店，能一直逛到街灯亮。','indigo'],
  ['tanabata','七夕通り','商店街','沿青海波的瓷砖穿过拱廊。灯笼上的落款里，找找刚才在船上看到的海上分校。','indigo'],
  ['pianola','田村音楽教室','商店街','按 E 坐在灯笼旁。可以点钢琴上的黑白键，或用键盘下排弹奏。抬头看琴盖上的灯塔镶嵌画。','hikari'],
  ['tokei','東の時計','商店街','东口的花窗透进晨光，抬头看看时钟。沿右手边的店面寻一杯头采新茶。','morning'],
  ['nobori','せせらぎ町','河岸','风从河口吹进来，桥上的鲤鱼旗一条接一条地翻身。两岸都有小路，走一段再换边。','hikari'],
  ['tobiishi','杵の音','河岸','踩着七块宽石板往西走。石墙上有水车小屋的木牌，水槽从高处的浅滩引水，一秒钟带过六排木斗。','azur'],
  ['usu','蛍川精米所','河岸','纸灯下摆着白米和大麦。先看上游的水轮，再听两根木杵交替落下。按 O 打开声音。','hikari'],
  ['hotaru','蛍の河原','河岸','石阶下的木台靠河一侧种满花菖蒲。天暗了，斜坐在木凳上，等第一点萤火飘过水轮。','indigo'],
  ['school','花見坂高校','学园','文化祭前的教室还留着粉笔字。上到四楼后，找一下窗边的铅笔盒和走廊里的光。','azur'],
  ['moon','月見台','台地','爬四段楼梯上到眺望台。白天可以在屋顶间找船，黄昏时能看着银座的灯一盏盏亮起。','apricot'],
  ['nekozaka','ねこ坂','山手','顺着石阶上的脚印找小麦。它常守着平台上的木台，等远处的渡船转弯。','azur'],
  ['wind-shrine','風守神社','山手','两段参道穿过林子。到了拜殿前，回头看看鸟居裁出的一小片港口。','hikari'],
  ['stars','海の星天文台','东山','傍晚先看露台上的望远镜，再去穹顶下的展厅，找找地球在行星仪上的位置。','indigo'],
  ['pier','白砂桟橋','白砂','一直往海中走，木栈桥的尽头是缆车站。登车后不妨回头，看看白沙滩怎样收成一条细线。','azur'],
  ['matsuri','白砂 海まつり','白砂','下电车，沿堤岸走到木台。左手能买一面小狐狸，右边烤盘上的章鱼烧已经鼓起来了。','indigo'],
  ['koori','波待ち氷店','白砂','蓝色手轮带着冰刀刨出细雪。店主身后的瓶子里有草莓、抹茶和柠檬糖浆。','hikari'],
  ['yagura','浜の櫓','白砂','从面朝海的十级木阶登上鼓台。绕过三巴纹的祭鼓，能在提灯下看见经过白砂站的电车。','indigo'],
  ['yomise','浜の灯','白砂','在靠海的一头转身，看看染布底边的青海波，试着找到腰带上插着团扇的一对朋友。','indigo'],
  ['hanabi','夕涼み桟敷','白砂','第一朵花从海里升起。按 Y 收起或重新点亮花火，按 O 听远处一声声传来的回响。','night'],
  ['ridge','風守山','山顶','在标高一百多米的山上，十条沿等高线铺开的街道、坡道和港口会在同一个视野里相遇。','apricot'],
  ['minato','風待港','渡口','走过候船厅去坐風待丸。从后甲板看两条弯弯的尾波，接近岛时再去船头。','azur'],
  ['okishima','沖の島','海上分校','下船走上折返坡道。旧校舍的铃塔还在，教室里养着鱼，露天泳池成了海龟的家。','azur'],
  ['lens','沖の島灯台','海角','沿着七十二级旋梯穿过塔心，上到外廊。等透镜转过来，再看对岸一整片灯火。','indigo'],
  ['hamayu','浜木綿の丘','岛南','这里背对小城。穿过松林和一大片白花，在临海的木台上听一会儿风。','hikari'],
  ['library','市立図書館','学园','穿过红砖拱窗下的借还台，上楼找个靠窗的座位。书架之间还能看见街上的樱花。','hikari'],
  ['plaza','海鳥広場','周末市集','从摊前穿过，看看谁家的檐下已经挂上了花。挑一本书，再去坡道上换另一本。','azur'],
  ['film','星の座','电影街','街角的老影院。进门要经过海报、卖品部和一片星空，找到座位后可以看一场本地拍摄的电影。','indigo'],
  ['fuji','しおさい花園','花园','从阳光里拐进藤架下面。花穗低低垂下来，旁边有一条可以慢慢绕回街边的路。','hikari'],
  ['tracks','白砂電停','海线','单线电车停靠在白沙滩旁边。坐到另一端，再沿岸走回来，看看海和铁路之间藏了多少小店。','azur'],
  ['onsen','山吹温泉','山手','去泡脚之前先在石墙边歇一歇。沿蒸汽升起的方向往里走，能到木格窗下的浴场。','apricot'],
  ['citrus','みかん園','西山','果园在西山的阳面。小径绕过一排排果树，拾级往下还有一处柑橘摊。','azur'],
  ['hanami','花見の森','樱花路','花季的下午，有一条路完全被树冠盖住。慢一点走，花瓣会从眼前飘到鞋面。','hikari'],
  ['pagoda','光明寺','山手','塔的轮廓高过了坡顶的电线。站在石阶边，数一数层层挑出的屋檐。','apricot'],
  ['jizo','三重塔の坂','石阶','转到第二处平台，石墙下有小小的地藏堂。有人换了新花，还放了一只橘子。','azur'],
  ['kingyo','金魚坂','石阶','两只瓷钵，四尾金鱼。摊主把纸捞网放在木案的边缘晾干。','azur'],
  ['furin-stairs','風の石段','石阶','登顶抬头，风铃下的短册写着五月、坂道和港口。海风从两列房子之间吹来。','azur'],
  ['lemon','檸檬坂','石阶','小摊常常无人看守。木箱里有柠檬，旁边摆着收钱的小铁盒。','hikari'],
  ['tsukimachi','月待坂','石阶','弦月井盖旁有两只月兔和一盘团子。这条路比别的石阶宽，适合等人。','indigo'],
  ['deck','白砂海上駅','缆车','在海上的站台看吊厢慢慢进站。坐进车里以后，能看见脚下的街区沿山坡依次展开。','hikari'],
  ['tea-deck','空中庭園','山顶','走到山顶茶座，选一张靠栏杆的小桌子。近处是松树和山风，远处才是海。','hikari'],
  ['madobe','凪の軒先','风铃坂','青海波的暖帘下，风铃短册垂到朱漆木盘旁。等开往西岬的巴士沿着弯道上来。','azur'],
  ['mirror','カーブミラー','风铃坂','海边的橙色路镜能照出身后的风铃店。挪两步，看巴士从镜里驶过，再从身旁开下坡。','azur'],
  ['harizaka','玻璃坂','西岬','玻璃工坊前的石阶朝向海面。三段台阶各有一处可以停步的地方，低头看还能认出风铃店的青瓦。','indigo'],
  ['kobo','日和硝子工房','西岬','玻璃在吹竿上还亮着。匠人会把青色和藤色的碎料分开收好，留到周六的风铃课。','apricot'],
  ['mizuniwa','潮見庭','西岬','池边坐一会儿，等锦鲤从朱红的桥下游出来。打开环境声，靠近竹筒听地底陶瓮里的水滴。','hikari'],
  ['suzumidai','夕涼み台','西岬','从山腰的茶座走出几步，就能在木栏边看海。等到巴士开过，转身去山上的足汤。','apricot'],
  ['shionoyu','硝子の湯','西岬','风铃店的老师傅送了一排玻璃铃。走进暖帘，靠近木凳按 E，双脚就停在细细的竹筒水流边。','indigo'],
  ['akari','明かり窓','西岬','屋里有一扇彩玻璃圆窗。隔着手工拼成的帆船和山，在榻榻米边给自己留一杯茶。','azur'],
  ['lookout','西岬','山道','上坡到了这一段，就能从两道弯之间望见海上的灯影。暮色里，公路上还留着一点雨后的反光。','indigo'],
  ['amamo','アマモの教室','海上分校','原来排课桌的地方立着一面海草床观察窗。鱼群会绕过岩石游到眼前。','azur'],
  ['kurage','くらげの教室','海上分校','隔壁教室暗一些。圆窗里有两群水母，墙边还保留着旧实验室的标本架。','azur'],
  ['tides','潮汐教室','海上分校','沿校舍的长廊找找海水、贝壳和标本。离开教室后还能沿步道去真正的潮间带。','hikari'],
  ['homebell','帰りの鐘','还愿栈桥','旧栈桥上有人缚了丝带。过了钟架，沿松林小径上山，就能看到白色的灯塔。','hikari'],
  ['naginoma','旅館 凪','海线','列车开过，茶已经泡好了。在三楼靠窗的蒲团旁按 E 坐下，看看渔港和沿岸的屋顶。','azur'],
  ['tegami','風待郵便局','本町','在喜欢的地方按 J 留影。回到邮局，在窗边按 I 写几句话。三家邮局各自保管着一枚不同的风景印。','azur'],
  ['sentaku','さざなみ','本町','三把椅子等着几位熟客。仔细看滚筒慢慢停下，又往另一个方向转。楼上还有一间缝补作坊。','hikari'],
  ['yubune','汐の湯','东町','木桶靠在池边，柚子浮在热汤里。顺着白汽往里看，墙上的富士山顶还积着雪。','azur'],
  ['onair','風待放送局','本町','一小时的滨海节目刚好放得下几面唱片。看看两只转盘，再隔着玻璃找找主持人的话筒。','indigo'],
  ['yakuba','風待町役場','本町','听过车站的钟声，再来树间找另一座钟楼。二层的会议室里，镇民偶尔也会争论下一趟巴士该停在哪里。','hikari'],
  ['mokei','町の模型','本町','先在桌上找到自己住的那条街，再看看街尾离海有多远。按四百二十七分之一的比例，这里连西岬也放得下。','azur'],
  ['hinomi','東消防署','东町','认准砖砌的火见橹。消防车停在车库里，靠近可以看见盘好的水带和车顶的梯子。','indigo'],
  ['yuki','ゆき動物病院','东山','别惊动诊台上的柴犬。走到它面前慢慢挪两步，看看小家伙更关心你的脚步，还是自己的尾巴。','azur'],
  ['aoba','青葉商店','东山','放学的路上顺脚拐进来，看看今天摆了哪几种饭团。出了店门就是街坊们走惯的山路。','hikari'],
  ['dojo','山手道場','山手','在门口停一停，向正面行礼。沿着铺好的垫子走一圈，还能仔细看看贴墙摆放的练习器具。','azur'],
  ['tsuki','浜辺の宿 つき','西岬','青绿色的窗和白色栏杆从海上就认得出来。上楼去茶座按 E 坐下来，把帆影收在窗子里。','hikari'],
  ['enogu','海の絵画室','西岬','桌上有九色颜料。先在画布上找找那座灯塔，等渡船靠岸，再去实地看一眼。','azur'],
  ['yubae','御宿 夕映','西岬','绕过深色木格，在楼上找到临窗的茶盘。按 E 坐一会儿，让傍晚的光照进来。','apricot'],
  ['cliff','夕凪の浜','西岩岸','风小的时候，听得见浪花落回石头缝里的声音。往高处看，灯塔在坡道另一头。','apricot'],
  // Keep older editions readable. A home is present only in the walkable town.
  ...(world.playerHome ? [
    ['mon','果园上面那道门','沿着果园上面的路走，门前的树影下就是回家的入口。','azur'],
    ['omote','橘邸前庭','从这里往前，左手通往道场和藏屋。稍稍往右，池塘从松枝下露出来。','hikari'],
    ['roji','雨后的飞石','跟着石头走到玄关。回头看一眼，院门已经藏进枝叶里了。','morning'],
    ['doma','归家玄关','伞放进门边的陶缸，木屐留下。踏上木阶，往右走就是缘侧。','indigo'],
    ['engawa','临池缘侧','醒来先看池里的鱼。六尾锦鲤绕过桥脚，有一尾常常落在后面。','azur'],
    ['mikan','一盘蜜柑','饭前先到矮桌旁坐坐。桌上还留着一盘橘子。','hikari'],
    ['shoin','客间的茶','隔扇合起来，来客就能隔着障子看庭树的影子。','apricot'],
    ['asahi','朝日之间','东面的卧室早早见到太阳。折好被褥，再推门到廊下。','morning'],
    ['kuri','朝食厨房','沿着灶台找到水槽，从厨房出来，几步路就能把早饭端到桌上。','azur'],
    ['sentakujo','脱衣室','洗过的衣服留在这里。木门另一边就是热气腾腾的桧木浴间。','hikari'],
    ['oke','桧木浴间','浴桶靠着墙，矮凳就在手边。沿后廊回去，记得轻轻带上门。','indigo'],
    ['hon','屋后的藏书室','挑一本书，去池边等日落。天色暗了再沿原路回来。','apricot'],
    ['sagyo','一楼手作间','窗前的工作台收着常用的家伙。遇到大件，就要搬到西边的藏屋去了。','azur'],
    ['kaidan','桧木折梯','扶着栏杆上九级台阶，在平台转过身去。再走九级就到二楼。','hikari'],
    ['gallery2','二楼长廊','一边是临庭的画室和音乐室。对面的门后有给客人留宿的房间。','indigo'],
    ['atelier2','庭上的画室','看一眼画架上的风景，再看看窗外。今天的山色该用哪一种青绿？','azur'],
    ['ongakudo','午後の音楽室','钢琴旁留着翻开的乐谱。找找唱机和靠在一起的唱片。','hikari'],
    ['igo','临庭棋室','两个人隔着棋盘坐下，想下一手的时候，正好能看看露台外的树梢。','azur'],
    ['yado','留宿的和室','楼上最里面的房间留给来过夜的朋友，夜里离长廊的灯最近。','apricot'],
    ['kiroku','影像工作间','从海边带回来的素材，晚上在这张桌子前慢慢挑。','indigo'],
    ['koromo','衣裳间','衣架上挂着出门穿的衣服。走廊对面就是棋室。','hikari'],
    ['tsukidai','二层望台','木栏下是自家庭院，再远一点就是果园。看看朱桥和池水隔着多远。','apricot'],
    ['keiko','西庭道场','把视线放低一点。木地板上的细线一路延伸到对面。','azur'],
    ['kuramae','白壁藏屋','从道场边上往北走。登上几级矮阶，推开厚重的藏门。','hikari'],
    ['kurauchi','藏屋的修理台','修补用的工具挂在工作台后方。两边的架子上分开放着陶罐和收纳箱。','azur'],
    ['nishiki','池畔望母屋','从绣球花旁回望，屋檐一层叠一层。二楼的木栏下就是早晨醒来的地方。','azur'],
    ['tobi','石灯笼','灯亮的时候沿着水边散步，池面上还看得见桥栏的颜色。','indigo'],
    ['taiko','池上朱桥','走到桥的最高处，停一停。桥下的锦鲤还在兜圈子。','apricot'],
    ['tsubo','手水钵','从茶室出来，在石钵旁洗手。隔着树影能认出对岸的缘侧。','morning'],
    ['fujiya','东园藤廊','沿藤架下的小路慢慢走。走出树影，茶室就到了。','hikari'],
    ['saryo','东庭茶室','从主宅沿着有顶的廊子走过来，下雨也不用撑伞。','azur'],
    ['marumado','月窗','在圆窗前站定。只要往旁边挪一步，窗里就换了一幅画。','indigo'],
  ].map(([id,name,body,sky]) => [id,name,'空見丘 · 橘邸',body,sky]) : []),
].map(([id,name,district,body,sky],i) => {
  const { position:[x,z,y] } = stops.get(id)
  return { id,name,district,body,sky,x,y:-y,z,n:i+1 }
})
if (stops.size!==world.views.length || sights.length!==stops.size || new Set(sights.map(v=>v.id)).size!==stops.size) throw Error('Missing or repeated view in field book')

async function capture() {
  const { chromium } = await import('playwright-core')
  const { browse } = await import('../engine/cli.mjs')
  const { workspace } = await import('../engine/files.mjs')
  const server=browse(workspace(root))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const errors=[]
  let browser
  try {
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']})
    mkdirSync(galleries,{recursive:true})
    const page=await browser.newPage({viewport:{width:1184,height:666}})
    page.setDefaultTimeout(120000)
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',e=>{if(e.type()==='error'&&!e.location().url.endsWith('favicon.ico'))errors.push(e.text().slice(0,300))})
    await page.goto('http://127.0.0.1:'+server.address().port+'/?walk=1&sky=azur#worlds/kazemachi.json@windroad')
    await page.waitForFunction(()=>Number(document.querySelector('canvas[data-triangles]')?.dataset.triangles)>1000)
    const stage=page.locator('.townTheater')
    const view=stage.locator('.townView')
    const wait=()=>page.evaluate(async()=>{for(let i=0;i<4;++i) await new Promise(requestAnimationFrame)})
    await stage.getByRole('button',{name:'暂停',exact:true}).click()
    let sky='azur'
    for(const key of ['azur','hikari','apricot','indigo','night','morning']) {
      const selected=sights.filter(s=>s.sky===key && !existsSync(join(galleries,s.id+'.jpg')))
      if(!selected.length)continue
      const order=['azur','hikari','apricot','indigo','night','morning']
      while(sky!==key){
        await page.keyboard.press('t')
        sky=order[(order.indexOf(sky)+1)%order.length]
      }
      for(const shot of selected) {
        await view.selectOption(shot.id)
        if(shot.id==='hanabi')await page.keyboard.press('y')
        await wait()
        await page.keyboard.press('p')
        await wait()
        await page.screenshot({path:join(galleries,shot.id+'.jpg'),type:'jpeg',quality:92})
        await page.keyboard.press('p')
        if(shot.id==='hanabi')await page.keyboard.press('y')
        console.log(shot.n,shot.id,sky)
      }
    }
  } finally { await browser?.close(); server.close() }
  if (errors.length) throw Error(errors.join('\n'))
}
if (process.argv.includes('--capture')) await capture()

const { nodes,links,sites,homes,coverage,visits }=streets
const doors=world.houses.map(({id,origin,dims,yaw,levels,name,use})=>({id,origin,dims,yaw,levels,name,use}))
const ready = destinations(streets,from(homes[0].id))
if(ready.length!==Object.keys(sites).length-homes.length) throw Error('Disconnected city')
const plate=name=>image(join(folder,name+'.webp'))
const plates=Object.fromEntries(['map',...Object.keys(meta.sections)].map(name=>[name,plate(name)]))
for(const spot of sights){
  const file=join(galleries,spot.id+'.jpg')
  if(!existsSync(file))throw Error('Run atlas.mjs --capture to prepare the street photographs.')
  spot.image=image(file,'jpeg')
}
const routes={}
for(const name of ['shiosai','ferry','ropeway-sea']){
  const path=world.routes[name]
  routes[name]=path.filter((_,i)=>i%8===0||i===path.length-1).map(p=>p.slice(1,3))
}
routes.trail=world.rides.find(q=>q.id==='okinose').hike.flatMap(q=>q.path.map(p=>p.slice(0,2)))
const packageData={...meta,plates,sights,routes,doors,streets:{nodes,links,sites,homes,coverage,visits:[...visits]},
  shelf:world.keepsakes,staircases:world.stairs,animals:world.neighbours}
const source=JSON.stringify(packageData).replaceAll('<','\\u003c')
const modules=['../engine/city-routes.mjs','../engine/city-days.mjs'].map(text).join('\n')
const guide=text('atlas-view.mjs').replace(/^import [^\n]+ from '\.\.\/engine\/city-(routes|days)\.mjs'$/gm,'')
const html=text('atlas.html').replace('<link href="./atlas.css" rel="stylesheet">',()=>'<style>'+text('atlas.css')+'</style>')
  .replace('<script type="module" src="./atlas-view.mjs"></script>',
    ()=>'<script id="survey" type="application/json">'+source+'</script>\n<script type="module">\n'+modules+'\n'+guide+'\n</script>')
const out=join(folder,'atlas.json')
writeFileSync(out+'.tmp',source)
renameSync(out+'.tmp',out)
const dest=sketch?join(folder,'atlas.html'):join(kaze,'release','Kazemachi-Atlas.html')
mkdirSync(join(kaze,'release'),{recursive:true})
writeFileSync(dest+'.tmp',html)
renameSync(dest+'.tmp',dest)
console.log(out,homes.length,'homes',ready.length,'places',sights.length,'views',
  Object.keys(meta.contours).length,'sections',Math.round(html.length/1e5)/10,'MB')
