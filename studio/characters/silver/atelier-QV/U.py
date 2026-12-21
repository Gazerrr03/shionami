"""U. Waist, cuffs, leather and split trains. Geometry in cloth space follows the same weights."""
plum=swatch('Plum stitch',[116,102,149],.51,.12)
bone=swatch('Pearl welt',[239,230,255],.39,.17)
for n in ['Belt | cross strap','Belt | cross strap.001']:
    a=points(n)[:-2].reshape(-1,64,3)
    for h in [1,-2]:
        v=a[h].copy()
        v[:,:2]+=((v[:,:2]-v[:,:2].mean(0))*.011)
        pipe(n,'Violet binding',slate,v,.335,8,True)
        v[:,2]+=.82 if h>0 else -.82
        pipe(n,'Pearl saddle stitch',bone,v,.26,7,True)
    # Short actual stitches following the slanted surface, no texture seams at the hip.
    if n.endswith('.001'):
        a=(a[1]*.35+a[2]*.65)
        for i in range(64):
            p=a[i];q=a[(i+1)%64]
            for j in range(3):
                u=p+(q-p)*(j/3+.035);v=p+(q-p)*(j/3+.21)
                w=(u-[0,-16,u[2]])*.015
                pipe(n,'Pricking iron',silver,[u+w,v+w],.17,5)
for sg,end in [(1,'.L'),(-1,'.R')]:
    sleeve='Sleeve | deltoid'+end
    def elbow(x,y,t):
        # Measured against the upper-arm centre. Preserve the elbow and both bands.
        w=gauss(t,292,31)*ease((325-t)/13)
        u=sg*x-(72+.21*(t-180))
        v=t+.53*u
        gather=1.57*gauss(v,287,3.9)-1.91*gauss(v,297,4.6)+1.1*gauss(v,303,4.9)
        g=w*gather*gauss(u,2,18)
        y+=g*(1-ease((y-1)/23));x+=sg*.48*g*ease((u+3)/23)
    tailor(sleeve,elbow)
    cuff='Cuff | rolled silk'+end
    a=points(cuff)[:-2].reshape(-1,40,3)
    for row in [4,-6]:
        edge=a[row].copy()
        edge[:,:2]+=(edge[:,:2]-edge[:,:2].mean(0))*.02
        pipe(cuff,'Glove edging',silver,edge,.5,8,True)
        pipe(cuff,'Inset piping',plum,edge+[0,0,.88 if row>0 else -.88],.28,7,True)
    # Open trefoil terminals either side of the embroidered curl.
    for m in (-1,1):
        for p in [-1,1]:
            base=sg*107+m*17
            curve=[(base+p*2.02*sin(v)+.22*cos(v),358.4-4.34*cos(v)+.25*(m*p),.23+.12*sin(v)**2) for v in np.linspace(0.,2.93,18)]
            couch(cuff,'Sprig',bone,curve,off=.45)
    n='Boot | folded cuff'+end
    a=points(n)[:-2].reshape(-1,40,3)
    for band in [4,-5]:
        v=a[band].copy()
        v[:,:2]+=(v[:,:2]-v[:,:2].mean(0))*.021
        pipe(n,'Suede lip',silver,v,.48,8,True)
        pipe(n,'Turned line',plum,v+[0,0,1.34 if band>0 else -1.34],.36,7,True)
    n='Boot | fitted last'+end
    a=points(n)[:-2].reshape(-1,56,3)
    for i in [9,47]:
        v=a[:,i];v=v[(v[:,2]>780)&(v[:,2]<946)].copy()
        v[:,0]+=.23*(1 if i==9 else -1);v[:,1]-=.18
        pipe(n,'Quarter seam',slate,v,.33,6)
    for p in [-1,1]:
        path=[]
        for u in np.linspace(0,1,71):
            y=793+118*u
            path.append((sg*(49.6+4*u)+p*(11-6.2*u+.83*sin(u*pi)),y,.145+.21*sin(u*pi)))
        couch(n,'Boot stitch',silver,path,off=.32)
    n='Gauntlet | forearm'+end
    couch(n,'Glove fold',silver,[(sg*(124+.16*(t-402)),t,.23+.2*sin((t-403)*pi/51)) for t in np.linspace(403,454,28)],off=.4)
    # A larger gradient fold instead of an array of uniform ridges.
    n='Coattail | split panel'+end
    def hang(x,y,t):
        a=np.linspace(0,1,37)
        k=(np.r_[a,a[::-1]][None,:]+np.zeros((41,1))).ravel()
        y+=sin(pi*.5)*np.sin(pi*k)**2*np.sin(pi*(t-385)/424)*(-3.15*gauss(k,.59,.10)+2.2*gauss(k,.31,.17))
    tailor(n,hang)
    a=points(n).reshape(41,74,3)
    for idx in [2,34]:
        v=a[:,idx].copy();v[:,1]-=.52
        pipe(n,'Turned train',silver,v,.42,7)
        v=a[:,73-idx].copy();v[:,1]+=.47
        pipe(n,'Reverse edge',bone,v,.365,6)
