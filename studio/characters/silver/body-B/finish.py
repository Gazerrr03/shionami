"""Embedded, tileable silk weave in garment UV space. The pattern never samples the concept art."""
def silk(label,base,low,amount,pattern):
    n=512
    v,u=np.mgrid[0:n,0:n]/n
    # A broken twill under an eight-petal jacquard. Threads cross on alternating picks.
    weave=(.5+.5*np.cos(tau*(u*74-v*2)))*(.55+.45*np.cos(tau*(v*82+u*2)))
    x=u-.5;y=v-.5;radius=np.hypot(x,y);a=np.arctan2(x,y)
    motif=soften(radius-(.205+.104*np.cos(a*4)),0,.011)+.75*soften(radius-(.101+.035*np.cos(8*a)),0,.009)
    edge=soften(abs(x)+abs(y),.422,.014)+.5*soften(abs(x)+abs(y),.462,.006)
    p=np.clip(amount*(motif+edge*.62)*pattern+(1-weave)*.052+.025*np.cos(tau*(u+v)),0.,1.)
    rgb=np.asarray(color(bytes.fromhex(base)))+p[:,:,None]*(np.asarray(color(bytes.fromhex(low)))-np.asarray(color(bytes.fromhex(base))))
    tile=bpy.data.images.new(label,width=n,height=n,alpha=False)
    tile.pixels.foreach_set(np.ascontiguousarray(rgb,dtype='f').ravel());tile.update()
    tile.filepath_raw='//'+label+'.png';tile.file_format='PNG';tile.pack()
    mat=fabric(label,base,.69);nodes=mat.node_tree.nodes
    tex=nodes.new('ShaderNodeTexImage');tex.name='Weave';tex.image=tile;tex.interpolation='Linear';tex.extension='REPEAT'
    tex.location=(-580,290);pbs=nodes['Principled BSDF'];mat.node_tree.links.new(tex.outputs[0],pbs.inputs['Base Color'])
    return label
cloth=silk('Pearl damask','f7f4ff','a4a7d6',.112,1)
lining=silk('Mist damask','ece8fc','a3a6db',.17,1)
velvet=silk('Twilight damask','9789b6','e8defa',.20,1)
trail=silk('Iris facing','c0ccf8','7786cf',.127,1)
def textile(ob,key,size,strip=None):
    me=ob.data;p=plate(ob);x,d,t=p.T
    if strip is not None:
        nu,nv,span,drop=strip
        u=np.arange(len(p))%(2*nu+2);u=np.minimum(u,2*nu+1-u)/nu
        v=np.arange(len(p))//(2*nu+2)/nv
        coords=np.column_stack((u*span,v*drop))/size
    else:
        coords=np.column_stack(((x+.38*d),t+.21*d))/size
    uv=me.uv_layers.new(name='Tailoring')
    loops=np.zeros(len(me.loops),dtype=np.int32);me.loops.foreach_get('vertex_index',loops)
    uv.uv.foreach_set('vector',np.ascontiguousarray(coords[loops],dtype='f').ravel())
    replace(ob,key);me.update()
for ob in meshes():
    n=ob.name
    if n.startswith('Cape | shoulder drape'):textile(ob,lining,38,(52,64,160,316))
    elif n.startswith('Jacket | side panel'):textile(ob,cloth,30,(19,34,47,289))
    elif n.startswith('Coattail | split'):textile(ob,trail,43,(36,40,112,338))
    elif n.startswith(('Cuff | rolled','Mantle | shoulder cap')):textile(ob,lining,24)
    elif n.startswith('Boot | folded cuff'):textile(ob,velvet,24)
    elif n.startswith('Sleeve | deltoid'):textile(ob,cloth,36)
    elif n.startswith('Sleeve | gathered'):textile(ob,velvet,15)
    elif n.startswith(('Bracer | blade','Boot | faceted stem')):replace(ob,'Champagne')
    elif n.startswith('Aiguillette | shoulder cord'):replace(ob,'Platinum')
    elif n.startswith('Collar | band'):replace(ob,'Aubergine')
    elif n.startswith('Jabot | pendant'):replace(ob,'Facing')
    elif n.startswith('Belt | tassel'):replace(ob,'Carmine')
    elif n.startswith('Trousers'):replace(ob,'Frost')
    elif n.startswith('Collar | pleated'):replace(ob,'Frost')
