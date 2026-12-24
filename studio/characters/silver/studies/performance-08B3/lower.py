"""Add a slow bow to two separate copies of the previous vacant gaze."""
from pathlib import Path
import json,copy
previous=Path('../silver08b2')
clips={c['name']:c for c in json.loads((previous/'score.json').read_text())}
def ramp(t,a,b):
    v=max(0,min(1,(t-a)/(b-a)))
    return v*v*(3-2*v)
result=[]
for old,new,label in [('Hollow','HollowBow','空洞低头 · 梦醒前'),('Vacant','VacantBow','空洞低头')]:
    clip=copy.deepcopy(clips[old])
    clip.update(name=new,label=label)
    for i,state in enumerate(clip['states']):
        t=i/30
        drift=(5.35*ramp(t,.65,3.83)+.65*ramp(t,4.45,8.75))
        release=ramp(t,10.23,329/30) if old=='Vacant' else ramp(t,10.68,11.98)
        delta=drift*(1-release)
        state['pitch']=round(state['pitch']+delta,5)
        state['FloatB']=round(state['FloatB']+delta*.040,5)
        state['Drape']=round(state['Drape']+delta*.030,5)
    result.append(clip)
Path('score.json').write_text(json.dumps(result,ensure_ascii=False))
# Reuse the 08B2 mesh and animation exporter without adding a second glint target.
def template(file,*changes):
    code=(previous/file).read_text()
    for a,b in changes:
        assert a in code, a
        code=code.replace(a,b)
    Path(file).write_text(code)
template('model.py',('Z7-F08B.glb','Z7-F08B2.glb'))
template('inspectrig.py')
build=(previous/'build.py').read_text()
template('build.py',(build[build.index('# Fade only'):build.index('def frac')],"assert len(g['animations'])==25\n"),('08B2 ','08B3 '),('Z7-F08B2.glb','Z7-F08B3.glb'))
template('play.js',('animations[19+j]','animations[25+j]'))
template('render.cjs',('Z7-F08B2.glb','Z7-F08B3.glb'),('slice(0,4)','slice(0,1)'))
