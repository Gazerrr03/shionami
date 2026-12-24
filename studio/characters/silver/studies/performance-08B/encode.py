from pathlib import Path
import json,os,subprocess,time
ff=os.environ['FFMPEG']
seq=json.loads(Path('score.json').read_text())
def run(*a):subprocess.run([ff,'-nostdin','-v','error','-y',*a],check=True)
out=Path('../../outputs')
def movie(j):
 c=seq[j];name=c['name'];n=len(c['states'])
 last=Path('frames')/(name+'1')/('%04d.jpg'%(n-1))
 for _ in range(80):
  if last.exists() and last.stat().st_size>1000:break
  time.sleep(1)
 for k in [0,1]:
  files=sorted((Path('frames')/(name+str(k))).glob('*.jpg'))
  assert len(files)==n and min(f.stat().st_size for f in files)>1000
 args=['-framerate','30','-i','frames/'+name+'1/%04d.jpg','-framerate','30','-i','frames/'+name+'0/%04d.jpg','-i',name+'.wav','-filter_complex','[0:v][1:v]hstack=inputs=2,format=yuv420p[pair]','-map','[pair]','-map','2:a:0','-c:v','libx264','-threads','4','-preset','fast','-crf','15','-c:a','aac','-b:a','128k','-ar','48000','-movflags','+faststart',name+'.mp4']
 run(*args)
 print(name,Path(name+'.mp4').stat().st_size,flush=True)
for i in range(4):movie(i)
inputs=sum([['-i',c['name']+'.mp4'] for c in seq],[])
filtergraph=''.join(f'[{i}:v]crop=720:816:720:0,setpts=PTS-STARTPTS[v{i}];[{i}:a]atrim=duration={len(c["states"])/30},asetpts=PTS-STARTPTS[a{i}];' for i,c in enumerate(seq))+''.join(f'[v{i}][a{i}]' for i in range(4))+'concat=n=4:v=1:a=1[v][a]'
run(*inputs,'-filter_complex',filtergraph,'-map','[v]','-map','[a]','-c:v','libx264','-threads','4','-preset','fast','-crf','15','-c:a','aac','-b:a','128k','-movflags','+faststart',str(out/'白银-08B-四段表演.mp4'))
run('-i','Question.mp4','-c','copy',str(out/'白银-08B-三次问话对照.mp4'))