# Same facial geometry, new costume-palette swatches. Iris/eyelid morph coordinates stay unchanged.
for key,hex in {'skin':'ffe4db','mauve':'665879','silk':'aa7483','graphite':'412e4d','lip':'b16e78','rim':'463460','pupil':'2a1942'}.items():
    m=g.mats[key];b=m.node_tree.nodes['Principled BSDF']
    val=color(bytes.fromhex(hex));b.inputs['Base Color'].default_value=val;m.diffuse_color=val
    if key=='skin':
        b.inputs['Roughness'].default_value=.80
        b.inputs['Emission Color'].default_value=val;b.inputs['Emission Strength'].default_value=.49
# A fine grazing-angle violet shadow and a broad, soft fill. These sit on top of the portable PBR inputs.
for m in set(m for ob in meshes() if ob['part'] in {'core','cape','tails','wear','foot','hands'} for m in ob.data.materials):
    tree=m.node_tree;nodes=tree.nodes;ln=tree.links.new
    b=nodes.get('Principled BSDF')
    if not b:continue
    if m.metallic<.23:
        tex=nodes.get('Weave')
        if tex:ln(tex.outputs[0],b.inputs['Emission Color'])
        else:b.inputs['Emission Color'].default_value=b.inputs['Base Color'].default_value
        b.inputs['Emission Strength'].default_value=.362
        b.inputs['Sheen Weight'].default_value=.08
    face=nodes.new('ShaderNodeLayerWeight');face.name='Turn';face.location=(-350,-310)
    coord=nodes.new('ShaderNodeMath');coord.operation='POWER';coord.inputs[1].default_value=2.8;coord.location=(-120,-310)
    ln(face.outputs['Facing'],coord.inputs[0])
    rim=nodes.new('ShaderNodeBsdfDiffuse');rim.inputs[0].default_value=(.057,.041,.138,1);rim.location=(80,-150)
    dark=nodes.new('ShaderNodeMixShader');dark.name='Fibre edge';dark.location=(350,85)
    ln(coord.outputs[0],dark.inputs[0]);ln(b.outputs[0],dark.inputs[1]);ln(rim.outputs[0],dark.inputs[2])
    ln(dark.outputs[0],nodes['Material Output'].inputs[0])

