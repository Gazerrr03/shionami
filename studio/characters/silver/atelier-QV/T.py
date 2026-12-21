"""T. Tunic and mantle. Use local trim rather than detached decals."""
run('trim');src.append('trim.py')
gold=swatch('Brushed gold',[225,186,138],.30,.38)
shine=swatch('Shell light',[255,234,198],.24,.25)
silver=swatch('Pale silver',[209,203,231],.33,.36)
slate=swatch('Lavender shade',[138,130,171],.50,.14)
linen=swatch('Fine lawn',[255,249,255],.76,.01)
sapphire=swatch('Midnight',[54,44,85],.37,.12)
coral=swatch('Coral lining',[253,127,84],.61,.03)
for ob in meshes():
    if ob['part']=='head':ob['castT']=True
n='Collar | folded lawn'
def pleats(x,y,t):
    a=np.arctan2(x,4.3-y)
    taper=.96+.076*ease((161-t)/20)
    x*=taper;y[:]=4.3+(y-4.3)*taper
    t-=.87*ease((158-t)/21)*(1+.7*np.cos(21*a+.46))
tailor(n,pleats)
lawn=points(n).reshape(7,420,3)
pipe(n,'Folded selvedge',silver,lawn[2]+[0,0,.17],.32,7,True)
for j in range(21):
    a=lawn[2:6,(j*20+7)%420].copy()
    a[:,0]*=1.009;a[:,1]=4.3+(a[:,1]-4.3)*1.009
    pipe(n,'Pleat seam',slate,a,.145,6)
n='Collar | midnight satin'
band=points(n).reshape(8,160,3)
for j,material,w in [(2,gold,.63),(3,slate,.22)]:
    p=band[j].copy();p[:,0]*=1.008;p[:,1]=4+(p[:,1]-4)*1.008
    pipe(n,'Collar cord '+str(j),material,p,w,9,True)
# A warm bevel and a single dark inset inside the existing clasp.
n='Clasp | bevel glint'
pipe(n,'Kite setting',shine,points(n).reshape(4,6,3)[-1]+[0,-.21,0],.39,8,True)
n='Brooch | spade';cloth(n).data.materials[0]=bpy.data.materials[sapphire]
pipe(n,'Brooch bevel',silver,points(n).reshape(4,25,3)[-2]+[0,-.33,0],.185,6,True)
# A broad overturned top tier, fine upper welt, shaded underside, irregular cloth valleys.
for j in range(3):
    n='Jabot | ruffle '+str(j)
    hem='Jabot | rolled hem'+('' if not j else '.00'+str(j))
    def flounce(x,y,t):
        f=ease((t-176)/[53,43,35][j])
        p=x/([30.,29.,26.][j]*np.clip((t-166)/[72.,59.,47.][j],.23,1.05))
        ripple=np.cos(3.12*pi*p-.36)
        t+=f*([.35,1.25,4.15][j]-1.45*np.sin(3*pi*p+.7)+1.18*np.sin(1.8*pi*p+.22)+.71*p)
        x*=1.+[.028,.024,.042][j]*f
        y-=f*([1.43,1.62,2.67][j]+1.35*ripple+.45*p)
    for k in [n,hem]:tailor(k,flounce)
    a=points(n).reshape(16,90,3)[:,:45]
    edge=points(hem)[:-2].reshape(-1,9,3).mean(axis=1)
    pipe(n,'Pearly turn',linen,edge+[0,-.62,-.52],.37)
    pipe(n,'Underfold',slate,edge+[0,-.15,.45],.29)
    if j==2:
        for i in [5,14,28,37]:
            p=a[6:15,i].copy();p[:,1]-=.1
            pipe(n,'Radial pintuck',silver,[list(v)+[.065+.18*sin(pi*k/(len(p)-1))] for k,v in enumerate(p)])
    if j==1:cloth(n).data.materials[0]=bpy.data.materials[linen]
for sign,letter in [(-1,'R'),(1,'L')]:
    for prefix in ['Jabot | lining.','Jabot | bright hem.']:
        n=prefix+letter
        def fold(x,y,t):
            k=ease((t-229)/10)
            y+=1.3*(1.-k);x*=.978
        tailor(n,fold)
        if 'lining' in n:cloth(n).data.materials[0]=bpy.data.materials[coral]
    n='Shoulder | braid.'+letter
    a=points(n)[:-2].reshape(17,12,3).mean(axis=1)
    pipe(n,'Shoulder piping',shine,a+[0,-1.21,-.38],.46,8)
    n='Cravat | ribbon.'+letter
    for s0 in [0,1]:
        p=points(n).reshape(17,14,3)[:,s0*6].copy()
        pipe(n,'Turned edge',coral,p+[0,-.34,.02],.37)
for i,n in enumerate(['Aiguillette | shoulder cord','Aiguillette | shoulder cord.001']):
    # Lay the metal highlight onto both sides of each braid, following the actual cable.
    path=points(n)[:-2].reshape(-1,12,3);m=path.mean(1);a=np.arange(len(m))
    for k in [0,6]:
        idx=(k+a)%12;trace=m+(path[a,idx]-m)*1.008
        pipe(n,'Silver thread',silver,trace,.295,7)
    for j in range(4,len(m)-2,5):
        cap=m[j]+1.17*(path[j]-m[j])
        pipe(n,'Wound ferrule',shine,cap,.265,7,True)
workroom()

