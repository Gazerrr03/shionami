"""Geometry Nodes for the curve-driven street. Pure native nodes after saving.

Earthwork and load paths in the measured town are handled by plan.py. This
is a flat, open street tool for exploring a new street in the same metric kit.
Buildings are measured from the door, face local -Y and stay plumb. Reject
lots whose swept footprints do not fit between station boundary planes.
"""
from collections import defaultdict
import bpy

F='NodeSocketFloat'
I='NodeSocketInt'
G='NodeSocketGeometry'
B='NodeSocketBool'
M='NodeSocketMaterial'
V='NodeSocketVector'
C='NodeSocketCollection'
R='NodeSocketRotation'
SOCKETS = ((G,'中心线'),(F,'车行宽度',5.4,3.,11.),(F,'单侧步道',4.8,4.2,8.))
SETTINGS = (*SOCKETS,
            (F,'最小面宽',13.6,11.6,32.),(F,'店面比例',.62,0.,1.),
            (I,'街区种子',318,0,99999),(I,'留巷间隔',6,0,50),
            (B,'左岸',True),(B,'右岸',True),(B,'路灯与坐凳',True),
            (B,'行道树',True),(B,'弯道退让',True))
DESCRIPTIONS = {
    '中心线':'一条开放样条，顺着绘制方向区分左右。路面按本地 XY 平面放样。',
    '车行宽度':'两侧路缘之间的净宽，单位为米。',
    '单侧步道':'从车道外缘到店铺门槛的距离，单位为米。',
    '最小面宽':'地块的最小临街宽度。曲线的余量平均分给每一块地。',
    '店面比例':'0 为住宅街，1 为商店街。按种子为各门牌独立抽签。',
    '街区种子':'改变各门牌的用途、房型及树种，保持中心线和间距。',
    '留巷间隔':'每隔几户留一片小花园，左右错开。0 关闭，1 全部留空。',
    '弯道退让':'预测屋檐和门前陈设会不会跨过前后两条地界。太紧的位置留给树。',
    '左岸':'沿样条前进方向的左排建筑与配套。',
    '右岸':'沿样条前进方向的右排建筑与配套。',
    '住宅':'每个子集合放一栋完整住宅，门朝 -Y，门前地面为原点。',
    '店铺':'每个子集合放一栋店铺，原点同住宅。最大宽 10.8 m，进深 11.4 m，店头前伸 3 m。',
}


