"""Small two-colour woodblock prints for the memory shelf.
Coordinates here are type coordinates within one decal, not scene units.
"""

from math import cos,sin,pi
from random import Random


def woodcut(theme, d, W, H, write, text, sub, F, B):
    colors = {
        'beacon':'076879 f55746 fbf1c8', 'railcar':'195c4f daa05a f7e6b9',
        'boat':'176289 ee8465 fcf3db', 'nightsky':'233c63 eeb56e fbf4b4',
        'shrine':'2f654a d13a23 fce3a6', 'goldfish':'167b8d d44129 f9ebcd',
        'cat':'173d52 e76845 fff1da', 'gramophone':'435064 d68f58 f9de97',
        'bough':'884568 fd8b94 fce2cd', 'cinema':'752840 e8ad63 fbeaab',
        'roof':'275f63 e67352 fff1d7', 'orange':'2d734a f79029 fbe6b2',
    }
    ink, spot, paper = ['#'+c for c in colors[theme].split()]
    random = Random(len(text)*53)
    def p(x,y):
        return (W*(.098+.00804*x), H*(.244+.00496*y))
    def rect(x,y,u,v,c):
        d.rectangle([p(x,y),p(u,v)],fill=c)
    def ellipse(x,y,w,h,c):
        d.ellipse([p(x-w,y-h),p(x+w,y+h)],fill=c)
    def poly(c,*pairs):
        d.polygon([p(x,y) for x,y in pairs],fill=c)
    def line(c,size,*pairs):
        d.line([p(x,y) for x,y in pairs],fill=c,width=max(1,round(size*W*.007)),joint='curve')
    def pin(x,y,r,c):
        ellipse(x,y,r,r*1.41,c)
    d.rectangle((.035*W,.036*H,.965*W,.964*H),outline=ink,width=round(.009*W))
    write(text,W*.50,H*.148,W*.83,H*.131,'brush',ink)
    write(sub,W*.50,H*.846,W*.749,H*.103,'round',ink)
    rect(0,0,100,100,paper)
    if theme in ('beacon','railcar','boat','shrine','roof'):
        pin(73,32,15,spot)
        poly(ink,(0,56),(13,41),(30,57),(41,48),(68,66),(89,49),(100,58),(100,100),(0,100))
        rect(0,66,100,68,paper)
        for _ in range(21):
            x=random.randrange(3,85)
            y=random.randrange(72,98)
            line(paper,1,(x,y),(x+random.randrange(3,14),y))
    if theme=='beacon':
        poly(paper,(24,84),(29,31),(39,31),(45,84))
        poly(spot,(26,66),(28,48),(41,48),(43,66))
        rect(24,29,44,34,ink)
        line(ink,2,(28,29),(28,18),(40,18),(40,29))
        poly(spot,(23,18),(34,7),(45,18))
        rect(32,22,36,27,spot)
        rect(14,83,58,88,spot)
    if theme=='railcar':
        rect(10,57,88,82,paper)
        rect(12,44,86,74,spot)
        rect(11,39,86,45,ink)
        for k in range(7):
            rect(16+10*k,49,23+10*k,63,ink)
        line(ink,1,(0,20),(100,20))
        line(ink,2,(30,39),(22,30),(30,20),(38,30),(30,39))
        for x in (22,34,69,80): pin(x,81,3.6,ink)
        rect(0,88,100,92,paper)
    if theme=='boat':
        poly(paper,(18,63),(46,7),(46,63))
        poly(paper,(51,19),(81,63),(51,63))
        poly(spot,(15,68),(88,68),(69,82),(26,82))
        line(ink,2,(48,4),(48,69))
        line(spot,4,(32,39),(46,39))
    if theme=='shrine':
        for a in (24,76):
            rect(a-4,25,a+4,90,spot)
            rect(a-5,85,a+5,93,paper)
        rect(13,45,87,51,spot)
        rect(10,23,90,31,spot)
        poly(ink,(6,11),(34,17),(72,17),(94,11),(89,23),(10,23))
        rect(45,26,55,42,ink)
    if theme=='roof':
        for x,y in ((2,49),(51,42),(27,67),(59,68)):
            rect(x+3,y,x+34,y+22,paper)
            poly(spot,(x,y+3),(x+8,y-11),(x+28,y-11),(x+37,y+3))
            rect(x+9,y+9,x+15,y+16,ink)
            rect(x+23,y+8,x+28,y+22,ink)
    if theme in ('nightsky','cinema','gramophone'):
        rect(0,0,100,100,ink)
        for i in range(24):
            pin(random.randrange(4,96),random.randrange(5,95),1,paper)
    if theme=='nightsky':
        pin(71,29,13,paper)
        pin(66,22,12,ink)
        path=[(9,33),(18,23),(28,28),(39,41),(49,45),(51,63),(38,60),(39,41)]
        line(spot,1,*path)
        for x,y in path:
            pin(x,y,2,paper)
        poly(spot,(2,94),(38,75),(67,89),(100,71),(100,100),(0,100))
    if theme=='cinema':
        for x in (23,46):
            pin(x,34,11,spot)
            for i in range(5):
                a = i*2*pi/5
                pin(x+6*cos(a),34+8*sin(a),2.3,ink)
        rect(16,51,55,76,spot)
        poly(spot,(55,62),(67,52),(67,72))
        poly(paper,(69,57),(99,35),(99,87),(69,66))
    if theme=='gramophone':
        for x in range(32,10,-3):
            pin(51,49,x,paper)
            pin(51,49,x-.65,ink)
        pin(51,49,12,spot)
        pin(51,49,3,paper)
        line(spot,3,(86,11),(86,56),(70,73))
    if theme=='cat':
        rect(10,40,90,99,spot)
        rect(22,64,78,70,ink)
        rect(43,80,57,86,paper)
        poly(ink,(28,34),(28,4),(44,13),(56,13),(72,4),(72,34))
        ellipse(50,28,22,22,ink)
        for x in (40,60):
            pin(x,26,3,paper)
            ellipse(x,47,6,5,paper)
    if theme=='goldfish':
        rect(0,0,100,100,ink)
        for x,y in ((8,54),(13,38),(29,87),(91,33),(63,24)):
            pin(x,y,3,paper)
            pin(x,y,2,ink)
        for x,y,s in ((29,30,1),(68,67,-1)):
            poly(spot,(x+9*s,y),(x+29*s,y-19),(x+24*s,y),(x+29*s,y+19))
            ellipse(x,y,14,15,spot)
            pin(x-7*s,y-3,3,paper)
    if theme in ('orange','bough'):
        line(ink,5,(8,98),(28,47),(51,26),(83,9))
        line(ink,3,(16,76),(52,65),(84,48))
        line(ink,3,(31,45),(15,16))
        for x,y in ((18,19),(44,27),(73,19),(89,50),(53,68),(23,69)):
            if theme=='bough':
                for i in range(5):
                    a = i*2*pi/5
                    pin(x+6*sin(a),y+9*cos(a),4.1,spot)
                pin(x,y,2.5,paper)
            else:
                ellipse(x-6,y-3,5,6,ink)
                pin(x,y+10,9,spot)
                pin(x-2,y+5,1.5,paper)
