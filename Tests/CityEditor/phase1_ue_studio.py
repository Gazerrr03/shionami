"""精修工作室的本地 QA 协议。只收枚举与归一化参数，独立复核 PCG 实例的几何。"""
import math
import re


SIGNS = ("none","board","blade","awning")
WINDOWS = ("wide","narrow","solid","balcony")
USES = ("none","shop","residential","office")
PROPS = ("ac","vent","tank","table","bed","sofa","shelf")
SIZES = ((140,90,90),(80,80,110),(150,150,165),(140,75,75),(160,210,58),(190,90,86),(110,45,180))
PIECES = (6,3,4,5,5,6,7)


def _require(ok, message):
    if not ok:
        raise ValueError(message)


def camera(row,view="facade",floor=1):
    """仅用楼栋局部坐标取景。内景从指定楼层看向单品，保留整栋几何和临时状态。"""
    cx,cy,cz=row["center"]
    width,depth,floors=row["size"]
    u,v=row["tangent"]
    def world(x,y,z):
        dx,dy=x-width/2,y-depth/2
        return [cx+dx*u-dy*v,cy+dx*v+dy*u,cz+z]
    if view=="roof":
        span=max(width,depth)
        return world(width*.16,-depth*.25,330*floors+span*1.14),world(width*.5,depth*.5,330*floors)
    if view=="interior":
        _require(type(floor) is int and 1<=floor<=floors and "style" in row and not row["style"]["fallback"]
                 and (floor==1 or "studio" in row or "author" in row),"所选楼层尚未生成内部空间")
        props=[p for p in row.get("studio",{}).get("props",[]) if p["floor"]==floor]
        style=row["style"]
        base=330*(floor-1)
        if floor==1 and style["corridor"]:
            split=style["entry"]*100
            groups=([p for p in props if p["x"]<split],[p for p in props if p["x"]>split])
            props=max(groups,key=len)
            if not props:
                return world(split*width/100,depth*.83,158),world(split*width/100,depth*.1,127)
        if props:
            x=sum(p["x"] for p in props)*width/100/len(props)
            y=sum(p["y"] for p in props)*depth/100/len(props)
            extent=max(p["x"] for p in props)-min(p["x"] for p in props)
            distance=min(depth*.46,max(275,width*extent*.009))
            origin=min(depth*.89,y+distance) if y<depth*.5 else max(depth*.11,y-distance)
            return world(x,origin,base+193),world(x,y,base+66)
        return world(.53*width,.83*depth,base+168),world(.52*width,.15*depth,base+101)
    _require(view=="facade","不支持的近景视角")
    height=330*floors
    distance=max(1150,width*.91,height*1.13)
    return world(width/2-distance*.17,-distance,height*.47+.71*distance),world(width/2,depth*.10,height*.61)


def prepare(data,row):
    """把单栋参数换成本地图节点的有界数值数组。复核道具间距及穿廊净空。"""
    style = row["style"]
    width,depth,floors = row["size"]
    bays = style["bays"]
    _require(not style["fallback"] and isinstance(data,dict) and set(data)=={"sign","windows","levels","props"}
             and data["sign"] in SIGNS,"工作室字段或招牌类型错误")
    windows = [0]*((floors-1)*bays)
    uses = [-1]*(floors-1)
    props = []

    def items(name,limit,keys):
        values = data[name]
        _require(isinstance(values,list) and len(values)<=limit,"工作室编辑数量超限")
        for item in values:
            _require(isinstance(item,dict) and item.keys()==keys and type(item["floor"]) is int
                     and (0 if name=="props" else 2)<=item["floor"]<=floors,"工作室楼层或对象字段无效")
            yield item,item["floor"]

    for w,f in items("windows",66,{"floor","bay","kind"}):
        _require(type(w["bay"]) is int and 1<=w["bay"]<=bays and w["kind"] in WINDOWS,"开间编号或窗型无效")
        idx = (f-2)*bays+w["bay"]-1
        _require(not windows[idx],"同一开间重复指定窗型")
        windows[idx]=WINDOWS.index(w["kind"])+1
    for level,f in items("levels",11,{"floor","use"}):
        _require(level["use"] in USES and uses[f-2]<0,"楼层用途无效或重复")
        uses[f-2] = USES.index(level["use"])
    ids,occupied = set(),[]
    for p,f in items("props",24,{"id","floor","kind","x","y","turn"}):
        key = p["id"]
        _require(isinstance(key,str) and re.fullmatch(r"p_[0-9a-f]{8}",key) and key not in ids,"单品编号无效或重复")
        ids.add(key)
        _require(p["kind"] in PROPS and all(type(p[k]) is int for k in ("x","y","turn"))
                 and 0<=p["turn"]<=3 and 0<=p["x"]<=100 and 0<=p["y"]<=100,"单品种类、位置或朝向无效")
        kind = PROPS.index(p["kind"])
        _require((kind<3)==(f==0) and (f>0 or style["roof"]!=3),"单品不适用于该层或合顶屋面")
        w,d,_ = SIZES[kind]
        if p["turn"]%2:
            w,d = d,w
        x,y = width*p["x"]/100,depth*p["y"]/100
        _require(min(x-w/2,width-x-w/2,y-d/2,depth-y-d/2)>=34.999,"单品距离外墙不足 35 厘米")
        _require(f!=1 or not style["corridor"] or
                 abs(x-width*style["entry"])>=min(137.5,width*.07)+w/2+17.999,"单品侵占首层穿廊")
        _require(not any(layer==f and abs(x-a)<(w+u)/2-.001 and abs(y-b)<(d+v)/2-.001
                         for layer,a,b,u,v in occupied),"同层单品重叠")
        occupied.append((f,x,y,w,d))
        props.extend((f,kind,p["x"],p["y"],p["turn"]))
    row["studio"]=data
    style.update(signage=SIGNS.index(data["sign"]),window_kinds=windows,level_uses=uses,furnishings=props)


