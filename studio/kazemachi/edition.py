"""One immutable shooting location, one walkable edition with extra close-up sets.

The enhanced town is a complete second pack. It can be rebuilt on a CPU while
a different process is reading the original pack for a long film render.
No half-built or stale overlay is ever attached to another street layout.
"""
from hashlib import sha256
from pathlib import Path
from tempfile import mkdtemp
import json
import shutil

from kit import DATA, WORK, GLASS, VERT, World, np, json_dump

TOWN = WORK/'town'


def location():
    if (TOWN/'map.json').is_file() and (DATA/'map.json').is_file():
        base = json.loads((DATA/'map.json').read_text())['revision']
        if json.loads((TOWN/'map.json').read_text()).get('base') == base:
            return TOWN
    return DATA


def digest(folder):
    stream = sha256()
    for p in sorted(folder.iterdir()):
        if p.suffix in ('.kz', '.json', '.png') and p.name != 'map.json':
            with p.open('rb') as f:
                while block := f.read(1 << 20):
                    stream.update(block)
    return stream.hexdigest()


def face_out(folder, meshes):
    """Automotive glazing must show the road from the passenger side.

    The engine shades the outside of the window and skips its inner face.
    Normal orientation is checked on the actual triangles rather than assuming
    that a mirrored side of the body or the tailgate retained its winding.
    """
    fixed = 0
    for vehicle, (file, start, n, count, _) in meshes.items():
        if not vehicle.startswith('kei/') or not vehicle.split('/')[-1].isdigit():
            continue
        path = folder/(file+'.kz')
        v = np.memmap(path, mode='r', dtype=VERT, offset=start, shape=(n,))
        ix = np.memmap(path, mode='r+', dtype='<u4', offset=start+n*VERT.itemsize, shape=(count,3))
        windows = np.flatnonzero(v['c'][ix[:,0],3] == GLASS)
        q = v['p'][ix[windows]]
        normals = np.cross(q[:,1]-q[:,0], q[:,2]-q[:,0])
        axis = np.argmax(abs(normals[:,:2]), axis=1)
        # Side glass uses Y. A flatbed's rear window is just behind its seats.
        dx = q.mean(axis=1)[:,:2]
        if vehicle in ('kei/2', 'kei/3'):
            dx[:,0] -= .75
        sign = (dx*normals[:,:2])[np.arange(len(windows)), axis]
        assert len(windows) == 8 and np.all(abs(sign) > .01), vehicle
        reverse = windows[sign < 0]
        ix[reverse] = ix[reverse,::-1]
        if len(reverse):
            ix.flush()
            fixed += len(reverse)
    return fixed


def new_type():
    # Keep an independent skyline for the new art. The UVs on the base sheet
    # are not pixel-aligned rectangles everywhere (embroidered awnings curve).
    # Estimating remaining space by the paper colour can overprint these edges.
    from atelier import BOARD_SIZE, SHOP
    SHOP.atlas.paste((247,239,228),(0,0,BOARD_SIZE,BOARD_SIZE))
    SHOP.skyline[:] = 0
    SHOP.forms.clear()
    SHOP.height = SHOP.used = 0
    return SHOP


