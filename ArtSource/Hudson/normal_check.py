"""从导出的切线法线独立重算方向，用原始毫米高度作参照。"""
import json
import numpy as np
from PIL import Image
from hudson import HERE,TEMP

def check(name):
    base=HERE/'Textures'
    h=np.asarray(Image.open(base/(name+'_H.png')),dtype='f')*((8 if name=='Trim' else 20)/65535.)
    n=np.asarray(Image.open(base/(name+'_N.png')),dtype='f')/127.5-1
    trim=name=='Trim'
    dx=(np.roll(h,1,1)-np.roll(h,-1,1))*(2048/8000)
    dy=(np.roll(h,1,0)-np.roll(h,-1,0))*(2048/(8000 if trim else 7200))
    norm=np.sqrt(1+dx*dx+dy*dy)
    keep=(np.arange(h.shape[0])%256>16)&(np.arange(h.shape[0])%256<239) if trim else np.ones(h.shape[0],bool)
    result={}
    for i,axis in enumerate([dx,dy]):
        active=(np.abs(axis)>.12)&keep[:,None]
        a=axis[active]/norm[active]; b=n[:,:,i][active]
        result['RG'[i]]=dict(slopeCount=int(len(a)),match=float(np.mean(a*b>0)),correlation=float(np.corrcoef(a,b)[0,1]))
    if name=='Brick':
        joint=np.asarray(Image.open(TEMP/'pb01/Brick/Joint.png'),dtype='f')/65535
        middle=joint>.99; solid=(joint<.01)&(h>9.2)
        result['brickMm']=float(np.median(h[solid]));result['jointMm']=float(np.median(h[middle]))
        for axis,sign in ((0,1),(1,1),(0,-1),(1,-1)):
            off=2*sign
            active=np.roll(middle,off,axis)&np.roll(solid,-off,axis)&(np.abs(joint-.5)<.45)
            slope=n[:,:,1-axis][active]
            result[('below' if sign==1 else 'above') if axis==0 else ('right' if sign==1 else 'left')]=[len(slope),round(float(slope.mean()),4)]
    return result
if __name__=='__main__':
    data={key:check(key) for key in ('Brick','Stone','Trim')}
    print(json.dumps(data,indent=2))
    (TEMP/'normals.json').write_text(json.dumps(data,indent=2),encoding='utf8')