class Graph:
    """Small named-socket builder. The finished file contains no Python."""
    def __init__(self,title,inputs,outputs,description):
        self.group=ng=bpy.data.node_groups.new(title,'GeometryNodeTree')
        ng.description=description
        ng.color_tag='GEOMETRY'
        self.nodes=ng.nodes
        self.jacks={}
        for direction,ports in [('INPUT',inputs),('OUTPUT',outputs)]:
            for kind,label,*defaults in ports:
                item=ng.interface.new_socket(name=label,in_out=direction,socket_type=kind)
                item.description = DESCRIPTIONS.get(label,'')
                if defaults:item.default_value=defaults[0]
                if len(defaults)>1:item.min_value,item.max_value=defaults[1:]
                if direction=='INPUT':self.jacks[label]=item
        self.start=self.node('NodeGroupInput','输入')
        self.end=self.node('NodeGroupOutput','输出')
        self.start.width=194
        self.end.width=174

    def __getitem__(self,key):
        return self.start.outputs[key]

    def feed(self,item,value):
        if isinstance(value,bpy.types.NodeSocket):
            self.group.links.new(value,item)
        elif value is not None:
            item.default_value=value

    def node(self,kind,label,params=None,**options):
        n=self.nodes.new(kind)
        n.width=186
        n.label=label
        for name,value in options.items():setattr(n,name,value)
        if params:
            for key,value in params.items():self.feed(n.inputs[key],value)
        return n

    def op(self,kind,label,values=None,out=0,**options):
        return self.node(kind,label,values,**options).outputs[out]

    def nested(self,group,title,values):
        n=self.node('GeometryNodeGroup',title,values,node_tree=group)
        n.width=222
        return n.outputs

    def math(self,fn,a,b=None,label=''):
        return self.op('ShaderNodeMath',label,{0:a,1:b},operation=fn)

    def plus(self,a,b):return self.math('ADD',a,b)
    def by(self,a,b):return self.math('MULTIPLY',a,b)
    def less(self,a,b):return self.math('SUBTRACT',a,b)
    def vec(self,fn,a,b=None,label=''):
        idx=1 if fn in ('DOT_PRODUCT','DISTANCE','LENGTH') else 0
        return self.op('ShaderNodeVectorMath',label,{0:a,1:b},idx,operation=fn)
    def slide(self,p,v,s):
        return self.vec('ADD',p,self.op('ShaderNodeVectorMath','',{0:v,'Scale':s},operation='SCALE'))
    def both(self,a,b):return self.op('FunctionNodeBooleanMath','',{0:a,1:b},operation='AND')
    def either(self,a,b):return self.op('FunctionNodeBooleanMath','',{0:a,1:b},operation='OR')
    def inverse(self,a):return self.op('FunctionNodeBooleanMath','',{0:a},operation='NOT')
    def test(self,a,b,label=''):return self.math('GREATER_THAN',a,b,label)
    def pack(self,x=0.,y=0.,z=0.):return self.op('ShaderNodeCombineXYZ','',{0:x,1:y,2:z})
    def join(self,items):
        n=self.node('GeometryNodeJoinGeometry','合并')
        for port in items:self.feed(n.inputs[0],port)
        return n.outputs[0]

    def finish(self,**values):
        for name,v in values.items():self.feed(self.end.inputs[name],v)
        # Align the columns to the longest path in the dependency graph.
        previous=defaultdict(list)
        successors=defaultdict(list)
        for l in self.group.links:
            previous[l.to_node].append(l.from_node)
            successors[l.from_node].append(l.to_node)
        depths={}
        def level(n):
            if n not in depths:
                depths[n]=max((level(t)+1 for t in successors[n]),default=0)
            return depths[n]
        ranks=defaultdict(list)
        for n in self.nodes:
            ranks[level(n)].append(n)
            if n not in (self.start,self.end):
                for s in n.outputs:
                    if not s.is_linked:s.hide=True
        pos={}
        for j in sorted(ranks):
            col=sorted(ranks[j],key=lambda n:sum(pos[t] for t in successors[n])/max(1,len(successors[n])))
            heights=[]
            for n in col:
                # Compact common arithmetic. Keep the named physical
                # quantities, editable constants and material sockets visible.
                n.hide=not n.label and n.bl_idname in ('ShaderNodeVectorMath','ShaderNodeMath','FunctionNodeBooleanMath')
                sockets=sum(s.enabled and not s.hide for s in [*n.inputs,*n.outputs])
                heights.append(86 if n.hide else 132+sockets*23)
            y=sum(heights)/2
            for n,h in zip(col,heights):
                n.location=(-j*284,y)
                pos[n]=-(y-h/2)
                y-=h
                n.select=False
        return self.group


def band_group():
    g=Graph('01 ・ 一条断面',[(G,'中心线'),(F,'宽'),(F,'厚'),(F,'横移'),(F,'顶面'),(M,'面材')],
            [(G,'几何')],'横向矩形断面沿曲线放样，端头封口。')
    profile=g.op('GeometryNodeCurvePrimitiveQuadrilateral','矩形断面',
                 {'Width':g['宽'],'Height':g['厚']},mode='RECTANGLE')
    dz=g.less(g['顶面'],g.by(.5,g['厚']))
    # With the Z Up mode, profile Y runs down from the rail.
    off=g.pack(g['横移'],g.by(-1.,dz))
    lifted=g.op('GeometryNodeSetPosition','断面定位',{0:profile,'Offset':off})
    road=g.op('GeometryNodeCurveToMesh','沿街延伸',{0:g['中心线'],1:lifted,'Fill Caps':True})
    return g.finish(几何=g.op('GeometryNodeSetMaterial','指定材质',{0:road,'Material':g['面材']}))


def roadway(band,materials):
    g=Graph('02 ・ 街道横断面',SOCKETS,[(G,'几何')],'车行道、雨水沟、花岗岩路缘、导向砖、步道与地块。')
    results=[]
    def lane(title,x,width,top,thick,paint):
        results.append(g.nested(band,title,{'中心线':g['中心线'],'宽':width,'厚':thick,
                        '横移':x,'顶面':top,'面材':materials[paint]})['几何'])
    w=g['车行宽度']
    b=g['单侧步道']
    h=g.by(w,.5)
    lane('车行道',0.,w,.0,.204,'road')
    for sign in (-1,1):
        def at(offset):return g.by(sign,g.plus(h,offset))
        lane('白线',at(-.446),.117,.005,.016,'mark')
        lane('排水',at(-.14),.279,.003,.021,'drain')
        lane('路缘石',at(.098),.196,.128,.329,'kerb')
        lane('步道',at(g.plus(.096,g.by(b,.5))),g.less(b,.192),.123,.323,'foot')
        lane('导向砖',at(1.62),.286,.127,.028,'tactile')
        lane('宅地',at(g.plus(6.05,b)),12.1,.119,.322,'lot')
    return g.finish(几何=g.join(results))


