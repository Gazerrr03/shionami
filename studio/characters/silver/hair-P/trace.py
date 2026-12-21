from PIL import Image
from scipy.ndimage import median_filter
from scipy.signal import find_peaks
import numpy as np,sys,json
def read(label,view):
 img=np.asarray(Image.open('qa/Id'+label+'-head-'+view+'.png'))[:,:,0]
 return median_filter(img,size=(1,3))
def spans(row,L=0,R=520):
 x=np.r_[0,np.nonzero(np.diff(row))[0]+1,len(row)]
 return [(int(row[i]),i/2) for i,j in zip(x[:-1],x[1:]) if i/2<R and j/2>L and j-i>2]
def show(label,view,ref=True):
 img=read(label,view);q=view=='quarter'
 offset=1540 if q else 0
 v=np.array(Image.open('source/head.png').convert('RGB'),float)[:,offset:offset+520]
 l=v@np.array([.2126,.7152,.0722])
 for y in range(70,421,15):
    L,R=((72,338) if q else (132,400))
    a=spans(img[y*2],L,R);cur=' '.join(('%s@%s'%(i,int(x))) for i,x in a)
    vp=l[y];e=find_peaks(-vp,prominence=6,distance=7)[0]; val=' '.join('%d'%z for z in e if L<z<R and vp[z]<218)
    print(y,cur.ljust(47),val if ref else '')
if __name__=='__main__':
 for view in sys.argv[2:]:show(sys.argv[1],view)


