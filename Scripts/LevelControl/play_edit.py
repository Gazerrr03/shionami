"""同一局内的关卡编辑。独立于 UE 的意图校验、局部计划、回执和持久化。"""
import math
import os
import re
import shutil
import time

import layout_state as state
import level_follow
import live_layout as ll
from layout_audit import InstanceIndex


def cm(token, unit):
    if re.fullmatch(r'[零〇一二两三四五六七八九十百]+', token):
        n = digit = 0
        for ch in token:
            if ch in '十百':
                n += (digit or 1)*(100 if ch == '百' else 10)
                digit = 0
            else:
                digit = '零一二三四五六七八九'.index(ch.replace('两','二').replace('〇','零'))
        token = n+digit
    return round(float(token)*(100 if unit in ('米','m') else 1), 2)


def intent(text):
    """只自动执行完整、明确的指令。条件句、疑问或多项要求交还对话。"""
    s = re.sub(r'[\s。，,.！!]+$', '', text.strip().lower()).replace(' ', '')
    s = re.sub(r'^(?:请|帮我|麻烦|请帮我)+', '', s)
    if re.fullmatch(r'(?:撤销|撤回|取消)(?:上一次|上一步|刚才那次|刚刚的修改|刚才的修改|上一笔)?', s):
        return {'action':'undo'}
    num = r'([0-9]+(?:\.[0-9]+)?|[零〇一二两三四五六七八九十百]+)(厘米|公分|米|cm|m)'
    prefix = r'(?:把|将)?(?:(?:我)?(?:前面|面前|眼前|这里|这儿|这个|这段|这扇|这道|这个地方|当前|选中|选择|那个|那扇|那段)的?)*'
    m = re.fullmatch(prefix+r'(?:门洞|门|通道)?(?:再)?(?:加宽|拓宽|宽|拉宽|扩宽|调宽)(到|至)?'+num, s)
    if m:
        return {'action':'door','absolute':bool(m[1]),'width':cm(m[2],m[3])}
    m = re.fullmatch(prefix+r'(?:楼梯|台阶|阶梯)?(?:改成|换成|变成|改为|替换成|换为)(?:一个|一条|一段)?(?:宽度?|净宽)?'+num+r'宽?的?(?:斜坡|坡道)', s)
    if m:
        return {'action':'ramp','width':cm(m[1],m[2])}
    m = re.fullmatch(r'(?:坡还是陡[，,]?)?'+prefix+r'(?:坡道|斜坡)?(?:再)?(?:往前|向前)?(?:延长|加长)'+num,s)
    if m:
        return {'action':'extend','length':cm(m[1],m[2])}
    raise ValueError('请明确说出目标和尺寸，例如“门加宽三十厘米”“楼梯换成两米宽的坡道”或“撤回”。')


def proposed(c, op, body):
    kind = c['kind']
    if c.get('locked') or any(c.get(k) for k in ('generatedBy','refinement','kit','excludedPartIds','moduleCm','planFootprintsCm','materialPath')):
        raise ValueError('锁定、套件或手工精修对象请先在工作台处理。')
    if c.get('collision') is False:
        raise ValueError('现场仅修改有碰撞的白盒。')
    out = dict(c)
    l,w,h = ll.component_size(c)
    diameter = 2*body['radiusCm']+10
    if op['action']=='door' and kind in ('wall','door_wall') and 'openings' in c:
        doors=[d for d in c['openings'] if d['kind']=='door']
        if len(doors)!=1:
            raise ValueError('请选择仅有一个门洞的直墙。')
        door=doors[0]
        n=op['width']+(0 if op['absolute'] else door['widthCm'])
        if n<diameter or door['heightCm']<body['heightCm']+5 or door.get('sillCm'):
            raise ValueError('门洞净空不足。')
        out['openings']=[dict(d,widthCm=n) if d is door else d for d in c['openings']]
    elif op['action']=='door' and kind=='door_wall':
        n = op['width'] + (0 if op['absolute'] else c.get('openingWidthCm',320))
        if not diameter <= n <= l-10 or c.get('openingHeightCm',300) < body['heightCm']+5:
            raise ValueError('墙垛或角色净空不足。')
        out.update(openingWidthCm=n)
    elif (op['action']=='ramp' and kind=='stairs') or (op['action']=='extend' and kind=='ramp'):
        extra = op.get('length',0)
        w = op.get('width',w)
        if not diameter <= w <= 2000 or extra>2000 or math.degrees(math.atan2(h,l+extra)) > min(40,body.get('walkAngle',40)):
            raise ValueError('坡度、延长量或可用宽度不合适。')
        # 固定上端平台，向下端放长斜面，不在平台与坡顶之间制造缝隙。
        yaw = math.radians(c.get('yawDegrees',0))
        x,y,z = c.get('positionCm',[0,0,0])
        for k in ('widthCm','heightCm','lengthCm','stepCount'):
            out.pop(k,None)
        out.update(kind='ramp',sizeCm=[l+extra,w,h],positionCm=[x-extra*math.cos(yaw)/2,y-extra*math.sin(yaw)/2,z])
    else:
        raise ValueError('指向的构件类型与需求不符，请对准门洞、楼梯或坡道。')
    if out == c:
        raise ValueError('目标尺寸已经满足。')
    return out


