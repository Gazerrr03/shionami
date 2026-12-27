"""Letterpress for the city film. The stamp and the bay mark are original paths.

Typography stays at presentation resolution and is composited after lens glow.
Mac fonts are rasterized locally, never copied into an asset bundle.
"""
from functools import lru_cache
from math import cos, sin, pi
from pathlib import Path
import os
import cv2
import numpy as np
from PIL import Image, ImageFont, ImageDraw

FONTS=Path('/System/Library/Fonts')
RICE=(255,252,239,255)
CARMINE=(197,61,39,255)


def ease(a,b,t):
    u=min(1.,max(0.,(t-a)/(b-a)))
    return u*u*(3-2*u)


@lru_cache(None)
def font(face,points):
    custom=os.environ.get('KAZE_FONT' if face!='latin' else 'KAZE_ROMAN')
    if custom:return ImageFont.truetype(custom,points)
    if face=='latin':
        return ImageFont.truetype(str(FONTS/'Supplemental/Baskerville.ttc'),points,index=4)
    path=next(FONTS.glob('*明朝*ttc'))
    return ImageFont.truetype(str(path),points,index=2 if face=='seal' else 0)


def glyph(d,p,text,face,size,tint=RICE):
    f=font(face,size)
    a,b,c,e=d.textbbox((0,0),text,font=f,anchor='ls')
    d.text((round(p[0]-(a+c)/2),round(p[1]-(b+e)/2)),text,fill=tint,font=f,anchor='ls')


def tracked(d,p,name,face,size,stride):
    for j,k in enumerate(name):
        if not k.isspace():
            glyph(d,(p[0]+(j-(len(name)-1)*.5)*stride,p[1]),k,face,size)


def crest(d,h,k,S):
    # A gap in two concentric wave crests picks out the rising sun.
    def pt(x,y):return round((h+x)*S),round((k+y)*S)
    def arc(x,y,r,a,b,w):
        d.line([pt(x+r*cos(a+(b-a)*i/72),y+r*sin(a+(b-a)*i/72)) for i in range(73)],
               fill=RICE,width=round(w*S),joint='curve')
    arc(0,0,43,2.739,6.685,5.1)
    d.ellipse([pt(-11,-25),pt(11,-3)],RICE)
    for i in range(3):
        for side in (-1,1):
            points=[]
            for j in range(51):
                x=(41-i*5)*j/50
                y=9+i*8+3.5*sin((x/41)*2*pi-.572)
                points.append(pt(x*side,y))
            d.line(points,fill=RICE,width=round(4.3*S),joint='curve')
    arc(0,0,43,.812,2.329,3.5)


def letterpress(tail=False):
    S=3
    w,h=(1080,520) if not tail else (930,173)
    paper=Image.new('RGBA',(w*S,h*S))
    d=ImageDraw.Draw(paper)
    if tail:
        # Keep Japanese punctuation at the baseline and trim the blank
        # half-cell on its right. Centring each glyph would lift the stops.
        name='また、風の吹く日に。'
        face=font('mincho',56*S)
        advance=[(36 if k in '、。' else 70)*S for k in name]
        x=(w*S-sum(advance)+16*S)/2
        _,a,_,b=d.textbbox((0,0),'風',font=face,anchor='ls')
        base=round(88*S-(a+b)/2)
        for k,step in zip(name,advance):
            d.text((round(x),base),k,anchor='ls',font=face,fill=RICE)
            x+=step
    else:
        # The centre of the reading line, not the vermilion stamp, is the
        # optical centre. A little extra air to the right balances the seal.
        x0=529
        crest(d,x0,83,S)
        tracked(d,(x0*S,280*S),'風待町','seal',214*S,243*S)
        x,y=909,317
        d.rounded_rectangle(((x-23)*S,(y-40)*S,(x+23)*S,(y+40)*S),radius=6*S,fill=CARMINE)
        d.rounded_rectangle(((x-20)*S,(y-37)*S,(x+20)*S,(y+37)*S),radius=4*S,outline=RICE,width=S)
        for j,k in enumerate('潮間'):glyph(d,(x*S,(y-16+j*32)*S),k,'seal',31*S)
        tracked(d,(x0*S,447*S),'KAZEMACHI','latin',43*S,53*S)
        for sign in (-1,1):
            d.line([((x0+sign*258)*S,447*S),((x0+sign*329)*S,447*S)],RICE,width=2*S)
    return np.asarray(paper.resize((w,h),Image.Resampling.LANCZOS))


@lru_cache(6)
def matte(tail,scale):
    raw=letterpress(tail)
    if scale!=1.:
        raw=cv2.resize(raw,None,fx=scale,fy=scale,interpolation=cv2.INTER_AREA)
    rgb=raw[:,:,:3].astype('f')*257.
    alpha=raw[:,:,3].astype('f')*(1./255)
    shade=cv2.GaussianBlur(alpha,(0,0),max(1,scale*8.7))
    edge=cv2.GaussianBlur(alpha,(0,0),max(.5,scale*2.1))
    shadow=np.clip(.569*shade+.61*edge,0.,1.)
    return alpha[:,:,None].copy(),rgb,shadow[:,:,None].copy()


@lru_cache(4)
def wash(width,height,tail):
    # A graduated neutral density filter keeps the white letters clear against
    # the small, moving roof highlights. It has no hard rectangular boundary.
    h,w=(height+3)//4,(width+3)//4
    y,x=np.mgrid[-1:1:complex(h),-1:1:complex(w)]
    if tail:
        layer=np.exp(-((x/.418)**2+((y-.75)/.179)**2))
    else:
        layer=.302+.698*np.exp(-((x/.614)**2+(y/.658)**2))
    return (layer.astype('f')[:,:,None]*np.array([.588,.52,.42],'f'))


def overlay(pixels,t):
    """Input is display-referred RGB16. Mutate only the ink's bounding box."""
    h,w=pixels.shape[:2]
    if 23.541<=t<=29.617:
        fade=ease(23.541,24.548,t)*ease(29.617,29.048,t)
        pos=(.5,.492)
        tail=False
    elif 95.321<=t<=99.914:
        fade=ease(95.321,96.721,t)*ease(99.914,98.981,t)
        pos=(.5,.872)
        tail=True
    else:return pixels
    dim=cv2.resize(wash(w,h,tail),(w,h))
    cv2.multiply(pixels,1.-dim*fade,dst=pixels,dtype=cv2.CV_16U)
    alpha,rgb,shadow=matte(tail,w/2560)
    th,tw=alpha.shape[:2]
    x,y=round(w*pos[0]-tw/2),round(h*pos[1]-th/2)
    box=pixels[y:y+th,x:x+tw]
    ink=alpha*fade
    under=box*(1.-shadow*fade)
    box[:]=under+(rgb-under)*ink+.5
    return pixels
