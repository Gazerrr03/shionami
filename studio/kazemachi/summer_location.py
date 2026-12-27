"""Freeze the city, stage properties and animation inputs for the short.

Take receipts still include the Blender scripts themselves. Local Node resolves
'three' through the workspace, as in the engine. Re-running this module verifies
the frozen files, so a live map update cannot affect a later shot or a pickup.
"""
from hashlib import sha256
import json
from pathlib import Path
from tempfile import mkdtemp
import shutil

from kit import SRC, WORK
from edition import digest, location as live_location, TOWN

SUMMER = WORK/'summer'
PIN = SUMMER/'location'
BAKE = ('kazemachi/summer_bake.mjs','engine/city-motion.mjs','engine/city-hanabi.mjs')
PAPER = ('ticket.png','letter.png','message.png')


def location():
    return PIN/'town' if PIN.exists() else live_location()


def playback():
    return PIN/'studio' if PIN.exists() else SRC.parent


def cards():
    return (PIN if PIN.exists() else SUMMER)/'art'


def fingerprints(root):
    assets = [root/'studio'/part for part in BAKE] + [root/'art'/card for card in PAPER]
    assets.append(root/'town/map.json')
    return {p.relative_to(root).as_posix(): sha256(p.read_bytes()).hexdigest() for p in assets}


def inspect(root):
    revision = json.loads((root/'town/map.json').read_text())['revision']
    if digest(root/'town') != revision:
        raise ValueError('Incomplete city assets')
    return {'revision':revision, 'assets':fingerprints(root)}


def freeze():
    SUMMER.mkdir(parents=True, exist_ok=True)
    if not PIN.exists():
        if live_location() != TOWN:
            raise ValueError('Run prepare.py --detail before shooting')
        folder = Path(mkdtemp(prefix='pending-', dir=SUMMER))
        shutil.copytree(TOWN,folder/'town')
        for item in BAKE:
            out=folder/'studio'/item
            out.parent.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(SRC.parent/item, out)
        (folder/'art').mkdir()
        for card in PAPER:
            shutil.copyfile(SUMMER/'art'/card,folder/'art'/card)
        record = inspect(folder)
        (folder/'pinned.json').write_text(json.dumps(record,indent=2)+'\n')
        folder.rename(PIN)
    record = json.loads((PIN/'pinned.json').read_text())
    if inspect(PIN) != record:
        raise ValueError('The pinned city or its playback source changed')
    print('Shooting location',record['revision'])


if __name__=='__main__':
    freeze()