def enqueue(req, text, target, op_id, revision, who, anchor=None):
    if not re.fullmatch('[a-zA-Z0-9_-]{8,64}',op_id) or not isinstance(text,str) or not 0<len(text)<=160:
        raise ValueError('无效的现场指令。')
    intent(text)
    path = ll.ROOT/'Playtest'/'edit.json'
    with state.write_lock('play-queue'):
        prior = ll.read_json(path,{})
        if prior.get('opId')==op_id and prior.get('id')==req['id']:
            return prior
        history = ll.read_json(path.with_name('result.json'),{})
        if (prior.get('id')==req['id'] and prior.get('opId')!=history.get('opId')
                and time.time()-prior['at']<12):
            raise ValueError('上一笔还在执行。')
        item = dict(id=req['id'],scope=req['scope'],draftId=req['draftId'],revision=revision,
                    at=time.time(),opId=op_id,target=target,text=text,source=who,anchor=anchor)
        ll.atomic(path,item)
        return item


def valid(req, item):
    info = level_follow.current()
    if (info['package']!=level_follow.DEFAULT or info['scope']!=item.get('scope') or req.get('stop')
            or item.get('id')!=req.get('id') or req['scope']!=item['scope'] or not req.get('live')
            or not 0<=time.time()-item['at']<12):
        raise ValueError('当前关卡、会话或指令已失效。')


