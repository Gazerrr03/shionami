"""Change only the lower fall. All new ribbons have tapered sections, not projected images."""
for ob in list(g.groups['flow'].objects):
    pts=plate(ob);x,d,t=pts.T
    if 'Veil' in ob.name or 'Lining' in ob.name:
        # Keep the existing roots and UVs. Lengthen the fall, with a slight change of arc on each side.
        lo=ramp(t,[(210,83),(250,94),(300,108),(350,115),(400,115),(450,114),(500,109),(525,106),(550,103),(575,96),(600,86),(618,81)])
        z=t+64*ease((t-290)/323)
        hi=ramp(z,[(200,80),(250,93),(275,102),(290,112),(311,118),(342,119),(387,128),(407,125),(430,120),(449,123),(486,132),(508,132),(525,130),(559,121),(590,111),(608,104),(625,97),(644,86),(659,71),(677,59),(699,53)])
        u=ease((t-242)/46)
        d+=u*(hi-lo)*(.27+.73*ease((d-59)/np.maximum(13,lo-59)))
        x+=u*(np.sign(x)*3.4*np.sin(z/39+x*.037)+3.3*np.sin(z/52+d*.108))
        x*=1-.082*soften(z,367,36)
        t[:]=z
    elif '34 ·' in ob.name:
        # Front strands meet the lapels just in front of the collar instead of hovering away from it.
        d+=ramp(t,[(0,0),(133,0),(155,7),(181,11),(208,8),(238,9),(262,16.8),(282,14.6),(305,12.5),(326,11.6),(354,9)])
        x+=np.sign(x)*(-4*soften(t,251,42)+5*soften(t,326,34))
    assignpts(ob,pts)
# Fine fibres use a continuous cross-section and a longitudinal highlight. Merge by family for the viewer.
m=fabric('Pearl strands','dfdafa',.47)
nodes=m.node_tree.nodes;links=m.node_tree.links
cc=nodes.new('ShaderNodeVertexColor');cc.layer_name='Thread';cc.name='Silver gradient'
b=nodes['Principled BSDF'];links.new(cc.outputs['Color'],b.inputs['Base Color'])
em=nodes.new('ShaderNodeEmission');links.new(cc.outputs['Color'],em.inputs['Color']);em.inputs['Strength'].default_value=1.52
pearlMix=nodes.new('ShaderNodeMixShader');pearlMix.inputs[0].default_value=.71
links.new(b.outputs[0],pearlMix.inputs[1]);links.new(em.outputs[0],pearlMix.inputs[2]);links.new(pearlMix.outputs[0],nodes['Material Output'].inputs[0])
def ribbon(name,rows,seed,thin=False):
    # rows: t, x, d, half width, half thickness. tip lofts are closed and use a changing cross-section.
    samples=list(g.herm(rows,9 if thin else 12,True));N=10 if thin else 24
    sh=g.Shell();cols=[]
    def rings():
        for j,(t,x,d,w,h) in enumerate(samples):
            row=[];u=j/(len(samples)-1);tilt=.20*sin(u*6.6+seed)
            for i in range(N):
                a=tau*i/N;c=cos(a);v=sin(a)
                off=w*c
                dep=h*(v+.14*sin(9*c+seed)*abs(v)+.28*(1-c*c))
                row.append((x+off*cos(tilt)-dep*sin(tilt),d+off*sin(tilt)+dep*cos(tilt),t))
                p=.50+.28*sin(4.8*u+seed*.87)+.14*cos(11*u+1.3*seed)
                f=.46+.24*(1-c*c)+.07*cos(8*c+seed)-.23*abs(c)**5
                f+=.24*bell(c,.24*sin(u*9+seed)-.28,.21)+.24*bell(c,.59,.13)*p+.12*bell(t,475,38)
                if thin:f=.83+.14*sin(4*u+seed)-.12*abs(c)
                f=max(0,min(1,f+.11*sin(2.51*seed)))
                cols.append(color([144+110*f,141+112*f,188+67*f]))
            yield row
    sh.surface(rings());cols.extend([cols[0],cols[-1]])
    o=g.obj(name,sh,'flow','Pearl strands');attrs=o.data.color_attributes
    assert len(o.data.vertices)==len(cols)
    attr=attrs.new(name='Thread',type='FLOAT_COLOR',domain='POINT')
    attr.data.foreach_set('color',np.asarray(cols,dtype=np.float32).ravel())
    o['fibre']=True;o['ringSize']=N;return o
