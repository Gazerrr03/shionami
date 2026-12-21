"""Diagnostics on images of the visible mesh IDs. Only the art silhouette uses color."""
from trace import *
from pathlib import Path
from scipy import ndimage as ndi
labels=['O',sys.argv[1]if len(sys.argv)>1 else 'P']
art=np.asarray(Image.open('source/head.png').convert('RGB'),float)
views={'front':0,'quarter':1540,'left':500}
stress=['other','minus30','above','over','highR','highL','side','minus72','yaw72','minus60']
result={}
def curve(X):
 return np.argmax(X,axis=0),np.argmax(X,axis=1),X.shape[1]-1-np.argmax(X[:,::-1],axis=1)
def fragments(a):
 # Count rows where another major hair mass separates two visible spans of one major mass.
 # All spans must be at least 2 reference px. Ignore details and the face.
 cnt=0
 for row in a[180:820:2]:
    v=np.r_[0,np.where(np.diff(row)!=0)[0]+1,len(row)]
    runs=[int(row[l]) for l,h in zip(v,v[1:])if h-l>=4 and not 45<=row[l]<=59]
    if any(runs[i]==runs[i+2]!=0 and runs[i+1] not in (0,runs[i]) for i in range(len(runs)-2)):cnt+=1
 return cnt
for view in list(views)+stress:
 if any(not Path('qa/Id'+k+'-head-'+view+'.png').exists() for k in labels):continue
 z=result[view]={}
 if view in views:
    ref=art[:620,views[view]:views[view]+520]
    paths=curve((ref[:,:,2]-ref[:,:,0]>9)&(ref[:,:,0]<240))
 for k in labels:
    a=read(k,view); b=a>0
    r=z[k]={'reentry_rows':fragments(a)}
    holes=ndi.binary_fill_holes(b)&~b
    r['crown_holes_px']=round(holes[40:222,190:800].sum()/4,2)
    if view in views:
        base=curve(b)
        for field,j,lo,hi in [('top',0,130,396),('screen_left',1,135,376),('screen_right',2,135,376)]:
            d=base[j][lo*2:hi*2:2]/2-paths[j][lo:hi]
            r[field]=round(float(abs(d).mean()),2)
    if view=='other':r['visible_35R_patch_px']=round(float((a[300:790,90:382]==82).sum()/4),2)
 print(view,*[' '.join(str(x) for x in r.values())for r in z.values()])
Path('qa/audit-'+labels[1]+'.json').write_text(json.dumps(result,indent=2))