def corner_test():
    g=Graph('03 ・ 地界退让',[(V,'建筑中心'),(V,'门面方向'),(V,'进深方向'),(V,'边界点'),(V,'里向法线')],
            [(B,'安全')],'把整幢建筑的包围盒投影到边界法线，给屋檐和门前摊台留出余量。')
    normal=g['里向法线']
    d=g.vec('DOT_PRODUCT',g.vec('SUBTRACT',g['建筑中心'],g['边界点']),normal,'中心到地界')
    w=g.by(5.45,g.math('ABSOLUTE',g.vec('DOT_PRODUCT',g['门面方向'],normal)))
    l=g.by(7.26,g.math('ABSOLUTE',g.vec('DOT_PRODUCT',g['进深方向'],normal)))
    return g.finish(安全=g.test(d,g.plus(.061,g.plus(w,l)),'完整包络位于地块内'))


def parcels(safe):
    g=Graph('04 ・ 门牌与分界',[*SOCKETS,(F,'最小面宽'),(F,'侧向'),(B,'弯道退让'),(I,'留巷间隔')],
            [(G,'门牌'),(V,'进深'),(R,'朝向'),(B,'可建'),(B,'街坊')],
            '等分中心线，用前后两条法线做分界。狭窄的内弯和巷口留作绿地。')
    length=g.op('GeometryNodeCurveLength','中心线全长',{0:g['中心线']})
    n=g.math('FLOOR',g.math('DIVIDE',length,g['最小面宽']),label='完整间数')
    eligible=g.test(n,.5,'至少有一块地')
    num=g.math('MAXIMUM',1,n)
    space=g.math('DIVIDE',length,num,'每间面宽')
    base=g.op('GeometryNodeMeshLine','每户一个门牌',{'Count':num})
    index=g.op('GeometryNodeInputIndex','门牌序号')
    middle=g.by(g.plus(index,.5),space)
    def point(s,label):
        node=g.node('GeometryNodeSampleCurve',label,{'Curves':g['中心线'],'Length':s},mode='LENGTH')
        return node.outputs['Position'],node.outputs['Tangent']
    p,t=point(middle,'门前')
    def scaled(t,f):return g.op('ShaderNodeVectorMath','',{0:t,'Scale':f},operation='SCALE')
    x=scaled(t,g['侧向'])
    y=g.vec('CROSS_PRODUCT',(0,0,1),x,'从门口到屋后')
    setback=g.plus(g.by(.5,g['车行宽度']),g['单侧步道'])
    d=g.slide(p,y,setback)
    centre=g.slide(d,y,4.20)
    ok=eligible
    for j,label in [(-1,'前界'),(1,'后界')]:
        edge,normal=point(g.plus(middle,g.by(j*.5,space)),label)
        inside=g.nested(safe,label+'留量',{'建筑中心':centre,'门面方向':x,'进深方向':y,
                      '边界点':edge,'里向法线':scaled(normal,-j)})['安全']
        ok=g.both(ok,inside)
    length_ok=g.either(ok,g.inverse(g['弯道退让']))
    lane=g['留巷间隔']
    shifted=g.plus(index,g.plus(2,g['侧向']))
    slot=g.math('MODULO',shifted,g.math('MAXIMUM',lane,1))
    not_alley=g.either(g.test(slot,.5),g.test(.5,lane))
    field=g.both(g.both(eligible,not_alley),length_ok)
    orientation=g.op('FunctionNodeAlignRotationToVector','面向街心',{'Vector':x},axis='X',pivot_axis='Z')
    pts=g.op('GeometryNodeSetPosition','三维门槛',{0:base,'Position':d,'Offset':(0.,0.,.123)})
    return g.finish(门牌=pts,进深=y,朝向=orientation,可建=field,街坊=eligible)


