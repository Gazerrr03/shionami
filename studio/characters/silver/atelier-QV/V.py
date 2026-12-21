"""V. Independent expression channels in object space. The runtime mixes them with angular keys."""
controls=['BlinkL','BlinkR','Smile','Concern','LookLeft','LookRight','LookUp','LookDown']
for ent in controls:
    rig[ent]=0.
    rig.id_properties_ui(ent).update(min=0.,max=1.,default=0.,description='Silver V / '+ent)
def channel(ob,key,p):
    if ob.data.shape_keys is None:ob.shape_key_add(name='Basis',from_mix=False)
    block=ob.shape_key_add(name=key,from_mix=False)
    write(block.data,p)
    driver=block.driver_add('value').driver;driver.type='SUM'
    var=driver.variables.new();var.type='SINGLE_PROP'
    var.name='strength';var.targets[0].id_type='OBJECT';var.targets[0].id=rig;var.targets[0].data_path='["'+key+'"]'
for ob in meshes():
    if not inFace(ob):continue
    n=ob.name;P=read(ob.data.vertices)
    x,d,t=P.T; a=abs(x-mid(t));sg=1 if n.endswith('.L') else -1
    if n.startswith(('Lip','Head')):
        u=a/33.
        local=gauss(t,473.,14)*gauss(a,23.,27)*(1-ease((d-140.)/27))
        if n.startswith('Lip'):local=np.ones_like(t)
        c=P.copy()
        c[:,0]+=2.28*np.tanh((x-mid(t))/15)*local
        c[:,2]+=local*(1.23-6.3*ease((u-.06)/1.05))
        c[:,1]-=local*(.54*gauss(a,26,12)+(.92 if n.startswith('Lip') else 0))
        channel(ob,'Smile',c)
        c=P.copy()
        c[:,2]+=local*(2.6*ease(u)-.45);c[:,1]-=local*(.42 if n.startswith('Lip') else 0.)
        channel(ob,'Concern',c)
        continue
    if not eye(n):continue
    u=np.clip((a-36.)/78.,0.,1.2)
    if n.startswith('Brow'):
        for key in ['Smile','Concern']:
            c=P.copy()
            c[:,2]+=(-2.35*gauss(a,78,42) if key=='Smile' else (-5.9*gauss(a,37,32)+2.8*gauss(a,96,34)))
            if key=='Concern':c[:,0]-=sg*1.65*gauss(a,37,29)
            channel(ob,key,c)
        continue
    # The shut eyelid follows a shallow arc round the orbital surface.
    shut=342.0+(1.91 if sg<0 else 0.)-7.2*u+8.14*4*u*(1-u)
    c=P.copy()
    if n.startswith('Upper'):
        av=P.reshape(61,18,3).mean(1)
        dt=t-np.repeat(av[:,2],18)
        c[:,2]=shut+.62*dt
        c[:,1]-=.68
    elif n.startswith('Lower'):
        c[:,2]=shut+.83+.15*(t-shut);c[:,1]+=.23
    elif n.startswith('Palpebral'):
        c[:,2]=.6*t+.4*(shut-6.)
    elif n.startswith('Lash'):
        low='silk' in n
        c[:,2]=shut+(.3 if low else .69)*(t-(348 if low else 324))+.42
    else:
        # Thin the inner eye behind the moving lid. No cap or specular point protrudes at closure.
        c[:,2]=shut+.016*(t-shut)
        c[:,1]+=1.32;c[:,0]-=sg*.59
    channel(ob,'Blink'+n[-1],c)
    # Profile projection of a shut eyelid is not the sum of an open side view and a frontal blink.
    # Use an additional skinned corrective at the corner of that two-dimensional interpolation.
    if 'Profile' in ob.data.shape_keys.key_blocks:
        pr=read(ob.data.shape_keys.key_blocks['Profile'].data)
        pred=pr+c-P
        dep=pred[:,1]
        f=np.clip((dep-105.)/54.,0.,1.15)
        line=25+(339.2-35.+13.7*f*(1-f)-5.45*f)*524./509.
        goal=pred.copy()
        if n.startswith('Upper'):
            dy=pr[:,2]-np.repeat(pr.reshape(61,18,3)[:,:,2].mean(1),18)
            goal[:,2]=line+.53*dy
        elif n.startswith('Lower'):goal[:,2]=line+.54+.13*(t-shut)
        elif n.startswith('Palpebral'):
            goal[:,2]=line-7.4+(t-321)*.21
            goal[:,0]-=sg*7.3
        elif n.startswith('Lash'):goal[:,2]=line+.39*(c[:,2]-shut)
        else:goal[:,2]=line+.015*(t-shut)
        k=ob.shape_key_add(name='BlinkProfile',from_mix=False)
        write(k.data,P+goal-pred)
        dr=k.driver_add('value').driver;dr.type='SCRIPTED'
        a1=dr.variables.new();a1.name='b';a1.type='SINGLE_PROP';a1.targets[0].id=rig;a1.targets[0].data_path='["Blink'+n[-1]+'"]'
        a2=dr.variables.new();a2.name='p';a2.type='SINGLE_PROP';a2.targets[0].id_type='KEY';a2.targets[0].id=master.data.shape_keys;a2.targets[0].data_path='key_blocks["Profile"].value'
        dr.expression='b*p'
    if n.startswith(('Lower','Lash | silk','Eye | almond','Iris')):
        c=P.copy(); c[:,2]-=1.96*gauss(a,86,32)*ease((t-338)/13)
        channel(ob,'Smile',c)
    if iris(n):
        for key,du,dv in [('LookLeft',-6.55,0),('LookRight',6.55,0),('LookUp',0,-3.48),('LookDown',0,3.48)]:
            c=P.copy()
            # Drift along corneal curvature. Vertical expansion attenuates near the lids.
            high=ease((t-333)/9);low=1.-ease((t-340)/10)
            c[:,0]+=du*(.85+.15*low)
            c[:,1]+=sg*du*(.33+.004*(a-72))-.71*abs(du)/6.55
            c[:,2]+=dv*(low if dv>0 else .32+.68*high)-.42*abs(du)/6.55*ease((t-342)/7)
            channel(ob,key,c)
