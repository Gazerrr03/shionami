"""Package the new film next to the original. Use existing A1 only as an input."""
from pathlib import Path
import base64, os, subprocess, sys, shutil

film,out=map(Path,sys.argv[1:])
ff=os.environ.get('FFMPEG','ffmpeg')
def run(*args):
    return subprocess.run([ff,'-hide_banner','-loglevel','error','-xerror',*map(str,args)],check=True,stdout=subprocess.PIPE).stdout

old=out/'白银-09A1-坐姿写生.mp4'
new=out/'白银-09A2-画架前.mp4'
still=out/'白银-09A2-调色盘.png'
assert old.is_file()
assert sorted(film.glob('frame-????.png'))==[film/('frame-%04d.png'%f) for f in range(1,109)]
run('-y','-framerate',18,'-start_number',1,'-i',film/'frame-%04d.png','-an','-c:v','libx264',
    '-preset','medium','-crf',16,'-pix_fmt','yuv420p','-movflags','+faststart',new)
for movie,count in [(old,120),(new,108)]:
    decoded=run('-i',movie,'-map','0:v','-f','framemd5','-')
    frames=[x for x in decoded.splitlines() if not x.startswith(b'#')]
    assert len(frames)==count
    print(movie.name,len(frames),'frames')
shutil.copyfile(film/'frame-0012.png',still)
html=Path(__file__).with_name('index.html').read_text()
html=html.replace('src="easel.mp4"','poster="@still@" src="easel.mp4"')
for key,path in [('../painting-09A1/board.mp4',old),('easel.mp4',new),('@still@',still)]:
    mime='image/png' if path==still else 'video/mp4'
    html=html.replace(key,'data:'+mime+';base64,'+base64.b64encode(path.read_bytes()).decode())
(out/'白银-09A2-两种画法.html').write_text(html)