def lock(idx,a,amount=1):
    rows=[(t,x,d,w,h) for t,x,d,w,h in a]
    ribbon('B | Taper %02d'%idx,rows,idx)
    for j in range(amount):
        s=(-1 if j%2==0 else 1)
        small=[]
        for i,(t,x,d,w,h) in enumerate(rows):
            u=i/(len(rows)-1);q=sin(pi*u)
            small.append((t+u*u*(10*sin(idx*2+j)-6),x+s*(w+q*(1.3+3*sin(u*8+idx)))+u*2*cos(idx),d+.18*h+q*(1.5+cos(idx+u*4)*3),.115+.80*q,.08+.36*q))
        ribbon('B | Filament %02d.%d'%(idx,j),small,idx+4*j,True)
lock(1,[(147,44,42,.22,.15),(229,59,65,6,2),(301,71,76,9,3),(377,73,81,9,4),(442,78,84,11,4),(496,90,81,12,3),(554,104,76,10,3),(602,103,67,7,2),(648,93,61,3,1),(678,76,58,.15,.1)],2)
lock(2,[(231,59,76,.3,.16),(314,68,89,7,3),(422,73,93,9,3),(476,86,88,6,3),(521,102,80,5,2),(585,111,74,5,1.8),(616,116,66,5,1.5),(650,123,58,2.6,1),(676,122,52,1.7,.7),(703,114,47,.15,.1)],1)
lock(3,[(173,-43,49,.18,.1),(259,-58,75,6,3),(333,-63,89,7,3),(387,-68,93,8,3),(449,-78,94,9,4),(483,-85,88,8,4),(529,-84,81,5,2),(578,-82,76,3,1.5),(621,-72,71,.12,.09)],2)
lock(4,[(168,8,62,.2,.1),(211,-18,79,11,2),(283,-23,103,13,4),(345,-9,115,14,5),(407,22,117,12,4),(477,38,124,12,5),(528,29,127,11,5),(577,11,112,8,3),(620,-7,97,5,2),(663,-10,73,.15,.1)],1)
lock(5,[(155,-20,55,.22,.12),(225,-21,82,9,3),(305,-40,109,12,3),(364,-48,114,13,3.2),(437,-42,117,15,4),(517,-18,130,12,5),(582,18,110,9,3),(624,39,93,6,3),(663,35,70,.18,.1)],1)
lock(6,[(164,29,51,.3,.12),(240,17,86,9,4),(311,25,113,13,4),(358,47,120,10,4),(396,53,128,8,3),(437,42,118,7,3),(506,7,129,9,4),(548,-23,121,9,3),(595,-30,103,6,2),(648,-18,82,4,2),(694,-5,59,.16,.1)],2)
lock(7,[(215,24,81,.2,.1),(264,39,95,6,2),(302,57,112,6,3),(340,69,116,6,3),(391,73,127,5,3),(438,64,120,6,2),(482,57,129,6,2),(534,45,126,5,2),(580,30,115,4,2),(617,20,106,3,1.6),(660,33,93,1.7,.8),(682,49,77,.12,.1)],1)
lock(8,[(149,-15,57,.25,.13),(229,-39,74,7,3),(282,-57,100,6,3),(323,-59,117,5,2),(357,-53,122,5,2),(429,-24,114,10,2),(496,-9,125,10,3),(549,-13,119,8,3),(596,-43,104,7,2),(666,-64,66,.14,.09)],1)
lock(9,[(246,-31,86,.2,.1),(299,-26,107,4,2),(338,-12,118,4,2),(389,4,122,7,3),(442,8,119,9,3),(504,-16,131,7,4),(558,-37,119,7,3),(613,-29,94,5,2),(653,5,78,2,1),(678,38,65,.15,.09)],1)
# End strands turn back into the central cascade at the knees.
for index,(s,final) in enumerate([(-1,673),(1,682)]):
    lock(10+index,[(318,s*44,105,.2,.1),(412,s*57,107,8,3),(481,s*68,115,11,4),(529,s*66,117,12,3),(583,s*59,100,9,3),(617,s*47,89,7,2),(649,s*22,73,5,1.6),(final,s*2,62,.18,.1)],1)
# Follow the shape of the twin tails, preserving the original garment attachment and split.
for ob in g.groups['tails'].objects:
    p=plate(ob);x,d,t=p.T
    x+=np.sign(x)*ease((abs(x)-48)/33)*(1.35*soften(t,703,81)-1.65*soften(t,592,59))
    assignpts(ob,p)
