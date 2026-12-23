"""故障注入、语音状态机、场景切换、局部装配。只写 E 盘当前工程 Saved/Temp。"""
from pathlib import Path
import json
import queue
import sys
import tempfile
import time
import uuid
from unittest import mock

source=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(source/'Scripts/LevelControl'))
import live_layout as ll
import draft_workspace as dw
import level_follow as follow
import level_regions as regions
import level_finish
import play_edit as edit
import play_voice as voice
import playtest
import layout_state

folder=source/'Saved/Temp/LevelQA'
folder.mkdir(parents=True,exist_ok=True)
assert folder.drive.upper()=='E:'
ll.ROOT=Path(tempfile.mkdtemp(dir=folder,prefix='play-'))
ll.SCENE,ll.RECEIPT,ll.COMMAND=[ll.ROOT/(k+'.json') for k in ('scene','receipt','command')]
passed=[]
def reject(fn):
    try:
        fn()
    except (ValueError,RuntimeError):
        return
    raise AssertionError('should reject')

follow.publish(follow.DEFAULT)
info=follow.current()
door=dict(id='door',kind='wall',positionCm=[0,0,0],sizeCm=[800,30,300],openings=[dict(id='a',kind='door',widthCm=110,heightCm=200,centerCm=400)])
rise=dict(id='rise',kind='stairs',positionCm=[400,0,0],sizeCm=[400,200,120])
floor=dict(id='floor',kind='floor',positionCm=[0,0,-25],sizeCm=[196,196,25])
scene={'components':[floor,door,rise]}
cmd=ll.compile_scene(scene)
for path,data in ((ll.COMMAND,cmd),(ll.RECEIPT,cmd),(ll.SCENE,scene)):
    ll.atomic(path,data)
ws=dw.Workspace()
d=ws.load()
body=dict(radiusCm=34,heightCm=184)
req=playtest.dispatch(ws,dict(action='start',draftId=d['draftId'],revision=0,live=True),info['scope'])
req=ll.read_json(playtest._paths(ll.ROOT)[0],{})
run=playtest.Run(req,ll.ROOT)
run.report('recording','QA',True)
a=dict(id=req['id'],scope=req['scope'],revision=0,target='door')
voice.submit('command\t0.99\t把这扇门加宽三十厘米',run,a)
item=ll.read_json(ll.ROOT/'Playtest/edit.json',{})
edit.valid(req,item)
reject(lambda:edit.valid(req,dict(item,at=time.time()-30)))
reject(lambda:edit.valid(dict(req,stop=True),item))
reject(lambda:edit.intent('也许可以把门改一下？'))
reject(lambda:voice.submit('command\t0.3\t门加宽三十厘米',run,a))
reject(lambda:voice.submit('command\t0.95\t撤回',run,dict(a,revision=1)))
p=edit.plan(item,body)
assert p['new']['openings'][0]['widthCm']==140 and p['new']['id']=='door'
reject(lambda:edit.verify_proof(p['batch'],p['preview']))
reject(lambda:edit.verify_proof(p['batch'],dict(p['batch'],parts=[])))
passed.append('session, version, ambiguity, confidence, timeout, wrong receipts, parametric door')
expected={n:(ll.ROOT/n).read_bytes() for n in edit.FILES if (ll.ROOT/n).exists()}
atomic=ll.atomic
def failure(path,value):
    if path==ws.path:
        raise OSError('QA write fault')
    return atomic(path,value)
with mock.patch.object(ll,'atomic',failure):
    try:
        edit.persist(p)
    except OSError:
        pass
    else:raise AssertionError('missing fault')
assert expected=={n:(ll.ROOT/n).read_bytes() for n in edit.FILES if (ll.ROOT/n).exists()}
backup=ll.ROOT/'Playtest/rollback'
ll.atomic(backup/'pending.json',{n:n in expected for n in edit.FILES})
ll.atomic(ll.SCENE,{'broken':True})
assert dw.Workspace().load()==d and ll.SCENE.read_bytes()==expected['scene.json']
passed.append('byte-for-byte write rollback and restart recovery')
p=edit.plan(item,body)
edit.persist(p)
reject(lambda:edit.plan(item,body))
assert ws.load()['base']==layout_state.revisions()
d=ws.load()
d['versions']['door']=2
d['revision']=2
ll.atomic(ws.path,d)
reject(lambda:edit.plan(dict(item,opId=uuid.uuid4().hex,text='撤回',revision=2),body))
ll.atomic(ll.ROOT/'Playtest/result.json',dict(opId=item['opId']))
passed.append('idempotency and intervening target version rejection')
follow.publish('/Engine/Maps/Entry')
reject(lambda:edit.valid(req,item))
follow.publish(follow.DEFAULT)
assert playtest.status(ll.ROOT)['phase']=='idle'
reject(lambda:playtest.dispatch(ws,dict(action='stop',id=req['id']),follow.current()['scope']))
reject(lambda:edit.valid(req,item))
passed.append('A-B-A stale command and stop isolation')

h=voice.Hold.__new__(voice.Hold)
h.ready=True
h.anchor=h.release=h.started=h.ticket=None
h.was=False
h.lines=queue.SimpleQueue()
sent=[]
h.send=sent.append
pressed=lambda down,focus=True:h.update(down,focus,lambda:a,run,lambda x:None)
with mock.patch.object(voice,'submit',return_value='ok') as commit:
    pressed(True);ticket=h.ticket
    pressed(True);pressed(False,False)
    assert sent[-1]=='cancel'
    pressed(True);current=h.ticket
    assert ticket!=current
    pressed(False)
    for key in (ticket,current,current):
        h.lines.put(key+'\tcommand\t0.99\t撤回')
    pressed(False)
    assert commit.call_count==1 and sent.count('stop')==1
passed.append('hold, release, focus loss, delayed answer and duplicate suppression')

poly=[(-200,-200),(200,-200),(200,200),(20,200),(20,100),(0,0),(-20,100),(-20,200),(-200,200)]
entry=dict(type='area',id='a1',name='凹口',low=-50,high=400,points=[[*pt,0] for pt in poly])
regions.marks(ll.ROOT,dict(version=0,items=[entry]))
assert not regions.in_region(floor,entry)
reject(lambda:regions.marks(ll.ROOT,dict(version=0,items=[])))
assert not regions.in_region(dict(floor,positionCm=[0,0,500]),entry)
passed.append('concave boundary, height, annotation conflict')
for style in level_finish.STYLES:
    for host in [door,floor,rise,dict(rise,kind='ramp',yawDegrees=30)]:
        c=dict(host,levelFinish={'style':style,'version':1})
        core=ll._expand_core(host)
        parts=ll.expand(c)
        assert parts[:len(core)]==core and len(parts)>len(core)
        assert not any(piece['collidable'] for piece in parts[len(core):])
        assert len({p['id'] for p in parts})==len(parts)
        if c['kind']=='ramp':
            assert all(p['rotation']['pitch']==parts[0]['rotation']['pitch'] for p in parts)
with mock.patch.object(level_finish,'source',side_effect=FileNotFoundError('missing tile')):
    result=regions.proposal(ws,dict(draftId=d['draftId'],revision=2,style='ruins',ids=['floor']))
    assert result['missing'] and not result['put']
passed.append('seven styles, collision invariance, ramp pitch, missing kit')
print(json.dumps({'status':'PASS','checks':passed},ensure_ascii=False,indent=2))