def collect(rows,keys,frames):
    """按楼号和节点附加的构件槽号分组，拒绝脱离输入清单的实例。"""
    by_building = {}
    _require(len(keys)==len(frames),"工作室实例清单缺项")
    for key,frame in zip(keys,frames):
        code,index=divmod(key,256)
        _require(0<=index<len(rows) and "studio" in rows[index] and code>0,"实例对应的楼栋无效")
        by_building.setdefault(index,{}).setdefault(code,[]).append(frame)
    return by_building


def _measure(parts,row,kind,floor):
    """以实际首件的旋转为坐标基，合并所有子件的外包盒，恢复中心、角度和尺寸。"""
    _require(len(parts)==PIECES[kind],"单品组成件数不符")
    yaw = parts[0][2]
    theta = math.radians(yaw)
    u,v = math.cos(theta),math.sin(theta)
    low,high = [math.inf]*3,[-math.inf]*3
    for (x,y,z),size,angle in parts:
        _require(abs(math.remainder(angle-yaw,360))<.01 and min(size)>0,"同一单品的子件方向不符")
        for i,value in enumerate((x*u+y*v,y*u-x*v,z)):
            low[i]=min(low[i],value-size[i]/2)
            high[i]=max(high[i],value+size[i]/2)
    size = [b-a for a,b in zip(low,high)]
    a,b,z = [(x+y)/2 for x,y in zip(low,high)]
    x,y = a*u-b*v,a*v+b*u
    w,d,n = row["size"]
    cx,cy,cz = row["center"]
    tx,ty = row["tangent"]
    local_x = (x-cx)*tx+(y-cy)*ty
    local_y = (y-cy)*tx-(x-cx)*ty
    turn = round((row["yaw"]-yaw)/90)%4
    base = cz+(n*330-41 if floor==0 else 2 if floor==1 else (floor-1)*330+5)
    _require(abs(math.remainder(yaw-row["yaw"]+turn*90,360))<=.1 and
             math.dist(size,SIZES[kind])<1 and abs(low[2]-base)<1,"单品实际标高、朝向或尺寸不符")
    actual = dict(kind=PROPS[kind],floor=floor,x=round(50+100*local_x/w),y=round(50+100*local_y/d),turn=turn)
    _require(math.hypot(local_x-w*(actual["x"]-50)/100,local_y-d*(actual["y"]-50)/100)<=.8,"单品中心偏移")
    return actual,dict(positionCm=[x,y,z],sizeCm=size,yawDegrees=row["yaw"]-turn*90+math.remainder(yaw-row["yaw"]+turn*90,360))


def readback(row,slots):
    """根据已核对的实例重建本栋编辑结果。附加尺寸和实际位置供工作台独立复核。"""
    expected = row["studio"]
    windows,levels,props,measurements = {},{},{},{}
    sign = "none"
    w,d,floors = row["size"]
    tx,ty = row["tangent"]
    cx,cy,cz = row["center"]
    bays = row["style"]["bays"]
    for code,parts in slots.items():
        (x,y,z),size,yaw = parts[0]
        if code<400:
            _require(len(parts)==1 and abs(math.remainder(yaw-row["yaw"],360))<.1,"立面组件数量或方向错误")
        if 1<=code<=3:
            _require(sign=="none" and z-cz>=255 and (y-cy)*tx-(x-cx)*ty<=-d/2+.1,"招牌高度或朝向错误")
            sign=SIGNS[code]
        elif 10<=code<274:
            cell,kind=divmod(code-10,4)
            floor,bay=cell//6+2,cell%6+1
            local_x=(x-cx)*tx+(y-cy)*ty
            _require(bay<=bays and floor<=floors and abs(local_x-((bay-.5)/bays-.5)*w)<.5 and
                     int((z-cz)//330)+1==floor and abs(size[0]-w/bays*(.92,.37,1,.78)[kind])<1,
                     "窗位、窗宽或楼层异常")
            windows[floor,bay]=dict(floor=floor,bay=bay,kind=WINDOWS[kind])
        elif 300<=code<344:
            level,use=divmod(code-300,4)
            _require(abs(z-cz-330*(level+1))<.5 and abs(size[0]-w)<1 and abs(size[1]-d)<1,"楼板范围或标高错误")
            levels[level+2]=dict(floor=level+2,use=USES[use])
        elif code>=400:
            group,kind=divmod(code-400,7)
            slot,floor=divmod(group,13)
            _require(slot<len(expected["props"]) and slot not in props,"单品槽号错误")
            result,actual=_measure(parts,row,kind,floor)
            key=expected["props"][slot]["id"]
            props[slot]=dict(result,id=key)
            measurements[slot]=dict(actual,id=key)
        else:
            raise ValueError("工作室部件标识错误")
    _require(len(windows)==len(expected["windows"]) and len(levels)==len(expected["levels"])
             and len(props)==len(expected["props"]),"工作室部件数量异常")
    output = dict(sign=sign,windows=[windows.get((p["floor"],p["bay"])) for p in expected["windows"]],
                  levels=[levels.get(p["floor"]) for p in expected["levels"]],props=[props[i] for i in range(len(props))])
    _require(output==expected,"工作室实际回读与试排不一致")
    return dict(studio=output,studioMeasured=[measurements[i] for i in range(len(props))])