def frontage(parcel):
    fixtures=['住宅','店铺','巷树','行道树种','灯具','小物']
    sockets=(*SETTINGS[:7],*SETTINGS[9:],(F,'侧向'),*((C,n) for n in fixtures))
    g=Graph('05 ・ 街道的一侧',sockets,[(G,'沿街实例')],
            '从预先量好的房屋、店铺、树种中选择。道路外侧每一块地都能独立调整。')
    site=g.nested(parcel,'划分门牌',{j.name:g[j.name] for j in parcel.interface.items_tree if j.in_out=='INPUT'})
    points=site['门牌']
    y=site['进深']
    line=site['朝向']
    present=site['街坊']
    spot=site['可建']
    width=g['单侧步道']
    index=g.op('GeometryNodeInputIndex','门牌序号')
    seed=g.plus(g['街区种子'],g.by(179,g['侧向']))
    def random(s,max_n=None):
        t='FLOAT' if max_n is None else 'INT'
        return g.op('FunctionNodeRandomValue','选取样本',{'Min':0,'Max':1. if max_n is None else max_n,
                    'ID':index,'Seed':g.plus(seed,s)},data_type=t)
    def shift(delta):
        offset=g.op('ShaderNodeVectorMath','',{0:y,'Scale':delta},operation='SCALE')
        return g.op('GeometryNodeSetPosition','后移或前移',{0:points,'Offset':offset})
    def put(items,kind,choice,number):
        pool=g.op('GeometryNodeCollectionInfo',kind,{'Collection':g[kind],'Separate Children':True,
                  'Reset Children':True})
        return g.op('GeometryNodeInstanceOnPoints',kind+'落位',{'Points':items,'Selection':choice,
                    'Instance':pool,'Pick Instance':True,'Instance Index':number,'Rotation':line})
    commercial=g.test(g['店面比例'],random(71),'地块用途')
    # Blender wraps collection indices. An index stride coprime to the
    # house count prevents adjacent identical signs in an unbroken run.
    order=g.plus(g.by(index,7),g.plus(180.,seed))
    buildings=[put(points,'住宅',g.both(spot,g.inverse(commercial)),order),
               put(points,'店铺',g.both(spot,commercial),order)]
    gardens=put(shift(2.773),'巷树',g.both(present,g.inverse(spot)),random(914,32000))
    kerb=shift(g.less(.63,width))
    div=g.math('MODULO',index,3.)
    pole=g.test(.5,div)
    accessories=g.both(present,g['路灯与坐凳'])
    lamp=put(kerb,'灯具',g.both(accessories,pole),0)
    seat=put(kerb,'小物',g.both(accessories,g.test(div,1.5)),random(1013,32000))
    trees=put(kerb,'行道树种',g.both(g.both(present,g['行道树']),g.both(g.inverse(pole),
              g.test(1.5,div))),random(2441,32000))
    return g.finish(沿街实例=g.join([*buildings,gardens,lamp,seat,trees]))



def street_group(materials,collections):
    road=roadway(band_group(),materials)
    side=frontage(parcels(corner_test()))
    g=Graph('風待町 ・ 曲线街道',(*SETTINGS,*((C,k,v) for k,v in collections.items())),
            [(G,'生成街道')],'绘制一条街，沿两侧排布风待町的住宅、商店、街道家具和巷口花园。长度单位为米。')
    g.group.is_modifier=True
    position=g.op('GeometryNodeInputPosition','控制点')
    planar=g.vec('MULTIPLY',position,(1.,1.,0.),'街道平面')
    path=g.op('GeometryNodeSetPosition','按本地 XY 生成',{0:g['中心线'],'Position':planar})
    # Only the horizontal profile of the path is authored. Changes to
    # control-point radius and roll must not resize the pedestrian way.
    path=g.op('GeometryNodeSetCurveRadius','固定半径',{0:path,'Radius':1.})
    path=g.op('GeometryNodeSetCurveTilt','固定横坡',{0:path,'Tilt':0.})
    path=g.op('GeometryNodeSetSplineResolution','弧段精度',{0:path,'Resolution':48})
    path=g.op('GeometryNodeSetCurveNormal','固定朝上',{0:path,'Mode':'Z Up'})
    outputs=[g.nested(road,'道路与步道',{'中心线':path,'车行宽度':g['车行宽度'],'单侧步道':g['单侧步道']})['几何']]
    base={i.name:g[i.name] for i in side.interface.items_tree
          if i.in_out=='INPUT' and i.name not in ('中心线','侧向')}
    for title,sign in [('左岸',1.),('右岸',-1.)]:
        result=g.nested(side,title,{'中心线':path,'侧向':sign,**base})['沿街实例']
        outputs.append(g.op('GeometryNodeSwitch',title,{0:g[title],2:result},input_type='GEOMETRY'))
    tree=g.finish(生成街道=g.join(outputs))
    tree.asset_mark()
    tree.asset_data.author='潮間 ・ Kazemachi'
    tree.asset_data.description=tree.description
    for label in ('風待町','街道','曲线','街区'):tree.asset_data.tags.new(label)
    return tree
