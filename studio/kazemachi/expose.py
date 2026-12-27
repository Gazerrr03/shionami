"""Run a finite Cycles shot list sequentially on one GPU, with crash recovery.

The film renderer writes pending EXRs in the same directory and publishes them
by atomic rename. Each take is pinned to one source sheet and one asset version.
Use a fresh output root after revising the cut. No render farm is required.
"""
from argparse import ArgumentParser
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from time import monotonic
import json
import os
import shutil
import subprocess
import sys

from kit import DATA, SRC, WORK


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def build_id(summer=False):
    names=('kit.py','motion.py','blender_city.py','cycles_art.py','film.py','framing.py')
    folder=DATA
    files={k:SRC/k for k in names}
    if summer:
        from summer_location import location, playback, cards, BAKE, PAPER
        folder=location()
        for name in ('summer.py','summer_effects.py','summer_location.py','master.py'):
            files[name]=SRC/name
        for part in BAKE:
            files[part]=playback()/part
        for card in PAPER:
            files[card]=cards()/card
    files.update(world=folder/'world.json',manifest=folder/'map.json')
    return {name:digest(file) for name,file in files.items()}


def blender():
    name=os.environ.get('BLENDER') or shutil.which('blender')
    if not name and sys.platform=='darwin':
        name='/Applications/Blender.app/Contents/MacOS/Blender'
    if not name or not Path(name).is_file():
        raise FileNotFoundError('Set BLENDER to the path of your Blender executable')
    return name


def tell(*info):
    print(datetime.now(timezone.utc).isoformat(timespec='seconds'),*info,flush=True)


def expose(options,shot):
    name=shot['slug']
    root=options.out/name
    root.mkdir(parents=True,exist_ok=True)
    page=options.edit/(name+'.json')
    sheet=json.loads(page.read_text())
    first,last=shot['first'],shot['last']
    assert first==sheet['first'] and last==sheet['last'] and last-first+1==len(sheet['tracks'])
    assert all(v==sheet[k] for k,v in shot.items())
    summer=getattr(options,'summer',False)
    receipt=build_id(summer) | {'camera':digest(page),'samples':options.spp or shot['samples']}
    record=root/'take.json'
    if record.exists() and json.loads(record.read_text())!=receipt:
        raise RuntimeError(f'The inputs to {name} changed. Use a new output directory.')
    if not record.exists():
        record.write_text(json.dumps(receipt,indent=2)+'\n')

    def pending():
        return [k for k in range(first,last+1) if not (root/f'{k:05}.exr').is_file()]

    start=monotonic()
    left=pending()
    expected=len(left)
    if not left:
        tell(name,'is complete')
        return
    if shutil.disk_usage(root).free<expected*(2560*1440*6+65536)+3_000_000_000:
        raise OSError('Insufficient space for this take')
    command=[blender(),'-b','--factory-startup','-t',str(options.threads),
        '--python-exit-code','2','-P',str(SRC/('summer.py' if summer else 'film.py')),'--',str(page),'--out',str(options.out)]
    if options.spp:command+=['--spp',str(options.spp)]
    env=os.environ.copy()
    if sys.platform=='darwin':
        env.update(MallocNanoZone='0',MallocXzone='0')
        env.setdefault('CYCLES_CONCURRENT_STATES_BASELINE','1048576')
        env.setdefault('CYCLES_CONCURRENT_STATES_MIN','262144')
        env.setdefault('CYCLES_CONCURRENT_STATES_MAX','2097152')
    if options.until:
        command+=['--count',str(options.until)]
        left=left[:options.until]
    for attempt in range(1,4):
        tell(name,'try',attempt,'from',left[0],'to',left[-1],'samples',receipt['samples'],'PID',os.getpid())
        with (root/'render.log').open('a') as stream:
            result=subprocess.run(command+['--at',str(left[0]-first)],stdout=stream,stderr=subprocess.STDOUT,env=env)
        left=pending()
        if not left or (options.until and result.returncode==0):
            duration=monotonic()-start
            tell(name,'finished',expected-len(left),'frames in',round(duration,2),'seconds',
                 round(duration/max(1,expected-len(left)),2),'s/frame')
            return
        tell(name,'status',result.returncode,'remaining',len(left))
        if result.returncode in (2,-2,130):break
    raise RuntimeError('See '+str(root/'render.log'))


if __name__=='__main__':
    cli=ArgumentParser()
    cli.add_argument('names',nargs='*',help='Optional slug list in desired order')
    cli.add_argument('--summer',action='store_true',help='Use the walkable city and the short film reel')
    cli.add_argument('--edit',type=Path)
    cli.add_argument('--out',type=Path)
    cli.add_argument('--threads',type=int,default=8)
    cli.add_argument('--spp',type=int,help='Samples for a separate test print')
    cli.add_argument('--until',type=int,help='Limit the number of frames per take for a test print')
    args=cli.parse_args()
    if args.summer:
        from summer_location import freeze
        freeze()
    folder=WORK/'summer' if args.summer else WORK
    args.edit=args.edit or folder/'reel'
    args.out=args.out or folder/'negatives'
    plan=json.loads((args.edit/'edit.json').read_text())
    shots={shot['slug']:shot for shot in plan}
    names=args.names or list(shots)
    if set(names)-shots.keys():
        cli.error('Unknown shot name')
    failed=[]
    for name in names:
        try:
            expose(args,shots[name])
        except RuntimeError as e:
            tell('Skipped',name,str(e))
            failed.append(name)
    if failed:
        sys.exit('Revisit: '+', '.join(failed))
    tell('Finished',len(names),'takes')
