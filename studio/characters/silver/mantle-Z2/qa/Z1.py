"""A single cut with a free leading edge. X goes to wearer's left, D to back,
T from crown towards sole. All three axes in standing reference units."""
import numpy as np
def unit(a):
    return a/np.maximum(1.e-10,np.linalg.norm(a,axis=-1,keepdims=True))
def curve(a,t,knots=None):
    n=len(a);x=np.arange(n,dtype=float) if knots is None else np.asarray(knots,float)
    f=np.clip(t,x[0],x[-1]);j=np.clip(np.searchsorted(x,f)-1,0,n-2)
    span=(x[j+1]-x[j]);p=(f-x[j])/span
    g=np.gradient(a,x,axis=0)
    for k in range(a.ndim-1):p=p[...,None];span=span[...,None]
    return (1.-p)**2*((1.+2*p)*a[j]+p*span*g[j])+p**2*((3.-2*p)*a[j+1]-(1.-p)*span*g[j+1])
def sample(grid,u,v):
    u,v=np.broadcast_arrays(u,v);x=np.clip(u,0,1)*(grid.shape[1]-1);y=np.clip(v,0,1)*(grid.shape[0]-1)
    i=x.astype(int).clip(0,grid.shape[1]-2);j=y.astype(int).clip(0,grid.shape[0]-2)
    x=(x-i)[...,None];y=(y-j)[...,None]
    return (grid[j,i]*(1.-x)+grid[j,i+1]*x)*(1.-y)+(grid[j+1,i]*(1.-x)+grid[j+1,i+1]*x)*y
def level(y,*pairs):return [[x,d,y] for x,d in pairs]
# A bias-cut sweep from the front brooch across the shoulder to the inboard back.
# Smoothly sweep one piece of fabric from the outer shoulder to the tapered hip.
levels=[
 [(65,-26,178),(67,-20,173),(65,-8,166),(59,7,165.9),(58,20,168),(58,31,174),(58,38,181)],
 [(69,-31,180),(80,-22,173),(87,-8,170),(86,10,168.7),(81,26,171),(71,39,176),(60,44,182)],
 [(70,-31,186),(88,-22,184),(98,-9,182),(102,12,182),(97,35,184),(82,48,184),(60,50,188)],
 level(200,(76.7,-31),(94,-23),(105,-8),(109,14),(106,38),(89,54),(60,55)),
 level(221,(78,-30),(96,-21),(111,-5),(118,19),(112,43),(90,58),(58,60)),
 level(240,(79,-28),(98,-19),(116,-1),(124,24),(116,49),(91,62),(55,66)),
 # Below the pin the entire free edge travels outside the sleeve, turns
 # around the elbow and returns to the hip. The visible back hem is u=1.
 level(255,(92,-22),(105,-14),(119,4),(127,28),(123,54),(94,67),(52,68)),
 level(273,(115,-12),(123,-3),(131,16),(136,39),(128,64),(97,76),(48,68)),
 level(289,(128,6),(138,20),(144,36),(145,57),(134,74),(104,83),(56,72)),
 level(306,(131,31),(142,46),(150,57),(154,69),(147,83),(127,91),(96,89)),
 level(323,(116,56),(134,61),(148,65),(160,73),(164,83),(155,94),(137,97)),
 level(335,(93,56),(117,62),(138,67),(156,73),(167,80),(171,90),(162,99)),
 level(345,(74,47),(101,60),(124,67),(146,73),(163,79),(173,89),(174,100)),
 level(357,(61,33),(87,57),(110,67),(131,73),(148,80),(161,91),(166,104)),
 level(378,(58,28),(78,54),(93,65),(110,74),(124,85),(135,96),(142,109)),
 level(394,(62,27),(76,49),(88,60),(99,73),(108,85),(116,98),(121,111)),
 level(414,(67,24),(77,44),(84,56),(91,68),(97,81),(103,95),(108,106)),
 level(429,(72,21),(79,39),(85,50),(90,61),(94,72),(99,85),(104,96)),
 level(451,(73,25),(79,41),(84,49),(89,57),(93,64),(98,72),(104,79)),
 level(462,(73,36),(79,46),(84,51),(89,56),(94,61),(99,65),(103,70)),
 level(482,(64,54),(71,51),(77,50),(83,53),(89,57),(94,61),(98,65)),
 level(500,(60,60),(65,55),(70,52),(76,53),(81,56),(86,60),(90,62)),
 level(514,(58,61),(61,57),(65,55),(69,54),(72,55),(75,57),(78,59)),
 [(56,61,520),(58,58,521),(60,56,522),(62,55,523),(64,55,524),(66,56,525),(68,57,526)]]
