"""Print graded shots at 10-bit, assemble the camera original and make a web copy.

The input to every output frame is the corresponding Cycles EXR. There is no
frame interpolation, optical retime, or optical zoom. The cut list owns the
timebase. The conform checks the edit before touching an existing deliverable.
"""
from argparse import ArgumentParser
from fractions import Fraction
from pathlib import Path
from time import monotonic
import hashlib
import os
import subprocess
import sys
import uuid
import imageio_ffmpeg
from develop import *
from kit import ROOT

FF=os.environ.get('FFMPEG') or imageio_ffmpeg.get_ffmpeg_exe()
CALL=[FF,'-nostdin','-loglevel','error','-n','-filter_threads','2']
VIDEO=['-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
       '-video_track_timescale','60000']
WORKPRINTS=WORK/'prores'
# Keep the joined master distinct from the shot 'kazemachi' on APFS.
MASTER_NAME='Kazemachi-Master.mov'
SOUND=WORK/'sound/master.wav'
DELIVERY=ROOT/'output/showcase/Kazemachi.mp4'


def pending(path):
    path.parent.mkdir(exist_ok=True,parents=True)
    return path.with_name('.'+path.stem+'-'+uuid.uuid4().hex[:8]+path.suffix)


def check_video(path,length,sound=False):
    checker=Path(__file__).with_name('audit_video.py')
    args=[sys.executable,str(checker),str(path),str(length)]
    if sound:args.append('--audio')
    return json.loads(subprocess.check_output(args))


def p422(out,cpu=False):
    # Keep 16 bits throughout scale's matrix conversion. VideoToolbox accepts
    # native 10-bit 4:2:2 as P210. Use the CPU implementation on other hosts.
    vt=sys.platform=='darwin' and not cpu
    codec=['-c:v','prores_videotoolbox','-profile:v','hq'] if vt else [
           '-c:v','prores_ks','-profile:v','3','-threads','4','-vendor','apl0']
    fmt='p210le' if vt else 'yuv422p10le'
    filters='scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=lanczos+accurate_rnd,format='+fmt
    return [*CALL,'-f','rawvideo','-pix_fmt','rgb48le','-s',f'{W}x{H}','-r','60','-i','pipe:0',
            '-vf',filters,'-an',*codec,*VIDEO,'-fps_mode','passthrough',str(out)]


def signature(shot):
    receipt=path_for(shot,shot['first']).parent/'take.json'
    digest=hashlib.sha256(receipt.read_bytes())
    for file in (Path(__file__),Path(titles.__file__),Path(__file__).with_name('develop.py')):
        digest.update(file.read_bytes())
    return digest.hexdigest()


def print_shot(shot,root=WORKPRINTS,cpu=False):
    name=shot['slug']
    first,last=shot['first'],shot['last']
    count=last+1-first
    missing=[i for i in range(first,last+1) if not path_for(shot,i).exists()]
    if missing:raise FileNotFoundError(f'{len(missing)} missing source frames for {name}, starting at {missing[0]}')
    started=monotonic()
    token=signature(shot)
    path=root/(name+'.mov')
    info=path.with_suffix('.json')
    if path.exists():
        previous=json.loads(info.read_text())
        if previous.get('hash')!=token:
            raise ValueError(f'Grade or source changed for {name}. Select a new --out folder.')
        check_video(path,count)
        print('Checked',name,count,flush=True)
        return
    tmp=pending(path)
    print('Exposing',name,first,last,flush=True)
    frames=[]
    prev=None
    marks=set(int(round(x)) for x in np.linspace(first,last,5))
    with subprocess.Popen(p422(tmp,cpu),stdin=subprocess.PIPE) as writer:
        for f in range(first,last+1):
            img=develop(shot,f)
            # The audit records values for every frame, including the two fades.
            thumb=cv2.resize(img,(160,90),interpolation=cv2.INTER_AREA)
            err=cv2.absdiff(prev,thumb).mean()/257 if prev is not None else 0.
            frames.append([f,*[round(x/257,3) for x in cv2.mean(thumb)[:3]],round(err,4)])
            prev=thumb
            if f in marks:
                proof(root/'stills'/f'{name}-{f:05}.jpg',img)
            writer.stdin.write(memoryview(np.ascontiguousarray(img)))
            if f%120==0:print(name,'at',f,round(monotonic()-started,2),flush=True)
        writer.stdin.close()
        if writer.wait():raise RuntimeError('Encoder exited with error')
    summary=check_video(tmp,count)
    flat=[q[0] for q in frames[1:] if q[-1]<.009 and 36<q[0]<5900]
    summary.update(dict(first=first,last=last,frames=frames,hash=token,near_stills=flat,
                        elapsed=round(monotonic()-started,2)))
    info.write_text(json.dumps(summary))
    tmp.replace(path)
    print('Printed',name,summary['elapsed'],'seconds',len(flat),'near-stills',flush=True)


