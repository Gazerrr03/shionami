"""离线试装和故障回退，仅写 E 盘隔离的缩小版内容树。"""
import hashlib
from pathlib import Path
import sys
import tempfile
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'Scripts/LevelControl'))
import street_lod_release as sl


def refused(fn):
    try:
        fn()
    except (OSError,ValueError):
        return
    raise AssertionError('预期保护没有触发')


def suite():
    cfg=sl.approved()
    sl.receipts(cfg)
    before=sl.originals(cfg,'previous')
    after=sl.originals(cfg,'reviewed')
    assert set(before)==set(after) and len(after)==8
    assert not any('UtilityLid' in name for name in after)
    src=sl.PACK
    for line in (src/'SHA256SUMS.txt').read_text(encoding='utf8').splitlines():
        sha,name=line.split('  ',1)
        assert sl.hash_file(sl.checked(src,name))==sha
    output=ROOT/'Saved/CityV4/StreetLODTests'
    assert output.resolve()==output
    output.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output) as d:
        root=Path(d)
        target=root/sl.MESH
        target.mkdir(parents=True)
        ledger=root/sl.LEDGER
        ledger.parent.mkdir(parents=True)
        for name,content in before.items():
            (target/name).write_bytes(content)
        ledger.write_bytes(sl.encoded({str(sl.MESH/k):hashlib.sha256(v).hexdigest() for k,v in before.items()}))
        sentry=target/'SM_SP4_UtilityLid.uasset'
        sentry.write_bytes(b'protected')
        snapshot=lambda:({p.name:p.read_bytes() for p in target.iterdir()},ledger.read_bytes())
        old=snapshot()
        run=lambda v='reviewed',guard=lambda:None:sl.transfer(root,cfg,v,guard)
        def busy():raise ValueError('test editor active')
        refused(lambda:run(guard=busy))
        assert snapshot()==old
        f=target/next(iter(before))
        f.write_bytes(b'user-local')
        refused(run)
        assert f.read_bytes()==b'user-local'
        f.write_bytes(before[f.name])
        first=sl.replace
        def fail_at_4(p,b):
            if p.name==sorted(after)[3] and b==after[p.name]:
                raise OSError('simulated write failure')
            first(p,b)
        with patch.object(sl,'replace',fail_at_4):
            refused(run)
        assert snapshot()==old
        info=run()
        assert info['changed']==8 and sl.check_set(root,cfg)[0]=='reviewed'
        assert all((root/info['backup']/k).read_bytes()==v for k,v in before.items())
        assert all((target/k).read_bytes()==v for k,v in after.items())
        assert run()['changed']==0
        assert run('previous')['changed']==8 and snapshot()==old
        assert sentry.read_bytes()==b'protected'
        print('STREET_LOD_PASS',len(before),'assets, protect busy/editor changes, rollback, install, no-op, restore')


if __name__=='__main__':
    assert __debug__
    suite()
