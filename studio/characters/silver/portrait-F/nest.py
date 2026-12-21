"""Seat the underlayers beneath the hero locks, across all face correctives.
Work in original head coordinates, applying the same offset to the base and each key."""
def nest(o):
    tag=o.name.split(' · ',1)[-1][:2]
    if o.name in ('B | Lapel silk','B | Lapel thread'):tag='lapel'
    if tag not in ('01','03','05','18','Un','09','34','lapel'):return
    me=o.data
    x,d,y=read(me.vertices).T
    move=np.zeros((len(x),3))
    u,z,v=move.T
    if tag=='01':
        # Hide the blunt start of the thin leading lock within its root.
        z+=7*gauss(y,132,21)
        u+=3*gauss(y,132,21)
    if tag=='03':
        # Keep the top of the diagonal sweep above the temple lock.
        z-=1.1*gauss(y,105,52)
        v-=4.2*gauss(y,87,53)
        # Tuck the tip behind the lower bend rather than ending against the eye.
        u+=5*gauss(y,323,42)
        v-=4*gauss(y,340,39)
    if tag=='05':
        root=gauss(y,87,56)
        z-=20*root
        u+=1.6*root
        v-=5.3*root
        # Close the open sliver at the side of the forehead.
        fan=gauss(y,225,78)
        z+=fan*ease((d-128)/35)*16.
        u+=fan*5.
        z-=3.7*gauss(y,290,61)
    if tag=='18':
        u-=6.8*gauss(y,163,68)
        z-=4.5*gauss(y,210,69)
        u+=3*gauss(y,301,52)
    if tag=='09':
        z-=gauss(y,248,115)*7.
        u+=gauss(y,184,82)*3.
    if tag=='Un':
        border=ease((y-225)/70)*ease((np.abs(x)-108)/46)
        u-=np.sign(x)*border*19
        z+=border*16
    if tag=='lapel':
        # Feed the strand at the lapel underneath the longer strand behind the ear.
        weight=1-ease((y-600)/177)
        u-=15*weight
        z+=27*weight
    if tag=='34' and o.name.endswith('.L'):
        u+=5*gauss(y,547,70)
        z-=9*gauss(y,562,75)
    delta=(move*[F/S,D/S,-F/S]).astype('f')
    def apply(points):
        a=np.empty_like(delta)
        points.foreach_get('co',a.ravel())
        points.foreach_set('co',(a+delta).ravel())
    if me.shape_keys:
        for key in me.shape_keys.key_blocks:apply(key.data)
    apply(me.vertices)
    me.update()
for o in hair:nest(o)
