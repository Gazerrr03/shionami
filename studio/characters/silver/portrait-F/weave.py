"""Brush fields in the native UV strips of each closed 3D lock.
No dependency on a view, the line drawing, a baked camera or a reference photo."""
silver_tint=(1,1,1,1)
def silkAtlas():
    from numpy import sin,cos,abs,exp
    def ramp(v,x,y):return ease((v-x)/(y-x))
    def bell(x,r):return exp(-np.square(x/r))
    def sat(x):return np.clip(x,0,1)
    def field(o,n,w,h):
        # Find the two rails by the seam of the original UV. Interpolate their positions in 3D.
        raw=read(o.data.vertices)[:-2].reshape(-1,n,3)
        rails=np.stack([raw[:,n//2],(raw[:,n//4]+raw[:,3*n//4])/2,raw[:,0]],axis=1)
        a=np.linspace(0,len(raw)-1,h)[:,None]
        j=np.minimum(a.astype(int),len(raw)-2)
        r=rails[j[:,0]]+(a-j)[:,:,None]*(rails[j[:,0]+1]-rails[j[:,0]])
        p=np.linspace(-1,1,w,dtype='f')[None,:]
        def axis(k):
            l,m,r1=[r[:,i:i+1,k].astype('f') for i in range(3)]
            return m + p*.5*(r1-l) + p*p*(.5*(r1+l)-m)
        y=axis(2);x=axis(0);z=axis(1)
        return p,(a/(len(raw)-1)).astype('f'),x,z,y
    # Per lock: pearl value, position/height of broad reflection, strength,
    # axis offset and depth of shoulder. The back layer stays in cool shade.
    plan={
      1:(209,245,39,.94,-.12,36),3:(201,215,48,.84,.10,36),5:(212,216,98,.89,.06,42),
      6:(189,188,120,.55,-.17,32),7:(163,197,100,.28,-.24,32),8:(221,202,150,.95,-.28,34),
      9:(205,186,117,.85,-.22,39),10:(216,182,128,.88,.22,23),11:(224,133,97,.97,.12,38),
      12:(151,89,40,.28,-.17,28),18:(184,194,98,.63,.24,32),19:(190,249,54,.49,.13,21),
      20:(220,132,117,.86,.09,33),21:(168,230,99,.41,-.05,34),22:(208,247,116,.78,-.09,34),
      24:(182,182,92,.59,.16,31),32:(197,195,115,.67,.16,29),33:(184,212,112,.76,.19,34),
      34:(193,192,126,.81,-.24,36),35:(186,200,101,.73,.1,35),36:(206,197,100,.92,.07,31),
      37:(162,256,85,.28,-.3,24),38:(184,201,97,.60,.13,32)}
    def pearl(value,glint):
        stops=[75,117,148,177,195,218,248]
        green=np.interp(value,stops,[70,114,147,179,197,220,248])
        blue=np.interp(value,stops,[130,169,196,215,229,244,253])
        rgb=np.stack((value,green,blue),-1)
        return rgb+(np.array([248.,248.,253.])-rgb)*sat(glint)[:,:,None]
    def colour(o,n,w,h):
        tag=int(o.name.split(' · ')[1])
        b,centre,width,strength,axis,roll=plan[tag]
        p,a,x,z,y=field(o,n,w,h)
        # Bend the highlight along the groom. Keep the roots, turns and
        # tips legible without a row of identical notches on every lock.
        u=p+(.055-.15*a+.12*a*a)*(1-p*p)
        side=-1 if tag in (3,5,7,9,18,19,33,35) else 1
        d=u-axis+side*.12*(a-.41)
        dy=y-centre+side*(u*16+7*u*u)
        rim=1.-abs(p)
        value=b-roll*(.68*abs(u)**2.6+.29*bell(u-side*.64,.36))
        value-=12*bell(rim,.154)+37*bell(rim,.038)
        value+=8*bell(y-158,102)-11*bell(y-330,84)+6*bell(y-430,88)
        value+=6*bell(d+.1,.47)-14*bell(y-72,39)
        if tag in (3,1,19):
            value-=12*bell(y-316,52)+6*bell(y-265,86)
            value+=5*bell(y-408,76)
        if tag in (8,10,11,20,22):
            value+=11*bell(y-174,170)
        if tag in (5,9,18,21,24):
            value-=8*bell(y-115,47)+7*bell(y-373,59)
        if tag>=32:
            value+=7*bell(y-459,226)+9*bell(y-592,138)-8*bell(y-823,168)
        # A broad pool of light and a sparse, hand-placed secondary reflection.
        # Gaussian longitudinal falloff with rounded tips, no random texture.
        glint=.52*bell(d,.63)*bell(dy,1.33*width)+.46*bell(d-.06,.235)*bell(dy,width)
        if tag in (1,3,5,8,9,10,11,20,34,36):
            glint+=.49*bell(d+.31+.054*dy/width,.052)*bell(dy+.15*width,width*1.36)
            value-=5*bell(d-.40,.042)*bell(dy,width*1.65)
        if tag in (1,3):
            glint+=.48*bell(d-.43,.092)*bell(dy-6,.83*width)
        if tag in (8,11,20,10):glint+=.27*bell(y-128,142)*bell(d-.17,.56)
        if tag>=32:glint+=.66*bell(y-551,187)*bell(d+.29,.29)
        # Unequal long strokes trace a few chosen planes of the lock.
        # Each pass is located in its own surface coordinates and tapers at both ends.
        def stroke(offset,span,at,radius,bend,soft=.32):
            q=(y-at)/span
            shift=offset+bend*q+.075*side*(1.-q*q)
            taper=1.-q*q
            return ramp(taper-abs(u-shift)/radius,-soft,soft)
        # Keep the shoulder of the lock separate from the reflected light.
        value-=4*bell(rim,.146)+9*bell(rim,.044)
        value-=7*bell(d-side*.48,.195)*bell(y-268,170)
        value+=7*bell(d+side*.33,.19)*bell(y-258,165)
        if tag in (3,1):
            c=centre
            value+=6*bell(y-319,71)
            glint*=.87
            glint+=.64*stroke(-.34,68,c+3,.092,-.055)
            glint+=.57*stroke(-.54,94,c-8,.027,-.08)
            glint+=.41*stroke(.25,51,c-6,.13,.045,.52)
            glint+=.39*stroke(.39,72,c-12,.024,.045)
            glint+=.48*stroke(.7,133,201,.036,.105)
            value-=11*stroke(-.59,141,255,.079,-.11,.69)
            value+=13*stroke(.12,136,344,.037,.17,.6)
        if tag in (5,8,9,10,11,20,22):
            glint+=.66*stroke(-.29,150,201,.122,-.14)
            glint+=.57*stroke(-.47,162,195,.024,-.13)
            glint+=.58*stroke(.42,126,182,.051,.16)
            glint+=.29*stroke(.51,178,220,.024,.14)
            glint+=.33*stroke(-.53,129,357,.045,.19)
            value-=14*stroke(.57,185,285,.10,.19,.6)
            value+=9*stroke(-.57,143,332,.055,-.09)
        if tag in (8,10,11,20):
            value+=12*bell(y-254,120)
            glint+=.58*bell(y-172,129)*bell(d-.16,.66)
        if tag in (9,18,24,32,33,34,35,36,38):
            glint+=.61*stroke(-.28,160,214,.10,-.085)
            glint+=.47*stroke(.42,201,261,.038,.18)
            glint+=.34*stroke(.31,181,222,.025,.12)
            glint+=.56*stroke(-.37,232,505,.088,-.17)
            glint+=.51*stroke(-.52,163,509,.031,-.15)
            value-=11*stroke(.26,205,462,.091,.18,.6)
        if tag in (1,3):
            value+=7*bell(y-211,75)
            value-=5*bell(y-104,52)*bell(d,.89)
            glint+=.12*bell(y-centre,47)*bell(d,.73)
        if tag in (6,7,12,18,19,22,24):
            value+=9*bell(y-269,167)
        if tag>=32:
            value-=7*bell(y-222,146)
        if tag in (1,3,5,8,9,11,34,35,36):
            # Keep a narrow secondary plane at each turn. Feather it into
            # the shoulder of the broad stroke and leave the tips clear.
            bend=side*.1
            shadow=stroke(-.68,193,267,.089,bend,.6)
            lit=stroke(-.59,162,251,.028,bend,.54)
            value+=16*lit-9*shadow
            glint+=.27*stroke(.62,133,221,.022,-.07,.53)
        if tag in (1,3):
            glint+=.24*stroke(-.16,73,centre-11,.032,-.062,.65)
            glint+=.3*stroke(.52,91,centre-14,.039,.07,.46)
        if tag in (9,5):
            glint*=.87
            value-=2.5*bell(y-218,157)
        return pearl(value,glint*strength*ramp(rim,.03,.26))
    def longStrip(x):
        a=np.linspace(0,1,1024,dtype='f')[:,None]
        u=np.linspace(-1,1,120,dtype='f')[None,:]
        v=u+(.18-.36*a)*(1-u*u)*(-1 if x%2 else 1)
        val=[191,182,196,174,185,191,170,194][x]-32*abs(u)**2-21*bell(1.-abs(u),.055)
        val=val+9*bell(a-.28,.22)-11*bell(a-.58,.17)+7*bell(a-.89,.12)
        glow=(.65*bell(v+.15,.36)+.26*bell(v-.28,.067))*bell(a-(.19+.023*x),.19)
        glow+=.43*bell(v-.13,.29)*bell(a-.74,.17)
        return pearl(val,glow)
    def image(label,pixels):
        h,w,_=pixels.shape
        img=bpy.data.images.new('F · '+label,width=w,height=h,alpha=False)
        img.colorspace_settings.name='sRGB'
        for row in range(0,h,128):
            rgb=pixels[row:row+128,:,:3]
            rgb[:]=np.clip(rgb,0.,255.)/255.
        img.pixels.foreach_set(pixels.ravel());img.update()
        img.filepath_raw='//F-'+label+'.png';img.file_format='PNG';img.pack()
        return img
    buf=np.ones((3584,2048,4),'f')
    count=0
    for ob in hair:
        if not ob.active_material.name.startswith('Clay · Fibre ') or 'lengths' in ob.active_material.name:continue
        n,uv=layout(ob)
        ox,oy=np.floor(uv.min(0)*[2048,3584]).astype(int)
        right,top=np.floor(uv.max(0)*[2048,3584]).astype(int)
        w,h=right-ox+1,top-oy+1
        assert w in (246,54) and h in (694,374),(ob.name,w,h)
        px=colour(ob,n,w,h)
        buf[oy-5:top+6,ox-5:right+6,:3]=np.pad(px,((5,5),(5,5),(0,0)),mode='edge')
        count+=1
    print('F atlas',count,flush=True)
    main=image('Silver',buf)
    tiny=np.ones((1024,1024,4),'f')
    for k in range(8):tiny[:,k*128:k*128+128,:3]=np.pad(longStrip(k),((0,0),(4,4),(0,0)),mode='edge')
    tail=image('Lengths',tiny)
    for m in bpy.data.materials:
        if not m.name.startswith('Clay · Fibre '):continue
        t=m.node_tree;n=t.nodes;silk=n['Silk']
        silk.image=tail if 'lengths' in m.name else main
        silk.label='F · Pearl and shadow'
        t.links.new(silk.outputs[0],n['E · Porcelain silver'].inputs[1])
        n['E · Porcelain silver'].inputs[0].default_value=.81
        n['Pearl'].inputs['Strength'].default_value=1.0
        n['Pearl strength'].inputs[1].default_value=.992
silkAtlas()


# The backing sheet is a closed, 64-column curtain. Shade its shadowed
# folds per vertex, preserving the silhouette of every foreground lock.
def innerFall():
    o=sc.objects["08 · Lining"]
    me=o.data
    xyz=read(me.vertices)
    rows=xyz[:-2].reshape(-1,64,3)
    assert (np.ptp(rows[:,:,2],axis=1)<.01).all()
    x,d,y=xyz.T
    u=np.abs(x)/np.maximum(90.,159.+.136*(y-430.))
    v=148+14*gauss(y,565,172)-8*gauss(y,377,71)
    v+=23*gauss(u,.78,.136)-18*gauss(u,.42,.113)+15*gauss(u,.18,.12)
    v+=11*gauss(y,952,217)-11*gauss(y,1397,350)
    rgb=np.stack([v,v+1,v*.66+93],axis=1)/255.
    a=me.color_attributes.new(name='Inner silver',type='FLOAT_COLOR',domain='POINT')
    rgba=np.ones((len(x),4),'f')
    rgba[:,:3]=np.power((rgb+.055)/1.055,2.4)
    a.data.foreach_set('color',rgba.ravel())
    mat=bpy.data.materials.new('F · Lining')
    mat.use_nodes=True
    tree=mat.node_tree
    source=tree.nodes.new('ShaderNodeVertexColor')
    source.layer_name=a.name
    shader=tree.nodes.new('ShaderNodeEmission')
    source.location=(-460,0);shader.location=(-180,0)
    tree.links.new(source.outputs['Color'],shader.inputs[0])
    tree.links.new(shader.outputs[0],tree.nodes['Material Output'].inputs[0])
    o.active_material=mat
innerFall()