for ob in meshes():
    if inFace(ob) and ob.data.shape_keys:
        a=ob.data.shape_keys
        if a.animation_data:
            for f in a.animation_data.drivers:
                if any(n in f.data_path for n in controls):f.driver.expression='strength';f.driver.type='AVERAGE'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'work/eval.blend'),relative_remap=False)
bpy.ops.wm.open_mainfile(filepath=str(root/'work/eval.blend'),load_ui=False,use_scripts=False)
sc=bpy.context.scene;view=bpy.context.view_layer;rig=sc.objects['Silver | FK'];master=sc.objects['Eye | almond.L']
view=next(v for v in sc.view_layers if v.name.startswith('DRESS'));bpy.context.window.view_layer=view
hair=[sc.objects[k] for k in strips]
rig['Performance']='BlinkL/R, Smile, Concern, LookLeft/Right/Up/Down. Ranges 0–1. Blink overrides look in preview.'
view.update()
for name in controls:
    rig[name]=1.;rig.update_tag();sc.frame_set(sc.frame_current);view.update()
    dg=bpy.context.evaluated_depsgraph_get()
    v=[o.data.shape_keys.evaluated_get(dg).key_blocks[name].value for o in meshes() if inFace(o) and o.data.shape_keys and name in o.data.shape_keys.key_blocks]
    print('DRIVE',name,len(v),v);assert v and min(v)>.995
    rig[name]=0.;rig.update_tag();sc.frame_set(sc.frame_current);view.update()

master.data.shape_keys.key_blocks['Profile'].value=.75
rig['BlinkL']=.8;rig.update_tag();view.update()
k=sc.objects['Upper lid.L'].data.shape_keys.evaluated_get(bpy.context.evaluated_depsgraph_get())
print('Cross correction', k.key_blocks['BlinkProfile'].value)
assert abs(k.key_blocks['BlinkProfile'].value-.6)<1e-4
rig['BlinkL']=0.;master.data.shape_keys.key_blocks['Profile'].value=0.;rig.update_tag();view.update()

