"""Build the shared native geometry pack and walkable city metadata."""
import argparse, hashlib, time, shutil, tempfile
from rooms import *
from atelier import SHOP, swatches
from plan import Town
from plants import prepare_trees


def homes(w,town,extra=()):
    from merchants import stock
    for l in [*town.lots,*extra]:
        if l.use=='park':continue
        use,k=house_type(l)
        prefix=house_kit(w,use,k)
        *_,levels=look(use,k)
        scale=furnish_exterior(w,l,use,k)
        for part,layer in (('shell','shell'),('cover','covers'),('trim','trim'),('ridge','ridge'),('far','far')):
            w.place(prefix+'/'+part,l.p,l.yaw,scale,layer,l.id)
        indoors(w,l,levels,scale)
        stock(w,l,scale)
        w.houses.append(dict(id=l.id,name=l.title,use=l.use,work=l.jobs if use=='home' else l.use,
                district=l.district,door=rnd(l.front),origin=rnd(l.p),yaw=round(l.yaw,6),
                dims=rnd([l.width,l.depth]),levels=levels,kit=prefix,flight=hand(use,k),
                terrace=terrace(use,k) and levels>1))
    print('Occupancy',len(w.houses),'buildings',sum(h['levels'] for h in w.houses),'furnished levels',flush=True)


def build(w,town,only=''):
    from precinct import NAMES
    for key,slot in town.sites.items():
        if key.startswith('site-'):slot[2]=NAMES[slot[1]]
    from kazemichi import survey, west_headland
    extra=survey(town) if only!='houses' else []
    if only!='houses':
        import ropeway
        ropeway.survey(town)
    town.export(w.dir)
    prepare_props(w)
    prepare_fences(w)
    prepare_trees(w)
    homes(w,town,extra)
    print('Generated',w.stats['unique_triangles'],'unique triangles',flush=True)
    if only!='houses':
        from ribbons import streets
        from horizon import horizon
        horizon(w)
        from port import harbour, beach, sea_rocks
        harbour(w)
        sea_rocks(w)
        streets(w,town)
        beach(w)
        from places import community
        community(w,town)
        from transit import departures, garages
        departures(w,town)
        garages(w,town)
        from residents import commuters
        commuters(w,town)
        from breeze import breeze, carp, shopping_street, regatta, hanabira
        breeze(w)
        carp(w)
        shopping_street(w)
        west_headland(w)
        ropeway.departures(w)
        from alley import slopes
        slopes(w,town)
        from nekos import neighbours
        neighbours(w)
        regatta(w)
        hanabira(w)
    if not (w.dir/'surfaces.png').exists():swatches(w.dir)
    for name in ('sora.png','yoizora.png'):shutil.copyfile(ART/name,w.dir/name)
    SHOP.save(w.dir)
    w.finish()
    if not only:
        # The workspace presents this generated manifest as a read-only map.
        # A deterministic content signature survives a move to another machine.
        digest=hashlib.sha256()
        for file in sorted(w.dir.iterdir()):
            if file.suffix not in ('.kz','.json','.png') or file.name=='map.json':continue
            with file.open('rb') as data:
                while part:=data.read(1<<20):digest.update(part)
        json_dump(w.dir/'map.json',dict(name='風待町 · 滨海小城',city='kazemachi',version=1,
          revision=digest.hexdigest(),views=w.views,waterLevel=None,
          layers=dict(terrain=1,roads=len(town.graph.edges),parcels=len(w.houses)+len(w.precincts),
            buildings=len(w.houses)+len(w.precincts),interiors=sum(h['levels'] for h in w.houses)),
          subtitle=f'{len(town.audit)} 户 · {len(w.precincts)} 处公共空间 · {len(w.views)} 个视点'))


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--only',default='')
    args.add_argument('--dir',default=str(DATA))
    opt=args.parse_args()
    start=time.perf_counter()
    target=Path(opt.dir).resolve()
    if opt.only and target==DATA.resolve():
        target=WORK/('partial-'+opt.only)
    if target==DATA.resolve():
        # Stage a complete city before switching the local studio to it. A
        # failed generator, missing add-on or atlas overflow leaves the last
        # playable revision intact. Older assets stay out of the HTTP root.
        WORK.mkdir(parents=True,exist_ok=True)
        pending=Path(tempfile.mkdtemp(dir=WORK,prefix='pack-'))
        build(World(pending),Town())
        prior=WORK/'backups'/pending.name
        if target.exists():
            prior.parent.mkdir(exist_ok=True)
            target.rename(prior)
        try:pending.rename(target)
        except OSError:
            if prior.exists():prior.rename(target)
            raise
    else:
        build(World(target),Town(),opt.only)
    print('Build time',round(time.perf_counter()-start,1),'s',flush=True)