def plan(item, body):
    d = ll.read_json(ll.ROOT/'draft.json',{})
    if (d.get('draftId')!=item['draftId'] or d['revision']<item['revision'] or d.get('preview')
            or item['opId'] in d['operations']):
        raise ValueError('指令重复、草案已更新或仍有预览。请重新发出指令。')
    state.verify(d['base'])
    scene = ll.read_json(ll.SCENE,{})
    effective, moves = ll.apply_placement_edits(scene)
    if any(m['status']=='conflict' for m in moves):
        raise ValueError('请先处理手工位移冲突。')
    op = intent(item['text'])
    history = [x for x in d.get('playEdits',[]) if x['run']==item['id']]
    last = history[-1] if history else None
    undo = op['action']=='undo'
    if undo and not last:
        raise ValueError('本局没有可撤回的操作。')
    key = last['after']['id'] if undo else item['target']
    if not key and last and re.search('再|延长|加长',item['text']):
        key = last['after']['id']
    old = next((c for c in effective['components'] if c['id']==key),None)
    target_version=d['versions'].get(key,0)
    if (not old or old!=d['objects'].get(key) or old.get('locked') or target_version>item['revision']
            or (undo and (old!=last['after'] or target_version!=last['version']))):
        raise ValueError('请指向已同步的可编辑对象。锁定或另行修改的对象受到保护。')
    if any(m['id']==key for m in moves):
        raise ValueError('目标包含手工位移，请先在工作台合入。')
    new = history.pop()['before'] if undo else proposed(old,op,body)
    if not undo:
        history.append(dict(run=item['id'],opId=item['opId'],before=old,after=new,version=d['revision']+1))
    else:
        previous=next((h for h in reversed(history) if h['after']['id']==key),None)
        if previous and previous['after']==new:
            previous['version']=d['revision']+1
    command = ll.read_json(ll.COMMAND,{})
    receipt = ll.read_json(ll.RECEIPT,{})
    if command.get('preview') is not False or command['requestId']!=receipt.get('requestId') or command['sequence']!=receipt.get('sequence'):
        raise ValueError('当前场景尚未收到匹配的实体回执。')
    before = [p for p in command['parts'] if p.get('componentId')==key]
    if before!=ll.compile_scene({'components':[old]})['parts']:
        raise ValueError('目标几何与上一次同步不一致。')
    preview = ll.compile_scene({'components':[new]},True)
    batch = ll.compile_scene({'components':[new]})
    seq = (command['sequence']+1)%2000000000
    preview.update(requestId=item['opId']+'-preview',sequence=seq,screenshotCommand='')
    batch.update(requestId=item['opId'],sequence=(seq+1)%2000000000,screenshotCommand='')
    if not before or not batch['parts'] or len(batch['parts'])>512:
        raise ValueError('单次修改过大或没有实体。')
    origin = command['parts'].index(before[0])
    if command['parts'][origin:origin+len(before)]!=before:
        raise ValueError('目标实体顺序异常。')
    merged = dict(command,sequence=batch['sequence'],requestId=batch['requestId'],
                  parts=command['parts'][:origin]+batch['parts']+command['parts'][origin+len(before):])
    for k in ('placementOriginsCm','placementSizesCm'):
        merged[k] = {**command.get(k,{}), **batch[k]}
    d['revision']+=1
    d['versions'][key]=d['revision']
    d['objects'][key]=new
    d.update(operations=[*d['operations'][-511:],item['opId']],playEdits=history[-40:])
    # 现场指令的反向操作只能走相同回执通道，旧草案历史不得覆盖新实体。
    for stack in ('undo','redo'):
        d[stack]=[row for row in d[stack] if key not in row.get('remove',[]) and
                  not any(c['id']==key for c in row.get('put',[]))]
    scene.update(components=[new if c['id']==key else c for c in scene['components']],layoutRevision=item['opId'])
    return dict(draft=d,scene=scene,old=old,new=new,undo=undo,command=command,preview=preview,batch=batch,
                start=origin,count=len(before),merged=merged)


def verify_proof(expected, proof):
    if (any(expected[k]!=proof.get(k) for k in ('sequence','requestId','preview')) or
            [x['id'] for x in expected['parts']]!=[x.get('id') for x in proof.get('parts',[])]):
        raise RuntimeError('本次蓝图回执不匹配。')


def recover():
    """写入中断时恢复同一批文件的原始字节，保留草案的哈希版本。调用方持有写锁。"""
    root = ll.ROOT/'Playtest'/'rollback'
    marker = root/'pending.json'
    if marker.exists():
        for name, existed in ll.read_json(marker,{}).items():
            if name not in FILES:
                raise ValueError('现场操作恢复记录无效。')
            target = ll.ROOT/name
            if existed:
                shutil.copyfile(root/name,root/'restore.tmp')
                os.replace(root/'restore.tmp',target)
            else:
                target.unlink(missing_ok=True)
        marker.unlink()


FILES = ('scene.json','draft.json','command.json','receipt.json','solid-receipt.json','part-index.json','material-source.json')


def persist(p):
    command = p['merged']
    index = InstanceIndex(command['parts']).serialize(command['requestId'])
    backup = ll.ROOT/'Playtest'/'rollback'
    backup.mkdir(parents=True,exist_ok=True)
    files = {}
    for name in FILES:
        path = ll.ROOT/name
        files[name] = path.is_file()
        if files[name]:
            shutil.copyfile(path,backup/name)
    state.verify(p['draft']['base'])
    ll.atomic(backup/'pending.json',files)
    try:
        material = ll.ROOT/'material-source.json'
        source = ll.read_json(material,{})
        if source.get('requestId')==p['command']['requestId']:
            ll.atomic(material,dict(source,**command))
        ll.atomic(ll.SCENE,p['scene'])
        p['draft']['base']=state.revisions()
        ll.atomic(ll.ROOT/'part-index.json',index)
        # 完整快照仅供重开和手工位移索引。现场蓝图实际返回的增量保留在 play-proof.json。
        for path in (ll.COMMAND,ll.RECEIPT,ll.ROOT/'solid-receipt.json'):
            ll.atomic(path,command)
        ll.atomic(ll.ROOT/'draft.json',p['draft'])
        (backup/'pending.json').unlink()
    except Exception:
        recover()
        raise