def input_list(shots,root):
    lines=['ffconcat version 1.0']
    next_frame=1
    for shot in shots:
        assert next_frame==shot['first']
        next_frame=shot['last']+1
        slug=shot['slug']
        movie=root/(slug+'.mov')
        if not slug.isalpha():raise ValueError(slug)
        rec=json.loads(movie.with_suffix('.json').read_text())
        assert rec['first']==shot['first'] and rec['last']==shot['last']
        assert rec['hash']==signature(shot)
        check_video(movie,shot['last']-shot['first']+1)
        lines.append('file '+slug+'.mov')
    file=root/'project.ffconcat'
    file.write_text('\n'.join(lines)+'\n')
    return file


def assemble(shots,root,mix=SOUND):
    playlist=input_list(shots,root)
    length=shots[-1]['last']
    master=root/MASTER_NAME
    tmp=pending(master)
    # Re-state every frame time as an integer to survive FFconcat microsecond
    # rounding at joins, including the cuts where the score slows down.
    tc='setts=pts=N*1000:dts=N*1000:duration=1000:time_base=1/60000'
    info=['-metadata','title=風待町 ｜ Kazemachi','-metadata','artist=潮間']
    subprocess.run([*CALL,'-f','concat','-safe','1','-i',str(playlist),'-i',str(mix),
                    '-map','0:v:0','-map','1:a:0','-c:v','copy','-bsf:v',tc,
                    '-c:a','pcm_s24le','-ar','48000','-ac','2','-af',f'atrim=end_sample={length*800}',
                    *VIDEO,*info,str(tmp)],check=True)
    print(check_video(tmp,length,True),flush=True)
    tmp.replace(master)
    return master


def distribute(master,length,out,*,quick=False):
    tmp=pending(out)
    inc=['-i',str(master),'-map','0:v:0','-map','0:a:0']
    # BT.709 stays fixed in both the container and VUI. One frame per input
    # timestamp, and a two-second random access interval at most.
    video=['-vf','zscale=rin=limited:r=limited:filter=lanczos:dither=ordered,format=yuv420p',
           '-c:v','libx264','-profile:v','high','-level:v','5.1','-threads','6',
           '-preset','veryfast' if quick else 'medium','-crf','15','-g','120',
           '-x264-params','aq-mode=3:aq-strength=0.82:deblock=-1,-1:open-gop=0',
           '-fps_mode','passthrough',*VIDEO]
    subprocess.run([*CALL,*inc,*video,'-c:a','aac','-b:a','320k','-ar','48000',
                    '-movflags','+faststart+write_colr',str(tmp)],check=True)
    result=check_video(tmp,length,True)
    print(result,flush=True)
    tmp.replace(out)
    return result


if __name__=='__main__':
    parser=ArgumentParser()
    parser.add_argument('action',choices=('develop','join','screen','check'))
    parser.add_argument('names',nargs='*')
    parser.add_argument('--out',type=Path,default=WORKPRINTS)
    parser.add_argument('--cpu',action='store_true')
    parser.add_argument('--sound',type=Path,default=SOUND)
    parser.add_argument('--mp4',type=Path,default=DELIVERY)
    args=parser.parse_args()
    shots=plates()
    n=shots[-1]['last']
    if args.action=='develop':
        if set(args.names)-{s['slug'] for s in shots}:parser.error('Unknown take')
        for shot in shots:
            if not args.names or shot['slug'] in args.names:print_shot(shot,args.out,args.cpu)
    elif args.action=='join':
        assemble(shots,args.out,args.sound)
    elif args.action=='screen':
        distribute(args.out/MASTER_NAME,n,args.mp4)
    else:
        print(check_video(args.mp4,n,True))
