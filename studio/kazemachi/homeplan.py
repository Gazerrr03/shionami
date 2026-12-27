"""Finite search over mirrored, measured domestic room graphs.

Coordinates in the solver are metres in a stair-right frame. Only the existing
structural shell is normalised. The fittings are rigid, including the activity
centres and the clearances used for selecting a layout. A compact alternative
changes the catalogue item or the order of rooms, never the person's radius.
"""
from dataclasses import dataclass, asdict
from math import cos, dist
from kit import seed

BRIDGE='04N565-1'
TYPES={
    '港の土間':('angler','cook'),
    '縁側の家':('reader','tea','teacher','gardener'),
    '通り庭':('carver','baker','tailor','florist'),
    '家事回廊':('family','nurse','cyclist'),
    '山手の家':('student','journalist'),
    '平屋':(),
    'アトリエ':('artist','camera','musician'),
    '海の居間':()
}


@dataclass
class Scheme:
    family:str
    generation:str
    members:int
    level:int
    bath_end:int
    galley:str
    screen:str
    entry:str
    bed_axis:str
    staircase:tuple
    outlook:str
    graph:list

    def topology(self):
        # No finish, profession, household number or continuous dimension.
        return '|'.join(sorted(self.graph))


def solve(h,observed):
    w,d=h['dims']
    levels=h['levels']
    lot=h['id']
    a,b=w/2,d/2
    sx=w/8.64
    work=h['work']
    sea=cos(h['yaw'])>.5
    slope=h['origin'][2]>15
    age=['昭和','平成','令和'][seed('era',lot)%3]
    s,dy=h['flight']
    family=next((name for name,jobs in TYPES.items() if work in jobs),'家事回廊')
    if levels==1:family='平屋'
    elif sea and work in ('camera','reader','journalist','tea','student','gardener'):family='海の居間'
    elif slope and seed('hill',lot)%4<2:family='山手の家'
    if lot==BRIDGE:family='アトリエ'
    people=1 if work in ('teacher','student','journalist') else 4 if work in ('family','angler','baker') else 2
    people=min(people,1 if levels==1 else (levels-1)*(2 if w>=8.31 else 1))
    sight='海' if sea else '斜面' if slope else '小庭'
    # First choose the program. Room-to-room access, day/night separation,
    # cooking light and whether callers have to enter the private zone matter.
    candidates=[]
    rejected=[]
    for floor in range(min(2,levels)):
        if floor and (w<9.1 or d<8.65 or family not in ('海の居間','山手の家','アトリエ','通り庭') or levels==2 and people>2):continue
        for end in (-1,1):
            # On the street side reserve a full shoe bay between the cistern
            # and the opening, and keep the wet wall off the door pocket.
            if end<0 and (levels==1 or a-1.36*sx-.18<2.88 or d<8.11):
                rejected.append('street wet bay')
                continue
            for kitchen in ['side','rear']:
                if (levels==1 or d<8.45 or w<7.4) and kitchen=='side':continue
                for screen in ['open','return','through']:
                    for entry in ('recess','lattice','court'):
                        if (screen=='through' or entry=='court') and (w<8.27 or d<8.27):continue
                        if entry=='lattice' and end<0 or levels==1 and entry!='recess':continue
                        if family=='平屋' and screen!='return' or floor and screen!='open':continue
                        if end<0 and entry=='court':continue
                        axes=['along','cross'] if a-.18-.62>=3.61 and people<=1 else ['along']
                        for axis in axes:
                            # The dining zone is opposite the sanitary bay.
                            # Each adjacency corresponds to a separate opening
                            # or continuous unobstructed run in the builder.
                            paths=['front:hall','hall:work','hall:wash','wash:wc','wash:bath',
                              'hall:stairs:'+str((s,dy)) if levels>1 else 'hall:bed',
                              'hall:service-'+('street' if end<0 else 'garden'),
                              'hall:galley-'+kitchen,'meal:level'+str(floor),
                              'bed:night-wc','levels:'+str(levels)]
                            if entry=='court':paths.append('hall:display-court')
                            if entry=='lattice':paths.append('hall:bench-screen')
                            if h.get('terrace'):paths.append('hall:terrace')
                            paths+=['meal:'+screen,'bed:'+axis]
                            config=Scheme(family,age,people,floor,end,kitchen,screen,entry,axis,(s,dy),sight,paths)
                            key=config.topology()
                            # Limit repetition among neighbours, not just globally.
                            adjacent=sum(1 for origin,k in observed if k==key and dist(origin,h['origin'])<20.)
                            affinity=(floor==(family=='海の居間' or family=='アトリエ' and levels==3))*2.6
                            affinity+=(kitchen=='side')==(family in ('通り庭','港の土間'))
                            affinity+=(end<0)==(family=='海の居間' or (slope and dy<0))
                            affinity+=(entry=='lattice')==(age=='昭和')
                            affinity+=(screen=='through')==(family in ('家事回廊','通り庭'))
                            affinity+=1.8*(family=='アトリエ' and entry=='court')
                            score=affinity+seed('pattern',lot,key)/2**32*2-100*adjacent
                            candidates.append((score,config))
    if not candidates:raise ValueError((lot,'No room graph fits',rejected))
    def order(row):return row[0]
    winner=max(candidates,key=order)[1]
    observed.append((h['origin'],winner.topology()))
    return {**asdict(winner),'topology':winner.topology(),'evaluated':len(candidates),
            'excluded':sorted(set(rejected)),'uses':[],'doors':[],'objects':[]}