# Slender edge wisps bridge the crown, ears and nape. The V08 fringe, cap and facial keys remain fixed.
for s in [-1,1]:
    off=2.15 if s<0 else 0
    ribbon('B | Temple wisp'+side(s),[(t,s*(a+off),d,w,h) for t,a,d,w,h in [(24,21,2,.1,.08),(37,36,1,2,1.6),(57,46,-4,3,2.4),(75,49,-9,2.5,1.8),(88,48,-13,1.6,1.2),(103,40,-14,.14,.10)]],2.5+s)
    ribbon('B | Nape silk'+side(s),[(t,s*(a+(3 if s>0 else -1)),d,w,h) for t,a,d,w,h in [(79,27,22,.1,.1),(99,33,25,5,3),(123,36,29,6,3),(145,40,30,6,3),(163,49,38,6,2.6),(188,64,39,4.3,2.4),(217,77,41,.12,.09)]],s+4)
    ribbon('B | Loose flick'+side(s),[(t,s*a,d,w,h) for t,a,d,w,h in [(112,31,32,.18,.11),(127,38,34,3,1.8),(144,45,39,2.1,1.5),(151,52,40,.18,.09)]],s+7)
# Thin, asymmetric ends remain separate from the coat itself.
ribbon('B | Outer hem wave',[(423,69,87,.18,.09),(501,92,82,7,3),(565,103,76,9,3.8),(613,109,69,8,2.4),(635,110,65,5,2),(661,105,54,3,1),(690,84,49,.12,.1)],4)
for ob in list(g.groups['flow'].objects):
    p=plate(ob);x,d,t=p.T
    x+=ease((-x-47)/24)*(5.3*soften(t,467,59)+4.35*soften(t,384,52)+2.4*soften(t,345,24))
    x-=ease((x-73)/21)*1.6*soften(t,551,53)
    d+=ease((d-74)/42)*(3.1*soften(t,465,35)+3.2*soften(t,566,16)+2.6*soften(t,366,17)-2.4*soften(t,599,13))
    if '34 ·' in ob.name:d+=2.5*soften(t,229,55)
    assignpts(ob,p)

for ob in g.groups['flow'].objects:
    p=plate(ob);x,d,t=p.T
    d+=ease((abs(x)-49)/14)*ease((t-576)/83)*np.maximum(0,69-d)
    assignpts(ob,p)


# The two shoulder locks have distinct falls in the drawing. Pin their roots above the ear.
for ob in g.groups['flow'].objects:
    if '34 ·' not in ob.name:continue
    pts=plate(ob);x,d,t=pts.T
    if ob.name.endswith('.R'):
        mid=ramp(t,[(135,-34),(170,-36),(198,-36),(250,-31),(270,-31),(298,-36),(330,-43),(352,-46)])
        dep=ramp(t,[(134,4),(166,-25),(192,-42),(220,-60),(250,-64),(280,-63),(310,-66),(352,-64)])
        a=ease((t-138)/42);z=t-ease((t-154)/198)*94
        x+=a*(ramp(z,[(140,-34),(159,-37),(177,-48),(201,-73),(221,-91),(243,-103),(258,-106)])-mid)
        d+=a*(ramp(z,[(138,4),(159,-21),(177,-34),(200,-27),(218,-20),(240,-11),(260,-2)])-dep)
        x+=.50*a*(x+91)*soften(z,221,19)*.14
        t[:]=z
    else:
        a=ease((t-153)/100)
        d-=a*(2.0+6.7*soften(t,312,56))
        x+=a*(-5*soften(t,299,52)+12*soften(t,353,18))
        t+=a*16.5*ease((t-264)/86)
    assignpts(ob,pts)
ribbon('B | Lapel silk',[(107,34,-6,.3,.22),(153,36,-20,4,2),(187,34,-43,5.5,2.5),(223,31,-63,6,2.7),(258,27,-70,4.9,2.2),(291,25,-72,5.2,2.5),(320,29,-75,7,2.8),(342,37,-74,5,2),(357,50,-69,2.8,1.6),(364,61,-63,.14,.1)],5)
ribbon('B | Lapel thread',[(161,34,-27,.16,.12),(197,30,-49,1,.8),(228,27,-65,.83,.6),(282,21,-74,.76,.52),(317,25,-77,.86,.68),(343,33,-76,1.23,.7),(367,48,-72,.7,.4),(380,57,-67,.12,.08)],7,True)
ribbon('B | Shoulder drift',[(133,-31,-7,.14,.10),(162,-38,-26,1.1,.7),(182,-57,-33,1.6,.74),(209,-86,-27,1,.66),(225,-97,-19,1.04,.56),(248,-106,-8,.18,.1)],8,True)
# An inner cascade sits ahead of the main rear locks, behind the split panels.
for s in (-1,1):
    ribbon('B | Inner fall'+side(s),[(289,s*29,78,.1,.07),(382,s*35,73,6,4),(437,s*44,69,9,7),(472,s*48,63,11,8.4),(521,s*43,66,13,10.3),(556,s*29,70,11,8.4),(607,s*23,68,6,5),(658,s*12,62,2.7,3),(686,s*6,55,.16,.1)],6+s)

