from trace import read,np,json
from pathlib import Path
out={}
for k in ['O','P']:
    r=out[k]={}
    for v in ['over','diveL','diveR','above52','peak']:
        a=read(k,v)[80:400,180:860]
        counts=[];runs=[]
        for row in a[::2]:
            x=np.r_[0,np.nonzero(np.diff(row))[0]+1,len(row)]
            q=[int(row[l]) for l,h in zip(x,x[1:])if h-l>=4 and row[l]>0]
            runs.append(sum(int(4<=h-l<=16 and row[l]>0) for l,h in zip(x,x[1:])))
            counts.append(int(len(q)>len(set(q))))
        r[v]=[sum(counts),sum(runs)]
    a=read(k,'left')
    r['temple']=float((a[480:780:2,:]==62).sum(axis=1).mean()*.5)
    for v in ['front','quarter']:
        a,b=read('O',v),read(k,v)
        def right(p):return np.where(p[260:651:2,:]==61,np.arange(p.shape[1]),0).max(axis=1)/2
        d=right(b)-right(a);r[v]=[float(abs(d).max()),float(abs(d).mean())]
print(out)
Path('review/detail.json').write_text(json.dumps(out,indent=2))