def grid():
    a=np.array(levels,float)
    # Dense stations around the shoulder and the two changes of curvature.
    rows=curve(a,np.linspace(0,len(a)-1,6*(len(a)-1)+1))
    p=curve(rows.transpose(1,0,2),np.linspace(0.,1.,85),[0,.145,.31,.47,.63,.805,1.]).transpose(1,0,2)
    u=np.linspace(0,1,p.shape[1])[None,:]
    j=np.linspace(0,len(a)-1,p.shape[0])[:,None]
    x,d,t=p.transpose(2,0,1)
    surface=unit(np.cross(np.gradient(p,axis=1),np.gradient(p,axis=0)))
    # Fold amplitude falls to zero at the hem, clasp and turn. No drilling into the arm.
    gather=(1.75*gauss(u,.20+.00051*(t-180),.081)-1.24*gauss(u,.33+.00059*(t-186),.038)
             +1.37*gauss(u,.49+.00065*(t-180),.063)-1.46*gauss(u,.61+.00049*(t-230),.05)
             +1.81*gauss(u,.75+.00060*(t-245),.082))
    drape=1.9*gauss(u,.43-.00055*(t-290),.155)-1.87*gauss(u,.645-.00055*(t-293),.127)
    p+=surface*((gather*gauss(t,235,76)+drape*gauss(t,368,91))*ease(j/3)*ease((22-j)/3.6)*ease(u/.15)*ease((1-u)/.22))[...,None]

    # Broad shoulder planes taper at the pin and cross the arm at a shallow angle.
    p[:,:,0]+=.87*gauss(t,198,15)*gauss(u,.47,.16)
    # Calibrated front edge. Keep the edge of the existing sash in place.
    v0=np.clip((t-205)/20,0,1)
    f=ease(u/.44)
    frontMove=6.3*gauss(t,189,36)+7.8*gauss(t,238,25)+17.0*gauss(t,293,37)+10.*gauss(t,338,34)
    frontMove+=2.7*gauss(t,212,24)
    p[:,:,1]+=frontMove*(1-f)*ease(v0)*ease((331-t)/46)
    p[:,:,0]+=(6.8*gauss(t,219,30)+4.4*gauss(t,246,19)+2.8*gauss(t,196,31))*ease((t-188)/14)*(1.-ease(u/.228))*.72
    p[:,:,1]-=3.5*gauss(t,237,32)*ease((u-.64)/.24)

    p[:,:,1]-=5.4*gauss(t,229,21)*gauss(u,.976,.083)+3.3*gauss(t,254,23)*gauss(u,1.,.06)
    # One continuous return: upper leading edge wraps around the
    # triceps before the far hem swings out over the elbow.
    rails=[
      level(251,(90,-12),(102,-9),(110,-5),(118,3),(125,18),(124,40),(115,58),(90,66),(53,61)),
      level(262,(108,-8),(113,-6),(118,-3),(123,3),(129,15),(127,41),(113,59),(86,69),(51,65)),
      level(270,(121,10),(123,5),(126,1),(131,6),(134,20),(131,45),(115,63),(85,72),(49,66)),
      level(277,(121,40),(126,26),(128,13),(133,10),(138,23),(136,48),(119,66),(86,74),(49,68)),
      level(284,(98,56),(117,52),(126,35),(135,21),(142,23),(142,48),(124,68),(90,76),(51,69)),
      level(292,(68,45),(96,57),(121,51),(133,32),(143,25),(149,48),(138,71),(105,82),(63,77)),
      level(305,(54,34),(85,54),(113,58),(134,46),(148,37),(154,56),(151,75),(131,88),(92,89)),
      level(319,(48,33),(79,53),(108,61),(132,58),(151,52),(161,66),(161,82),(150,92),(128,96)),
      level(334,(46,31),(77,55),(106,67),(134,69),(155,67),(167,74),(171,84),(169,94),(158,99)),
      level(345,(48,29),(76,55),(104,69),(131,74),(151,76),(166,80),(173,86),(176,94),(174,101)),
      level(358,(52,27),(73,53),(98,71),(121,79),(140,83),(152,88),(160,93),(165,99),(166,105)),
      level(378,(58,28),(72,51),(90,67),(105,77),(120,84),(133,91),(141,99),(146,105),(148,110)),
      level(394,(62,27),(73,49),(85,61),(98,73),(109,84),(117,94),(124,102),(128,108),(130,112)),
      level(414,(67,24),(75,44),(83,56),(90,68),(96,78),(102,87),(107,97),(111,104),(114,107)),
      level(429,(72,21),(78,39),(84,49),(90,60),(95,70),(99,79),(103,88),(107,94),(110,97)),
      level(451,(73,25),(79,39),(83,49),(88,57),(93,64),(96,71),(100,74),(104,77),(107,79)),
      level(462,(73,36),(79,44),(83,50),(87,55),(91,58),(95,62),(99,65),(102,68),(105,70)),
      level(482,(64,54),(70,51),(76,50),(81,52),(85,55),(88,57),(91,59),(95,63),(98,65))]
    rail=np.array(rails,float)
    st=curve(rail,t[:,42],rail[:,0,2])
    profile=curve(st.transpose(1,0,2),u[0],np.linspace(0,1,9)).transpose(1,0,2)
    p[:,:,:2]+=(profile[:,:,:2]-p[:,:,:2])*(ease((t-238)/15.)*ease((482.-t)/28.))[...,None]
    # Relax the lower folds without moving the shoulder and pin.
    for _ in range(5):
        p[39:-1,:,:2]=.26*(p[38:-2,:,:2]+p[40:,:,:2])+.48*p[39:-1,:,:2]

    # No transverse ridge. Fair the drape by minimizing discrete bending energy
    # along the loaded threads, taking nonuniform station spacing into account.
    zz=p[:,42,2].copy()
    zz[:34]=np.linspace(149,zz[34],35)[:-1]
    def fair(z,r):
        h=np.diff(z)
        m=np.eye(len(z))
        curvature=np.diff(np.diff(m,axis=0)/h[:,None],axis=0)/(.5*(h[1:]+h[:-1]))[:,None]
        return np.linalg.solve(m+r**4*curvature.T@curvature,m)
    relax=fair(zz,4.05)
    wider=fair(zz,7.5)
    easeAlong=ease((t-221)/62)*ease((523-t)/18)
    for axis in [0,1]:
        A=p[:,:,axis]
        A+=easeAlong*(relax@A-A)+ease((u-.15)/.30)*gauss(t,270,42)*(wider@A-relax@A)
        # Soften the inside turn between control rails, keeping the outer boundary.
        B=fair(np.arange(p.shape[1]),3.3)
        A+=easeAlong*ease(u/.15)*ease((1-u)/.15)*(A@B.T-A)
    # A single shaped hem. The long inside point falls towards the hip.
    # Its shorter, outboard return stays on the far side of the wrist.
    # Interpolate the stations before mapping each thread to its own length.
    skirt=np.array([
      level(334,(46,31),(77,55),(106,67),(134,69),(155,67),(167,74),(171,84),(169,94),(158,99)),
      level(345,(48,29),(76,55),(104,69),(131,74),(151,76),(166,80),(173,86),(176,94),(174,101)),
      level(358,(52,27),(74,53),(101,69),(126,78),(144,82),(155,87),(163,93),(169,100),(170,107)),
      level(376,(57,26),(75,49),(99,65),(120,75),(136,82),(146,87),(151,94),(155,102),(159,110)),
      level(391,(61,23),(77,46),(98,61),(118,71),(131,81),(140,88),(147,95),(153,102),(159,111)),
      level(410,(65,19),(80,42),(101,59),(117,71),(129,83),(140,90),(149,97),(157,101),(164,107)),
      level(428,(72,24),(83,44),(102,58),(116,70),(130,79),(139,85),(148,90),(155,94),(163,96)),
      level(449,(74,32),(84,45),(104,60),(117,69),(127,73),(137,76),(144,78),(150,79),(156,80)),
      level(469,(70,46),(81,52),(102,65),(115,70),(125,72),(135,73),(144,74),(150,75),(154,76)),
      level(487,(63,60),(77,55),(97,65),(110,70),(120,74),(130,76),(140,78),(146,79),(150,80)),
      level(503,(57,63),(72,54),(88,62),(100,67),(112,71),(124,75),(135,77),(143,80),(148,82)),
      level(528,(56,65),(66,57),(76,60),(87,62),(99,67),(112,72),(126,78),(137,81),(144,82))],float)
    whole=curve(skirt,t[:,42],skirt[:,0,2])
    skirtGrid=curve(whole.transpose(1,0,2),u[0],np.linspace(0,1,9)).transpose(1,0,2)
    p[:,:,:2]+=(skirtGrid[:,:,:2]-p[:,:,:2])*ease((t-331.)/16.)[...,None]
    # Trim only the outer contour. Each meridian runs through its whole
    # allocated length with no cuts, zero-length edges or changes of side.
    end=curve(np.array([519,501,472,431,398,382,376,383,400,419,438,447,432]),u[0],
          [0,.10,.18,.232,.291,.352,.425,.493,.58,.67,.8,.94,1.])
    stations=p[:,42,2].copy()
    stations[:42]=np.linspace(135,stations[42],43)[:-1]
    base=314.
    span=p[-1,:,2]-base
    dist=end-base
    delta=np.maximum(t-base,0.)
    target=base+delta/(1+delta*(1/dist-1/span))
    index=np.interp(target,stations,np.arange(len(stations)))/(len(stations)-1)
    adjusted=sample(p,u,index)
    adjusted[:,:,2]=target
    p=np.where((t>base)[...,None],adjusted,p)
    t=p[:,:,2]
    # Retain the small offsets of the Y turn through the last elbow station.
    # The seam stays on its previous rail, with a smooth release into the new cut.
    fixed=p.copy()
    h=ease((t-333.)/79.)
    fwd=ease((u-.402)/.265)*ease((1.08-u)/.4)
    back=gauss(u,.268,.155)
    fixed[:,:,1]+=h*(35.0*back*ease((512-t)/89)-43.*fwd)
    fixed[:,:,1]-=gauss(t,434,29)*ease((u-.61)/.2)*16.
    fixed[:,:,0]-=h*(8*gauss(u,.665,.108)+5*gauss(u,.807,.1))*ease((t-377)/55)
    fixed[:,:,1]+=gauss(t,406,26)*gauss(u,.36,.08)*4
    # Lay the edge along a shallow diagonal following the axis of the bracer.
    rise=ease((t-359.)/64.)
    bodyGain=curve(np.array([0.,-4.,3.,13.,26.,33.,33.,24.,15.,0.]),t,[350,386,404,424,448,467,478,493,509,525])
    fixed[:,:,0]+=bodyGain*ease((.45-u)/.17)*ease((u+.02)/.17)
    fixed[:,:,0]+=rise*ease((u-.35)/.27)*(1.-ease((u-.65)/.31))*10.5
    fixed[:,:,0]-=ease((t-426.)/22.)*ease((u-.77)/.25)*5
    fixed[:,:,1]+=5.*gauss(u,.2,.1)*gauss(t,456,36)
    # The inner point hangs behind the cuff and the outer return skims its side.
    fixed[:,:,1]+=17.*gauss(u,.275,.134)*gauss(t,401,37)-12.*gauss(u,.58,.135)*gauss(t,398,33)
    fixed[:,:,0]+=1.2*gauss(u,.29,.118)*gauss(t,397,31)-2.4*gauss(u,.566,.11)*gauss(t,395,26)
    # Round the high outer elbow and the last turn at the wrist.
    fixed[:,:,0]-=2.25*ease((u-.66)/.34)*gauss(t,344,8)
    fixed[:,:,0]-=6.25*ease((u-.72)/.28)*gauss(t,440,12)
    fixed[:,:,1]+=9.0*ease((t-419.)/29.)*gauss(u,.791,.111)
    fixed[:,:,0]-=2.0*gauss(t,443.,9.)*gauss(u,.885,.10)
    # Keep the cloth overlapping in projection when viewed downhill.
    # The short return stays to the side, the longer end falls behind the elbow.
    offset=ease((t-342.)/37.)
    fixed[:,:,1]+=offset*(11.*gauss(u,.311,.087)*gauss(t,389.,45.)
                    -9.7*gauss(u,.481,.102)*gauss(t,379.,29.)
                    -4.1*gauss(u,.660,.112)*gauss(t,413.,31.))
    fixed[:,:,0]+=offset*(5.2*gauss(u,.311,.082)*gauss(t,389.,34.)
                    -3.2*gauss(u,.474,.112)*gauss(t,381.,24.)
                    -1.8*gauss(u,.682,.1)*gauss(t,416.,28.))

    # Shape the bias from the brooch to the elbow. The controls fade out
    # before the load-bearing shoulder seam and the entire rear quadrant.
    xx,dd,t=p.transpose(2,0,1)
    near=ease((.32-u)/.32)
    guide=[181,191,201,215,221,228,236,244,252,260,267,275,284,300,318,336]
    def station(h):return curve(np.array(h,dtype=float),t,guide)
    xx+=near*station([0,-.25,-3,-6,-8.4,-10.15,-5.35,1.2,2.1,.1,-4.6,-1.,2.,0,0,0])*ease((t-181)/10.)
    dd-=near*station([0,.6,1,2.4,3.8,4,3.1,2,2,2,2,1,0,0,0,0])*ease((t-181)/10.)
    # Lengthen the diagonal along the front-facing part of the upper arm.
    xx+=ease((.734-u)/.19)*ease((u-.20)/.23)*station([0,0,0,0,0,0,0,0,0,0,0,1.2,4,6.8,4.35,0])
    dd-=ease((.57-u)/.22)*ease((u-.16)/.12)*5.*gauss(t,282.,18.)*ease((t-245)/20.)*ease((326.-t)/22.)
    # Let the facing descend from under the shoulder tapes before
    # carrying it back across the sleeve. Preserve the entire rear turn.
    lag=14.*ease((t-225)/27.)*ease((338.-t)/39.)*ease((.63-u)/.244)
    lag*=1.-ease((t-280.)/14.)*ease((.173-u)/.145)
    for j in range(p.shape[1]):
        for c in range(2):
            p[:,j,c]=np.where(lag[:,j]>1.e-8,
                np.interp(t[:,j]-lag[:,j],t[12:,j],p[12:,j,c]),p[:,j,c])
    xx+=ease((.666-u)/.145)*ease((u-.24)/.19)*gauss(t,314.,17.)*ease((340.-t)/14.)*1.35
    dd-=ease((.47-u)/.21)*gauss(t,267.,18.)*ease((t-229)/20.)*ease((317.-t)/28.)*4.2
    # Smooth acceleration on the piping into one diagonal, without drawing it
    # over the arm. The differential penalty vanishes at both anchor points.
    smooth=fair(zz,4.2)
    for ch in (0,1):
        a=p[:,:,ch]
        a+=ease((t-209)/28)*ease((335-t)/26)*ease((.64-u)/.21)*(smooth@a-a)
    # Lift the inside lip just ahead of the fitted jacket at the turn.
    dd-=5.5*gauss(t,231.,18.)*gauss(u,0.,.133)*ease((t-192.)/21.)
    # One falling edge runs from the elbow to the hip. Each section is
    # sampled all the way to its physical hem, including the turned lining.
    border=np.array([
        [0.,56.,63.,519.],[.085,85.,58.,502.],[.15,115.,67.,482.],
        [.18,125.,76.,464.],[.225,121.,86.,443.],[.277,111.,94.,426.],
        [.34,106.,99.,412.],[.403,110.,102.,402.],[.485,119.,101.,399.],
        [.608,133.,95.,404.],[.746,148.,92.,411.],[.84,156.,95.,409.],
        [.922,161.,102.,399.],[1.,158.,110.,380.]])
    hem=curve(border[:,1:],u[0],border[:,0])
    leg=hem[:,2]
    h0=347.
    z=h0+(t-h0)/(1.+np.maximum(t-h0,0.)*(1./(leg-h0)-1./(t[-1:]-h0)))
    # Extend the bias drape from the hip into the rear edge. The same field
    # guides neighbouring threads to prevent a physical kink at the fold.
    pattern=curve(skirt,np.linspace(334.,528.,389),skirt[:,0,2])
    support=curve(pattern.transpose(1,0,2),u[0],np.linspace(0,1,9)).transpose(1,0,2)
    shifted=sample(support,u,(z-334.)/194.)
    rise=np.clip((t-h0)/(t[-1:]-h0),0,1)
    delta=hem-shifted[-1]
    shifted[:,:,:2]+=delta[None,:,:2]*(rise*rise*(2.-rise))[...,None]
    gain=ease((z-h0)/18.)
    p[:,:,:2]+=(shifted[:,:,:2]-p[:,:,:2])*gain[...,None]
    p[:,:,2]=z
    p[:,:,0]-=2.25*ease((u-.66)/.34)*gauss(z,344,8)
    h=ease((z-333.)/79.)*(1.-ease((z-347.)/16.))
    p[:,:,1]+=h*(35.*gauss(u,.268,.155)-43.*ease((u-.402)/.265)*ease((1.08-u)/.4))
    # The wrist, belt and triceps must also clear the return on wind reversal.
    p[:,:,1]+=gauss(z,404.,27.)*gauss(u,0.,.083)*6.6
    p[:,:,0]+=gauss(z,404.,26.)*gauss(u,0.,.077)*3.8
    p[:,:,1]+=gauss(z,287.,7.3)*gauss(u,.034,.122)*10.1
    p[:,:,0]+=gauss(z,285.7,4.8)*gauss(u,.006,.090)*10.7
    # Roll the lower lining in beneath the elbow. Maintain the pinned rear
    # edge and overlap the hem when the underside is seen at a steep angle.
    p[:,:,1]-=ease((z-346.)/18.)*gauss(z,375.,21.)*gauss(u,.303,.176)*9.0
    # Constrain the long roll only on the back quadrant. Do not move the pin.
    release=ease((z-345.)/22.)
    hold=(1.-release)*ease((u-.665)/.096)
    p+=(fixed-p)*hold[...,None]
    # Turn the free hem away from the elbow and along the waist. The
    # edge has one rising line with a generous radius around the elbow.
    x,d,z=p.transpose(2,0,1)
    d-=ease((u-.635)/.31)*gauss(z,315.,24.)*ease((z-266.)/27.)*ease((349.-z)/17.)*26.8
    # Support the outside fold over the lower sleeve.
    x-=ease((u-.69)/.244)*gauss(z,309.,19.)*ease((z-276.)/18.)*ease((345.-z)/21.)*6.9
    outer=np.array([
      [0.,56.,63.],[.08,80.,67.],[.13,91.,78.],[.18,95.,91.],[.235,97.,105.],[.32,103.,120.],
      [.45,116.,127.],[.59,132.,129.],[.74,146.,128.],[.88,156.,126.],[1.,164.,120.]])
    target=curve(outer[:,1:],u[0],outer[:,0])
    s=np.clip((z-335.)/(z[-1:]-335.),0,1)
    w=s*s*(2.-s)
    for c in range(2):
        b=p[:,:,c]
        b+=w*(target[:,c]-b[-1])
    d+=gauss(z,374.,26.)*gauss(u,.515,.259)*ease((z-329.)/30.)*ease((z[-1:]-z)/40.)*12.3
    d+=gauss(z,367.,20.)*gauss(u,.51,.241)*ease((z-339.)/17.)*ease((z[-1:]-z)/22.)*6.
    x-=gauss(z,409.,44.)*gauss(u,.183,.152)*ease((z-349.)/39.)*ease((z[-1:]-z)/40.)*4.
    # Narrow the open fold near the shoulder blade. Let the lining hang
    # down toward the waist, with the outside edge tucked against the sleeve.
    rear=ease((u-.63)/.34)*gauss(z,307.,23.)*ease((z-260.)/23.)*ease((345.-z)/17.)
    x-=rear*13.8
    d-=rear*5.9
    tuck=ease((z-313.)/24.)*ease((396.-z)/30.)*gauss(u,.153,.139)*ease(u/.088)
    d+=tuck*23.5+ease((z-316.)/22.)*ease((383.-z)/31.)*gauss(u,.106,.081)*ease(u/.062)*17.2
    x-=tuck*6.1
    norm=unit(np.cross(np.gradient(p,axis=1),np.gradient(p,axis=0)))
    return p,norm
