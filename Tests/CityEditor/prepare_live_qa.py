"""仅为 E 盘原有离屏验收副本生成本次测试参数，不新建或保存地图。"""
import os
import sys
from pathlib import Path
root = Path(__file__).resolve().parents[2]
assert str(root)==os.environ['LL59_EXPORT_TEST'] and root.parent==Path('E:/AAA_UE/LiveLayout59_Local/QA')
assert root.name.startswith('LL59_ExportQA_Block_')
sys.path.insert(0,str(root/'Scripts/LevelControl'))
import live_layout as ll
import draft_workspace as dw
import layout_state as state
style=sys.argv[1]
def item(name,kind,x,y,z,l,w,h,**more):
    c=dict(id=name,kind=kind,positionCm=[x,y,z+500],sizeCm=[l,w,h],**more)

    return c
scene={'components':[
    item('ground','floor',0,0,-30,3000,1200,30),
    item('entry','door_wall',-420,0,0,800,30,340,yawDegrees=90,openingWidthCm=110,openingHeightCm=240),
    item('rise','stairs',0,0,0,500,180,120,stepCount=8),
    item('landing','platform',550,0,0,600,800,120),
    item('side','wall',0,520,0,1800,25,320,locked=True),
    item('spare','box',-1000,-450,0,200,80,80)]}
if style!='blank':
    import level_regions
    # 与工作台共用区域求解器。先生成白盒，再切换成同一批带有库件的白盒。
    ll.atomic(ll.SCENE,scene)
    d=dw.new_draft()
    ll.atomic(ll.ROOT/'draft.json',d)
    ws=dw.Workspace()
    mark={'id':'passage','name':'入口与高台','type':'area','low':400,'high':950,
          'points':[[-1600,-700,500],[1600,-700,500],[1600,700,500],[-1600,700,500]]}
    old=level_regions.marks(ws.root,{})
    doc=level_regions.marks(ws.root,dict(version=old['version'],items=[mark]))
    result=level_regions.proposal(ws,dict(draftId=d['draftId'],revision=0,style=style,
                                  area='passage',marksVersion=doc['version']))
    assert result['count']>0 and result['protected']==1
    changed={c['id']:c for c in result['put']}
    scene['components']=[changed.get(c['id'],c) for c in scene['components']]
    ll.atomic(root/'Saved/Temp/Assembly.json',dict(style=style,count=result['count'],ids=list(changed),protected=result['missing']))
ll.compile_scene(scene)
ll.atomic(ll.SCENE,scene)
d=dw.new_draft()
d['objects']['spare']['positionCm'][0]+=50
ll.atomic(ll.ROOT/'draft.json',d)
print('QA planning',style,len(d['objects']),d['base']['scene'][:10])

import play_voice
proc=play_voice.engine(True)
phrases=proc.communicate(timeout=20)[0].splitlines()
assert len(phrases)==4 and all(x.startswith("command") for x in phrases),phrases
ll.atomic(root/'Saved/Temp/Synthetic.json',phrases)
