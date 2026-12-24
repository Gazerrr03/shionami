"""Package locally rendered frames, lighting proof and gallery. No audio track."""
import subprocess,sys,os,base64
from pathlib import Path
root,output,before=map(Path,sys.argv[1:])
film=root/'film'
video=output/'白银-09A1-坐姿写生.mp4'
ff=os.environ.get('FFMPEG','ffmpeg')
def run(*args):
    return subprocess.run([ff,'-hide_banner','-loglevel','error','-xerror',*map(str,args)],check=True,stdout=subprocess.PIPE).stdout
assert len(list(film.glob('frame-????.png')))==120
run('-y','-framerate',18,'-start_number',1,'-i',film/'frame-%04d.png','-an','-c:v','libx264','-preset','medium','-crf',16,'-pix_fmt','yuv420p','-movflags','+faststart',video)
frames=run('-i',video,'-map','0:v','-f','framemd5','-')
assert len([x for x in frames.splitlines() if not x.startswith(b'#')])==120
files={'film':video,'before':before,'poster':film/'frame-0009.png'}
for name in ['old','fill','local','room']:files[name]=root/'proof'/(name+'.png')
html=Path(__file__).with_name('review.html').read_text()
for name,path in files.items():
    mime='video/mp4' if name=='film' else 'image/png'
    html=html.replace('@'+name+'@','data:'+mime+';base64,'+base64.b64encode(path.read_bytes()).decode())
(output/'白银-09A1-画板上的暮色.html').write_text(html)
