"""Package contact, listening and return beats as offline, silent video segments."""
import base64
import os
from pathlib import Path
import subprocess
import sys

root,out=map(Path,sys.argv[1:3])
art=Path(sys.argv[3]) if len(sys.argv)>3 else root
ff=os.environ.get('FFMPEG','ffmpeg')
html=Path(__file__).with_name('visit.html').read_text()
def include(label,file,mime):
    global html
    key='@'+label+'@'
    assert html.count(key)==1
    html=html.replace(key,'data:'+mime+';base64,'+base64.b64encode(file.read_bytes()).decode())

def clip(name,frames,fps):
    movie=root/(name+'.mp4')
    cmd=[ff,'-loglevel','error','-y','-xerror','-f','image2pipe','-framerate',str(fps),
         '-vcodec','png','-i','-','-an','-c:v','libx264','-crf','15','-pix_fmt','yuv420p',
         '-movflags','+faststart',str(movie)]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
        for f in frames:
            proc.stdin.write((root/f'turn-{f:04d}.png').read_bytes())
        proc.stdin.close()
        if proc.wait():raise RuntimeError(name)
    decoded=subprocess.check_output([ff,'-loglevel','error','-xerror','-i',str(movie),'-f','framemd5','-'])
    assert len([x for x in decoded.splitlines() if x and not x.startswith(b'#')])==len(frames)
    include(name,movie,'video/mp4')

clip('work',list(range(45,75))+list(range(73,45,-1)),16)
clip('lift',range(75,89),18)
clip('agree',range(89,111),18)
clip('return',range(86,73,-1),16)
for name in ['original','light','sea']:
    include(name,art/(name+'.png'),'image/png')
if '09B1' in out.name:
    html=html.replace('雪山画室　09B<','雪山画室　09B1<')
out.write_text(html)
print(out,out.stat().st_size)
