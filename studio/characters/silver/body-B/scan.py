import sys,numpy as np
from scipy import ndimage as nd
from PIL import Image
def cover(path):
 a=np.asarray(Image.open(path))[:,:,3].astype('f')/255
 if a.shape==(1536,648):
    filt=np.array([[2,1,0],[0,1,2]])/3
    a=np.einsum('aj,ijkl,bl->iakb',filt,a.reshape(512,3,216,3),filt).reshape(1024,432)
 return nd.binary_fill_holes(nd.binary_closing(a>=.5,np.ones((3,3),bool)))
def runs(a):
 b=np.diff(np.r_[0,a,0]);return [(i-216,j-217) for i,j in zip(np.flatnonzero(b==1),np.flatnonzero(b==-1))]
def ranges(a):
 return ' '.join('%s:%s'%p for p in runs(a))
if __name__=='__main__':
 root=sys.argv[1]
 for key in sys.argv[2:]:
    ref=np.fromfile('source/'+key+'.mask',np.uint8).reshape(1024,432)>0
    m=cover(root+'/DRESS-'+key+'.png')
    print(key,np.sum(m&ref)/np.sum(m|ref),np.sum(ref&~m),np.sum(m&~ref))
    for i in [60,115,155,180,203,230,260,290,315,340,365,390,410,430,445,465,480,495,510,525,540,555,570,585,600,615,630,645,660,675,690,705,720,750,775]:
      if np.count_nonzero(m[i]^ref[i])<7 and i<355:continue
      print('%s %-40s %s'%(i,ranges(ref[i]),ranges(m[i])))
