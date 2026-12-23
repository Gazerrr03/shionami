"""检查实际网页装配结果和 UE 传输前的装配规则一致。不启动服务器或修改场景。"""
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'Scripts' / 'LevelControl'))
import city_building as building


def verify(with_draft=False):
    args = ['node', str(Path(__file__).with_suffix('.cjs')), '--emit']
    if with_draft:
        args.append('--draft')
    stream = subprocess.check_output(args, cwd=ROOT, encoding='utf-8')
    pairs = json.loads(stream)
    panes = 0
    for before, after in pairs:
        source, result = [c['cityModules'] for c in (before, after)]
        for c in before, after:
            building.validate(c, c['sizeCm'])
        identity = before['id']
        use = before['cityForm']['use']
        windows = building.window_plan(source, identity, use)
        assert windows == building.window_plan(result, identity, use)
        panes += len(windows)
        open_ground = (before['cityForm'].get('priority') == 'P1'
                       and before['cityForm'].get('interior') in ('shop', 'lobby')
                       and not before.get('cityAccess'))
        for coverage in (0, 37, 100):
            def rooms(raw):
                text, count = building.night_windows(raw, identity, use, coverage, open_ground)
                return json.loads(text)[-count:] if count else []
            assert rooms(source) == rooms(result)
    print(f'OK  {len(pairs)} pairs   {panes} window positions, variants and seeds   0 / 37 / 100 %')


def test_facade_finish():
    verify()


if __name__ == '__main__':
    verify('--draft' in sys.argv)