# Eight root-to-tip silk patterns, painted procedurally in the local coordinates of each new strand.
# Use the V08 light response on both the broad rear mass and the thinner additions.
def long_silver():
    H,W=1024,1024
    pixels=np.ones((H,W,4),'f')
    for j in range(8):
        v,u=np.mgrid[0:H,0:128];v=v/(H-1.);u=np.clip((u-4)/119,0.,1.)*2-1
        w=u+.043*np.sin(v*9+j*3)+.029*np.cos(17*v+j)
        lum=195.+6.0*np.cos(5.34*j)+7*np.cos(14*v+1.65*j)-22*np.power(abs(u),3)
        lum+=6.*np.sin(w*9.8+j)+3*np.sin(w*42+j)+2*np.cos(w*72+3*j)
        lum-=12.*np.exp(-((w-.52)/.065)**2)
        for q in range(3):
            bend=.51*sin(5*j+1.74*q)+.24*np.sin(4*v+j+q*.6)
            glint=np.clip((1-np.abs(w-bend)/(.16-.044*q)-abs(v-(.28+.19*q+.07*cos(j)))/(.38-.08*q))*5.,0,1)
            lum+=glint*(26+8*q)
        lum+=28*np.exp(-((w+.61-.08*np.cos(15*v+j))/.038)**2)
        rgb=np.stack((lum+3,lum+.5,lum*.71+86),2)
        pixels[:,128*j:128*(j+1),:3]=((np.clip(rgb,0,255)/255+.055)/1.055)**2.4
    img=bpy.data.images.new('B · Combed silk',width=W,height=H,alpha=False)
    img.pixels.foreach_set(pixels.ravel());img.update();img.filepath_raw='//Silver-B.png';img.file_format='PNG';img.pack()
    mat=g.mats['Fibre snow'].copy();mat.name='Clay · Fibre lengths'
    mat.node_tree.nodes['Silk'].image=img
    for j,o in enumerate(g.groups['flow'].objects):
        if not ('Veil' in o.name or o.get('fibre')):continue
        m=o.data
        if m.color_attributes.get('Thread'):m.color_attributes['Thread'].name='Fibre'
        n=o.get('ringSize',32);cnt=len(m.vertices)-2
        assert cnt%n==0
        ids=np.arange(cnt)
        u=np.r_[.5+.5*np.cos(tau*(ids%n)/n),.5,.5]
        v=np.r_[(ids//n)/(cnt//n-1),0.,1.]
        xy=np.column_stack(((128*((j*5)%8)+4.5+u*119)/W,(3+v*(H-6))/H))
        uv=m.uv_layers.active or m.uv_layers.new(name='Silk')
        loop=np.zeros(len(m.loops),np.int32);m.loops.foreach_get('vertex_index',loop)
        uv.uv.foreach_set('vector',np.ascontiguousarray(xy[loop],dtype=np.float32).ravel());m.update()
        m.materials[0]=mat
long_silver()


# Tailored reversible mantle map, parametrised across the roll (u) and down from the clasp (v).
# The turn of the lining follows the actual cloth UVs, including the decorative border.
def mantle():
    ob=objectof('Cape | shoulder drape');me=ob.data
    n=1024
    v,u=np.mgrid[0:n,0:n]/(n-1)
    a=np.minimum(u,1-u)
    bend=(.176+.38*np.minimum(1,a*2)+.02*np.sin(13*a))
    fall=v-bend
    turn=ease((fall+.002)*200)
    inside=ease((.55-u)*12)
    shade=.18*soften(u,.405,.043)+.21*soften(u,.18,.038)
    broad=(.028+.043*(.5+.5*np.cos(u*51+v**2*3.4))+.045*soften(u,.29,.08))
    base=np.asarray([230.,226.,249.]);iris=np.asarray([168.,161.,208.]);ink=np.asarray([112.,101.,154.])
    silk=base+(iris-base)*(turn*(.87+.2*np.cos(28*u+v*3))*inside+broad)[:,:,None]
    band=soften(fall,0,.0033)+soften(fall,-.015,.0018)*.53
    silk+=(ink-base)*(shade+.64*band+.07*soften(fall,.05,.035))[:,:,None]
    silk+=((1.95*np.sin(tau*(u*223+v*.32))+.92*np.cos(tau*(v*201-u*2))))[:,:,None]
    rgba=np.ones((n,n,4),'f');rgba[:,:,:3]=np.clip(silk/255,0,1)
    tex=bpy.data.images.new('Mantle satin',width=n,height=n,alpha=False)
    tex.pixels.foreach_set(rgba.ravel());tex.update();tex.filepath_raw='//Mantle satin.png';tex.file_format='PNG';tex.pack()
    mat=g.mats[lining].copy();mat.name='B · Mantle satin'
    mat.node_tree.nodes['Weave'].image=tex;mat.node_tree.nodes['Weave'].extension='EXTEND';me.materials[0]=mat
    i=np.arange(len(me.vertices));t=i%106;u=np.minimum(t,105-t)/52;v=(i//106)/64
    coords=np.column_stack((u*.996+.002,v*.996+.002))
    loops=np.zeros(len(me.loops),dtype=np.int32);me.loops.foreach_get('vertex_index',loops)
    me.uv_layers.active.uv.foreach_set('vector',np.ascontiguousarray(coords[loops],dtype='f').ravel())
    me.update()
mantle()
# Set the entire front of the waistcoat, including all attached layers, into the same shallower arc.
for ob in meshes():
    if ob['part'] not in {'core','wear','flow'}:continue
    pts=plate(ob);x,d,t=pts.T
    q=6.7*soften(t,313,56)+2.5*soften(t,341,24)
    d+=q*ease((-d-18)/42)*ease((t-214)/61)
    assignpts(ob,pts)

