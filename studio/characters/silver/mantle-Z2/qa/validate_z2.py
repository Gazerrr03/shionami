from pathlib import Path
import json,hashlib
from PIL import Image
root=Path("review")
def read(tag):return json.loads((root/(tag+".json")).read_text())
for line in Path("origin.txt").read_text().splitlines()[1:]:
    if not line.strip():continue
    digest,name=line.split("  ",1)
    assert hashlib.sha256(Path(name).read_bytes()).hexdigest()==digest,name
s=read("sweep-Z2")
assert len(s)==282 and all(t['minProjectedArea']>0 and not(t['self']+t['arm']+t['body'])for t in s.values())
b=read('baked-Z2')
assert len(b)==151 and all(t['maxError']<1e-6 and not(t['self']+t['arm'])for t in b.values())
for name in ['dynamic-Z2','binding-test-Z2']:
    q=read(name)['overlap']
    assert len(q)==15 and not any(q.values())
d=read('dynamic-Z2')
assert d['meshes']==116 and d['topology']==dict(points=23630,triangles=47256,euler=2)
a=read('arm-Z2')
assert sum(map(len,a['arm'].values()))==33 and a['cloth']==19
assert len(a['report'])==59 and not any(x['collisions']for x in a['report'].values())
for tag in ['Z2','Z2-in','Z2-out']:
    views=read('visibility-'+tag)
    assert len(views)==78 and all(len(m)==1 and m[0]>0 for m in views.values())
plates=list(root.glob("Compare-*.png"))
assert len(plates)==31
for file in plates+[root/"Breeze.png",root/"Cloth.png"]:
    with Image.open(file)as image:image.verify()
assert all(r['anchor']==0 for r in json.loads(Path("work/bake.json").read_text()))
assert "PASS" in Path('qa/webcheck.log').read_text()
assert "8.0 24.0" in Path("qa/video.log").read_text()
print("PASS • source hashes, 282 states, 59 skinned tests, 15 whole outfit states, 3 x 78 arm masks, 151 baked frames, 31 cameras, 8s video")
