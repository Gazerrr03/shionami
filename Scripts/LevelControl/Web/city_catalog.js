/* 霁川原有场景的楼栋索引。无网络、UE 或 DOM 依赖，不改写传入的构件。
 * ID 与初始姿态取自 Examples/RainCrossing.json、RainCrossing-Blockout.json、
 * corner-shop.json。层数、首层和临街面依据 ArtSource/RainCrossing/architecture.py
 * 中的立面分层与地块。参数化重建只给出等效原型，不反推广告、室景或内部结构。
 */
(function () {
  'use strict';

  const groups = {
    hub: '转角主楼', left: '主楼左街', right: '主楼右街', stairs: '室外折返楼梯',
    across: '对街', far: '远景', remote: '天际线', shop: '样例',
  };
  const yaws = {S: 0, W: -90, N: 180, E: 90};
  const sideNames = {S:'南', W:'西', N:'北', E:'东'};

  // 稳定楼号、名称、原始临街面（首字母为正面）、用途、总层数、首层净标高差、上部窗型、面宽分格。
  // 主楼上下界取 15 至 4835 cm。其转角在局部 –X、–Y 侧。外梯楼含 4930 cm 以上的退台。
  const lots = [
    ['hub','转角主楼','SW','mixed',12,420,'ribbon',11],
    ['left/cinema','影院','S','shop',13,368,'curtain',9],
    ['left/gallery','画廊','S','shop',10,369,'ribbon',5],
    ['left/hotel','酒店','S','mixed',11,369,'curtain',11],
    ['left/lane','里巷','S','shop',4,367,'ribbon',20],
    ['right/narrow','窄塔','W','mixed',12,371,'ribbon',6],
    ['stairs','折返楼梯楼','W','mixed',16,420,'grid',6],
    ['right/prism','棱镜百货','W','shop',10,372,'curtain',7],
    ['right/office','写字楼','W','office',12,369,'ribbon',20],
    ['right/mint','薄荷大厦','W','office',18,369,'curtain',15],
    ['right/ocean','海洋大厦','W','office',25,378,'ribbon',19],
    ['right/haze','霁川大厦','W','office',18,371,'curtain',25],

    ['across/archive','档案楼','WN','mixed',6,368,'ribbon',21],
    ['across/atelier','工作室','N','mixed',9,367,'grid',15],
    ['across/market','商场','N','shop',6,367,'grid',17],
    ['across/market_back','商场后楼','N','shop',4,367,'grid',22],
    ['across/service','服务楼','W','mixed',8,367,'tall',22],
    ['across/district','商业街','W','shop',4,367,'grid',33],
    ['across/terrace','露台楼','ES','mixed',8,368,'curtain',17],
    ['across/tower','塔楼','E','office',11,367,'tall',16],
    ['across/terrace_ext','露台附楼','E','mixed',10,367,'grid',20],
    ['across/terrace_low','露台裙楼','E','shop',7,367,'grid',23],
    ['across/pier','滨水主楼','S','mixed',11,367,'grid',20],
    ['across/wharf','滨水商店','S','shop',6,367,'grid',30],
    ['across/square','广场主楼','EN','mixed',8,368,'ribbon',13],
    ['across/square_hotel','广场酒店','E','mixed',10,368,'ribbon',18],
    ['across/square_low','广场裙楼','E','shop',6,367,'tall',22],
    ['across/square_wing','广场侧楼','N','mixed',7,367,'grid',18],

    ['far/left_np','左街北塔','WSEN','office',11,365,'tall',8],
    ['far/left_tail','左街尽端','WS','mixed',5,368,'grid',22],
    ['far/left_bank','左岸','WS','home',19,360,'grid',15],
    ['far/east_top','东街高楼','WS','office',28,352,'ribbon',19],
    ['far/skystack','叠层塔楼','WS','office',34,351,'grid',23],
    ['far/east_tail','东街尽端','WSEN','office',28,361,'grid',20],

    ['remote/skyline_e','东段','SW','shop',3,349,'grid',19],
    ['remote/skyline_l','左段','S','mixed',3,349,'grid',13],
    ['remote/skyline_w','西段','S','shop',3,349,'grid',22],
    ['remote/marine','滨海','WS','mixed',7,349,'grid',22],
    ['remote/topside','北段','WS','office',17,349,'grid',5],
    ['remote/station_e','东站','N','shop',5,349,'grid',21],
    ['remote/station_w','西站','N','shop',4,349,'grid',24],
    ['remote/market_1','商街一','E','shop',6,349,'grid',20],
    ['remote/market_2','商街二','E','shop',8,349,'grid',20],
    ['remote/market_3','商街三','E','shop',9,349,'grid',21],
    ['remote/south','南楼','E','home',6,349,'grid',16],
    ['remote/west','西楼','N','home',6,349,'grid',18],
    ['shop','两层商铺','S','shop',2,400,'grid',2],
  ];

  // 原始稳定 ID（省略 rain/architecture/）、底面中心、原始尺寸、可选偏航角。
  // 每栋首行为主要定位件，后续按缺件时的回退优先级排列，同名的背板绝不跨栋合并。
  const originals = {
    rain: {
      'hub': [
        ['hub/core/skin',3938.5,2878.5,445,3963,2563,4390],
        ['hub/soffit/skin',3984,2924,313,3872,2472,132],
        ['arcliner/skin',2315.25,1955.25,15.3,709.5,709.5,419.7],
        ['arcliner/solid',2350.965,1990.965,16,632.239,632.239,281],
        ['backs/south/skin',5926,2910,417,24,2500,4408],
        ['backs/west/skin',3970,4166,417,3900,24,4408],
        ['clock/skin',2281.811,1720.124,1435,548.421,387.422,1516],
        ['foyer/skin',2473.424,2113.424,15,972.272,972.272,297],
        ['foyer/solid',2485.268,2125.268,14,1002.324,1002.324,306],
        ['hub/cap/skin',2289.5,1929.5,4846,761,761,9],
        ['hub/curtain/skin',2293.152,1931.5,1235,757.297,757,3600],
        ['hub/groundA',4545,2907.5,0,2750,2505,445],
        ['hub/groundB',2592.5,3485,0,1155,1350,445],
        ['hub/inner/skin',2301,1941,1235,738,738,3600],
        ['hub/left/front/skin',4295,1578,15,3250,54,307],
        ['hub/left/front/solid',4295,1609,15,3250,23,307],
        ['hub/left/skin',4579.25,1493.523,322,3818.5,555.046,4857],
        ['hub/line0/skin',2290.5,1930.5,1235,759,759,11],
        ['hub/line1/skin',2290.5,1930.5,1635,759,759,11],
        ['hub/line2/skin',2290.5,1930.5,2035,759,759,11],
        ['hub/line3/skin',2290.5,1930.5,2435,759,759,11],
        ['hub/line4/skin',2290.5,1930.5,2835,759,759,11],
        ['hub/line5/skin',2290.5,1930.5,3235,759,759,11],
        ['hub/line6/skin',2290.5,1930.5,3635,759,759,11],
        ['hub/line7/skin',2290.5,1930.5,4035,759,759,11],
        ['hub/line8/skin',2290.5,1930.5,4435,759,759,11],
        ['hub/line9/skin',2290.5,1930.5,4835,759,759,11],
        ['hub/right/front/skin',1938,3235,15,54,1850,307],
        ['hub/right/front/solid',1969,3235,15,23,1850,307],
        ['hub/right/skin',1918.5,3235,322,212,1868,4533],
        ['store/s0/belt/arc',2295,1935,375,750,750,60],
        ['store/s0/shop/arc',2295,1935,15,750,750,360],
        ['video/skin',2338.45,1978.45,429,1023.1,1023.1,811],
      ],
      'stairs': [
        ['stairs/core',3765,5750,0,2510,1440,4930],
        ['stairs/skin',2239.75,5750,15,595.5,1440,2970],
        ['backs/stair/skin',5026,5750,422,24,1440,4472],
        ['far/west_top/skin',3764.5,5759.5,4930,2072,1242,1911],
        ['returns/stair/skin',3765.5,5028.25,4693,2509,32.5,237],
        ['stairs/back/skin',2527.2,5750,9,150.6,1440,4782],
        ['stairs/back/solid',2501,5171,855,48,196,1968],
        ['stairs/base',2296,6113,15,410,254,382],
        ['stairs/bill/skin',2188,5717.5,661,705,1505,4203],
        ['stairs/deck0/solid',2260,6116,399,482,260,36],
        ['stairs/deck1/solid',2260,5160,819,482,260,36],
        ['stairs/deck2/skin',2260,6116,1239,482,260,36],
        ['stairs/deck3/skin',2260,5160,1659,482,260,36],
        ['stairs/deck4/skin',2260,6116,2079,482,260,36],
        ['stairs/deck5/skin',2260,5160,2499,482,260,36],
        ['stairs/fence1/skin',2258.5,5041,864,466,9,101.614],
        ['stairs/fence1/solid',2258.5,5041,856,459,13,91],
        ['stairs/fence3/skin',2258.5,5041,1696,466,13,109.614],
        ['stairs/fence5/skin',2258.5,5041,2536,466,13,109.614],
        ['stairs/flight0/skin',2140,5638,-32,241.5,706,577.094],
        ['stairs/flight0/solid',2140,5638,-38,236,696,568],
        ['stairs/flight1/skin',2380,5638,388,241.5,706,577.094],
        ['stairs/flight1/solid',2380,5638,382,236,696,568],
        ['stairs/flight2/skin',2140,5638,802,241.5,706,583.094],
        ['stairs/flight3/skin',2380,5638,1222,241.5,706,583.094],
        ['stairs/flight4/skin',2140,5638,1642,241.5,706,583.094],
        ['stairs/flight5/skin',2380,5638,2062,241.5,706,583.094],
        ['stairs/gate1/skin',2140,5271.45,855,232,17.1,182],
        ['stairs/gate1/solid',2140,5275,855,226,7,179],
        ['stairs/gate3/skin',2140,5271.45,1695,232,17.1,182],
        ['stairs/gate5/skin',2140,5271.45,2535,232,17.1,182],
        ['stairs/rail0/skin',2021.5,6205.25,423,82,445.5,815],
        ['stairs/rail0/solid',2029,6116,436,13,260,91],
        ['stairs/rail1/skin',2029,5160,864,9,267,101.614],
        ['stairs/rail1/solid',2029,5160,856,13,260,91],
        ['stairs/rail2/skin',2021.5,6205.25,1263,82,445.5,815],
        ['stairs/rail3/skin',2029,5160,1696,13,267,109.614],
        ['stairs/rail4/skin',2021.5,6205.25,2103,82,445.5,815],
        ['stairs/rail5/skin',2029,5160,2536,13,267,109.614],
        ['stairs/service/skin',2029.95,6217,15,106.1,463.1,405],
        ['stairs/service/solid',2069,6217,15,23,459,307],
        ['stairs/shaft',2296,6358,15,410,224,2987],
        ['stairs/shop/skin',2292.95,5206,15,92.1,230.1,385],
        ['stairs/shop/solid',2325,5206,15,23,226,307],
        ['stairs/solid',2394,5519.75,15,219,912.5,811],
      ],
      'left/cinema': [
        ['left/cinema/core',6620,2946,0,1400,2608,5200],
        ['left/cinema/skin',6620,2833.75,0,1415.48,2832.5,5501],
        ['backs/cinema/skin',6620,4256,427,1400,24,4732],
        ['left/cinema/front/skin',6620,1593,15,1400,100,370],
        ['left/cinema/front/solid',6620,1619,15,1400,23,307],
        ['returns/cinema/skin',5914,2933.5,4839,24,2589,342],
      ],
      'left/gallery': [
        ['left/gallery/core',7700,2916,0,760,2368,3740],
        ['left/gallery/skin',7700,2784.75,0,760,2630.5,4041],
        ['backs/gallery/skin',7700,4106,427,760,24,3272],
        ['left/gallery/front/skin',7700,1683,15,760,100,370],
        ['left/gallery/front/solid',7700,1709,15,760,23,307],
      ],
      'left/hotel': [
        ['left/hotel/core',8890,3076,0,1620,2768,3900],
        ['left/hotel/skin',8892.34,2962.25,0,1637.68,2995.5,4201],
        ['backs/hotel/skin',8890,4466,427,1620,24,3432],
        ['left/hotel/front/skin',8890,1643,15,1620,100,370],
        ['left/hotel/front/solid',8890,1669,15,1620,23,307],
        ['returns/hotel/skin',8074,2894.5,3738,24,2399,143],
      ],
      'left/lane': [
        ['left/lane/core',11770,2991,0,3600,2218,1370],
        ['left/lane/skin',11770,2885.25,0,3643,2429.5,1671],
        ['backs/lane/skin',11770,4106,427,3600,24,902],
        ['left/lane/front/skin',11770,1833,15,3600,100,370],
        ['left/lane/front/solid',11770,1859,15,3600,23,307],
        ['left/lane/solid',10050,1757,15,116,128,1355],
        ['returns/lane/skin',9964,2991,393,24,2218,943],
      ],
      'right/narrow': [
        ['right/narrow/core',3611,4595,0,870,3138,4680,-90],
        ['right/narrow/skin',3497.45,4595,0,3365.1,870,4981],
        ['backs/narrow/skin',5186,4595,422,24,870,4222],
        ['right/narrow/front/skin',1993,4595,15,100,870,370],
        ['right/narrow/front/solid',2019,4595,15,23,870,307],
      ],
      'right/prism': [
        ['right/prism/core',3641,7255,0,1570,3058,4300,-90],
        ['right/prism/skin',3468.5,7255,0,3403,1601,4638],
        ['backs/prism/skin',5176,7255,422,24,1570,3842],
        ['right/prism/front/skin',2063,7255,15,100,1570,370],
        ['right/prism/front/solid',2089,7255,15,23,1570,307],
      ],
      'right/office': [
        ['right/office/core',3776,9690,0,3300,3308,4290,-90],
        ['right/office/skin',3616.5,9690,0,3627,3300,4591],
        ['backs/office/skin',5436,9690,422,24,3300,3832],
        ['right/office/front/skin',2073,9690,15,100,3300,370],
        ['right/office/front/solid',2099,9690,15,23,3300,307],
      ],
      'right/mint': [
        ['right/mint/core',3886,12640,0,2600,3788,6880,-90],
        ['right/mint/skin',3681,12353.87,0,4198,3187.74,7181],
        ['backs/mint/skin',5786,12640,422,24,2600,6422],
        ['returns/mint/skin',3885.5,11338.25,4266,3789,32.5,2610],
        ['right/mint/front/skin',1943,12640,15,100,2600,370],
        ['right/mint/front/solid',1969,12640,15,23,2600,307],
      ],
      'right/ocean': [
        ['right/ocean/core',4176,16490,0,4700,3888,10100,-90],
        ['right/ocean/skin',4038.45,16490,0,4163.1,4729,10401],
        ['backs/ocean/skin',6126,16490,422,24,4700,9642],
        ['returns/ocean/skin',4179,14138.25,6880,3882,32.5,3214],
        ['right/ocean/front/skin',2183,16490,15,100,4700,370],
        ['right/ocean/front/solid',2209,16490,15,23,4700,307],
      ],
      'right/haze': [
        ['right/haze/core',5056,21590,0,5500,5588,7310,-90],
        ['right/haze/skin',4948.95,21588.38,0,5802.1,5512.24,7611],
        ['backs/haze/skin',7856,21590,422,24,5500,6852],
        ['returns/haze/skin',5058,18838.25,5441,5584,32.5,1867],
        ['right/haze/front/skin',2213,21590,15,100,5500,370],
        ['right/haze/front/solid',2239,21590,15,23,5500,307],
      ],
      'far/left_np': [
        ['far/left_np/body',24600,2820,0,2400,1420,4020],
        ['far/left_np/skin',24600,2820,92,2457,1477,4229],
      ],
      'far/left_tail': [
        ['far/left_tail/body',26900,6540,0,3800,3750,1840],
        ['far/left_tail/skin',26889.5,6529.5,92,3832,3782,2049],
      ],
      'far/left_bank': [
        ['far/left_bank/body',7950,6020,0,3040,2630,6830],
        ['far/left_bank/skin',7939.5,6009.5,92,3072,2662,7039],
      ],
      'far/east_top': [
        ['far/east_top/body',7910,9960,0,3860,3210,9870],
        ['far/east_top/skin',7899.5,9949.5,92,3892,3242,10079],
      ],
      'far/skystack': [
        ['far/skystack/body',9900,21440,0,3280,4000,11940],
        ['far/skystack/skin',9889.5,21429.5,92,3312,4032,12149],
      ],
      'far/east_tail': [
        ['far/east_tail/body',4400,32400,0,3800,3400,10100],
        ['far/east_tail/skin',4400,32400,92,3853,3453,10309],
        ['far/tail/skin',4877,32400,10100,2291,2736,1712],
      ],
      'across/archive': [
        ['across/archive/shell',3322,-3377,0,2656,3306,2230],
        ['across/archive/skin',3215.25,-3270.25,15,2869.5,3519.5,2516],
        ['across/archive/solid',3279,-3334,15,2731,3381,2223],
      ],
      'across/atelier': [
        ['across/atelier/shell',6100,-3459.5,0,2900,3341,3610],
        ['across/atelier/skin',6100,-3401.45,15,2900,3457.1,3896],
        ['across/atelier/solid',6100,-1755,15,2889,93,3603],
      ],
      'across/market': [
        ['across/market/shell',9185,-3209.5,0,3270,3101,2520],
        ['across/market/skin',9185,-3151.45,15,3270,3217.1,2806],
        ['across/market/solid',9185,-1625,15,3259,93,2513],
      ],
      'across/market_back': [
        ['across/market_back/shell',13385,-3217,0,4250,2886,1450],
        ['across/market_back/skin',13385,-3158.95,15,4250,3002.1,1736],
        ['across/market_back/solid',13385,-1740,15,4239,93,1443],
      ],
      'across/service': [
        ['across/service/shell',3282,-7080,0,2536,4100,2940],
        ['across/service/skin',3223.95,-7080,15,2652.1,4100,3226],
        ['across/service/solid',1980,-7080,15,93,4089,2933],
      ],
      'across/district': [
        ['across/district/shell',3672,-12345,0,3296,6170,1640],
        ['across/district/skin',3613.95,-12345,15,3412.1,6170,1926],
        ['across/district/solid',1990,-12345,15,93,6159,1633],
      ],
      'across/terrace': [
        ['across/terrace/shell',-4192,3272,0,3356,3276,3120],
        ['across/terrace/skin',-4085.25,3165.25,15,3569.5,3489.5,3406],
        ['across/terrace/solid',-4149,3229,15,3431,3351,3113],
      ],
      'across/tower': [
        ['across/tower/shell',-3972,6425,0,3736,3030,4420],
        ['across/tower/skin',-3913.95,6425,15,3852.1,3030,4706],
        ['across/tower/solid',-2070,6425,15,93,3019,4413],
      ],
      'across/terrace_ext': [
        ['across/terrace_ext/shell',-3677,9855,0,3306,3830,3810],
        ['across/terrace_ext/skin',-3618.95,9855,15,3422.1,3830,4096],
        ['across/terrace_ext/solid',-1990,9855,15,93,3819,3803],
      ],
      'across/terrace_low': [
        ['across/terrace_low/shell',-3612,14300,0,3096,4400,2650],
        ['across/terrace_low/skin',-3553.95,14300,15,3212.1,4400,2936],
        ['across/terrace_low/solid',-2030,14300,15,93,4389,2643],
      ],
      'across/pier': [
        ['across/pier/shell',-7810,3372,0,3880,3236,4460],
        ['across/pier/skin',-7810,3313.95,15,3880,3352.1,4746],
        ['across/pier/solid',-7810,1720,15,3869,93,4453],
      ],
      'across/wharf': [
        ['across/wharf/shell',-12940,2997,0,5640,2446,2230],
        ['across/wharf/skin',-12940,2938.95,15,5640,2562.1,2516],
        ['across/wharf/solid',-12940,1740,15,5629,93,2223],
      ],
      'across/square': [
        ['across/square/shell',-5302,-2797,0,3916,2106,3350],
        ['across/square/skin',-5195.25,-2690.25,15,4129.5,2319.5,3636],
        ['across/square/solid',-5259,-2754,15,3991,2181,3343],
      ],
      'across/square_hotel': [
        ['across/square_hotel/shell',-4592,-5355,0,5116,3010,4060],
        ['across/square_hotel/skin',-4485.25,-5278.75,15,5329.5,3162.5,4346],
        ['across/square_hotel/solid',-2611.75,-5335,15,1316.5,3039,4053],
      ],
      'across/square_low': [
        ['across/square_low/shell',-3682,-8930,0,3276,4140,2450],
        ['across/square_low/skin',-3623.95,-8930,15,3392.1,4140,2736],
        ['across/square_low/solid',-2010,-8930,15,93,4129,2443],
      ],
      'across/square_wing': [
        ['across/square_wing/shell',-8935,-3002,0,3350,2676,2610],
        ['across/square_wing/skin',-8935,-2943.95,15,3350,2792.1,2896],
        ['across/square_wing/solid',-8935,-1630,15,3339,93,2603],
      ],
      'remote/skyline_e': [
        ['remote/skyline_e/shell',16675,3380,0,5050,3060,1040],
        ['remote/skyline_e/skin',16655.75,3360.75,17,5088.5,3098.5,1027],
      ],
      'remote/skyline_l': [
        ['remote/skyline_l/shell',21400,3035,0,3400,2350,1220],
        ['remote/skyline_l/skin',21400,1845.25,17,3400,47.5,1207],
      ],
      'remote/skyline_w': [
        ['remote/skyline_w/shell',28850,3105,0,5900,2310,1120],
        ['remote/skyline_w/skin',28850,1935.25,17,5900,47.5,1107],
      ],
      'remote/marine': [
        ['remote/marine/shell',3890,27605,0,3800,5810,2470],
        ['remote/marine/skin',3870.75,27585.75,17,3838.5,5848.5,2457],
      ],
      'remote/topside': [
        ['remote/topside/shell',2950,34940,0,2040,1360,6340],
        ['remote/topside/skin',2930.75,34920.75,17,2078.5,1398.5,6327],
      ],
      'remote/station_e': [
        ['remote/station_e/shell',18760,-3070,0,5680,2780,1650],
        ['remote/station_e/skin',18760,-1665.25,17,5680,47.5,1637],
      ],
      'remote/station_w': [
        ['remote/station_w/shell',25205,-2975,0,6450,2490,1330],
        ['remote/station_w/skin',25205,-1715.25,17,6450,47.5,1317],
      ],
      'remote/market_1': [
        ['remote/market_1/shell',-3660,19700,0,3300,5200,2380],
        ['remote/market_1/skin',-1995.25,19700,17,47.5,5200,2367],
      ],
      'remote/market_2': [
        ['remote/market_2/shell',-3480,25600,0,2980,5400,2910],
        ['remote/market_2/skin',-1975.25,25600,17,47.5,5400,2897],
      ],
      'remote/market_3': [
        ['remote/market_3/shell',-3510,31360,0,2760,5480,3190],
        ['remote/market_3/skin',-2115.25,31360,17,47.5,5480,3177],
      ],
      'remote/south': [
        ['remote/south/shell',-3425,-13400,0,2990,4200,2250],
        ['remote/south/skin',-1915.25,-13400,17,47.5,4200,2237],
      ],
      'remote/west': [
        ['remote/west/shell',-13365,-3105,0,4870,2830,2380],
        ['remote/west/skin',-13365,-1675.25,17,4870,47.5,2367],
      ],
    },
    blockout: {
      'hub': [
        ['corner/main',4295,2860,15,3250,2600,4820],
        ['corner/shop',2295,3235,15,750,1850,4820],
        ['corner/arc/left',2670,2310,15,392.699,30,300,180],
        ['corner/arc/right',2670,2310,15,392.699,30,300,240],
        ['corner/arc/upper',2670,2310,315,1178.097,30,4520,180],
        ['corner/clock',2225,1666,1440,630,50,1480,-34],
        ['corner/clock_r',1850,3460,2040,1250,46,1450,-90],
        ['corner/led',2670,2310,439,1149.404,32,760,183],
      ],
      'left/cinema': [
        ['l/cinema',6620,2910,15,1400,2680,5185],
      ],
      'left/gallery': [
        ['l/gallery',7700,2880,15,760,2440,3725],
      ],
      'left/hotel': [
        ['l/hotel',8890,3040,15,1620,2840,3885],
      ],
      'left/lane': [
        ['l/lane',11770,2955,15,3600,2290,1355],
      ],
      'right/narrow': [
        ['r/narrow',3575,4595,15,3210,870,4665],
      ],
      'stairs': [
        ['r/stair',3765,5750,15,2510,1440,4915],
        ['far/west_top',3780,6150,0,2110,1850,6540],
        ['r/stairlanding',2250,6285,15,520,370,2175],
        ['r/stairs/east',2140,5638,15,696,212,420,90],
        ['r/stairs/exit',2380,5170,825,212,240,30],
        ['r/stairs/landing',2260,6098,405,460,224,30],
        ['r/stairs/west',2380,5638,435,696,212,420,-90],
        ['r/stairwing',2250,5160,15,520,260,4535],
      ],
      'right/prism': [
        ['r/prism',3605,7255,15,3130,1570,4285],
      ],
      'right/office': [
        ['r/office',3740,9690,15,3380,3300,4275],
      ],
      'right/mint': [
        ['r/mint',3850,12640,15,3860,2600,6865],
      ],
      'right/ocean': [
        ['r/ocean',4140,16490,15,3960,4700,10085],
      ],
      'right/haze': [
        ['r/haze',5020,21590,15,5660,5500,7295],
      ],
      'far/left_np': [
        ['far/left_np',24600,2820,0,2400,1420,4020],
      ],
      'far/left_tail': [
        ['far/left_tail',26900,6540,0,3800,3750,1840],
      ],
      'far/left_bank': [
        ['far/left_bank',7950,6020,0,3040,2630,6830],
      ],
      'far/east_top': [
        ['far/east_top',7910,9960,0,3860,3210,9870],
      ],
      'far/skystack': [
        ['far/skystack',9900,21440,0,3280,4000,11940],
      ],
      'far/east_tail': [
        ['far/east_tail',4400,32400,0,3800,3400,10100],
      ],
    },
    sample: {
      'shop': [
        ['shop/floor',0,600,-25,1200,1230,25],
        ['shop/roof',0,600,800,1200,1230,25],
        ['shop/back-1',0,1200,0,1200,30,400],
        ['shop/back-2',0,1200,400,1200,30,400],
        ['shop/deck-east',530,600,375,80,1170,25],
        ['shop/deck-front',365,137.5,375,250,245,25],
        ['shop/deck-landing',365,1082.5,375,250,205,25],
        ['shop/deck-west',-165,600,375,810,1170,25],
        ['shop/east-1',585,600,0,1170,30,400,90],
        ['shop/east-2',585,600,400,1170,30,400,90],
        ['shop/front',0,0,0,1200,30,400],
        ['shop/rail',230,620,400,720,10,100,90],
        ['shop/stairs',365,620,0,720,220,400,90],
        ['shop/upper-front',0,0,400,1200,30,400],
        ['shop/west-1',-585,600,0,1170,30,400,90],
        ['shop/west-2',-585,600,400,1170,30,400,90],
      ],
    },
  };

  const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
  const radians = a => a * Math.PI/180;
  const mm = x => Math.round(x * 1000)/1000;
  function angle(a) {
    a %= 360;
    return a > 180 ? a-360 : a<=-180 ? a+360 : a || 0;
  }

  // 设计轮廓以铺装顶面为基准，排除广告、女儿墙和设备外扩。
  // lot() 的首层店面占用 72 cm，counter_lot() 的每个临街面内退 74 cm。
  function envelope(key,source,sides,ref) {
    if (key==='hub') return [3920,2860,15,4000,2600,4820,0];
    if (key==='stairs') return [3505,5750,15,1440,3030,6525,-90];
    if (key==='shop') return [0,600,0,1200,1230,800,0];
    let [x,y,z,w,d,h,rotation]=ref;
    if (rotation===-90) [w,d]=[d,w];
    if (source==='rain') {
      const inset=key.startsWith('across/')?74:/^(left|right)\//.test(key)?72:0;
      for (const side of sides) {
        if (side==='W' || side==='E') {
          x+=inset*(side==='W'?-.5:.5);
          w+=inset;
        } else {
          y+=inset*(side==='S'?-.5:.5);
          d+=inset;
        }
      }
      if (inset) {z+=15;h-=15;}
    }
    const yaw=yaws[sides[0]];
    return Math.abs(yaw)===90 ? [x,y,z,d,w,h,yaw] : [x,y,z,w,d,h,yaw];
  }

  const templates=[];
  for (const [key,name,sides,use,floors,groundCm,window,bays] of lots) {
    for (const [source,all] of Object.entries(originals)) {
      if (!all[key]) continue;
      const prefix=source==='sample'?'':'rain/architecture/';
      const parts=all[key].map(([part,x,y,z,w,d,h,yaw=0])=>({id:prefix+part,pose:[x,y,z,w,d,h,yaw]}));
      const id=(source==='sample'?'sample/':source==='rain'?'rain/':'rain/blockout/')+key;
      const group=groups[key.split('/')[0]];
      const shape=envelope(key,source,sides,parts[0].pose);
      templates.push({key,id,name,group,sides,source,parts,shape,use,floors,groundCm,window,bays});
    }
  }

  // 与 live_layout.component_size / expand 的显式尺寸、厚度和底面标高优先级一致。
  function pose(o) {
    if (!o || o.kind==='city_building' || o.kind==='line') return null;
    const p=o.positionCm, s=o.sizeCm;
    if (!Array.isArray(p) || !Array.isArray(s)) return null;
    const t=o.thicknessCm, flat=o.kind==='floor'||o.kind==='platform';
    const v=[p[0],p[1],o.elevationCm??p[2],o.lengthCm??s[0],
      (!flat?t:null)??o.widthCm??s[1],(flat?t:null)??o.heightCm??s[2],o.yawDegrees??0];
    return v.every(Number.isFinite) && v[3]>0 && v[4]>0 && v[5]>0 ? v:null;
  }

  // 恢复平移、旋转和定位件本地缩放。逐个检查其余成员的姿态，不据空间邻接吸附。
  function mapping(ref,live) {
    const delta=angle(live[6]-ref[6]);
    const sx=live[3]/ref[3],sy=live[4]/ref[4],sz=live[5]/ref[5];
    const c=Math.cos(radians(ref[6])),s=Math.sin(radians(ref[6]));
    const u=Math.cos(radians(live[6])),v=Math.sin(radians(live[6]));
    return ([x,y,z,w,d,h,yaw])=>{
      const dx=x-ref[0],dy=y-ref[1];
      const a=(dx*c+dy*s)*sx,b=(dy*c-dx*s)*sy;
      const t=radians(yaw-ref[6]),ca=Math.cos(t),sa=Math.sin(t);
      return [live[0]+a*u-b*v, live[1]+a*v+b*u, live[2]+(z-ref[2])*sz,
        w*Math.hypot(ca*sx,sa*sy),d*Math.hypot(sa*sx,ca*sy),h*sz,angle(yaw+delta)].map(mm);
    };
  }
  function unlike(a,b) {
    return a.some((x,i)=>i===6?Math.abs(angle(x-b[i]))>.05:Math.abs(x-b[i])>.15);
  }

  function settings(template,size,notes) {
    const [w,d]=size;
    const h=clamp(size[2],260,850+39*600);
    if (size[2]!==h) notes.push('原高度超出可编辑范围，预览已限幅。');
    size[2]=h;
    const floors=clamp(template.floors,1+Math.max(0,Math.ceil((h-850)/600)),
                       Math.min(40,1+Math.floor((h-260)/250)));
    const n=floors-1;
    const groundCm=mm(clamp(template.groundCm,Math.max(260,h-n*600),Math.min(850,h-n*250)));
    const floorCm=n?mm((h-groundCm)/n):400;
    const round=template.key==='hub';
    const radiusCm=clamp(round?750:160,0,Math.max(0,Math.floor(Math.min(w,d)/2)-40));
    const available=w-(round?radiusCm:0);
    const bays=Math.max(1,Math.min(24,Math.floor(available/120),template.bays));
    return {use:template.use,floors,groundCm,floorCm,window:template.window,bays,
            corner:round?'round':'square',corners:round?'left':'all',radiusCm};
  }

  function detect(t,objects,duplicates) {
    const found=[],missingIds=[],adjustedIds=[],notes=[];
    for (const ref of t.parts) {
      const o=objects.get(ref.id), live=pose(o);
      if (live) found.push({ref,o,live});
      else missingIds.push(ref.id);
    }
    if (!found.length) return null;
    // 白盒第一笔也叫 shop/front，单个临街墙不能作为整栋商铺。
    if (t.source==='sample' && (found.length<3 || !found.some(f=>f.o.kind==='floor'))) return null;
    const anchor=found[0], transform=mapping(anchor.ref.pose,anchor.live);
    const bounds=transform(t.shape);
    if (!bounds.every(Number.isFinite) || bounds.slice(3,6).some(n=>n<=0)) return null;
    for (const f of found) {
      if (unlike(transform(f.ref.pose),f.live) || f.o.mirrorX) adjustedIds.push(f.ref.id);
    }
    if (missingIds.length) {
      if (missingIds.some(id=>duplicates.has(id))) notes.push('重复 ID 的构件已排除，请先核对草案。');
      notes.push('缺少 '+missingIds.length+' 件或姿态无效，'+
        (anchor.ref===t.parts[0]?'仅关联当前在场构件。':'已用现有构件估计定位。'));
    }
    if (adjustedIds.length) notes.push(adjustedIds.length+' 件相对位置或尺寸有独立调整，重建前请复核。');
    if (found.some(f=>f.o.locked)) notes.push('含锁定构件，需先解锁才能整栋修改。');
    if (t.key==='stairs') notes.push('包含外梯、平台及上部退台，重建会改变通行和碰撞。');
    if (t.key==='hub') notes.push('含 R750 入口、展厅、弧屏和两翼，重建会替换这些定制细节。');
    if (t.key==='right/prism') notes.push('原楼圆弧为局部飘窗，主体轮廓按直角提取。');
    if (t.key==='far/east_tail') notes.push('含屋顶附属结构，主体高度不含顶层设备。');
    if (t.source==='sample') notes.push('商铺含楼梯和楼板开口，重建会改变内部结构。');
    if (t.source==='blockout') notes.push('从白盒轮廓识别，窗型和层数按立面样例估算。');
    else if (t.source==='rain') notes.push('按原装配地块定位，用途、层高和窗型为近似参数。');
    if (t.sides.length>1) notes.push('多面临街，按原楼'+sideNames[t.sides[0]]+'立面设定正面。');
    const sizeCm=bounds.slice(3,6);
    const params=settings(t,sizeCm,notes);
    return {id:t.id,name:t.name,group:t.group,source:t.source,ids:found.map(f=>f.ref.id),
      anchorId:anchor.ref.id,positionCm:bounds.slice(0,3),sizeCm,yawDegrees:bounds[6],
      params,notes,missingIds,adjustedIds,overlapIds:[]};
  }

  // 法向为四条边的分离轴检验。相接的墙面和层间拼缝允许 0.2 cm 的数据舍入。
  // 这里只筛查原楼的主体包络，含圆角、凹槽、附楼的方案须另用真实多边形复核。
  function rect(b) {
    if (!Array.isArray(b?.positionCm) || !Array.isArray(b.sizeCm)) return null;
    const [x,y,z]=b.positionCm,[w,d,h]=b.sizeCm,yaw=b.yawDegrees??0;
    if (![x,y,z,w,d,h,yaw].every(Number.isFinite) || Math.min(w,d,h)<=0) return null;
    const angle=radians(yaw);
    return {x,y,z,top:z+h,w:w/2,d:d/2,c:Math.cos(angle),s:Math.sin(angle)};
  }
  function intersects(a,b) {
    const eps=.2;
    if (!a || !b || Math.min(a.top,b.top)<=Math.max(a.z,b.z)+eps) return false;
    const x=a.x-b.x,y=a.y-b.y;
    const c=Math.abs(a.c*b.c+a.s*b.s),s=Math.abs(a.c*b.s-a.s*b.c);
    return Math.abs(x*a.c+y*a.s)+eps<a.w+c*b.w+s*b.d &&
           Math.abs(y*a.c-x*a.s)+eps<a.d+c*b.d+s*b.w &&
           Math.abs(x*b.c+y*b.s)+eps<b.w+c*a.w+s*a.d &&
           Math.abs(y*b.c-x*b.s)+eps<b.d+c*a.d+s*a.w;
  }
  function overlaps(a,b) {
    return intersects(rect(a),rect(b));
  }

  function scan(components) {
    if (!Array.isArray(components)) return [];
    const objects=new Map(), duplicates=new Set();
    for (const c of components) {
      if (!c || typeof c.id!=='string') continue;
      if (objects.has(c.id)) duplicates.add(c.id);
      objects.set(c.id,c);
    }
    for (const key of duplicates) objects.delete(key);
    const result=[],owners=new Map();
    for (const template of templates) {
      const b=detect(template,objects,duplicates);
      if (!b) continue;
      const previous=owners.get(template.key);
      if (previous) {
        const note='同栋白盒和精细件同时存在，请勿叠加。';
        previous.notes.push(note);
        b.notes.push(note);
      }
      owners.set(template.key,b);
      result.push(b);
    }
    const boxes=result.map(rect);
    for (let i=0;i<result.length;i++) {
      const names=[];
      for (let j=0;j<result.length;j++) {
        if (i===j || result[i].source!==result[j].source || !intersects(boxes[i],boxes[j])) continue;
        result[i].overlapIds.push(result[j].id);
        names.push(result[j].name);
      }
      if (names.length) result[i].notes.unshift('主体包络可能与'+names.slice(0,3).join('、')+
        (names.length>3?'等 '+names.length+' 栋楼':'')+'重叠，请核对。');
    }
    return result;
  }

  const api=Object.freeze({scan,overlaps});
  if (typeof window!=='undefined') window.CityCatalog=api;
  if (typeof module!=='undefined' && module.exports) module.exports=api;
})();
