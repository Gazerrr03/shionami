# 風待町　Kazemachi

風待町坐落在山、海和一条单线电车之间。风铃店门前的坡道通向渔港。红瓦车站往上是图书馆、花园、学校和温泉，越过神社还能看见山上的天文台。电车走海边，缆车从桟桥直上山脊。

## 走进城里

**日常游玩**　生成地图后双击根目录的 [启动潮间.command](../../启动潮间.command)，直接进入 [玩家版風待町](http://127.0.0.1:5173/?town=1)。左上角腕表提供地图、同行、对话、收藏、拍照、设置。桌面按 Tab、头显按 X。玩家服务直接读取 `.work/kaze/town/`，无需打开工作台。

**制作预览**　双击 Mac 上的 [打开风待町.command](打开风待町.command)，或在仓库根目录运行以下命令。第一次建城见下文。

```sh
node studio/kazemachi/open.mjs --open
```

程序只监听本机。默认用 55026 端口，地图、角色版本和所需对话功能一致时复用服务。已有旧服务时依次尝试 55276 和 55277，仍被占用时由系统分配空闲端口。关闭新开终端或按 Control + C 停止服务。

| 操作 | 体验 |
| --- | --- |
| 同行、Q | 单击「同行」邀请当前住户，再点「同行中」独自散步。按 Q 转向她打招呼。 |
| Enter、B | Enter 打开输入框，发送后继续用 WASD 走路。B 开关麦克风，开麦后停顿会自动发送。可打断她的回复，点「朗读」切换为纯字幕。 |
| 回忆 | 查看最近对话，点星标收藏。点已收藏的原话可以接着聊。 |
| 拖动、WASD、Shift | 看向街角，走路或快行。靠近住宅和店铺的移门会自动开门。 |
| N | 从眼前的街坊视角看城镇。按 M 看这户人家的一天，按 N 返回。视野内没人时打开附近住户的手帖。 |
| M | 打开散步手帖。从 11 个街区选择住户，进屋、看街区，或跟着路标去办事。走到一半可以拖动或按方向键接管。 |
| I | 在住宅里走到书架 2.15 米内，面向书架且中间可以通行时翻看纪念物。也可在手帖中选一户，按 I 到书架旁，再选「出门走走」。 |
| M → 住户的一天 | 每户有三件和职业、兴趣相关的事，最后一段带你回家。到站停下，可自由探访，再选下一站。 |
| M → 全町索引 | 按步行时间查找 296 个目的地，包括商铺、大型设施入口、公交站、4 处电车站台。可按类型、店名或地块号找。 |
| 全町索引 → 到目的地 | 选一处公共场地，抵达后用「上楼」「喝茶」「进站」等继续走进去。可搜索「临窗阅览室」「榻榻米茶室」「四楼教室」「行星仪展厅」。 |
| 全町索引 → 从这里 | 从当前落脚点接上步道，走出卧室或庭院再上街。月见台有四段折返楼梯，星之座有一条通往放映厅中央的引导线。山顶花园与街道之间乘缆车。 |
| V | 乘汐風電鉄或 6 条巴士线。按站名或站牌号选上车站，选下车站。西岬有盘山车，山坡有小型接驳车。乘车时按住 Shift 加速。 |
| F | 搭乘風待丸往返冲之岛。E 换到另一侧甲板，Shift 加速。上岛后从 V 菜单选「逛分校」或「走灯塔线」。 |
| E | 在长椅、足汤、旅馆茶席和影厅座位旁坐下，再按一次起身。 |
| E → 街角钢琴 | 坐下后用鼠标弹琴。Z 到 M 弹白键，S、D、G、H、J 弹黑键，左右方向键换八度，空格延音。 |
| Y | 开关白砂海岸的花火大会。从白天开启会先切至夜景。可换几个街角看同一场表演。 |
| K | 从任何地方入座「星の座」。若本机有放映版，点「放映」在三维银幕上看片，空格暂停，「全幅」调出原画幅播放器。按 E 返回。 |
| R | 从更近的一端搭乘雲路缆车。车内拖动环顾，Shift 加速。乘车时再按 V 或 R 抵达目的地。 |
| T / O | 在早雾、晴昼、午后、夕照、暮色和夜航之间切换。O 打开或关闭环境声。进屋后路上的声音会远一些。 |
| I → 写明信片 | 三家邮局各有一张原创版画、一枚风景印。按 J → 留影拍照，写寄语后可保存 2048 × 1366 的 PNG。寄语和底图只留在当前漫游中，已收集的印章记在本机浏览器。 |
| J | 寻找八只猫。印章记在当前浏览器、当前服务端口，可把视角存成明信片。 |
| P / H / G | 隐藏界面拍照、在工作台和沉浸漫游间切换、切换城规视角。城规中双击可站立的地面进入第一人称。 |

启动器默认按 `project.json` 中的出场住户和角色清单载入已发布的鲸鱼娘，共用游戏的骨骼、步态、表情和服装解算。用 `node studio/kazemachi/open.mjs --open --solo` 独行，现有地图链接加 `&companion=1` 即可邀请同行。同行时以每秒 1.68 米步行，按住 Shift 快走。她会沿可通行路线追上来，靠近移门时能独立触发开门。有足够空间时她会侧身让路。

同行限于步行。乘车、入座、借用街坊视角、跨地点跳转或离开标签页时会关麦。重新会合后，按 B 可再次开麦。靠近她时可以点头发和手，停下后可以请她挥手或点头。街道导航仍按城镇碰撞检测行走。小屋里的唱片、沙发、风铃等家具操作留在小屋。

### 和鲸鱼娘逛街聊天

默认启动器复用或启动本机小屋服务，默认端口为 5173，可用环境变量 `PORT` 指定。由它启动的服务随启动器退出。如果端口上已有旧版服务，启动器会保留现有进程并退回普通漫游。用 `--offline` 只同行，用 `--solo` 独行。普通制作引擎不转发小屋接口。

对话和小屋使用同一位住户、同一模型配置、同一套语音和同一份收藏。最近 12 轮保留在小屋进程中，星标收藏写入住户存档。除了原有的[对话数据](../../README.md#对话与私密数据)，每轮还会读取角色位置、地图名称、视线射线、附近商店和公共设施、天色与行走状态。外部模型会收到文字摘要。画面和精确坐标留在浏览器，聊天记录只额外保留本轮地点名。麦克风由玩家主动开启，本机识别，语音包缺失时仍可输入文字。

已有本机地图时运行 `node tests/browser/kazemachi-companion.mjs` 验证出场和同行，运行 `node tests/browser/kazemachi-chat.mjs` 验证地点、触碰和收藏同步。后者加 `--live` 会使用选定模型和本机中文语音，消耗模型用量。两种对话测试都使用隔离存档，语音测试向浏览器的虚拟麦克风输入合成语句。

漫游版默认从空見丘果园上方的[橘の屋敷](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@engawa)出发。沿缘侧回到玄关，穿过厨房旁的过道，从后廊上[二楼](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@gallery2)。[藏屋](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@kurauchi)在西庭道场后面。宅院由 [tachibana.py](tachibana.py) 在建城时装入。后续房间玩法可通过 `world.playerHome.rooms` 的固定编号查找楼层、站位和交互目标，见 [add_rooms](tachibana_loft.py)。

出门后建议先在 [風鈴坂](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@windroad) 开环境声，听檐下风铃，等一班巴士。换到 **漁港** 逛朝市，坐一段电车到白砂。搭缆车看山脊上的海湾全景。傍晚回到 **風待銀座**，看灯笼和橱窗亮起。视点菜单还可以直达藤棚、樱花路、足汤、果园、三重塔等处。

在普通[制作引擎](../engine/README.md)中也能打开这张地图。选择「風待町 · 滨海小城」。网址的片段可写成 `#worlds/kazemachi.json@fish`。加查询参数 `?walk=1&sky=indigo` 可以直接从暮色的街上开始。用 `?walk=1&seat=hoshinoza` 进影厅，或用 `?walk=1&parcel=west-316` 去风铃店门口。影片只在主动点播时加载。`?walk=1&parcel=00N087-1&shelf=1` 从一户人家的书架前开始。`?walk=1&parcel=site-library-b3_-101&visit=1` 将沿图书馆的借还台、书架与楼梯走到二层。

## 桥畔之家与室内验收

[西村邸 · 水车画室](http://127.0.0.1:55026/?walk=1&interior=home-studio#worlds/kazemachi.json@madobe) 在水车桥旁，地番 `04N565-1`。从画室往街边走可见玄关和换鞋凳，往内廊走可上二楼餐厅和三楼和室。视点菜单末尾有五处住宅的十个室内和露台机位。橘邸仍按原专属图纸单独建造。两校及综合诊疗所的电梯设在东侧，步入轿厢可选择楼层。

[homeplan.py](homeplan.py) 以临街方向、高程、尺寸、职业和住户方案生成房间关系，筛选楼梯方向、厨卫、就餐楼层、入口和卧室。家庭人数与年代是生成设定。 [domestic.py](domestic.py) 在米制坐标中放置家具，写出门扇、碰撞与活动站位。[envelopes.py](envelopes.py) 独立校核邻屋出檐和主门轨道。标准住房的 `world.plans[地番]` 保存了入选条件、平面字段、活动位、床位和坐便器位置。活动位为引擎 Y 向上的脚底坐标，构件实例仍用 Blender Z 向上坐标。进入视点只供查看，路线测试从入口开始逐段往返。

交付的建筑检查与实机取景见本机 `.work/kaze/release/Kazemachi-Review.html`。门扇、楼梯和电梯可在引擎中使用。换鞋、做饭、问诊、更衣等检验空间和可达性，尚无全套操作动画或经营模拟。会客、洗衣和夜间路线按普通角色直径 37 厘米、高 1.74 米实测。较宽的通行范围仅用于标明尺寸的压力测试。

## 十一条散步路线

默认本机端口是 `55026`。打开 [散步图册](http://127.0.0.1:55026/kazemachi/atlas.html)，或从手帖里点「步行图册」。地图上方可在全町、海陆交通和冲之岛之间切换。点地标打开相册，选住宅看出门路线，沿剖面移动指针查脚下海拔。可离线打开 `.work/kaze/release/Kazemachi-Atlas.html`，进入三维场景时需启动本机引擎。

| 出发点 | 值得停留的地方 |
| --- | --- |
| [旅馆凪](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@naginoma) | 到三楼按 E，坐在榻榻米上看渔港。也可以去[洋馆](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@tsuki)看海湾，去[夕映](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@yubae)看山樱。 |
| [汐之汤](http://127.0.0.1:55026/?walk=1&parcel=02N870-1&visit=1#worlds/kazemachi.json@windroad) | 从番台绕上二楼，隔着柚子和蒸汽看富士山。另一幅海景正画到一半，画架在[西岬画室](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@enogu)。 |
| [动物医院](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@yuki) | 看诊察台上的柴犬。上山去[青葉商店](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@aoba)看刚摆好的饭团，或到[山手道场](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@dojo)二楼看看道服和竹刀。 |
| [町役场](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@yakuba) | 三角屋顶下的钟与车站、商店街报同一时刻。底层有全城沙盘，坐标从地籍表读取。去[信用金库](http://127.0.0.1:55026/?walk=1&parcel=03N349-3&visit=1#worlds/kazemachi.json@windroad)二楼参观旧金库。 |
| [港口邮局](http://127.0.0.1:55026/?walk=1&parcel=02N416-2&visit=1#worlds/kazemachi.json@windroad) | 在书写台按 I，写明信片，盖出帆印。去青葉郵便局和西岬分室收集另外两枚。散步时按 J → 留影，就可以把风景带来。 |
| [風鈴舎 凪](http://127.0.0.1:55026/?walk=1#worlds/kazemachi.json@madobe) | 从檐下看车，注意弯道上的橙色反光镜。店侧的小径能上到玻璃工房、听水琴的池畔和硝子の湯的足汤。南北各有一条回到大路的通道。 |
| [蛍の河原](http://127.0.0.1:55026/?walk=1&sky=indigo#worlds/kazemachi.json@hotaru) | 在木台上看萤火，越过七块飞石，到对岸米坊看两根杵交替落下。木杵、声音和水轮的相位来自同一个时钟。 |
| [太田家的书架](http://127.0.0.1:55026/?walk=1&parcel=00N087-1&shelf=1#worlds/kazemachi.json@windroad) | 阅读家里的纪念物，跟着记忆走出门。换一户人家去买菜、上学或送一封信。也可以在「坂道与小景」找路口的地藏、弹珠和风车。 |
| [七夕通り](http://127.0.0.1:55026/?walk=1&sky=indigo#worlds/kazemachi.json@tanabata) | 沿着地砖上的海浪走，看看各家门楣上的落款。西侧设有一台街角钢琴。夜深可以从任意街角按 K 去星の座。 |
| [船头看海](http://127.0.0.1:55026/?walk=1&ferry=1#worlds/kazemachi.json@minato) | 到港后逛海上分校。两间教室里可以看海草床与水母，室外是海龟池。沿山径走到祈愿栈桥，再爬 72 级盘梯到灯塔外廊看向来时的码头。 |
| [白砂夏祭](http://127.0.0.1:55026/?walk=1&sky=night&hanabi=1#worlds/kazemachi.json@matsuri) | 六家屋台尽头是鼓楼与观海席。开声音听海上的烟花，闪光和爆响之间是传播到耳边的时间。 |

图册的俯视图与剖面取自实际三角网，照片由引擎拍摄。需要安装可在命令行使用的 C++ 编译器和 Chrome。地形与实例变化后重新运行以下两条命令。线上图册与地图版本需一致。

```sh
uv run --python 3.12 studio/kazemachi/relief.py
node studio/kazemachi/atlas.mjs --capture
```

## 空间和生活圈

住宅按户统计，每户有地块编号、姓氏和室内活动主题。524 户住宅与 196 栋街边店铺、旅馆和服务建筑共用 720 处入口，总计 1,504 个带布置的楼层。另有 40 处单独设计的场地或建筑，包含公园、果园、神社、山林、缆车两站等。场地数字包含同一片区的不同场地。两处缆车站用乘车系统相连，其余 38 处都设有从入口继续走入场地的往返路线。另从 196 栋中选了 30 个地块，按用途重建门面、楼层和招待区，为这 30 处各设了一段室内往返路线。住户可从街上的路标继续走到牙椅、邮局书写台、陶瓷壁画、画架或旅馆茶席。部分公共建筑的后台房间未开放。

从每户门前出发，按 1.19 米/秒走实际三维路径，叠加过街等待和高差代价。普通道路每米高差加 1.4 秒，阶梯加 2.75 秒。下表单位为秒，指到该类**最近一个地点**的单程估时。以引擎可达性测试为准，体验中的加速、停留和候车另计。

| 需求 | 目标 | 中位 | 最慢一户 | 超时户数 |
| --- | ---: | ---: | ---: | ---: |
| 生鲜杂货 | 300 | 143.6 | 289.3 | 0 |
| 户外休憩 | 300 | 117.0 | 281.7 | 0 |
| 公共交通 | 300 | 76.0 | 130.9 | 0 |
| 诊所 | 600 | 172.2 | 396.5 | 0 |
| 学校或图书馆 | 600 | 205.0 | 589.9 | 0 |
| 餐饮 | 600 | 58.5 | 246.6 | 0 |
| 邮局或公共服务 | 600 | 232.7 | 590.6 | 0 |

生活圈衡量基本服务，住户故事另选符合其兴趣的地点，可能走得更远。18 组职业与兴趣串起 524 条出门再回家的散步路线。街上、店内、海岛与车辆上共有 524 位可代入视角的街坊，包括乘客和司机。先保留模型的住址绑定，其余人按工作类型、附近住址和空余户数匹配。每位街坊对应一户。通过 [greetings.py](greetings.py) 找到颈部和眼睑的网格区域。引擎按人与来访者在三维空间里的相对方位控制视线，店员在迎客时短暂欠身，司机继续看路。街上行人另有独立的循环路线。行人和车船主要用于呈现街区生活，未模拟全天的工作、交易和交通避让。

## 本机重建

使用 Node.js 24 或更新版，Python 3.12，Blender 5.3。完整制作在 macOS 上测试。先在仓库根目录装好 npm 依赖。带有空格的 Blender 路径可通过环境变量 `BLENDER` 指定。非 Mac 平台为 `KAZE_FONT` 指定支持日文的本机字体，做片名时还可以配置 `KAZE_ROMAN`。

```sh
npm ci --ignore-scripts
uv run --python 3.12 studio/kazemachi/prepare.py --build
node studio/kazemachi/open.mjs --open
```

第一次准备会下载并校验 Blender 社区扩展 [A.N.T. Landscape](https://extensions.blender.org/add-ons/antlandscape/) 0.2.0 和 [Sapling Tree Gen](https://extensions.blender.org/add-ons/sapling-tree-gen/) 1.3.4，保存在本机制作目录。扩展在独立的 Blender 后台进程中提供山脊采样与七套树形。不会改写 Blender 的全局插件和偏好。已有两个归档时可以加 `--offline`。只校对缓存与整包签名用 `--check`。`--build` 同时生成拍摄版与漫游版。只更新室内物件、门廊、橱窗等近景时，用 `--detail` 重新生成漫游版。它在独立目录完成实走检查后才会替换上版。

| 位置 | 用途 |
| --- | --- |
| `studio/kazemachi/` | 建城、分镜、渲染与后期代码。[art](art/README.md) 记录天空与环境声来源。 |
| `studio/engine/city*.mjs` | 读取同一套几何、材质、动作、道路和楼梯，在制作端做距离分级和漫游。 |
| `.work/kaze/engine/` | 拍摄用的城市和生成记录。影片各镜头锁定此版本。 |
| `.work/kaze/town/` | 增添生活物件的漫游版，也是本机主布景和组件库的来源。两版基础签名相符时引擎优先加载漫游版。旧版备份在 `.work/kaze/backups/`。 |
| `.work/kaze/release/` | 可编辑的 Blender 文档、构件图录、离线步行图册。 |
| `.work/kaze/negatives/`、`.work/kaze/prores/` | 本机逐帧 Cycles EXR 与剪辑母版。 |
| `output/showcase/Kazemachi.mp4` | 本机放映版，交付前单独审片。 |

数据没有写进空白地形沙盒或原来的公寓存档。生成包、声音原件、续作数据、预览、EXR、Blender 导出和工程缓存均不随 Git 源码分发。请将需要继续编辑的 Blender 文档另存到自己的目录。

## 可选的建筑构件与纹理校正

从完整的漫游版生成一份新地图。用干净的开发工作区运行下列命令，把第一条命令的 `../original/town` 换成原地图目录，里面应有 `map.json`、`world.json` 和全部构件包。输出路径必须尚未存在，并且位于原地图目录之外。原版已装在当前工作区时，可以另建工作树执行，保留原版用于对照。

```sh
uv run studio/kazemachi/refine_components.py ../original/town .work/kaze/town
npm run town:prepare -- --verify
uv run studio/kazemachi/check_component_uv.py .work/kaze/town --strict
npm run test:town-pcvr
```

用本分支构建的播放器打开 `/?town=1&vista=1&quality=pc`。回到原工作区即可查看原版。默认建城、正式下载版本和现有地图目录不会因为安装此分支而自动改变。不要把本分支生成的图形缓存交给旧播放器使用。

| 模型范围 | 母件 | 9fa05a710e96 中的摆放 | 造型与材质 |
| --- | ---: | ---: | --- |
| `joinery/track-doma`、`joinery/veranda-frame` | 2 | 1,046 | 门套、轨道支座、护脚、柱础 |
| `roji/screen/0..1`、`roji/shutter/0..3` | 6 | 1,054 | 木格截面、横竖纹向、扣件及底板 |
| `roji/vent/0..2`、`roji/cap/0..1` | 5 | 2,085 | 排风叶片、卷边、檐篷和布料厚度 |
| `prop/bench`、`prop/lamp` | 2 | 440 | 座面倒角、支脚、弯臂与发光罩 |

保留模型键、摆放变换、门扇轨迹、导航和原图集。模型文件使用常规二维 UV。新版本的 `world.json` 用 `metricTileMeshes` 标出需要补偿实例缩放的平铺材质模型，随地图摘要一起更新。Vista 编译时复用现有 20 字节顶点记录，渲染时按实例各轴的米制长度投影。没有该字段的旧版地图仍使用原有采样路径。普通桌面路径读取静态 UV，不做逐实例补偿。

### 检查范围

检查器读取 `vista-2` 缓存的近景索引、半精度属性和实际摆放缩放，统计关联房屋的 2,469 个模型在全镇的使用。其中 2,360 个有平铺面。用每个三角面两个主方向的纹理缩放倍率之比检查拉伸，超过 1.25 计为超标，UV 塌缩也计入。按摆放后的三角面次数计数，不能等同于屏幕面积或帧率。玻璃、招牌、发光等专用材质不参与该阈值统计。

在原版 `9fa05a710e96` 的缓存上运行检查器时去掉 `--strict`。原版 12,783,565 个建筑平铺面次中有 5,013,662 个超标。优化版为 15,505,411 个面次，超标 0 个。全图独立三角面增加 9,870 个，完整展开所有摆放后增加约 1.57%。这些数值针对该基线，其他版本请重新测量。

无需地图即可运行 `uv run tests/test_kazemachi_components.py` 和 `node --test tests/vista-tiles.test.mjs`。前者检查 15 个母件、接缝拆分和缩放复算，后者检查半精度编码、材质还原和特殊表面。

## 植栽与悬灯净空

漫游版用 [nursery.py](nursery.py) 在 Blender 后台读取 Sapling Tree Gen 1.3.4 的七种预设，按九种游戏树种分别生长公园树、行道树、庭院树、巷树、坡地树、山林树、幼树和幼苗。使用插件自带的分枝高度、分叉角、干径、根张、曲率和修剪包络。改动种植参数后运行 `prepare.py --detail`。制作目录 `.work/kaze/dev/saplings/` 的 `Kazemachi-Sapling.blend` 保留可编辑的 Sapling 节点和各株生成设置，`settings.json` 记录种子和参数。拍摄底版仍使用原来的树木。

[saplings.py](saplings.py) 读取插件求值后的枝干和花叶几何。近景保留原树干网格，樱花按插件花瓣顶点简化。中景沿同一批曲线抽样，远景按同一批花芽和叶芽聚合。所有独立树木仅有平移与旋转，三个缩放值均为 1。`prepare.py --check` 会比对近景树皮顶点、花叶顶点与生成缓存，检查每株实例的缩放。

[planting.py](planting.py) 在附楼、电梯、庭园和屋顶就位后运行。标准建筑的屋顶直接取修整后的实例。新增独立房屋时，在 [canopy.py](canopy.py) 的主厅或 [planting.py](planting.py) 的附楼与檐口表补充当地坐标范围。低矮灌木可保留在檐下。乔木按墙面方向比较整组近景、中景、远景和轮廓的树冠投影，近景树干自带碰撞。不要另在场地模型上留下同位置的固定树干碰撞。

[garden_stock.py](garden_stock.py) 为宅院、庭园、茶室和神社的种植带选树。樱树的 `tsubo` 系列沿墙展开，`niwa` 系列用于开阔处。`nursery.py` 中 `CHERRIES` 的 11 组庭樱用 Sapling 的 `curve`、`curveBack`、`bendV` 调整主干的去向和回折，保留单一主轴，沿干错开侧枝，再让侧枝分叉。庭樱近景最多保留 12,500 朵原生花，中景 6,500 朵。优先选用 14 米内未用过的合适树形。庭院外的行道树继续按通行净高选型。橘宅铺装、飞石路线和西墙边的窄路都参与净空检查。庭木分开计算步道、低墙和房屋的占用范围，枝条可从瓦墙上方探出。低枝碰撞按三角面分区，保留两枝之间的空隙。将庭园改成街道或增加新路径时，同步核对种植区和路线边界。

[plant_roots.py](plant_roots.py) 按土坡和铺装三角面校正悬空树根。[plant_ground.mjs](plant_ground.mjs) 用引擎的可站立面查询，检查坡道、楼梯和台地两侧的不同高度。比较不同原生树形与朝向，贴墙的根位在种植带内小幅调整。狭窄花床采用低矮植株，临空位置放不下的垂藤和灌木不生成。树干碰撞按低位木质截面求凸包，计入跨过截面的斜三角面。悬灯的净空从脚下地面量到灯具最下端，包含底盖。店前门廊同时检查相邻楼梯和楼上的阳台。

本地已有漫游包时，运行 `node --test tests/kazemachi.test.mjs` 会核对树形比例、各档位置、碰撞与橘宅藏屋的网格。Blender 布景回读检查会比对近景和视口代理树的共享网格、实例变换及面数。新加场地还需用实际地面和角色在树下、门口及台地边缘实走。

## 扩建方法

1. 在 [plan.py](plan.py) 添加街段、台地、地块与街区目的地。地面和道路共用坐标变换。交叉口、坡道和台阶由同一高程断面确定。新增业态同时核对服务分组与 [散步手帖](../engine/city-days.mjs)。
2. 在 [architecture.py](architecture.py)、[rooms.py](rooms.py) 和 [merchants.py](merchants.py) 配一组外壳、屋盖、细部、近处陈设、店面和远景。大型独立场地从 [places.py](places.py) 接入。用米建模，X 向东，Y 向山，Z 向上，标准正面朝本地负 Y。Three.js 坐标为 `(x, z, -y)`。
3. [kit.py](kit.py) 中同一构件只有一份网格。跨地块复用时更改实例的位姿、缩放、地番或动作绑定。标记可走的地板和需要阻挡的实体。导出时新建二进制包名要同步登记 [引擎文件清单](../engine/files.mjs)。
4. 街边标准单元原型为 8.64 × 9.36 米，外壳按宗地缩放。进门起点在本地 `(0, -4.68)`，住宅土间高 2.8 厘米，室内地面高 12 厘米，层高 3.04 米。楼梯中心 X 为正负 3.35，方向见 `house.flight`。改变这些参数也要更新 [落脚与阻挡](../engine/city-walk.mjs) 及 [实走检查](survey.mjs)。
5. 独立场地的进深路线在 [city-visits.mjs](../engine/city-visits.mjs) 里用本地坐标标注，每点依次是左右、进深、地面高。门廊的柱、楼梯踏板和家具都参与碰撞。为 [edition.py](edition.py) 添加近景时，使用新的网格名和文件包，不移动摄影版原有的网格或镜头。书架纪念物、店铺橱窗和公共建筑门厅分别见 [keepsakes.py](keepsakes.py)、[arcades.py](arcades.py) 和 [foyer.py](foyer.py)。
6. 调整门窗时，把扇、止口和地坪都对准同一完成面。住宅玄关的土间高 0.028 米，商铺入口高 0.120 米。套框见 [partitions.py](partitions.py)。阳台两扇共享地番与层高确定的门洞中心，移动时保留各自的轨迹。改动后用下列 `building_roles.mjs` 同时检查住宅书架的正反视向、门边提示、商住露台门是否成对、斜走和跑步。无落脚面的候选起点在 JSON 的 `blockedStarts` 单独列出。完整的 `building_audit.py` 会从封包回读网格，按每个门洞 741 条正斜射线检查闭门处的空隙。玻璃可以封闭洞口，隐私测试仍需不透明遮挡。用真实地番从入口、梯顶和门两侧观察，小川邸 `00N155-4`、高橋邸 `00N155-5` 可作近景样本。
7. 用 [public_lots.py](public_lots.py) 指定街边机构的设计。用 [service_frame.py](service_frame.py) 复用侧后墙、门槛和楼梯。通过 `Frame.visit` 记录从门口进入室内的可逆路线和到达后要看的对象。另在 [building_walk.mjs](building_walk.mjs) 的 `tenantStations` 按实际柜台、设备、床头和储物格独立标注需往返的操作位，补全该业态的功能检查。每个分店都保留自己的地块号。泵车、柴犬等独立实物按实际尺寸放置，避免地块宽深变化把它们拉长。
7. 车辆和行人都使用距离采样。修改 [motion.py](motion.py) 的关节或路径时，对照 [游戏动作](../engine/city-motion.mjs)。摄影机按场景空间拍摄，机位和焦点在 [director.py](director.py) 中，可绑定车辆、建筑、猫或街边物件。

```sh
node studio/kazemachi/survey.mjs .work/kaze/town .work/kaze/dev/issues.json --services --days
node studio/kazemachi/building_walk.mjs .work/kaze/town .work/kaze/dev/walk.json --services --strict
node studio/kazemachi/building_roles.mjs .work/kaze/town .work/kaze/dev/roles.json --strict
node studio/kazemachi/catchments.mjs .work/kaze/town .work/kaze/dev/life.json
uv run --script studio/kazemachi/building_audit.py .work/kaze/town .work/kaze/dev/geometry.json --strict
node --test tests/kazemachi.test.mjs tests/engine.test.mjs tests/harness.test.mjs
# 本机已生成地图，且安装了 Chrome 时
node tests/browser/kazemachi.mjs --halls --sea --trail --stairs --shiomi --ginza --hanabi --brook --post --neighbourhood
npm run test:release
```

实走检查复用引擎碰撞体与移动函数。它双向扫过路段、走门洞和楼梯、检查站台、车内坐标和行人落脚，另从每户跑完七类服务与四段日常行程。每条巴士线从车辆路径的实际停驻区间确定双向班次。6 条线路共 36 站，检查了 188 种同线上下车组合。上车时将该线的车辆一起调到发车时刻。

## 在 Blender 里画街道

`Kazemachi-Streets.blend` 是一间独立的街道工房。在 Outliner 选中街道的 Bézier 曲线，进编辑模式拖动控制点。退出编辑模式，在几何节点修改器中调整车行宽度、单侧步道、最小面宽、店面比例、街区种子、留巷间隔和行道树。将店面比例设为 0 可以看住宅街，设为 1 可以看商店街。用种子复现同一排列。弯道退让会把可能相撞的相邻建筑换成巷口小园。

曲线适用于单条开放、缓弯的平街。控制点投影到局部 XY。整个对象可以移动到另一高程。急弯、交叉口和上下坡需要分段，并另做转角或阶梯。导出的 `Kazemachi-Streets.json` 含每个实例的资产编号、变换矩阵以及道路表面，可按 [street_workshop.py](street_workshop.py) 的测量方法接入自己的生成逻辑。修改范例不会改动当前可玩的地图。整合进现有街区时，还需按上一节接好地块、步道、碰撞与服务路网。

```sh
blender -b --factory-startup --python-exit-code 2 -P studio/kazemachi/street_workshop.py --
blender -b --factory-startup .work/kaze/release/Kazemachi-Streets.blend --python-exit-code 2 -P studio/kazemachi/street_workshop.py -- --check --survey .work/kaze/release/Kazemachi-Streets.json
```

## Blender 组件库

打开本机 `.work/kaze/release/Kazemachi-Kits/index.html`，可以离线搜索所有集合、查尺寸与地番。启动本机 55026 端口的引擎后，可从建筑条目直达原址。文档中的外包尺寸包含屋檐和外置陈设，地块宽深另列。

`Kazemachi-Kits.blend` 的时间轴每帧展示一件样本。将所在目录添加到 Blender 的资产库，或在资产浏览器中选择当前文件。资产按 A 至 Z 编目。从住宅、商铺、社区设施，细到推拉门、窗帘、木杵和花菖蒲，都可以在独立工程中复用。公共场地采用中景树木，花木栏另有单株高精度树。资产库选取了漫游版的全部 102 种建筑外壳和 56 种沿街用途的样本。

[public_lots.py](public_lots.py) 按用途组装临街建筑。复用 [service_frame.py](service_frame.py) 时先留出 1.58 米中门和回折楼梯的平台，再用 `front` 定窗洞、用 `visit` 记录脚下路线和视线目标。例如 [ryokan.py](ryokan.py) 分开制作三种旅馆门面，共用 [ocha.py](ocha.py) 的茶席与客房陈设。圆形构件、洗衣机滚筒和椅子可以用实长定位，避免随面宽一同拉伸。

[packing.py](packing.py) 在遮蔽烘焙和字样排版之后，按位置、材质、颜色和 UV 的完整字节合并重复顶点。逐角比对合并前后的索引，保留玻璃、眼睑和转头所需的分界。每个构件仍有独立的原点、用途和碰撞面。

在新工程里拖出集合后，若要只改一间店，把实例转为真实物体，再为待改网格建立单用户副本。集合中的部件仍可分开选取。建筑以门前地面为定位原点。车船保留静态枢轴、车轮等零件和绑定名称。运动曲线在影片工程中。

在 `collections.json` 里，`origin` 为来源枢轴的 X、Y、Z 和旋转角。每条 `parts` 从左至右是网格名、本地 X、Y、Z、旋转角、沿三轴缩放、图层与动作绑定。角度以弧度记，绕正 Z 旋转。原址重放时先把本地位置按枢轴角度旋转，再加上枢轴位置。构件朝向为两角之和。变更街区后要重新安排步行面、通行空间、营业用途和道路连接。

生成前先完成建城。以下命令从仓库根目录运行。默认会保护已保存的 Blender 文件。另做一版时用 `--folder` 指定新的输出目录，用 `--proofs` 指定预览来源目录。预览由 Embree 在 CPU 上对原网格投射光线，影片另走 Cycles。

```sh
uv run --python 3.12 studio/kazemachi/kit_previews.py
blender -b --factory-startup --python-exit-code 2 -P studio/kazemachi/asset_library.py --
blender -b --factory-startup .work/kaze/release/Kazemachi-Kits/Kazemachi-Kits.blend --python-exit-code 2 -P studio/kazemachi/asset_library.py -- --check
uv run --python 3.12 studio/kazemachi/kit_book.py
```

## Blender 文件和影片

本机 Blender 后台可导出两份独立文档。先生成地图和分镜。输出已存在时用 `--out` 另选文件，避免覆盖自己编辑过的工作。

```sh
blender -b --factory-startup --python-exit-code 2 -P studio/kazemachi/master.py -- --layout
blender -b --factory-startup --python-exit-code 2 -P studio/kazemachi/master.py -- --film
```

- `Kazemachi.blend` 是全城布景，左右方向键切换机位和时段。默认用轻量树冠，家具、飘落的花瓣和灯光组在视口里收起。按 F12 查看完整材质和光照。用地番在大纲里找单体。
- `Kazemachi-Film.blend` 按镜头拆分，切换场景可以看到每个镜头的机位、动画曲线和布光。视锥外保留投影、遮挡与反射所需的空间。大范围重新取景时使用全城布景。
- 影片按 60 帧/秒、2560 × 1440 拍摄，时间线分 26 段。`join` 输出 `.work/kaze/prores/Kazemachi-Master.mov`，`screen` 再生成 `output/showcase/Kazemachi.mp4`。逐帧渲染到线性半精度 EXR，调色、片名、声音留到后期。环境声默认关闭，进城后按 O 开启。

重新拍摄可以从一段开始。下面的 `python` 指已安装上方脚本依赖的环境。后期还需要 OpenEXR、opencv-python-headless、av、imageio-ffmpeg、pyloudnorm 与 FFmpeg。素材版本和机位变动后要另选输出目录。混音使用本机制作音轨，源码工程可用自己的 100 秒 48 kHz 立体声 WAV 配合 `join --sound`。

```sh
python studio/kazemachi/director.py
python studio/kazemachi/expose.py furin
python studio/kazemachi/conform.py develop furin
# 其余镜头完成后
python studio/kazemachi/conform.py join
python studio/kazemachi/conform.py screen
python studio/kazemachi/audit_video.py output/showcase/Kazemachi.mp4 --audio --decode
```

## 设计依据

[视觉讨论](https://share.gemini.google/ZcbHocD7xHcC)给了晴空、湿路、坡道望海和昼夜色调的方向。[城市搭建视频](https://www.bilibili.com/video/BV1ETU5zyEbG/)中关注分件屋顶、建筑基脚、距离分级、职业软装与地标照明。[另一份空间讨论](https://chatgpt.com/s/cx_6b21ff4b32248191acf7185674c1470c)用于检查坡道出口、侧街联系和行走视角下的高差。

海岸、车站、渔业和斜坡住区的关系参考[镰仓市腰越地区](https://www.city.kamakura.kanagawa.jp/shisyo/kosigoe_gaiyo.html)和[尾道的坡地城市资料](https://www.city.onomichi.hiroshima.jp/uploaded/attachment/48721.pdf#page=5)。规模以[下城区的多片区探索感](https://bg3.wiki/wiki/Lower_City)作定性参照。这里按真实米制、路网和住户生活圈独立规划，没有用原作地图做面积换算。

海上分校受[室户市旧校改建的水族馆](https://www.city.muroto.kochi.jp/pages/page0343.php)启发。拱廊中的纸饰参考[湘南平塚七夕祭的制作资料](https://tanabata-hiratsuka.com/global-image/units/upfiles/66555-1-20260309063933_b69ae6b25580d3.pdf#page=5)。水车小屋研究了[小平故乡村](https://kodaira-furusatomura.jp/detail/f00009.html)与三鹰市记录的[水轮](https://www.city.mitaka.lg.jp/suisya/shikumi/mizuwa.html)、[杵与臼](https://www.city.mitaka.lg.jp/suisya/shikumi/kine.html)，再按本町的水位、场地和观赏距离决定尺寸、传动与布置。


町役场参考了[旧栃木町役场的钟楼](https://online.bunka.go.jp/heritages/detail/398815)与[旧府中町役场的屋顶](https://www.fuchu-cpf.or.jp/museum/about/1000090/1000092/1000096.html)。消防署把[火见橹的收分与警钟](https://online.bunka.go.jp/heritages/detail/541387)放到屋顶，泵车按[平塚市第七分团的小型车](https://www.city.hiratsuka.kanagawa.jp/shobo/page-c_01042.html)确定尺度。交番红灯与管内图参考[神奈川县警的说明](https://www.police.pref.kanagawa.jp/assets/entry/notice/pdf/g00008.pdf#page=13)。[日本邮便的风景印](https://www.post.japanpost.jp/enjoy/culture/stamp/philately/)启发了三家邮局各自的印面，游戏中的图案是按照町内景物另画的。