silhouette,N=grid()
nv,nu=silhouette.shape[:2]
def coord(u,v,dist=0):
    return sample(silhouette,u,v)+unit(sample(N,u,v))*np.asarray(dist)[...,None]
def incline(u,height):
    k=np.arange(nv)/(nv-1)
    return np.array([np.interp(y,sample(silhouette,x,k)[:,2],k)for x,y in zip(u,height)])
def seamDist(a):
    return np.column_stack((np.zeros(len(a)),np.cumsum(np.linalg.norm(np.diff(a,axis=1),axis=-1),axis=1)))
widths=seamDist(silhouette)
def lead(t):
    t=t-14.*ease((t-214)/34.)*ease((338.-t)/39.)
    return curve(np.array([0.,.006,.028,.108,.245,.338,.413,.471,.547,.61,.74,.91]),t,[250,257,263,271,279,287,297,307,320,331,343,357])
def facingWidth(t):
    base=(7.7+19.3*ease((t-187)/62))*(1-.43*ease((t-257)/41))*(1.-ease((t-292)/46))
    # Add the arc length consumed by the roll over the upper arm. The
    # outside stitch follows the diagonal continuously across the turn.
    correction=curve(np.array([0.,0.,-.85,-1.35,-.46,.68,3.2,5.55,8.25,11.,13.,14.15,14.3,12.9,10.3,7.95,6.4,5.45,4.35,3.4,2.65,2.,1.6,1.1,.33,0.,0.]),
        t,[250,269,273,275,277,278,279,280,281,282,283,284,285,286,287,288,289,290,291,292,293,294,295,297,299,300,310])
    return base+correction
def returnLine(x,d):
    return 286+.292*(x-48)+.00165*np.maximum(x-85,0)**2+0.042*(d-75)