n='Trousers | shared saddle and knees'
def wrinkle(x,y,t):
    v=abs(x)-(39+.024*(t-515))
    k=(1.-ease((y+28)/36))*gauss(v,2,25)
    a=t-.34*v
    y+=k*(2.15*gauss(a,449,4)-1.55*gauss(a,457,6)+1.8*gauss(a,466,4)-1.15*gauss(a,474,9))
    y-=k*(1.4*gauss(v,1,4.3)*gauss(t,560,108)+.68*gauss(t+.6*v,665,6.7))
tailor(n,wrinkle)
for sg in [1,-1]:
    couch(n,'Pressed highlight',bone,[(sg*(39+.024*(t-515)+1.5),t,.065+.285*gauss(t,545,71)) for t in np.linspace(475,640,66)],off=.13)
n='Cape | shoulder drape'
def foldcape(x,y,t):
    a=np.linspace(0,1,53);u=np.tile(np.r_[a,a[::-1]],65)
    v=np.repeat(np.linspace(0,1,65),106)
    w=np.sin(pi*v)**2*np.sin(pi*u)**2
    g=4.4*gauss(u,.64-.14*v,.087)-3.5*gauss(u,.47-.17*v,.08)+2.1*gauss(u,.77,.1)
    x+=w*g;y+=w*g*1.1
tailor(n,foldcape)
a=points(n).reshape(65,106,3)
v=a[-2,:53].copy();v[:,0]+=.58
pipe(n,'Mantle welt',bone,v,.59,8)
workroom()
# Pigment lift survives external glTF viewers. Interactive renderer also uses a knee on the shadow ramp.
for ob in meshes():
    if ob.get('part') in ('head','bangs','coif','flow','cut','base'):continue
    for m in ob.data.materials:
        if not m or not m.use_nodes or m.name.startswith('C · ') or m.get('finishU'):continue
        label=m.name.split(' · ')[-1]
        b=m.node_tree.nodes.get('Principled BSDF')
        if not b:continue
        m['finishU']=True
        low='Leather' in label or label in ['Indigo waistcoat','Ink','Midnight','Aubergine','Twilight damask','Blue facing','Iris silk']
        metal=b.inputs['Metallic'].default_value>.22
        c={'Iris facing':[141,163,222],'Mantle satin':[183,179,218],'Twilight damask':[130,116,171],'Mist damask':[214,208,236],'Pearl damask':[237,234,253]}.get(label)
        if c is None:c=srgb(np.array(b.inputs['Base Color'].default_value[:3]))
        opacity=.17 if low else .075 if metal else .27 if label in ['Frost','Porcelain','Dove white','Beading'] else .16
        if label=='Iris facing':opacity=.34
        b.inputs['Emission Color'].default_value=(*lin(c),1)
        b.inputs['Emission Strength'].default_value=opacity
        b.inputs['Roughness'].default_value=max(.29,b.inputs['Roughness'].default_value-.077)

