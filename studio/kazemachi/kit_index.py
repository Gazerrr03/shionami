"""Collection-level adapters over the same mesh and instance pack as the city.

The source transform of an assembly is reversible. Its child transforms are in
metres relative to the shop threshold, site entrance, or the vehicle rig.
"""
from collections import Counter, defaultdict
from math import cos, sin, pi
from uuid import uuid5, NAMESPACE_URL
import json

import numpy as np
from kit import WORK
from edition import location
DATA = location()

ASSETS = WORK / 'release' / 'Kazemachi-Kits'
PREVIEWS = WORK / 'kit-proofs' / (json.loads((DATA/'map.json').read_text())['revision'][:16]
    if (DATA/'map.json').is_file() else 'scratch')
GROUPS = dict(A='住宅', B='街边店铺', C='社区服务', D='公共场地', E='室内陈设',
              F='街道与摊位', G='花木', H='车船', I='夏祭与夜店', J='街猫',
              K='纪念物', L='橱窗', M='檐下与阳台', N='屋里', O='水车与河原',
              P='里巷与外墙', Q='石阶路标', R='坂道小景', S='海岸与离岛', T='水生动物',
              U='海滨花草', V='成段坡道', W='西岬手艺', X='七夕通り', Y='街边陈列', Z='玄关与窗边')
PIVOTS = dict(A='门前地面', B='门前地面', C='门前地面', D='场地入口', E='标准房中心',
              F='构件原点', G='根部', H='载具枢轴', I='棚架地心或陈列台', J='落脚处',
              K='书架承板', L='前窗内侧地面', M='安装点', N='楼层地面或挂点', O='水轮轴心、组件底面或水面',
              P='安装点', Q='立柱或井盖底部', R='基座或左侧支柱', S='布景基准面',
              T='身体枢轴', U='根部', V='坡脚中央', W='工房基准或器物底部',
              X='拱廊中线或花球中心', Y='店头地面', Z='门槛或窗台')
ALLEY = dict(cap='瓦檐', drain='落水管', screen='木格窗', vine='沿墙花架', heater='热水器',
             meter='表箱', slate='海鼠壁', shutter='百叶窗', crest='山墙装饰', vent='排气罩', niche='壁龛')
CASES = dict(noodles='拉面与荞麦', lunch='便当', kissaten='布丁与奶油苏打', teahouse='茶器与点心',
             garden='陶罐与鲜花', culture='文具与书刊', delivery='包裹', health='药房与诊所',
             craft='皮具与画笔', civic='町内报', tailor='裁缝衣料')
FRONT = dict(shade='竹帘', bird='鸟屋', vine='牵牛花架', wash='晾晒', pots='阳台盆花', chime='玄关门铃',
             study='书桌与窗帘', door='玄关', kitchen='餐桌', memory='留言板')
TREES = dict(sakura='樱花', somei='染井吉野', keyaki='榉树', aoba='青叶', lemon='柑橘',
             pine='松', cypress='扁柏', willow='垂柳', maple='枫')
FIXTURES = dict(mirror='道路反光镜', pole='电线杆', lamp='路灯', bench='木长椅', stop='站牌',
                shelter='候车亭', mail='邮筒', drain='排水篦', manhole='井盖', menu='菜单立牌',
                poster='张贴栏', bike='自行车', drink='自动贩卖机', market='蔬果摊',
                wind='风铃摊', plants='花店门前', book='书摊', catch='鲜鱼箱')
WORKPLACES = dict(journalist='记者', baker='烘焙', nurse='护理', teacher='教师', camera='摄影',
                  angler='垂钓', cyclist='自行车', carver='雕刻', cook='料理', gardener='园艺',
                  artist='绘画', family='家庭', florist='花艺', musician='乐器', reader='阅读',
                  student='学生', tailor='裁缝', tea='茶道')
