"""Scene-linear EXR to SDR for 『風待町』. Same grade for dailies and the film."""
from functools import lru_cache
from pathlib import Path
from time import monotonic
import json
import cv2
import numpy as np
import OpenEXR
import titles
from kit import WORK

cv2.setNumThreads(3)
FPS=60
W,H=2560,1440


def plates():
    return json.loads((WORK/'reel/edit.json').read_text())


def path_for(shot,frame,root=WORK/'negatives'):
    return root/shot['slug']/f'{frame:05}.exr'


def negative(path):
    with OpenEXR.File(str(path)) as file:
        a=file.channels()['RGB'].pixels
        if a.shape!=(H,W,3) or a.dtype!=np.float16:raise ValueError(str(path)+' invalid negative')
        rgb=a.astype(np.float32)
    if not np.isfinite(rgb).all():raise ValueError(str(path)+' non-finite RGB')
    return rgb


def inverse(image):
    # Linearize a JPEG for rapid proofing. Master frames never use this path.
    s=image[:,:,::-1].astype('f')*(1./255)
    return np.where(s<=.04045,s/12.92,((s+.055)/1.055)**2.4)


def original(a):
    rgb=np.maximum(a,0)
    return np.uint8(np.minimum(1.,np.where(rgb<=.0031308,12.92*rgb,1.055*rgb**.416667-.055))*255+.5)


# Thresholds and shoulders are fixed within a take. Automatic per-frame exposure
# and dynamic black levels would change at every crossing or specular reflection.
# lift (stops), contrast, chroma, light balance, bloom threshold, diffusion.
STOCK={
    'azur':   (.134,1.085,1.102,(1.022,1.017,.992),.735,.098),
    'morning':(.099,1.106,1.112,(1.032,1.006,.982),.692,.102),
    'hikari': (.109,1.087,1.084,(1.032,1.011,.996),.746,.091),
    'apricot':(.22,1.141,1.126,(1.041,1.004,1.034),.47,.161),
    'indigo': (.082,1.084,1.173,(.981,1.0,1.092),.343,.203),
    'night':  (.155,1.06,1.132,(.966,.992,1.103),.281,.217)
}
ACCENT={'kazemachi':.048,'post':.108,'suzu':.061,'bench':.138,'petals':.102,
        'donburi':.074,'kissaten':.147,'afterrain':.094,'tanzaku':.122}
Y=np.array([.2126,.7152,.0722],np.float32)


@lru_cache(12)
def vignette(w,h):
    # A subtle optical falloff, with the fade occurring outside the centre half.
    y,x=np.mgrid[-1:1:complex(h),-1:1:complex(w)]
    fall=np.minimum(1.,(.65*x**2+.41*y**2)**1.6).astype('f')
    return (1.-fall*.119).reshape(h,w,1)


@lru_cache(10)
def transfer(contrast):
    light=np.arange(65536,dtype=np.float32)*(1./16384.)
    bright=.18*np.power(light/.18,contrast)
    # Soft clip daylight. Preserve specular latitude in thin brass and water.
    pivot=.694
    bright=np.where(bright>pivot,pivot+(1.-pivot)*(-np.expm1(-(bright-pivot)/(1.-pivot))),bright)
    bright+=.00083
    bright=np.minimum(1.,bright)
    code=np.where(bright<=.0031308,bright*12.92,1.055*bright**(1/2.4)-.055)
    return np.uint16(np.clip(code*65535.+.5,0,65535))


def grade(shot,rgb):
    """Linear float RGB with highlight headroom in. Full-range RGB48 out."""
    sky=shot['sky']
    add,contrast,chroma,white,limit,strength=STOCK[sky]
    gain=2.**(add+shot.get('exposure',0)+ACCENT.get(shot['slug'],0.))
    h,w=rgb.shape[:2]
    # Colour matrix in linear space, before the highlight shoulder.
    matrix=(np.eye(3,dtype='f')*chroma+(1.-chroma)*Y)*gain*np.asarray(white,dtype='f')[:,None]
    image=cv2.transform(rgb,matrix)
    small=cv2.resize(image,(max(16,w//4),max(9,h//4)),interpolation=cv2.INTER_AREA)
    hh,ww=small.shape[:2]
    luma=cv2.transform(small,Y.reshape(1,3))
    bright=((np.maximum(0,luma-limit)/(luma.clip(.001,None)+.062))**1.22)
    emit=small.clip(0,3.1)*bright[:,:,None]
    tiny=cv2.resize(emit,(ww//3,hh//3),interpolation=cv2.INTER_AREA)
    wide=cv2.GaussianBlur(tiny,(0,0),max(.9,w*.00174))
    medium=cv2.GaussianBlur(emit,(0,0),max(.62,w*.00117))
    halation=cv2.addWeighted(medium,.671,cv2.resize(wide,(ww,hh)),.642,0.)
    # The warm skirt of lantern light is a little wider over the wet asphalt.
    tint=np.array([1.31,.986,.827] if sky in ('apricot','indigo','night') else [1.,1.,1.027],np.float32)
    roll=vignette(ww,hh)
    # Give the larger sky and roof vistas a little local contrast.
    haze=.064 if shot['slug'] in ('kazemachi','umi','regatta','afterrain','kumoji','observatory') else .013
    shade=cv2.GaussianBlur(luma,(0,0),max(1.,ww*.023))
    factor=roll*(1+haze*(luma-shade)[:,:,None]/(.115+shade[:,:,None]))
    image*=cv2.resize(factor,(w,h))[:,:,None]
    image+=cv2.resize(halation*(strength*tint),(w,h))
    index=cv2.multiply(image,(16384.,)*4,dtype=cv2.CV_16U)
    return cv2.LUT(index,transfer(contrast))


def develop(shot,frame,rgb=None,print_titles=True):
    if rgb is None:rgb=negative(path_for(shot,frame))
    display=grade(shot,rgb)
    at=(frame-1)/FPS
    if print_titles:titles.overlay(display,at)
    # First note starts under a brief fade. Let the last piano tail fall to ink.
    op=titles.ease(0.,.522,at)*titles.ease(99.984,98.48,at)
    if op<1:display=cv2.multiply(display,(op,)*4)
    return display


def proof(path,rgb):
    """Write an sRGB proof for inspection, without altering the source."""
    path=Path(path)
    path.parent.mkdir(parents=True,exist_ok=True)
    pixels=np.uint8(cv2.convertScaleAbs(rgb,alpha=1./257.)) if rgb.dtype==np.uint16 else rgb
    args=[cv2.IMWRITE_PNG_COMPRESSION,2] if path.suffix=='.png' else [cv2.IMWRITE_JPEG_QUALITY,97]
    if not cv2.imwrite(str(path),pixels[:,:,::-1],args):
        raise OSError(str(path))


if __name__=='__main__':
    import argparse
    cli=argparse.ArgumentParser()
    cli.add_argument('frames',type=int,nargs='+')
    args=cli.parse_args()
    edit=plates()
    for f in args.frames:
        start=monotonic()
        take=next(s for s in edit if s['first']<=f<=s['last'])
        src=negative(path_for(take,f))
        read=monotonic()
        output=develop(take,f,src)
        ready=monotonic()
        proof(WORK/'proofs'/f'{f:05}.png',output)
        print(take['slug'],f,'load',round(read-start,3),'grade',round(ready-read,3))
