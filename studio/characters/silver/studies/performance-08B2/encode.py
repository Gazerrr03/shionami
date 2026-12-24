from pathlib import Path
import json,os,subprocess,time,zipfile
ff=os.getenv("FFMPEG","ffmpeg")
seq=json.loads(Path('score.json').read_text())[:4]
out=Path('../../outputs')
def run(*a):
 subprocess.run([ff,'-nostdin','-v','error','-y',*a],check=True)
v=['-c:v','libx264','-threads','4','-preset','fast','-crf','15','-pix_fmt','yuv420p']
a=['-c:a','aac','-b:a','128k','-ar','48000','-movflags','+faststart']
for c in seq:
 name=c['name'];n=len(c['states'])
 path=Path('frames')/(name+'0')
 for _ in range(90):
  if (path/('%04d.jpg'%(n-1))).exists():break
  time.sleep(1)
 assert len(list(path.glob('*.jpg')))==n
 args=['-framerate','30','-i',str(path/'%04d.jpg'),'-i',name+'.wav']
 if name=='Hollow':
  # Left side uses the complete original performance, already rendered in 08B.
  args+=['-i','../silver08b/Question.mp4','-filter_complex','[2:v]crop=720:816:720:0,setsar=1[l];[0:v]setsar=1[r];[l][r]hstack=inputs=2,format=yuv420p[pair]','-map','[pair]','-map','1:a']
 run(*args,*v,*a,name+'.mp4')
 print(name,n,flush=True)
run('-i','Hollow.mp4','-c','copy',str(out/'白银-08B2-难过与空洞.mp4'))
filt=''.join(f'[{i}:v]setpts=PTS-STARTPTS[v{i}];[{i}:a]atrim=duration={len(c["states"])/30},asetpts=PTS-STARTPTS[a{i}];' for i,c in enumerate(seq[1:]))+''.join(f'[v{i}][a{i}]' for i in range(3))+'concat=n=3:v=1:a=1[v][a]'
run('-i','Tea.mp4','-i','Team.mp4','-i','Sleep.mp4','-filter_complex',filt,'-map','[v]','-map','[a]',*v,*a,str(out/'白银-08B2-温柔日常.mp4'))
folder=out/'白银-08B2-温柔日常'
with zipfile.ZipFile(folder.with_suffix('.zip'),'w',compression=zipfile.ZIP_DEFLATED) as z:
 for file in sorted(folder.iterdir()):
  if file.suffix in ('.mp3','.json'):z.write(file,file.name)
with zipfile.ZipFile(folder.with_suffix('.zip')) as z:assert len(z.namelist())==7 and z.testzip() is None
