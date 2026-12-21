"""Surface contrast, read-only. Sample strand interiors separately from silhouette and contour ink."""
import numpy as np,json,sys
from PIL import Image
from scipy.ndimage import gaussian_filter,minimum_filter,maximum_filter
from pathlib import Path
z=2
art=np.asarray(Image.open('source/head.png').convert('RGB'),float)[:620,:520]
def analyze(name,ref):
    ids=np.asarray(Image.open('qa/Id'+ref+'-head-front.png'))[:,:,0]
    inside=(minimum_filter(ids,9)==maximum_filter(ids,9))&(ids!=0)
    y,x=np.indices(ids.shape)/z
    mask=inside&(y>=108)&(y<335)
    L=mask&np.isin(ids,[63,65,67,68,73])&(x>30)&(x<200)
    R=mask&np.isin(ids,[62,66,70])&(x>308)&(x<480)
    image=np.asarray(Image.open('qa/'+name+'-head-front.png').convert('RGB'),float)
    gray=image@np.array([.2126,.7152,.0722])
    fine=gaussian_filter(gray,.8)-gaussian_filter(gray,3.8)
    medium=gaussian_filter(gray,3.8)-gaussian_filter(gray,11.)
    vals={}
    for key,m in [('screen_left',L),('screen_right',R)]:
        v=gray[m];f=fine[m];e=medium[m]
        vals[key]=dict(n=int(len(v)),luma=float(np.mean(v)),std=float(np.std(v)),fine=float(np.mean(abs(f))),medium=float(np.mean(abs(e))),bright=float(np.mean(v>242)),sharp=float(np.mean(abs(f)>6)),contrast=float(np.mean(abs(f))/np.mean(v)))
        vals[key]={k:round(u,5) for k,u in vals[key].items()}
    print(name,*(l+' '+','.join('%s=%.3f'%(k,v) for k,v in r.items() if k!='n') for l,r in vals.items()))
    return vals
results={}
for l in sys.argv[1:]:
 a,b=l.split(':')
 results[a]=analyze(a,b)
Path('qa/frequency.json').write_text(json.dumps(results,indent=2))
