"""短时单栋试装。只传递受校验的建筑数据，绝不发送施工命令或改动草案。"""
import re
import time
import uuid

import city_building as city
import layout_state
import live_layout as ll

TTL = 6.0


def stamp(path):
    try:
        return path.stat().st_mtime_ns
    except FileNotFoundError:
        return 0


def state_stamp():
    return [stamp(ll.ROOT / name) for name in
            ('scene.json', 'placement-edits.json', 'packages.json', 'command.json')]


class Trial:
    def __init__(self, workspace):
        self.workspace = workspace
        self.path = ll.ROOT / 'city-live.json'
        self.result = ll.ROOT / 'city-live-result.json'
        self.owner = self.ticket = None
        self.until = self.draft_at = 0
        self.stamps = None
        self.cached = None
        self.scene = None

    def clear(self):
        if self.owner:
            ll.atomic(self.path, dict(action='stop', ticket=self.ticket))
        self.owner = self.ticket = None
        self.until = 0
        self.cached = None
        self.scene = None

    def dispatch(self, data):
        owner, action = data.get('owner', ''), data.get('action')
        if not isinstance(owner, str) or not re.fullmatch(r'[a-zA-Z0-9_-]{8,96}', owner):
            raise ValueError('试装会话无效')
        if self.until < time.monotonic():
            self.clear()
        if action == 'stop':
            if self.owner == owner:
                self.clear()
            return {'ok': True}
        if action not in ('keep', 'show', 'status'):
            raise ValueError('未知试装操作')
        if self.owner and self.owner != owner:
            raise ValueError('另一个窗口正在试装建筑')
        if action != 'show' and (self.owner != owner or self.ticket != data.get('ticket')):
            raise ValueError('试装已结束')
        try:
            layout_state.heartbeat()
            draft_at = stamp(self.workspace.path)
            current = state_stamp()
            # 仅在同一试装会话内复用只读草案，连续调色时避免每帧解析全部楼栋与历史。
            # 每次输入仍检查版本、心跳及原场景指纹。任一存档写入或停止即失效。
            refresh = self.cached is None or draft_at != self.draft_at or current != self.stamps
            if refresh:
                self.cached = self.workspace.load()
                self.scene = None
                self.draft_at = draft_at
                self.stamps = current
            draft = self.cached
            if (draft['draftId'], draft['revision']) != (data.get('draftId'), data.get('revision')):
                raise ValueError('草案已更新，请重新进入建筑详情')
            if refresh or action == 'show':
                layout_state.verify(draft['base'])
            if action == 'show':
                self.show(draft, data)
            if action == 'keep':
                self.path.touch(exist_ok=True)
            if action != 'status':
                self.until = time.monotonic() + TTL
            report = ll.read_json(self.result, {})
            return dict(ticket=self.ticket, report=report if report.get('ticket') == self.ticket else None)
        except Exception:
            self.clear()
            raise

    def show(self, draft, data):
        ids = data.get('ids')
        if (not isinstance(ids, list) or len(ids) > 256 or len(set(ids)) != len(ids)
                or any(k not in draft['objects'] or draft['objects'][k].get('locked') for k in ids)):
            raise ValueError('建筑构件已变动或已锁定')
        self.owner, self.ticket = data['owner'], uuid.uuid4().hex
        # 用户可能已将改建写入草案但未正式应用，正式场景里仍是原楼各件。
        visible = set(ids)
        for key in ids:
            original = draft['objects'][key].get('citySource', [])
            visible.update(c['id'] for c in original)
        msg = dict(action='show', ticket=self.ticket, ids=sorted(visible), state=self.stamps)
        if 'building' in data:
            c = data['building']
            if c.get('kind') not in city.KINDS or (ids and c.get('id') not in ids):
                raise ValueError('试装的定位件无效')
            ll.expand(c)
            msg['assembly'] = city.validate(c, ll.component_size(c))
        else:
            if not ids or any(draft['objects'][k].get('kind') != 'asset_mesh' for k in ids):
                raise ValueError('只有原楼网格可以试色')
            msg['paint'] = city.style(data.get('style'), original=True)
        if 'adPreview' in data:
            import rain_trial
            if 'building' in data and (not isinstance(data['adPreview'], dict)
                    or data['adPreview'].get('anchorId') != data['building']['id']):
                raise ValueError('广告与参数楼编号不符')
            if self.scene is None:
                scene = ll.read_json(ll.ROOT / 'scene.json', {})
                self.scene = {c['id']: c for c in scene.get('components', [])}
            rain_trial.compile_ads(data['adPreview'], msg, draft['objects'], self.scene)
        ll.atomic(self.path, msg)
