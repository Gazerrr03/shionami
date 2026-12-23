"""同一组立面端口拼出四个街角和一条背街。"""


def district(recipe, add, wall):
    def repeat(items, tag, row, quarter, dx=0,dy=0):
        for p in row:
            x,y,z = p["pos"]
            a,b = [(x,y),(-y,x),(-x,-y),(y,-x)][quarter]
            items.append(dict(p,tag=tag+"/"+p["tag"],pos=[a+dx,b+dy,z],
                              yaw=(p["yaw"]+90*quarter)%360))

    def tower(row, floors, style):
        for n in range(floors):
            prefix=f"l{n}/"
            add(row,prefix+"corner","round",200,200,400*n)
            for wing in range(2):
                def mount(tag,key,run,offset,z,yaw=0):
                    x,y = (offset,run) if wing else (run,offset)
                    add(row,prefix+f"w{wing}/"+tag,key,x,y,z,yaw-90*wing)
                for i in range(4):
                    panel = "retail" if n==0 else "gold" if (style+wing)%3==1 else "ribbon"
                    mount(f"bay{i}",panel,600+i*400,20,n*400)
                if n==0:
                    for i in (1,3):
                        mount(f"shop{i}","marquee",600+i*400,-12,312)
                    mount("blade","blade" if wing else "marker",420,-50 if wing else -43,420,90)
                elif n==1 and (style+wing)%3!=1:
                    mount("screen","poster",1000,-20,506)
                elif n==3 and (style+wing)%3==1:
                    mount("blade2","marker",1550,-43,1230,90)
                elif n==4 and (style+wing)%3!=1:
                    mount("sign","marquee",600,-12,1740)
        # 街景外壳，背面封墙。屋面两块板避开圆弧前部。
        height=floors*400
        wall(row,"back",1020,1985,0,1960,30,height)
        wall(row,"side",1985,1005,0,1930,30,height,90)
        wall(row,"roof-back",1005,1185,height,1990,1630,30)
        wall(row,"roof-nose",1185,190,height,1630,360,30)
        wall(row,"plantroom",980,900,height+30,800,480,180)
        for i in range(3):
            add(row,f"ac{i}","ac",690+i*130,638,height+68)

    tower(recipe("tower","转角商厦 · 七层外壳"),7,0)
    square=recipe("junction","霓光十字路口 · 商业街")
    # 四翼双向路面，每个象限只负责它东侧的路面和两边人行道。
    for x in (-600,-200,200,600):
        for y in (-600,-200,200,600):
            add(square,f"center{x}-{y}","road",x,y,-16)
    for q,floors in enumerate((7,6,8,5)):
        corner=[]
        tower(corner,floors,q)
        repeat(square,f"tower{q}",corner,q,*[(1200,1200),(-1200,1200),(-1200,-1200),(1200,-1200)][q])
        road=[]
        for j in range(6):
            x=1000+400*j
            for i in range(4):
                y=-600+i*400
                add(road,f"p{j}-{i}","road",x,y,-16)
                if j==0:
                    add(road,f"zebra{i}","cross",x,y,0)
                elif i<3:
                    add(road,f"lane{j}-{i}","lane",x,y+200,0,90)
            # 过街口为平齐铺装。街区两侧的连续导向带互相错开端头。
            for side in (-1,1):
                if j==0 and side<0:
                    continue
                y=1000*side
                wall(road,f"foot{j}-{side}",x,y,-16,400,400,16)
                add(road,f"guide{j}-{side}","tactile",x,1050*side,0)
                if j>=2:
                    for i in (-1,1):
                        add(road,f"guard{j}-{side}-{i}","rail",x+100*i,824*side,0)
            if j in (3,5):
                add(road,f"tree{j}","tree",x,912,0)
        add(road,"continuation","road",5300,0,-16,size=[4200,1600,16])
        for side in (-1,1):
            wall(road,f"more{side}",5300,1000*side,-16,4200,400,16)
            for i in range(3):
                for f in range((3,2,4)[i if side>0 else 2-i]):
                    add(road,f"far{side}-{i}-{f}","far",3800+i*1200,1800*side,f*1200)
            for j in range(3):
                add(road,f"tree{side}-{j}","tree",3650+1200*j,1000*side)
        for i in range(-1,2):
            for f in range(3+i):
                add(road,f"end{i}-{f}","far",8000,i*1200,1200*f)
        for j in range(10):
            add(road,f"mid{j}","lane",3400+j*400,0,0,90)
        add(road,"signal","light",1350,676,0,-90)
        add(road,"post","post",1260,846)
        repeat(square,f"road{q}",road,q)

    alley=recipe("alley","设备背街 · 24 m")
    for j in range(6):
        x=j*400-1000
        add(alley,f"road{j}","road",x,0,-16)
        for s in (-1,1):
            yaw=0 if s>0 else 180
            t=f"s{s}/b{j}/"
            wall(alley,t+"pavement",x,275*s,-8,400,150,16)
            for f in range(3+(j//2+s)%2):
                key=("shutter" if j%3==1 else "retail") if f==0 else ("gold" if j<2 else "ribbon")
                add(alley,t+f"level{f}",key,x,370*s,8+400*f,yaw)
            if j%3!=1 and (j+s)%3:
                add(alley,t+"marquee","marquee",x,338*s,320,yaw)
            elif j%3!=1:
                add(alley,t+"awning","hood",x,278*s,283,yaw)
            if j%2==0:
                add(alley,t+"blade","blade" if s<0 else "marker",x+176,(300 if s<0 else 307)*s,445,90)
            elif j==1 or s==1:
                add(alley,t+"lantern","lantern",x-166,325*s,48)
            add(alley,t+"cooler","ac",x-110,328*s,495,yaw)
            if (j+s)%3:
                add(alley,t+"pot","pot",x+75,284*s,8)
                add(alley,t+"shrub","bush",x+75,284*s,82)
    for i in range(3):
        add(alley,f"end{i}","road",1400,(i-1)*400,-16)
        for f in range(5):
            add(alley,f"end-wall{i}-{f}","retail" if f==0 else "gold",1620,(i-1)*400,400*f,-90)
    add(alley,"end-board","poster",1580,0,445,-90)
    for i in range(4):
        add(alley,f"pole{i}","pole",-1200+800*i,225,8)
        if i<3:
            add(alley,f"wires{i}","wire",-800+800*i,225,662)
