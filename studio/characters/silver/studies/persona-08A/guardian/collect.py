from pathlib import Path
from scipy.io import wavfile
import numpy as np,json,os,subprocess,base64,zipfile
root=Path('../../outputs')
out=root/'白银-08A5-陪你长大'
out.mkdir(exist_ok=True)
ff=os.environ.get('FFMPEG','ffmpeg')
audio={4:'old',5:'paint'}
for k,file in audio.items():
    r,x=wavfile.read(file+'.wav',mmap=True)
    assert r==24000 and x.ndim==1
    audio[k]=x
def write(f,x):
    subprocess.run([ff,'-nostdin','-v','error','-y','-f','f32le','-ar',str(r),'-ac','1','-i','-','-codec:a','libmp3lame','-b:a','112k','-metadata','title='+f.stem,'-metadata','album=白银 · 陪你长大',str(f)],input=x.astype('<f4').tobytes(),check=True)
    y=np.frombuffer(subprocess.check_output([ff,'-nostdin','-v','error','-xerror','-i',str(f),'-f','f32le','-']),dtype='<f4')
    n=min(len(x),len(y))
    assert abs(len(x)-len(y)) < .06*r and max(abs(y))<1 and np.corrcoef(x[:n],y[:n])[0,1]>.97, f
rows=[];clips={};short=[5,11,17,18,19,25]
for i,line in enumerate(Path('clips.tsv').read_text().splitlines(),1):
    group,title,key,a,b,cue,who,note=line.split('\t')
    page=int(key);a=float(a);b=float(b)
    x=audio[page][round(a*r):round(b*r)].astype(float)/32768
    assert len(x)==round((b-a)*r)
    n=round(.045*r)
    x[:n]*=np.linspace(0,1,n);x[-n:]*=np.linspace(1,0,n)
    x*=min(.79/max(abs(x)),.065/np.sqrt(np.mean(x**2)))
    f=out/f'{i:02}-{title}.mp3'
    write(f,x)
    clips[i]=x
    rows.append(dict(i=i,title=title,group=group,who=who,note=note,file=f.name,source='故人' if page==4 else '紫藤花下',url=f'https://www.bilibili.com/video/BV1ZY4y1q78n/?p={page}&t={int(a)}',start=a,end=b,match=None if cue=='-' else int(cue)))
assert len(rows)==38 and sum(c['match']!=None for c in rows)==16
write(root/'白银-08A5-先听六段.mp3',np.concatenate([clips[i] for i in short]))
manifest=dict(credit='无配乐录屏于 2022 年 4 月上传，按早期中文配音归档。演员未逐句独立鉴定。保留原速，调整音量与首尾淡入淡出。',reference='https://www.bilibili.com/video/BV1H54y1Y7Mg/',match='《脉脉》对应字幕的近似秒数。仅部分句子重合，音源取自剧情录屏。null 表示补充语境。',highlights=short,clips=rows)
(out/'听选与出处.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False))
with zipfile.ZipFile(out.with_suffix('.zip'),'w',compression=zipfile.ZIP_DEFLATED) as z:
    for path in [out/c['file'] for c in rows]+[out/'听选与出处.json']:z.write(path,path.name)
with zipfile.ZipFile(out.with_suffix('.zip')) as z:assert z.testzip()==None and len(z.namelist())==39
print('38 verified. Total:',sum(map(len,clips.values()))/r,'short:',sum(len(clips[i]) for i in short)/r)
