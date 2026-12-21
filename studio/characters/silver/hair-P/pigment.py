# Reuse the two hand-authored fringe panels and vary their local flow.
# Same UV deformation goes into the native master and the portable glTF.
panels=json.loads(Path('panels.json').read_text())
def fit_silk(k,me):
    col,row,l,r,s,t,w,drift=panels[k]
    layer=me.uv_layers.active.uv
    uv=array(layer,'vector',2).astype(float)
    uv[:,1]=1.-uv[:,1]
    u,v=((uv-uv.min(axis=0))/np.ptp(uv,axis=0)).T
    assert abs(r-l)>4*abs(w) and t-s>np.pi*abs(drift)
    a=l+(r-l)*u+w*np.sin(v*np.pi)*4*u*(1-u)
    b=s+(t-s)*v+drift*np.sin(v*np.pi)
    assert min(a.min(),b.min())>=-1e-6 and max(a.max(),b.max())<1.00001
    out=np.c_[(col*512+12+488*a)/4096,1.-(row*1024+14+996*b)/4096].astype('f')
    layer.foreach_set('vector',out.ravel())
    me.update()
    return hashlib.sha256(out.tobytes()).hexdigest()

