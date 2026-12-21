import json,hashlib
from pathlib import Path
from PIL import Image
for s in Path("origin.txt").read_text().splitlines()[1:]:
    sha,name=s.split("  ",1)
    if name=="physics.js":name="../mantle-Z2/physics.js"
    assert hashlib.sha256(Path(name).read_bytes()).hexdigest()==sha,name
root=Path('review')
r=lambda key:json.loads((root/(key+'.json')).read_text())
new=r('Z3');old=r('Z1')
for key in ('head','cape','keys','rig'):assert new[key]==old[key],key
assert len(new['components'])==13
a,b=r('coverage-Z2'),r('coverage-Z3')
assert len(a)==len(b)==32
assert all(not v for row in b.values()for v in row.values())
assert len(a['0']['hair'])==40
c=r("arm-Z3");assert c['samples']==59 and all(not t['collisions']for t in c['report'].values())
d=r('baked-Z3')
assert len(d)==151 and all(not(e['self']or e['arm'])and e['maxError']<1e-6 for e in d.values())
views=list(root.glob('Compare-*.png'))
assert len(views)==38
for p in views+[root/(n+'.png')for n in ('Shoulder','Waist','Details','Uniform','Wind')]:
    with Image.open(p) as im:im.verify()
for file in ['web','kit']:
    assert "PASS" in Path("qa/"+file+".log").read_text()
print('PASS',new['total'],'meshes,',new['rig'],'joints,',len(b),'poses,',len(d),'baked samples,',len(views),'cameras')
