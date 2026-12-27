"""Material swatches, road paint and the town sign painter.

Colours on the surfaces are albedo multipliers. A repeated 4 x 4 tile sheet
carries all weathering. Signs use a separate, clamped atlas with a 5 px inset.
"""
from functools import lru_cache
from pathlib import Path
from math import ceil,cos,sin,pi
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, map_coordinates

from kit import DATA, PRINT, LITPRINT, rng, circle, rnd, pigment

BOARD_SIZE=6144


def swatches(dest=DATA,side=1024):
    random=np.random.default_rng(1814)
    def noise(size=16, size_y=0):
        w,h=size,size_y or size
        arr=random.normal(0.,1.,(h,w)).astype('f')
        return map_coordinates(arr, [Y*h,X*w],mode='grid-wrap',order=2)
    Y,X=np.indices((side,side),dtype='f')/side
    grit=random.normal(0,1,X.shape).astype('f')
    mass=noise(4)
    blot=noise(14)
    grain=noise(116)+noise(250)
    fleck=noise(437)
    streak=noise(8,72)+noise(11,173)*.7
    moist=noise(44,9)
    sheet=np.zeros((side*4,side*4,3),dtype='u1')

    def tile(index,base,r=0,g=0,b=0):
        a=(index%4)*side
        y=(index//4)*side
        part=sheet[y:y+side,a:a+side]
        for i,col in enumerate((r,g,b)):
            part[:,:,i]=np.clip(base+col,55,255).astype('u1')
        part[:3]=part[3]
        part[-3:]=part[-4]
        part[:,:3]=part[:,3:4]
        part[:,-3:]=part[:,-4:-3]

    def stripe(x,center,width):
        return np.exp(-((x-center)/width)**2)

    def gap(p,w):
        return stripe((p+.5)%1,.5,w)

    def pebble(x,y):
        # Periodic cellular masonry with rounded recessed mortar, chipped edges and lichens.
        ratio=np.full_like(X,8.)
        second=ratio.copy()
        idx=ratio.copy()
        for i in range(-1,2):
            for j in range(-1,2):
                a=np.floor(x)+i
                b=np.floor(y)+j
                key=(a%6+b%8*6).astype('i')
                dx=np.abs(x-a-.5-ox[key])
                dy=np.abs(y-b-.5-oy[key])
                d=(dx**3.5+dy**3.5)**.2857
                old=ratio
                ratio=np.minimum(ratio,d)
                second=np.minimum(second,np.maximum(old,d))
                idx=np.where(d<old,key,idx)
        delta=second-ratio
        return idx.astype('i'),delta

    ox=random.uniform(-.31,.31,48)
    oy=random.uniform(-.32,.32,48)
    tile(0,250+grit*1.2)
    tile(1,237+4*mass+5*blot+2*moist+3*grain+4*grit-20*(fleck<-1.94),blot*2,0.,-1-mass*3)
    plank=(Y*14+.009*blot+.01*mass)%1
    fibers=np.sin(575*Y+2*blot+mass*3)+np.sin(1687*Y+mass*6+blot*7)+noise(4,516)
    tile(2,225+5*mass+7*streak+fibers*5-98*gap(plank,.023)+14*stripe(plank,.054,.034)+grit*4+8*np.sin(np.floor(Y*14)*11),3*mass,0,-4*mass)
    chips=np.maximum(grain-1.,0)
    cracks=gaussian_filter(np.less(abs(noise(8)), .018)*np.less(mass,-.5)*36.,.8)
    tile(3,222+6*mass+4*blot+6*grain+7*grit+7*fleck+13*chips-cracks-14*np.maximum(moist-.95,0),5*mass,2*blot,-6*mass+3*blot)
    row=(Y*11)%1
    flutes=(X*12+.006*blot)%1
    slate=206+np.cos(flutes*pi*2)*18+37*stripe(flutes,.09,.055)-46*stripe(flutes,.83,.06)-66*gap(row,.054)+31*stripe(row,.096,.048)+9*blot+3*grain+2*grit
    tile(4,slate,mass*6,0.,2.-blot*4)
    key,d=pebble(6*X+blot*.04+grain*.013,8*Y+blot*.05+.012*grain)
    val=random.normal(0,14,48)[key]
    moss=np.clip((mass*.7+grain*.4+blot)*.5-.3,0,1)*np.exp(-d*2)
    tile(5,209+val+mass*7+blot*6+grain*6+grit*5-102*stripe(d,0,.061)+28*stripe(d,.115,.057)-24*moss,-28*moss+val*.25,14*moss,-40*moss-val*.35)
    u=(X*21+blot*.021)%1
    tile(6,216+moist*10+mass*6+noise(366,13)*9+noise(124,2)*8+grit*3-78*gap(u,.031)+19*stripe(u,.082,.036),mass*3,0,-2*mass)
    for num,nx,ny,shift in ((7,9,17,.5),(8,13,13,0),(12,2,1,0)):
        a=X*nx+np.floor(Y*ny)*shift
        b=Y*ny
        r=random.uniform(-12,12,(ny,nx))[np.floor(b).astype('i')%ny,np.floor(a).astype('i')%nx]
        coat=(a%1<.039)|(b%1<.067)
        pat=222+r+grain*4+grit*4+blot*4-62*np.maximum(gap(a,.021),gap(b,.039))+27*stripe(b%1,.075,.038)
        if num==12:
            pat=pat+np.sin(Y*pi*512)*9+np.sin(X*pi*398)*3-72*(a%1<.052)
        tile(num,pat,r*.22,0.,-r*.5)
    tile(9,218+grain*9+mass*9+blot*8+grit*6+fleck*4+np.maximum(0,fleck-1.1)*31,blot*4,0,-6*mass)
    tile(10,234+streak*3+grit*5+mass*5+grain*4+blot*3-38*(fleck<-2.4),2,0,-4)
    tile(11,225+mass*8+streak*6+grain*4+blot*4,3*mass,1,-2*mass)
    ribs=(X*26)%1
    tile(13,225+mass*4+moist*5+5*grain+3*grit-44*stripe(ribs,.89,.087)+27*stripe(ribs,.048,.063)-26*gap(Y*3,.009))
    tile(14,219+mass*14+blot*10+grain*11+grit*4+fleck*6+11*noise(136,37),11*blot,6*mass,-12*blot)
    tile(15,214+mass*14+blot*13+grain*8+grit*5+noise(6,61)*6,9*mass+5*blot,0.,-8*mass)
    Image.fromarray(sheet).save(dest/'surfaces.png',compress_level=3)


@lru_cache(maxsize=100)
def font(style,size):
    # Render labels to pixels. Do not embed a copy of any system font file.
    path=os.environ.get('KAZE_FONT')
    if not path:
        base=Path('/System/Library/Fonts')
        case={'brush':'*明朝*ttc','round':'*丸*W4*ttc','thin':'*W3.ttc','sign':'*W7.ttc','heavy':'*W9.ttc'}
        path=next(base.glob(case.get(style,'*W6.ttc')),None)
    if not path:
        raise FileNotFoundError('Set KAZE_FONT to a Japanese OpenType font.')
    return ImageFont.truetype(str(path),size)


def rgb(c):
    return pigment(c)[:3]


class Typesetter:
    def __init__(self):
        self.atlas=Image.new('RGB',(BOARD_SIZE,BOARD_SIZE),'#f7efe4')
        self.forms={}
        self.skyline=np.zeros(BOARD_SIZE//4,dtype=np.int32)
        self.used=0
        self.height=0

    def stamp(self,text,body,fg,bg,style='sign',sub='',vertical=False,deco='rule'):
        ratio=round(body[0]/body[1],2)
        key=(text,fg,bg,style,sub,vertical,deco,ratio)
        if key in self.forms:
            return self.forms[key]
        # A 5 pixel bleed protects the decal at grazing angles.
        scale=2
        small=96 if len(text)>2 or sub else 82
        if 0.77<ratio<1.3:
            small=144
        if deco in ('poster','schedule','menu') or deco.startswith('woodcut/'):
            small=195
        if deco=='aizome':small=396
        if ratio>1.:
            w=min(536,round(small*ratio)); h=max(35,round(w/ratio))
        else:
            h=min(520,round(small/ratio)); w=max(36,round(h*ratio))
        W,H=w*scale,h*scale
        pad=5
        img=Image.new('RGB',(W,H),rgb(bg))
        d=ImageDraw.Draw(img)
        F=rgb(fg)
        B=rgb(bg)
        R=rng(text,fg)
        def write(txt,x,y,fw,fh,face=style,fill=F):
            if not txt:
                return
            size=round(fh*.88)
            ft=font(face,max(6,size))
            box=d.textbbox((0,0),txt,font=ft)
            size=max(5,int(size*min(fw/max(1,box[2]-box[0]),fh/max(1,box[3]-box[1]))))
            ft=font(face,size)
            box=d.textbbox((0,0),txt,font=ft)
            d.text((x-(box[2]+box[0])*.5,y-(box[3]+box[1])*.5),txt,font=ft,fill=fill)
        if deco in ('rule','poster','menu','schedule'):
            padline=max(2,round(min(W,H)*.045))
            d.rectangle((padline,padline,W-padline,H-padline),outline=F,width=max(1,padline//3))
        if deco.startswith('woodcut/'):
            from stationery import woodcut
            woodcut(deco.split('/')[-1],d,W,H,write,text,sub,F,B)
        elif deco=='rail':
            d.rectangle((0,H*.68,W,H*.8),fill='#3aa18c')
            d.rectangle((W*.83,H*.68,W*.91,H*.8),fill='#efbc4e')
            write(text,W*.5,H*.34,.83*W,H*.4,'sign')
            write(sub,W*.5,H*.899,W*.7,H*.116,'thin')
        elif deco in ('poster','menu','schedule'):
            write(text,W*.5,H*.15,W*.84,H*.135,'heavy')
            if deco=='poster':
                d.ellipse((W*.45,H*.27,W*.78,H*.27+W*.33),fill='#ffb050')
                for j,tone in enumerate(('#9bc7d2','#5486a5','#2a5669')):
                    d.polygon([(W*.10,H*.76)]+[(W*(.1+.05*k),H*(.48+j*.105-.07*sin(k*.56+j)+R.uniform(-.025,.025))) for k in range(17)]+[(W*.90,H*.76)],fill=tone)
                for k in range(27):
                    x=R.uniform(.12,.86)*W
                    y=R.uniform(.65,.75)*H
                    width=W*R.uniform(.016,.04)
                    d.rectangle((x,y,x+width,y+3),fill='#e1f4ed')
                write(sub,W*.5,H*.85,W*.71,H*.09,'round')
            else:
                items=['日替わり定食','さばの塩焼','しらす丼','天ぷらそば','牡蠣フライ','冷やし茶','珈琲','甘味'] if deco=='menu' else ['平　日','土日・祝日']
                for i in range(8):
                    y=H*(.277+i*.081)
                    d.line((W*.1,y+H*.034,W*.9,y+H*.034),fill=F,width=1)
                    if deco=='menu':
                        write(items[i],W*.335,y,.46*W,.052*H,'thin')
                        write('￥'+str(R.randint(4,18)*50),W*.78,y,.23*W,.048*H,'sign')
                    else:
                        write(str(i+6)+'    04     18     32     46',W*.5,y,.78*W,.05*H,'thin')
        elif deco=='aizome':
            # A wave alternates with the central dip of the wave above it.
            # Knock out the previous row before laying each embroidered band.
            y,x=np.mgrid[:H,:W]
            weave=.954+.009*np.cos(x*pi*.5)+.01*np.cos(y*pi*.65)
            weave+=np.random.default_rng(2027).normal(0.,.018,(H,W))
            for level in (.039,.056,.941,.953):
                d.line((0,H*level,W,H*level),fill=F,width=round(W*.005))
            for j in range(4):
                for i in range(-1,4):
                    cx=(i+.5*(j%2))*W*.5
                    cy=H*(.634+j*.144)
                    for k in range(5,0,-1):
                        r=W*(k*.0465+.016)
                        d.pieslice((cx-r,cy-r,cx+r,cy+r),180,360,fill=B,outline=F,width=round(W*.013))
                        d.line((cx-r,cy,cx+r,cy),fill=B,width=round(W*.018))
            img=Image.fromarray(np.clip(np.asarray(img)*weave[:,:,None],0.,255.).astype(np.uint8))
        elif deco=='waves':
            for i in range(-1,6):
                for j in range(-1,5):
                    cx=W*(i+(j%2)*.5)/4
                    cy=H*(.8+j*.09)
                    for k in range(1,5):
                        r=W*k/30
                        d.arc((cx-r,cy-r,cx+r,cy+r),190,350,fill=F,width=2)
            write(text,W*.49,H*.32,W*.65,H*.39,'brush')
        elif vertical:
            f=.83*H/max(len(text),1)
            for i,ch in enumerate(text):
                write(ch,W*.5,.5*H+(i-(len(text)-1)*.5)*f,W*.75,f*.87)
        else:
            write(text,W*.5,H*(.399 if sub else .5),W*.865,H*(.51 if sub else .702))
            if sub:
                write(sub,W*.5,H*.766,W*.76,H*.155,'thin')
        width,height=w+pad*2,h+pad*2
        # Pack into the lowest skyline with the least waste. Four-pixel lanes
        # keep each stamp clear of adjacent mipmap samples in both renderers.
        lanes=ceil(width/4)
        windows=np.lib.stride_tricks.sliding_window_view(self.skyline,lanes)
        floor=windows.max(axis=1)
        waste=floor-windows.mean(axis=1)
        lane=int(np.argmin(floor+waste*.633))
        x,y=4*lane+pad,int(floor[lane])+pad
        self.height=max(self.height,y+h+pad)
        self.used+=width*height
        if self.height>BOARD_SIZE:
            raise RuntimeError(f'Full sign sheet after {len(self.forms)} stamps')
        self.skyline[lane:lane+lanes]=y+h+pad
        self.atlas.paste(rgb(bg),(x-pad,y-pad,x+w+pad,y+h+pad))
        self.atlas.paste(img.resize((w,h),Image.Resampling.LANCZOS),(x,y))
        rect=[(x+.6)/BOARD_SIZE,1.-(y+h-.6)/BOARD_SIZE,(x+w-.6)/BOARD_SIZE,1.-(y+.6)/BOARD_SIZE]
        self.forms[key]=rect
        return rect

    def save(self,dest=DATA):
        self.atlas.save(dest/'lettering.png',compress_level=3)
        print('Hand lettering',len(self.forms),'designs, atlas height',self.height,'fill',round(self.used/BOARD_SIZE**2,3))


SHOP=Typesetter()


def print_at(m,p,w,h,text,fg='fff2cc',bg='244c62',style='sign',sub='',vert=False,mode='rule',lit=False,flat=False):
    u,v,s,t=SHOP.stamp(text,(w,h),fg,bg,style,sub,vert,mode)
    x,y,z=p
    a,b=w/2,h/2
    if flat:
        ring=[(x-a,y-b,z),(x+a,y-b,z),(x+a,y+b,z),(x-a,y+b,z)]
    else:
        ring=[(x-a,y,z-b),(x+a,y,z-b),(x+a,y,z+b),(x-a,y,z+b)]
    m.face(ring,('ffffff',LITPRINT if lit else PRINT),[(u,v),(s,v),(s,t),(u,t)])


if __name__=='__main__':
    swatches()