SHOPS = dict(barber='理发店', craft='作坊', restaurant='食堂', flowers='花店', cafe='咖啡馆', market='杂货店',
             hotel='旅店', service='办事大厅', library='书屋', music='乐器店', clinic='诊所',
             laundry='洗衣店', tatami='和室', gallery='展廊', school='教室')
FLEET = {'service-0':'海线巴士', 'service-3':'本町巴士', 'service-7':'山手巴士',
         'service-5':'社区接驳车', 'shiosai-106':'汐風電鉄 106', 'liner':'渡轮',
         'race-0-0':'白帆', 'race-0-1':'帆船', 'ropeway-sea':'雲路缆车'}


def catalog_id(key):
    return str(uuid5(NAMESPACE_URL, 'kazemachi/collections/' + key))


def rot(a):
    c,s = cos(a),sin(a)
    return np.array(((c,-s,0),(s,c,0),(0,0,1.)))


def local(r, pivot):
    tag,x,y,z,a,sx,sy,sz,layer,_,joint = r
    px,py,pz,b = pivot
    q = rot(-b) @ (x-px,y-py,z-pz)
    return [tag, *[round(float(v),6) for v in q], round(a-b,7), sx,sy,sz,layer,joint]


def choose(houses):
    # Cover the facade library and the mix of uses. Only duplicate a facade
    # if necessary to keep a rarer trade, or one of the eighteen home ateliers.
    bykit = defaultdict(list)
    options = defaultdict(list)
    for h in houses:
        bykit[h['kit']].append(h)
        options[h['use'],h['work']].append(h)
    def score(h):
        w,d = h['dims']
        return (0 if h['id']=='west-316' else 1, abs(w-8.64)+abs(d-9.36),h['id'])
    used = {}
    def assign(work,seen):
        for row in sorted(options[work],key=score):
            k = row['kit']
            if k in seen:
                continue
            seen.add(k)
            if k not in used or assign((used[k]['use'],used[k]['work']),seen):
                used[k] = row
                return True
        return False
    extra = []
    for key in sorted(options,key=lambda k:len(options[k])):
        if not assign(key,set()):
            extra.append(min(options[key],key=score))
    for key,items in bykit.items():
        used.setdefault(key,min(items,key=score))
    result = list(used.values())+extra
    if not any(q['id']=='west-316' for q in result):
        result.append(next(q for q in houses if q['id']=='west-316'))
    for h in houses:
        if h['id']=='04N565-1' and h not in result:result.append(h)
    assert {q['kit'] for q in result} == set(bykit)
    assert {(q['use'],q['work']) for q in result} == set(options)
    return sorted(result,key=lambda q:(q['kit'],q['id']))


