"""Verify the Z1 arm and mantle fix using the exported geometry and fixed cameras."""
import json
from pathlib import Path
from PIL import Image
def data(k):return json.loads(Path('review',k+'.json').read_text())
old,new=data('contact-Z'),data('contact-Z1')
assert old['rest']==new['rest']==data('Z1')['other']
assert new['cape']==data('Z1')['cape']
assert new['topology']==dict(euler=2,bodyCount=1,boundary=0,windingMismatch=0,tunnels=0)
assert not new['intersections'] and not any(data('edge-Z1').values())
v=data('validation')
assert v['Z1']['preservedNodes']==v['Z']['preservedNodes']==349
assert v['Z1']['hairBuffersIdenticalToZ']
f=data('facing')
# Compare the rounded drawing coordinates to a subpixel tolerance and require unchanged MAE.
assert f['Z']['mae']==f['Z1']['mae'] and len(f['Z']['projection'])==len(f['Z1']['projection'])==25
assert max(abs(a-b) for a,b in zip(f['Z']['projection'],f['Z1']['projection']))<.1
assert f['shoulder']['max']==0 and f['upperReturn']['max']==0
assert data('bend-Z1')['p95']<3
for name in ['dynamic-Z1','binding-test-Z1']:
    samples=data(name)['overlap']
    assert len(samples)==15 and not any(samples.values())
assert data('dynamic-Z1')['topology']['euler']==2
motion=data('motion')
assert all(s['root']['cape']==0 for s in motion) and motion[2]['max']['cape']>.008 and motion[-1]['max']['cape']==0
for tag in ['Z','Z1']:
    skin=data('arm-'+tag)
    assert sum(map(len,skin['arm'].values()))==33 and skin['cloth']==19
    assert len(skin['report'])==59 and not any(x['collisions'] for x in skin['report'].values())
assert len(data('visibility-Z')['156.5_-59.4'])==2
for tag in ['Z1','Z1-in','Z1-out']:
    views=data('visibility-'+tag)
    assert len(views)==78 and all(len(m)==1 and m[0]>0 for m in views.values())
g=data('voids')
assert len(g)==31 and set(g)==set(data('observations'))==set(data('angles'))
for k,entry in g.items():
    assert entry['transparentZ1']==entry['diagonalZ1']==entry['uncoveredZ1']==0
    if entry['sheetZ1']:
        assert entry['hiZ1Sheet']==entry['finerSheet']==0
    assert entry['hiddenAlphaChanged']==0
    if entry['hiddenChanged']:assert entry['hiddenRecheck3x']==0
    for p in ('Compare','Form','Wind'):
        with Image.open('review/'+p+'-'+k+'.png') as im:im.verify()
for p in ('Repair','Arm','Facing','Mantle','Detail','Cut','Rear','Wind','Suit'):
    with Image.open('review/'+p+'.png') as im:im.verify()
print('PASS, 31 views, 102 sheets, 78 x 3 arm projections, 59 skinned states, 15 whole-cloth states')
