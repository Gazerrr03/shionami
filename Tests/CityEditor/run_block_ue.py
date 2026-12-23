"""仅在独立验收副本中核对同一街坊的重复应用、演化替换和失败回退。"""
import os
import sys
import time
import uuid
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'Scripts/LevelControl'))
import live_layout as ll
import layout_state
import ue_export


def inspect(folder,key):
    ll.atomic(folder/'inspect-block.json',dict(id=key))
    for _ in range(250):
        reply=ll.read_json(folder/'block-result.json',{})
        if reply.get('id')==key:
            break
        time.sleep(.1)
    assert reply.get('id')==key and reply.get('ok'),reply
    return reply


def run():
    root=ll.PROJECT
    assert root.drive=='E:' and root.name.startswith('LL59_ExportQA_Block_')
    assert Path(os.environ['LL59_EXPORT_TEST'])==root
    folder=root/'Saved/Temp'
    scene=ll.read_json(folder/'block-scene.json',{})
    merged=ll.read_json(folder/'block-merged.json',{})
    assert scene.get('street',{}).get('blockPlans')
    assert merged.get('street',{}).get('blockPlans')
    stop=folder/'ExportQA.done'
    stop.unlink(missing_ok=True)
    key=uuid.uuid4().hex
    result=[]
    try:
        ue_export._wake(key,lambda *args: print(*args,flush=True),lambda:None,timeout=320)
        print('NewMap',layout_state.heartbeat().get('executors'),flush=True)
        for current in (scene,scene,merged):
            prev=ll.submit(current,True,timeout=110)
            layout_state.check_ticket(prev['ticket'])
            print('Preview',prev['requestId'],flush=True)
            solid=ll.submit(current,timeout=110,expected_base=prev['ticket']['base'])
            reply=inspect(folder,solid['requestId'])
            result.append(dict(preview=prev['requestId'],solid=reply,groups=solid['cityRoofGroups'],
                               buildings=solid['cityBuildings'],roofParts=solid['cityRoofParts']))
            print('Solid',reply,flush=True)
        assert result[0]['solid']['slopes']==result[1]['solid']['slopes']
        assert result[2]['solid']['kits']==result[1]['solid']['kits']
        assert result[2]['groups']==result[1]['groups']-2
        # 模拟客户端核对失败，保留真实装配与蓝图回执，确认实体自动恢复至最近一次成功方案。
        stage=ll.stage_scene_restore
        prev=ll.submit(scene,True,timeout=110)
        layout_state.check_ticket(prev['ticket'])
        rejected=uuid.uuid4().hex

        def fail_once(payload,source):
            table=payload.get('cityBuildings',{})
            out=stage(payload,source)
            if payload.get('requestId')==rejected:
                first=next(iter(table.values()))
                first['roofParts']=first.get('roofParts',0)+1
            return out

        with patch.object(ll,'stage_scene_restore',fail_once):
            try:
                ll.submit(scene,timeout=110,expected_base=prev['ticket']['base'],request_id=rejected)
            except RuntimeError as err:
                assert str(err).endswith('cityRoofParts'),err
            else:
                raise AssertionError('模拟回执不符仍然保存')
        restored=ll.read_json(ll.RECEIPT,{})['requestId']
        assert restored not in (rejected,result[-1]['solid']['id'])
        reply=inspect(folder,restored)
        assert dict(reply,id=result[-1]['solid']['id'])==result[-1]['solid']
        assert ll.read_scene()['street']['blockPlans']==merged['street']['blockPlans']
        result.append(dict(preview=prev['requestId'],rejected=rejected,rollback=reply))
        print('Rollback',reply,flush=True)
        ll.atomic(folder/'BlockUE.json',result)
    finally:
        stop.touch()


if __name__=='__main__':
    run()
