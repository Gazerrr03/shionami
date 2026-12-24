from model import read, out, np
from pathlib import Path
import json, os, subprocess
old,bo=read(out/'Silver-DRESS-Z7-F08B2.glb')
new,bn=read(out/'Silver-DRESS-Z7-F08B3.glb')
assert old['animations']==new['animations'][:25] and len(new['animations'])==27
assert bn[:len(bo)]==bo and new['accessors'][:len(old['accessors'])]==old['accessors']
assert new['bufferViews'][:len(old['bufferViews'])]==old['bufferViews']
assert all(old[k]==new[k] for k in ['nodes','meshes','skins'])
prior={x['name']:x for x in json.loads(Path('../silver08b2/score.json').read_text())}
for c,a,name in zip(json.loads(Path('score.json').read_text()),new['animations'][25:],['Hollow','Vacant']):
    assert c['label']==a['extras']['label']
    assert len(c['states'])==len(prior[name]['states'])
    for i,(v,p) in enumerate(zip(c['states'],prior[name]['states'])):
        assert all(v[k]==p[k] for k in p if k not in ('pitch','Drape','FloatB'))
        if i>=360 or i==0:assert v==p
        if name=='Vacant':assert v['VoiceOpen']==v['VoiceRound']==0
    for ch in a['channels']:
        ac=new['accessors'][a['samplers'][ch['sampler']]['output']]
        buf=new['bufferViews'][ac['bufferView']]
        x=np.frombuffer(bn,dtype='<f4',offset=buf['byteOffset'],count=buf['byteLength']//4).reshape(len(c['states']),-1)
        assert np.isfinite(x).all() and np.allclose(x[0],x[-1])
        if ch['target']['path']=='rotation':assert np.allclose(np.linalg.norm(x,axis=1),1)
        else:assert 0<=x.min() and x.max()<=1
    print(a['name'],len(c['states']),max(s['pitch'] for s in c['states']))
assert len(list(Path('frames/HollowBow0').glob('*.jpg')))==438
ff=os.environ['FFMPEG']
film=out/'白银-08B3-难过与两种空洞.mp4'
subprocess.run([ff,'-v','error','-y','-i','../silver08b2/Hollow.mp4','-framerate','30','-i','frames/HollowBow0/%04d.jpg','-filter_complex','[0:v]setsar=1[l];[1:v]setsar=1[r];[l][r]hstack=inputs=2,scale=1800:680,format=yuv420p[pair]','-map','[pair]','-map','0:a','-c:a','copy','-c:v','libx264','-threads','4','-crf','16','-preset','fast','-movflags','+faststart',str(film)],check=True)
def stream(file):
    return subprocess.check_output([ff,'-v','error','-i',file,'-map','0:a','-c','copy','-f','adts','-'])
assert stream(str(film))==stream('../silver08b2/Hollow.mp4')
print('Original 25 clips and audio verified')
