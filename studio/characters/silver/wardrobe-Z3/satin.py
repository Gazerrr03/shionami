"""Paint the two sides of the pattern in garment coordinates. There are no reference pixels
in the atlas. The seam on the back is the boundary of the contrast facing."""
def dye(tag,c,rough=.56,metal=0.,kind='silk'):
    m=bpy.data.materials[swatch(tag,c,rough,metal)]
    m['fabricW']=kind
    b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Emission Color'].default_value=(*lin(c),1)
    b.inputs['Emission Strength'].default_value=.16 if kind=='silk' else .09
    b.inputs['Specular IOR Level'].default_value=.22 if kind=='silk' else .48
    return m
selvedge=dye('Iris binding',[112,101,148],.57)
facing=dye('Pearl double satin',[236,233,253],.38,.03,'satin')
cool=dye('Cast silver',[156,148,186],.32,.25,'silver')
gleam=dye('Silk light',[255,254,255],.37,.14,'satin')
filigree=dye('Chamfered gold',[227,191,147],.3,.62,'silver')
cabochon=dye('Iolite',[83,69,118],.26,.38,'silver')
ombre=dye('Lavender seam',[170,163,204])
def atlas():
    # One strip per side, 8-texel gutters and a smooth bias binding at the edge.
    n=768;h=1536
    pix=np.ones((h,2*n,4),'f')
    for side in [0,1]:
        v,u=np.mgrid[0:h,0:n]
        u=np.clip((u-8.)/(n-17),0,1);v=np.clip((v-8.)/(h-17),0,1)
        x,d,t=sample(silhouette,u,v).transpose(2,0,1)
        s=sample(widths[:,:,None],u,v)[:,:,0]
        w=facingWidth(t)
        q=lead(t)
        s=s-sample(widths[:,:,None],q,v)[:,:,0]
        gap=s-w
        turn=t-returnLine(x,d)
        turn=np.maximum(turn,(t-345)*.78*ease((u-.21)/.34)-18*(1-ease((u-.21)/.34)))
        # Pearl-white outside. A few directional facets taper out as the cloth flares.
        a=u-.00077*(t-202)
        illum=(.125+.28*ease((a-.19)/.12)+.24*ease((a-.33)/.024)-.24*ease((a-.51)/.041)
              -.24*ease((a-.55)/.23)+.071*gauss(u,.78,.07))
        illum+=.048*np.sin(12*u+.013*t)-.085*gauss(t,187,23)
        illum+=.16*gauss(s,22+1.1*np.maximum(0,t-218),4+np.maximum(0,t-200)*.065)*gauss(t,252,47)
        illum-=.24*gauss(a,.198,.063)*ease((t-196)/37)
        illum-=.30*gauss(a,.488,.041)*ease((t-207)/61)
        illum-=.29*gauss(a,.746,.06)*gauss(t,276,75)
        # Broken planes below the front clasp and angled highlights from the back tack.
        def plane(a,l,h,r=.006):
            return ease((a-l)/r)*ease((h-a)/r)
        def wedge(a,c,w,base,reach):
            k=(t-base)/reach
            return plane(a,c-w*np.clip(k,0,1),c+.35*w*np.clip(k,0,1))*ease((1.09-k)/.30)
        illum+=.21*wedge(u,.08+.0029*(t-184),.148,182,121)
        illum-=.17*wedge(u,.078+.0035*(t-186),.06,187,118)
        illum+=.21*wedge(u,.17+.0019*(t-202),.060,199,105)
        illum-=.15*wedge(u,.40+.0013*(t-202),.053,202,103)
        # Use the actual distance from the rear pin for the returning pleats.
        b0=1.03-(x-58.0)/183.0+1.6*ease((.49-u)/.18)
        save=illum.copy()
        illum+=.32*wedge(b0,.985-.0014*(t-188),.147,186,115)
        illum-=.20*wedge(b0,.896-.0014*(t-188),.158,191,119)
        illum+=.33*wedge(b0,.91-.0026*(t-186),.137,187,130)
        illum-=.25*wedge(b0,.97-.0038*(t-186),.128,188,132)
        illum+=.12*wedge(b0,.975-.00475*(t-182),.095,183,139)
        illum+=.18*gauss(b0,.91-.0029*(t-169),.029)*gauss(t,253,62)
        illum=save+(illum-save)*ease((u-.43)/.22)
        illum+=.090*ease((u-.62)/.19)*gauss(t,213,44)
        illum-=.28*gauss(u,.7,.06)*gauss(t,175,22)
        illum-=.27*gauss(u,.3,.095)*gauss(t,184,19)
        illum-=.143*gauss(u,.31,.158)*gauss(t,239,55)
        illum+=.09*gauss(u,.37,.096)*gauss(t,289.,23.)
        illum+=.12*gauss(u,.54,.032)*gauss(t,191,20)
        # Contact shadow beneath each of the narrow suspended silk bands.
        for i in range(2):
            y,r=braid(u,i)
            illum+=gauss(t,y+r+2.1,2.7+i*1.3)*.43+gauss(t,y+r+4.5,5.4+i)*.19
        def mix(a,b,f):
            return np.asarray(a)+(np.asarray(b)-np.asarray(a))*np.clip(f[...,None],0.,1.)
        face=mix([255,253,255],[174,167,205],illum)
        # The top edge on the back is the boundary of the pattern, not
        # a painted crease. Keep a cooler dye on the reverse of the sheet.
        flow=u-.00065*(t-342.)
        shadow=.408+.024*ease((t-426)/50.)+.335*gauss(t,316,34)
        shadow+=.092*gauss(flow,.58,.21)-.085*gauss(flow,.32,.135)
        shadow-=.070*gauss(t,407,22)*gauss(flow,.58,.21)
        shadow+=.055*plane(flow,.53,.68,.022)*gauss(t,363,71)
        # Long changes in value follow the drop from the shoulder and
        # narrow toward the hem as the cloth turns back over itself.
        reach=ease((t-289.)/54.)*ease((510.-t)/67.)
        grain=u+.00084*(t-342.)
        shadow-=.084*ease((t-395.)/53.)*ease((.51-u)/.22)
        shadow+=.028*ease((u-.50)/.23)
        shadow+=.113*gauss(grain,.615,.135)*gauss(t,357.,42.)-.060*gauss(grain,.820,.086)*gauss(t,388.,37.)
        shadow+=reach*(.066*gauss(grain,.18,.069)-.118*gauss(grain,.29,.047)
                   +.079*gauss(grain,.44,.088)-.108*gauss(grain,.736,.050)
                   +.070*gauss(grain,.841,.065)-.039*plane(grain,.85,.927,.018))
        if side==0:
            # Face returns into the underarm at the free corner.
            face=mix(face,[249,247,255],gauss(u,.978,.022)*.64)
            bias=np.maximum((t-282.-63*u),-s)
            fall=2.5+7*ease((t-308.)/37.)
            panel=mix(face,mix([202,197,231],[124,119,173],shadow),ease((bias+.43*fall)/fall))
            panel=mix(panel,[116,105,155],gauss(bias,.10,.86)*.22*ease(w/7))
            # The inset line ends at the actual hem. Pearlescent binding rolls down over it.
            band=mix([252,251,255],[206,201,230],.13+.22*ease((t-248)/67)+.28*gauss(s,w*.94,3))
            panel=mix(panel,band,ease((.5-gap)/1.3)*ease((s+.6)/1.15)*ease(w/3.5))
            panel=mix(panel,[128,117,159],(.75*gauss(gap,.45,.60)+.36*gauss(gap,1.45,1.26))*ease(w/4))
            panel=mix(panel,[255,255,255],.7*gauss(gap,-1.08,.69)*ease(w/6))
        else:
            # A shaded hollow under the turned white edge. Fade toward the hem.
            valley=.295+.393*gauss(t,327,30)-.16*gauss(u,.80,.115)*gauss(t,351,36)
            valley+=.145*gauss(u,.46-.0009*(t-377),.13)
            valley-=.16*gauss(u,.61-.001*(t-370),.11)
            valley+=.12*gauss(t,returnLine(x,d)+5,9)
            valley+=reach*(.104*gauss(grain,.27,.067)-.109*gauss(grain,.38,.056)
                         +.054*gauss(grain,.764,.118)-.092*gauss(grain,.858,.046))
            panel=mix([210,206,237],[123,118,172],valley)
        # Very narrow highlight across the turned hem.
        panel=mix(panel,[238,234,251],gauss(s,1.1,.73)*.38*ease(w/7)*(1.-side))
        panel=mix(panel,[119,107,153],gauss(s,.05,.4)*.72*ease(w/7)*(1.-side))
        pix[:,side*n:(side+1)*n,:3]=np.clip(panel/255.,0,1)
    tex=bpy.data.images.new(stage+' · Mantle satin',width=n*2,height=h,alpha=False)
    tex.pixels.foreach_set(pix.ravel());tex.update();tex.filepath_raw='//'+stage+'-Mantle.png';tex.file_format='PNG';tex.pack()
    mat=dye('Mantle satin',[255,255,255],.66)
    no=mat.node_tree.nodes;pbs=no['Principled BSDF']
    pbs.inputs['Emission Strength'].default_value=0
    img=no.new('ShaderNodeTexImage');img.image=tex;img.name='Facing and lining';img.extension='EXTEND';img.location=(-540,260)
    mat.node_tree.links.new(img.outputs[0],pbs.inputs['Base Color'])
    return mat
def braid(u,i):
    b=np.sin(np.pi*u)**.88
    y=181.8+5.4*u+(26.8+15.7*i)*b+2.6*i+2.7*np.sin(2*np.pi*(u-.49))*b-1.2*np.sin(4*np.pi*u)*b-1.7*i*gauss(u,.60,.14)+.8*gauss(u,.33,.17)
    return y, (.71+(1.50+1.95*i)*b)
drapeMat=atlas()