def _pack_type(atlas,side,top):
    """Distribute the little type blocks around an untouched rectangle.

    The first sheet has curved cloth with cropped glyphs, so all its UVs
    must keep their relative positions. Only the new sheet can be repacked.
    Retain the original five-pixel bleed at all mip levels.
    """
    stamps=[]
    for left,bottom,right,ceiling in atlas.forms.values():
        x,y=round(left*side)-6,round((1.-ceiling)*side)-6
        x1,y1=round(right*side)+6,round((1.-bottom)*side)+6
        stamps.append((x,y,x1-x,y1-y))
    stamps.sort(key=lambda v:(-v[3],-v[2],v[1],v[0]))
    best=None
    for width in range(side,8193,256):
        line=np.zeros(width//4,dtype=np.int32)
        line[:side//4]=top
        boxes=[]
        for x,y,w,h in stamps:
            count=(w+3)//4
            # The lowest gap in the skyline. Most glyphs are just a few
            # letters high, so avoid baking a print-sized texture per block.
            levels=np.lib.stride_tricks.sliding_window_view(line,count)
            heights=levels.max(axis=1)
            k=int(heights.argmin())
            row=int(heights[k])
            if row+h>8192:break
            line[k:k+count]=row+h
            boxes.append((x,y,w,h,k*4,row))
        else:
            height=((int(line.max())+63)//64)*64
            candidate=(width*height,width,height,boxes)
            if best is None or candidate[:2]<best[:2]:
                best=candidate
            if side==width:break
    if not best:raise ValueError('Lettering exceeded one 8K texture')
    return best[1:]


def set_type(folder,base_meshes,new_meshes,atlas):
    """Keep lettering in a single GPU texture, remapping print UVs only."""
    from PIL import Image
    from atelier import BOARD_SIZE as side
    from kit import PRINT, LITPRINT

    def groups(meshes):
        for name,start,n,_,_ in meshes.values():
            v=np.memmap(folder/(name+'.kz'),mode='r+',dtype=VERT,offset=start,shape=(n,))
            tag=v['c'][:,3]
            print_id=(tag==PRINT)|(tag==LITPRINT)
            if print_id.any():yield v['uv'], print_id

    bound=min(float(uv[ids,1].min()) for uv,ids in groups(base_meshes))
    top=min(side,int(np.ceil((side*(1.-bound)+12.)/32.))*32)
    width,height=side,max(side, ((top+atlas.height+23)//64+1)*64)
    shifts=None
    if height>8192:
        width,height,boxes=_pack_type(atlas,side,top)
        shifts=np.full((side//4,side//4,2),-32768,dtype=np.int16)
        for x,y,w,h,x1,y1 in boxes:
            shifts[y//4:(y+h)//4,x//4:(x+w)//4]=[x1-x,y1-y]

    for meshes,offset in [(base_meshes,0),(new_meshes,top)]:
        for uv,ids in groups(meshes):
            x,y=uv[ids].astype('d').T
            x*=side
            y=side*(1.-y)
            if offset and shifts is not None:
                dx,dy=shifts[(y/4).astype(int),(x/4).astype(int)].T
                if (dx==-32768).any():raise ValueError('Print coordinate outside its stamp')
                x+=dx
                y+=dy
            else:y+=offset
            if not ((x>0.)&(x<width)&(y>0.)&(y<height)).all():
                raise ValueError('Invalid letter coordinates')
            uv[ids,0]=x/width
            uv[ids,1]=1.-y/height
    sheet=Image.new('RGB',(width,height),(247,239,228))
    path=folder/'lettering.png'
    with Image.open(path) as base:
        assert base.size==(side,side)
        sheet.paste(base.crop((0,0,side,top)))
    if shifts is None:
        sheet.paste(atlas.atlas.crop((0,0,side,atlas.height)),(0,top))
    else:
        for x,y,w,h,x1,y1 in boxes:
            sheet.paste(atlas.atlas.crop((x,y,x+w,y+h)),(x1,y1))
    sheet.save(path,compress_level=3)
    print('Hand lettering',len(atlas.forms),'more designs',top,atlas.height,'on',sheet.size)


def build(folder,source):
    from domestic import build as furnish
    from arcades import frontages, engraved_name
    from foyer import amenities
    from clubrooms import clubrooms
    from woodland import coast_canopy
    from strait import strait
    from shiomi import build as shiomi
    from galleria import build as ginza
    from sumika import build as sumika
    from madogiwa import build as madogiwa
    from hama import build as shirasuna
    from brook import build as mill
    from public_lots import build as services
    from postcards import scout
    from roji import alleys
    from ishidatami import build as stonework
    sheet = json.loads((source/'map.json').read_text())
    if digest(source) != sheet['revision']:
        raise ValueError('Invalid base town revision')
    for path in source.iterdir():
        if path.suffix in ('.kz', '.png', '.json') and path.name != 'map.json':
            shutil.copyfile(path, folder/path.name)
    atlas = new_type()
    raw = json.loads((folder/'world.json').read_text())
    navigation = json.loads((folder/'navigation.json').read_text())
    streets = json.loads((folder/'streets.json').read_text())
    w = World(folder)
    print("Glazing faces oriented", face_out(folder, raw['meshes']))
    try:
        coast_canopy(w,raw,folder)
        memories = furnish(w, raw)
        frontages(w, raw)
        alleys(w, raw, folder)
        stonework(w, raw, folder, streets)
        amenities(w, raw)
        clubrooms(w, raw)
        shiomi(w, raw, folder, streets, navigation)
        ginza(w, raw, streets, navigation)
        mill(w, raw, folder, streets, navigation)
        scout(w, raw)
        strait(w, raw, streets)
        sumika(w, raw, folder)
        madogiwa(w, raw, folder)
        shirasuna(w, raw, folder, streets, navigation)
        services(w, raw, folder, streets, navigation)
    finally:
        for f in w.files.values():
            f.close()
    assert set(w.files).isdisjoint(d[0] for d in raw['meshes'].values())
    assert not raw['meshes'].keys() & w.meshes.keys()
    assert len(memories) == sum(h['use']=='home' for h in raw['houses'])
    from nagi import glazing
    glazing(folder, raw['meshes'] | w.meshes)
    set_type(folder,raw['meshes'],w.meshes,atlas)
    raw['meshes'].update(w.meshes)
    raw['instances'].extend(w.records)
    assert raw['routes'].keys().isdisjoint(w.routes)
    raw['routes'].update(w.routes)
    raw['actors'].extend(w.actors)
    raw['views'].extend(w.views)
    raw['interiors'].extend(w.interiors)
    raw['lights'].extend(w.lights)
    raw['keepsakes'] = memories
    raw['streetNames'] = {k.split('/')[-1]: engraved_name(int(k.split('/')[-1]))
                          for k in w.meshes if k.startswith('street-name/')}
    for k,v in w.stats.items():
        raw['stats'][k] += v
    navigation.update(w.colliders)
    assert raw['stats']['instances'] == len(raw['instances'])
    assert raw['stats']['parts'] == len(raw['meshes'])
    from tachibana import install as install_home
    install_home(folder,raw,navigation,streets,sheet,w.stats)
    from envelopes import fit
    fit(folder,raw)
    from packing import pack
    pack(folder,raw)
    from planting import settle
    settle(folder,raw,navigation)
    json_dump(folder/'world.json', raw)
    json_dump(folder/'navigation.json', navigation)
    json_dump(folder/'streets.json', streets)
    sheet['views'] = raw['views']
    sheet['subtitle'] = f"{len(memories)} 户 · {len(raw['precincts'])} 处公共空间与离岛 · {len(raw['views'])} 个视点"
    sheet['layers']['roads'] = len(streets['links'])
    sheet.update(base=json.loads((DATA/'map.json').read_text())['revision'], fabric=sheet['revision'], revision=digest(folder))
    sheet['closeups'] = dict(w.stats)
    json_dump(folder/'map.json', sheet)
    print('Personal effects', len(memories), dict(w.stats))
    print('New totals', raw['stats'])
    print('Walkable edition', sheet['revision'])


def publish():
    from subprocess import run
    from kit import SRC, ROOT
    stage = Path(mkdtemp(prefix='edition-', dir=WORK))
    try:
        from tempfile import TemporaryDirectory
        import sys
        with TemporaryDirectory(prefix='structure-',dir=WORK) as scratch:
            run([sys.executable, SRC/'assemble.py', '--dir', scratch], check=True, cwd=ROOT)
            build(stage,Path(scratch))
        run(['node', SRC/'survey.mjs', stage, WORK/'dev'/'town-check.json', '--services', '--days'],
            check=True, cwd=ROOT)
        run(['node',SRC/'building_walk.mjs',stage,WORK/'dev'/'building-walk.json',
             '--services','--strict'],check=True,cwd=ROOT)
        run(['node',SRC/'building_roles.mjs',stage,WORK/'dev'/'building-roles.json',
             '--strict'],check=True,cwd=ROOT)
        run(['node',SRC/'catchments.mjs',stage,WORK/'dev'/'catchments.json'],check=True,cwd=ROOT)
        run([sys.executable,SRC/'building_audit.py',stage,WORK/'dev'/'building-audit.json',
             '--strict'],check=True,cwd=ROOT)
        backup = WORK/'backups'/stage.name
        if TOWN.exists():
            backup.parent.mkdir(exist_ok=True)
            TOWN.rename(backup)
        try:
            stage.rename(TOWN)
        except OSError:
            if backup.exists():
                backup.rename(TOWN)
            raise
    finally:
        if stage.exists():
            shutil.rmtree(stage)


if __name__ == '__main__':
    publish()
