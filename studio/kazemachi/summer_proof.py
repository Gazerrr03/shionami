"""Small CPU work prints for camera checks, without claiming the Metal queue."""
import argparse, subprocess
from pathlib import Path
from time import monotonic
from kit import WORK,SRC
from expose import blender
from develop import proof, grade, OpenEXR
import json,os

SUMMER=WORK/'summer'


def print_proof(args,shots):
    target=WORK/'plates'/args.album
    keys=args.shots or list(shots)
    target.mkdir(parents=True,exist_ok=True)
    for name in keys:
        t=monotonic()
        shot=shots[name]
        edit=SUMMER/'reel'/(name+'.json')
        log=target/(name+'.log')
        if not args.print_only:
            cmd=[blender(),'-b','--factory-startup','-t',str(args.threads),'--python-exit-code','2',
                 '-P',str(SRC/'summer.py'),'--',str(edit),'--out',str(target),'--proof',*args.fractions,
                 '--width',str(args.width),'--spp',str(args.samples),'--overwrite','--cpu']
            with open(log,'w') as out:
                result=subprocess.run(cmd,stdout=out,stderr=subprocess.STDOUT,
                                      env=dict(os.environ,MallocNanoZone='0',MallocXzone='0'))
            if result.returncode:
                print(log.read_text()[-1180:],flush=True)
                result.check_returncode()
        for k,q in enumerate(args.fractions):
            frame=shot['first']+round(float(q)*(shot['last']-shot['first']))
            path=target/name/f'{frame:05}.exr'
            with OpenEXR.File(str(path)) as file:
                image=grade(shot,file.channels()['RGB'].pixels.astype('f'))
            proof(target/(name+'-'+str(k)+'.jpg'),image)
        print('Proof',name,len(args.fractions),round(monotonic()-t,2),'s',flush=True)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('album')
    parser.add_argument('shots',nargs='*')
    parser.add_argument('--width',type=int,default=736)
    parser.add_argument('--samples',type=int,default=4)
    parser.add_argument('--threads',type=int,default=3)
    parser.add_argument('--fractions',nargs='+',default=['0','.5','1'])
    parser.add_argument('--print-only',action='store_true')
    opt=parser.parse_args()
    print_proof(opt,{s['slug']:s for s in json.loads((SUMMER/'reel'/'edit.json').read_text())})
