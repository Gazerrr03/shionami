"""Measure original artwork against immutable, registered camera renders. No image files are modified."""
from scan import cover,np,Image,nd
from pathlib import Path
import json
cal=json.load(open('source/cameras.json'))
ref1,ref2=[np.asarray(Image.open('source/%02d.png'%i).convert('RGB'),float) for i in (1,2)]
def reference(v):
    y,x=np.indices((1024,432))
    px=v['pxPerUnit']/971
    ix=np.floor((x-215.5)*px+v['axisX']+.5).astype(int)
    iy=np.floor((y-14)*px+v['crownY']+.5).astype(int)
    def inside(bounds):
        l,t,r,b=bounds
        return (ix>=l)&(ix<r)&(iy>=t)&(iy<b)
    fg=inside(v['window']);knee=inside(v['bounds'])
    rgb=np.full((1024,432,3),255.)
    rgb[fg]=ref1[iy[fg],ix[fg]]
    rgb[knee]=ref2[iy[knee],ix[knee]]
    return rgb
def sensor(path):
    a=np.array(Image.open(path),dtype=float)
    a[:,:,:3]=255+(a[:,:,:3]-255)*(a[:,:,3:]/255)
    f=np.array([[2,1,0],[0,1,2]])/3
    low=np.einsum('aj,ijklc,bl->iakbc',f,a.reshape(512,3,216,3,4),f).reshape(1024,432,4)
    return low[:,:,:3],low[:,:,3]>=127.5
def edges(rgb,mask):
    lum=rgb@np.array([.2126,.7152,.0722])
    return (np.hypot(nd.sobel(lum,0),nd.sobel(lum,1))>=9*8)&nd.binary_erosion(mask,iterations=3)
def pct(n,d):return round(float(100*n/max(d,1)),2)
def scores(key,root):
    path=root+'/DRESS-'+key+'.png'
    concept=reference(cal['views'][key])
    ref=np.fromfile('source/'+key+'.mask',np.uint8).reshape(1024,432)>0
    rgb,fg=sensor(path);outline=cover(path)
    both=ref&fg;union=ref|fg;diff=abs(concept-rgb)
    e=edges(concept,ref);g=edges(rgb,fg)
    precision=(nd.distance_transform_edt(~e)[g]<=2).mean()
    recall=(nd.distance_transform_edt(~g)[e]<=2).mean()
    s={'clothedIoU':pct((ref&outline).sum(),(ref|outline).sum()),'directAlphaIoU':pct(both.sum(),union.sum()),'differencePx':int((ref^outline).sum()),
       'rgb24':pct((both&(diff.max(axis=2)<=24)).sum(),union.sum()),'mae':round(float(diff[union].mean()),2),
       'edgesP':pct(precision,1),'edgesR':pct(recall,1),'edgesF1':pct(2*precision*recall/(precision+recall),1)}
    # Numeric sensor classes for the comparison chart. No background pixels count as successes.
    err=diff.max(axis=2)
    cls=np.zeros((1024,432),np.uint8)
    cls[both]=1;cls[both&(err>24)]=2;cls[both&(err>48)]=3;cls[ref&~fg]=4;cls[fg&~ref]=5
    variant='A' if root=='source' else 'B'
    cls.tofile('qa/'+variant+'-'+key+'.classes')
    s['union']=int(union.sum());s['perClass']=[int((cls==i).sum()) for i in range(1,6)]
    assert sum(s['perClass'])==s['union']
    s['rgb12']=pct((both&(err<=12)).sum(),union.sum())
    s['rgb48']=pct((both&(err<=48)).sum(),union.sum())
    s['equal8bit']=int((both & (np.rint(concept)==np.rint(rgb)).all(axis=2)).sum())
    if key=='front':
        s['regions']={}
        for label,x0,y0,x1,y1 in [('head',157,14,277,153),('jabot',174,149,271,325),('belt',133,370,299,537),('boots',127,711,307,986)]:
            u=union[y0:y1,x0:x1];g0=both[y0:y1,x0:x1];d=diff[y0:y1,x0:x1]
            s['regions'][label]={'rgb24':pct((g0&(d.max(axis=2)<=24)).sum(),u.sum()),'mae':round(float(d[u].mean()),2)}
    return s
report={k:{v:scores(k,d) for v,d in [('A','source'),('B','review')]} for k in cal['views']}
Path('review/metrics.json').write_text(json.dumps(report,indent=2))
print(report)