def catalogue(world, revision):
    groups = defaultdict(list)
    actors = defaultdict(list)
    meshes = world['meshes']
    for r in world['instances']:
        groups[r[9]].append(r)
        actors[r[10].split('#')[0]].append(r)
    number = Counter()
    assets = []

    def add(shelf,title,source,parts,anchor=(0,0,0,0),**meta):
        assert parts, (title,source)
        number[shelf]+=1
        code=f'{shelf}{number[shelf]:02d}'
        local_parts=[local(r,anchor) for r in parts]
        lo,hi = np.full(3,np.inf),np.full(3,-np.inf)
        triangles = 0
        for key,x,y,z,a,sx,sy,sz,_,_ in local_parts:
            _,_,_,count,box = meshes[key]
            triangles += count
            M=rot(a)*np.array([sx,sy,sz])
            p,q=np.array(box).reshape(2,3)
            center = M@((p+q)*.5) + [x,y,z]
            extent = np.abs(M)@((q-p)*.5)
            lo = np.minimum(lo,center-extent)
            hi = np.maximum(hi,center+extent)
        bounds = np.r_[lo,hi].round(5).tolist()
        assets.append(dict(code=code,title=title,source=source,category=shelf,origin=anchor,
                           bounds=bounds,faces=triangles,parts=local_parts,**meta))

    def single(shelf,title,key,layer,**meta):
        add(shelf,title,key,[[key,0,0,0,0,1,1,1,layer,'','']],**meta)

    visiting={q['id']:q for q in world.get('serviceRooms',[])}
    for h in choose(world['houses']):
        tag = h['kit'].split('/')[1]
        items = [r for r in groups[h['id']] if r[8] in
                 ('shell','covers','trim','ridge','sign','doors','furniture','props','craft','petals')
                 and not r[0].startswith(('neko-', 'fall/', 'person/'))]
        add({'home':'A','shop':'B','civic':'C'}[tag],h['name'],h['id'],items,(*h['door'],h['yaw']),
            use=h['use'], job=h['work'], levels=h['levels'], lot=h['dims'], kit=h['kit'], town=h['district'],
            **({'visit':h['id'],'walk':visiting[h['id']]['title']} if h['id'] in visiting else {}))

    seen=set()
    for p in world['precincts']:
        key=p['kind']
        if key in seen and key!='cable':continue
        seen.add(key)
        tag=p['id'] if key!='cable' else ('pier' if '白砂' in p['name'] else 'summit')
        # Pick one planting LOD. Full-resolution standalone trees are on shelf G.
        parts = [v for v in groups[tag] if v[8] in ('landmark','craft','props','street','medium','garden','furniture','doors')
                 and not v[0].startswith(('neko-','person/'))]
        if key=='mill':
            parts=list(groups[tag])
        if key=='ford':
            parts=[r for r in world['instances'] if r[0].startswith(('seseragi/','kawara/'))]
            parts.extend(r for r in groups[tag] if not r[0].startswith('kawara/'))
        if key in ('matsuri','yagura','hanabi'):
            parts=[r for r in groups[tag] if r[8]!='people']
            if key=='matsuri':
                parts.extend(r for k,records in groups.items() if k.startswith('stall-') for r in records)
        add('D',p['name'],p['id'],parts,(*p['front'],p['yaw']),use=key)

    samples = {}
    for v in world['instances']:
        samples.setdefault(v[0],v)
    for key in sorted(meshes):
        title = key.split('/')[-1]
        base = title.rstrip('0123456789')
        if key.startswith(('life/', 'case/', 'facade/', 'street-name/')):
            if key not in samples: continue
            r = samples[key]
            address = r[9]
            if key.startswith('life/object/'):
                group = 'K'
                info = world['keepsakes'][address]
                title = info['label']+'・'+info['title']
            elif key.startswith('case/'):
                group = 'L'
                title = CASES[title]
            elif key.startswith('street-name/'):
                group = 'M'
                # Keep the sign itself searchable in the field guide.
                title = '路牌・'+world['streetNames'][title]
            else:
                group = 'N' if key.startswith('life/') else 'M'
                title = FRONT[key.split('/')[1]]+' '+str(int(title)+1)
            single(group,title,key,r[8],example=address,exampleTransform=r[1:8])
        elif key.startswith('rooms/') and title in WORKPLACES:
            single('E',WORKPLACES[title],key,'furniture')
        elif key.startswith('fitting/alcove') and key in samples:
            name=('渔家','缘侧','通铺','家事','坡道','平屋','工房','海风')[int(key[-1])]
            single('N',name+' · 小壁龛',key,'furniture',example=samples[key][9],exampleTransform=samples[key][1:8])
        elif key.startswith(('fitting/','water/','panel/','backroom/')) and key in samples:
            label={'galley0':'紧凑厨房','galley1':'双人厨房','storage':'衣柜','chest':'窗下矮箪笥','washer':'洗衣机',
                'compact':'小洗面台','wc':'坐便器','shower':'淋浴','wash':'洗面台','tub':'浴缸',
                'lavatory':'后勤卫生间'}
            if key.startswith('panel/'):caption={'wc':'厕所','wash':'洗面间','veranda':'阳台','bed':'卧室'}[title]+' · 移门'
            elif title.startswith('rest'):caption=('单床' if title[4]=='1' else '宽床')+(' · 和式' if title[-1]=='1' else ' · 洋式')
            else:caption=label[title]
            single('E',caption,key,'furniture')
        elif key.startswith('rooms/store-') and key in samples:
            single('E',SHOPS[title[6:]],key,'furniture')
        elif key.startswith('rooms/family-') and key.endswith('-0') and key in samples:
            single('E','住居 · '+title.split('-')[1]+' 层',key,'furniture')
        elif key.startswith(('prop/','goods/')):
            single('F',FIXTURES[base]+title[len(base):],key,'street')
        elif key.startswith('tree/') and key.count('/')==1:
            single('G',TREES[title],key,'trees')
        elif key.startswith(('pot/','bush/')) and int(title) in (0,3,6,9,12,15):
            single('G',('盆栽 ' if key.startswith('pot/') else '灌木 ')+title,key,'garden')

    # Append the new plants after the existing G numbers, preserving kit links.
    plants = [k for k in meshes if k.startswith('tree/') and k.count('/') == 2
              and k.rstrip('0123456789').endswith(('/niwa','/tsubo'))]
    for key in sorted(plants, key=lambda k:(k[-1].isdigit(), k)):
        _,species,form = key.split('/')
        name = '坪庭' if form.startswith('tsubo') else '庭园'
        single('G', TREES[species]+' · '+name+form.removeprefix('niwa').removeprefix('tsubo'), key, 'trees')

    rigs={a['id']:a for a in world['actors']}
    for who,title in FLEET.items():
        parts=[r for r in actors[who] if not r[0].startswith('person/') and r[0] not in {'boat/wake','boat/spray'}]
        add('H',title,who,parts,rigs[who]['base'],use=rigs[who]['kind'])
    for item in world['neighbours']:
        key = 'neko-'+str(item['id'])
        parts=[r for r in world['instances'] if r[0]==key or r[0].startswith(key+'/')]
        main=next(r for r in parts if r[0]==key)
        add('J',item['name'],key,parts,main[1:5],town=item['place'])

    # Street-facing equipment and small installations share a mount with
    # the built objects. Always give a real instance, even for a repeated trim.
    for key,r in sorted(samples.items()):
        if key.startswith('roji/'):
            _,typ,variation=key.split('/')
            single('P',ALLEY[typ]+' '+str(int(variation)+1),key,r[8],
                   example=r[9],exampleTransform=r[1:8])
        elif key.startswith(('tide/dune/', 'tide/hamayu/')):
            name='滨木绵' if key.startswith('tide/hamayu/') else '海岸草丛'
            single('U',name+' '+str(int(key.split('/')[2])+1),key,r[8],
                   view='hamayu' if name=='滨木绵' else 'cliff')
        elif key.startswith('waterlife/'):
            tag=key.split('/')[1]
            family=tag.rstrip('0123456789')
            if family=='turtle':
                add('T','海龟',key,actors[r[10]],r[1:5],view='okishima')
                continue
            if family.startswith('fin'):continue
            name,view=dict(fish=('海草床游鱼','amamo'),jelly=('水母','kurage'))[family]
            single('T',name+' '+tag[len(family):],key,r[8],view=view)
        elif key.startswith('stair/kingyo/goldfish'):
            single('T','金鱼 '+key[-1],key,r[8],visit='stair-kingyo')

    def unit(shelf, title, main, components, **meta):
        anchor=samples[main][1:5]
        add(shelf,title,main,components,anchor,**meta)

    for item in world.get('stairs',[]):
        site=item['id']
        tag=site.split('-')[1]
        prefix='stair/'+tag+'/'
        rows=groups[site]
        label=item.get('name',item['title'])
        for part,title in (('arm','搪瓷臂牌'),('inlay','彩釉井盖')):
            key=prefix+part
            r=samples[key]
            single('Q',label+'・'+title,key,r[8],visit=site)
        def setting(name,primary,*extra):
            main=prefix+primary
            parts=[v for v in rows if v[0]==main or v[0].startswith(tuple(prefix+q for q in extra))]
            if tag=='furin':parts.extend(v for v in rows if v[10].startswith('chime-furin-3-'))
            unit('R',name,main,parts,visit=site)
        if tag in ('lemon','mikan'):setting(item['title'],'fruit')
        if tag=='kingyo':
            setting(item['title'],'porcelain','pool-surface','goldfish')
            setting('金鱼灯串','line0')
        if tag in ('sakura','furin','hoshi'):setting(item['title'],'line3')
        if tag=='kumo':setting(item['title'],'display','wheel')
        if tag=='hon':
            setting('粉笔跳格子','chalk')
            setting(item['title'],'library')
        prop=dict(misaki='scope',yu='basin',sanju='jizo',tsuki='usagi',kamome='gulls')
        if tag in prop:setting(item['title'],prop[tag])
        if 'lane' in item:
            # A complete flight preserves the world-space curvature of each
            # tread and its two coping walls in a portable foot-of-stair basis.
            stem='%s/%s'%tuple(item['lane'])
            main='link/'+stem
            parts=[samples[k+'/'+stem] for k in ('link','edge','ledge')]
            parts.extend(rows)
            origin=(*item['path'][0],samples[prefix+'arm'][4])
            add('V',label,main,parts,origin,visit=site,use=item['title'])

    def island(title,view,zone,*pieces,swimmers='',at=None):
        keys=['tide/'+zone+'/'+q for q in pieces]
        rows=[samples[k] for k in keys]
        if swimmers:rows.extend(r for r in groups['oki'] if r[10].startswith(swimmers))
        # Re-centre the school display cases for direct snapping to a floor.
        anchor=rows[0][1:5] if at is None else at
        add('S',title,keys[0],rows,anchor,view=view)

    if 'tide/oki/school' in meshes:
        island('風待港・上船栈桥','minato','minato','queue')
        island('离岛渡口与折返坡道','okishima','oki','landing')
        island('海洋学校・前院','okishima','oki','courtyard')
        island('海洋学校・木造校舍','okishima','oki','school','sashes','belfry','register')
        island('露天海龟池','okishima','oki','pool-surface','submerged-pool',
               swimmers='caretta',at=[72.6,-543.8,2.623,pi])
        island('海草床观察窗','amamo','oki','window-meadow','submerged-meadow',
               swimmers='shoal',at=[75.2,-561.45,6.266,pi])
        island('水母教室','kurage','oki','laboratory','window-jelly0','window-jelly1',
               'submerged-jelly0','submerged-jelly1',swimmers='moon',at=[96.3,-557.84,6.266,pi])
    if 'tide/beacon/helix' in meshes:
        island('还愿栈桥与风铃塔','homebell','return','bell-pier','ribbons')
        island('观测台与罗盘','cliff','beacon','battery','rose')
        island('灯塔・七十二级螺旋楼梯','lens','beacon','helix','hobnails')
        island('灯塔・回转透镜室','lens','beacon','lantern','copper','fresnel')
        island('冲之濑灯塔','lens','beacon','daymark','helix','hobnails','baluster',
               'lantern','copper','fresnel')
        island('滨木绵花台','hamayu','trail','meadow-deck','meadow-slats',at=[74.,-656.,8.,0.])

    if 'ashiyu/hall' in samples:
        for key,r in sorted(samples.items()):
            if key.startswith('hiyori/glass'):
                single('W','日和硝子・手吹器 '+str(int(key[-1])+1),key,r[8],view='kobo')
            elif key.startswith('bloom/'):
                f=key.split('/')[1]
                label=dict(cherry='樱花',camellia='山茶',may='皋月杜鹃')[f[:-1]]
                single('U',label+' '+str(int(f[-1])+1),key,r[8],view='madobe')
            elif key.startswith('suikin/koi'):
                single('T','潮見庭・锦鲤 '+str(int(key[-1])+1),key,r[8],view='mizuniwa')
        def west(label,keys,view):
            unit('W',label,keys[0],[samples[k] for k in keys],view=view)
        west('硝子の湯・木构屋盖',['ashiyu/roof','ashiyu/ceramic'],'shionoyu')
        west('硝子の湯・窗格',['ashiyu/lattice','ashiyu/gallery'],'akari')
        west('足汤木凳',['shiomi/seat'],'akari')
        west('日和硝子・作业台',['hiyori/bench'],'kobo')
        west('凪・檐下陈列',['nagi/natsumachi'],'madobe')
        unit('W','凪・庭木与落花','nagi/limbs',
             [r for r in groups['west-316'] if r[0] in ('nagi/limbs','nagi/petals') or r[0].startswith('bloom/')],
             view='madobe')
    if 'shioji/frame' in samples:
        # The two sides of the end clocks are separate dial hands already
        # present in the town. Select only the twelve on this roof.
        r=samples['shioji/frame']
        end=[v for v in world['instances'] if v[0].startswith('clock-')
             and abs(v[1]-r[1])<29 and abs(v[2]-r[2])<6 and 5.2<v[3]-r[3]<6.5]
        assert len(end)==12
        components=[samples['shioji/'+n] for n in ('frame','rivets','roof')]+end
        unit('X','銀座・玻璃拱廊与钟','shioji/frame',components,view='tokei')
        unit('X','銀座・青海波拼花','shioji/paving',[samples['shioji/paving']],view='tanabata')
        full=components+[samples['shioji/bamboo'],samples['shioji/paving']]
        full.extend(r for r in world['instances'] if r[0].startswith('tanabata/'))
        unit('X','銀座・七夕盛装','shioji/frame',full,view='tanabata')
        for i,name in enumerate(('海の分校','風待漁協','青藍書房','潮見庭','東花見会','音楽教室','風待灯台','月待坂')):
            parts=[samples['tanabata/'+n+str(i)] for n in ('kusudama','bonbori','streamer')]
            unit('X',name+'・七夕飾り',parts[0][0],parts,view='tanabata')
        unit('Y','風待楽器・街角钢琴','shioji/piano',
             [v for v in groups['01N349-2'] if v[0].startswith('shioji/')],view='pianola')
        displays = dict(book='古书', camera='双镜头相机', fish='水产', fruit='波子汽水', grocer='蔬菜',
                        hardware='五金', music='留声机', pottery='陶器', record='唱片', stationery='文具',
                        sushi='寿司', tea='茶叶与点心')
        for key,r in sorted(samples.items()):
            if not key.startswith('mise/'):continue
            base=key[5:]
            title=displays[base.removeprefix('entrance-')]
            name=title+('・门面' if base.startswith('entrance-') else '・店外陈列')
            single('Y',name,key,r[8],example=r[9],exampleTransform=r[1:8])

    if 'joinery/panel0' in samples:
        doors=('千本格','疏棂','菱格','圆窗麻叶','阶梯纹','雪见')
        houses={h['id']:h for h in world['houses']}
        for k in range(12):
            key='joinery/panel'+str(k)
            r=samples[key]
            h=houses[r[9]]
            label=doors[k%6]+(' 甲' if k<6 else ' 乙')
            single('Z',label+'・引门',key,r[8],example=r[9],exampleTransform=r[1:8])
            parts=[a for a in groups[h['id']] if a[0].startswith(('address/','joinery/panel','joinery/track-doma','facade/chime/'))]
            add('Z',h['name']+'・玄关',h['id'],parts,(*h['door'],h['yaw']),example=r[9],
                exampleTransform=[*h['door'],h['yaw'],1.,1.,1.])
        for key,title in [('joinery/veranda-frame','露台・双引门'),('joinery/track-shop','店铺・左引门'),
                          ('joinery/track-right','车库・右引门')]:
            if key not in samples:continue
            frame=samples[key]
            lot=frame[9]
            if key=='joinery/veranda-frame':
                leaves=[r for r in groups[lot] if r[0]=='panel/veranda' and abs(r[3]-frame[3])<.01]
                assert len(leaves)==2
            else:
                leaves=[r for r in groups[lot] if r[8]=='doors' and r[10].startswith('slide')]
                assert len(leaves)==1
            add('Z',title,lot,[frame,*leaves],frame[1:5],example=lot,exampleTransform=[*frame[1:5],1.,1.,1.])
        label=('春花','庭花','杜鹃','白花','睡莲','莲钵','渔网浮球','旧书','陶瓶','釉彩小瓶')
        for key,r in sorted(samples.items()):
            if not key.startswith('mado/'):continue
            name=key[5:-1]
            idx=int(key[-1])
            title=label[idx] if name=='sill' else dict(screen='窗格',rail='护栏',cloth='短帘')[name]+' '+str(idx+1)
            single('Z','窗台・'+title,key,r[8],example=r[9],exampleTransform=r[1:8])

    if 'matsuri/entry' in samples:
        from yatai_menu import STANDS, SHELF
        for tag,title,*_ in STANDS:
            poses=groups['stall-'+tag]
            aim='koori' if tag=='koori' else 'matsuri'
            r=samples['yatai/'+tag]
            add('I','夜店・'+title,r[0],poses,r[1:5],view=aim)
            items=[samples['yatai/'+s+'-'+tag] for s in ('wares','finish')]
            add('I','陈列・'+title,items[0][0],items,[r[1],r[2],r[3]+SHELF,r[4]],view=aim)
        for k,title in enumerate(('和纸','朱红','橘黄','海棠','水绿')):
            single('I','提灯・'+title,'matsuri/chochin'+str(k),'flags',view='yomise')
        single('I','浜太鼓','matsuri/taiko','detail',view='yagura')
        for k in range(4):
            single('I','白砂・躺椅 '+str(k+1),'shirasuna/daybed'+str(k),'street',view='hanabi')
        frame=[samples['matsuri/'+tag] for tag in ('entry','kangaku')]
        add('I','夏祭门架',frame[0][0],frame,frame[0][1:5],view='matsuri')
    if 'suisha/mizuwa' in samples:
        for title,name in [('三十六斗水轮','mizuwa'),('搗き杵','kine'),('稻草俵','bale'),
                           ('白米筛','rice'),('大麦筛','wheat')]:
            key='suisha/'+name
            single('O',title,key,samples[key][8],view='tobiishi' if name=='mizuwa' else 'usu')
        for i in range(8):
            single('O',('花菖蒲' if i<6 else '溪草')+' '+str(i+1),'kawara/shobu'+str(i),'garden',view='hotaru')
        for i in range(6):
            single('O','睡莲 '+str(i+1),'kawara/lily'+str(i),'garden',view='hotaru')
    return dict(revision=revision,groups=GROUPS,pivots=PIVOTS,assets=assets)


def index():
    return catalogue(json.loads((DATA/'world.json').read_text()), json.loads((DATA/'map.json').read_text())['revision'])


if __name__ == '__main__':
    book=index()
    print(Counter(asset['category'] for asset in book['assets']))
    print(len(book['assets']),'collections,',sum(len(a['parts']) for a in book['assets']),'objects')
    print('Largest',sorted((a['faces'],a['title']) for a in book['assets'])[-5:])
    print('Widest',sorted((round(max(np.subtract(a['bounds'][3:],a['bounds'][:3])),1),a['title']) for a in book['assets'])[-5:])
