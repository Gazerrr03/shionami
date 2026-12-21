import numpy as np,json,sys
m=json.load(open("work/mesh.json"));data=np.load('work/O.npz')
def get(k,arr=data):
 return arr[k][:-2].reshape(-1,m[k]['n'],3)
def log(keys,arr=data,step=6):
 for k in keys:
    p=get(k,arr);c=p.mean(axis=1);n=p.shape[1]
    f=p-c[:,None];g=np.arange(n)*np.pi*2/n
    a=2*np.mean(f*np.cos(g[None,:,None]),axis=1);b=2*np.mean(f*np.sin(g[None,:,None]),axis=1)
    residue=f-a[:,None]*np.cos(g[None,:,None])-b[:,None]*np.sin(g[None,:,None])
    print(k,len(c),n,"ellipse remainder",round(np.max(abs(residue)),2)," c, first half-width vector, depth radius")
    for i in sorted(set(range(0,len(c),step))|{len(c)-1}):print(i,*[' '.join(str(int(q)) for q in np.round(j))+' /' for j in (c[i],a[i],b[i])])
if __name__=='__main__':log(sys.argv[1:],step=5)



