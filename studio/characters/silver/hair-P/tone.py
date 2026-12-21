"""Compare the same crown region as D plus its highlights using a filled mask."""
exec(open("measure.py").read().split("out={}")[0])
def metrics(a,ref,mask):
    pixels=a[mask]
    diff=abs(a-ref)[mask]
    l=a@np.array([.2126,.7152,.0722])
    y=l[mask]
    return {'mae':round(float(diff.mean()),2),'pass24':round(float((diff.max(1)<=24).mean()*100),2),
        'rgb50':np.median(pixels,0).round(1).tolist(),'luma10_50_90':np.percentile(y,[10,50,90]).round(1).tolist(),
        'under170':round(float((y<170).mean()*100),2),'over240':round(float((y>240).mean()*100),2),
        'fine':round(float(abs(l-ndi.gaussian_filter(l,1.75))[mask].mean()),2)}
out={}
for view,(x,boxes) in views.items():
    ref=art[:620,x:x+520]
    y,_=np.indices(ref.shape[:2])
    colour=ref[:,:,2]-ref[:,:,0]
    blue=ndi.binary_erosion((colour>9)&(y<300)&(y>50),iterations=4)
    region=ndi.binary_fill_holes(ndi.binary_closing(colour>6,iterations=3))
    crown=ndi.binary_erosion(region & (y>32)&(y<300),iterations=3)
    fringe=ndi.binary_erosion(region&(y>=300)&(y<475),iterations=3)
    target=out[view]={'sizes':list(map(lambda b:int(b.sum()),[blue,crown,fringe]))}
    for vers in ['01']+sys.argv[1:]:
        a=ref if vers=='01' else read('qa/'+vers+'-head-'+view+'.png')
        r=target[vers]={key:metrics(a,ref,mask) for key,mask in [('blue',blue),('crown',crown),('fringe',fringe)]}
        print(view,vers, r['blue']['mae'],r['crown'], 'fringe',r['fringe']['mae'])
Path('qa/hair.json').write_text(json.dumps(out,indent=2))

