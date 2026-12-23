"""全部格式只读取上传字节。不读取图内引用、样式表、插件或同名磁盘文件。"""
import io
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import zipfile

UNITS=dict(mm=.1,cm=1.,m=100.,km=100000.,ft=30.48,yd=91.44,mi=160934.4,dm=10.,px=2.54/96)
UNITS['in']=2.54
CAD_UNITS={1:'in',2:'ft',3:'mi',4:'mm',5:'cm',6:'m',7:'km',10:'yd',14:'dm'}


def point(p):
    x,y=float(p[0]),float(p[1])
    if not all(math.isfinite(c) and abs(c)<1.e12 for c in (x,y)):
        raise ValueError('中心线含无效或越界的坐标')
    return x,y


def label(text):
    return ' '.join(str(text or '').split())[:96]


def lines(points):
    pts=[point(p) for p in points]
    return list(zip(pts,pts[1:]))


class Drawing:
    def __init__(self,kind):
        self.kind=kind
        self.unit='m'
        self.factor=None
        self.origin=None
        self.features=[]
        self.warnings=[]
        self.segments=0

    def warn(self,text):
        if text not in self.warnings:
            self.warnings.append(text)

    def add(self,layer,name,parts):
        parts=[tuple(map(point,s)) for s in parts]
        parts=[s for s in parts if len(s)==4 or math.dist(*s)>1.e-9]
        if not parts:
            return
        self.segments+=len(parts)
        if len(self.features)>=20000 or self.segments>150000:
            raise ValueError('图纸超过 2 万条线或 15 万个分段，请按区域或图层拆分')
        index=len(self.features)+1
        self.features.append(dict(id='v'+str(index),layer=label(layer) or '0',name=label(name) or '线 '+str(index),parts=parts))

    def project(self):
        """WGS84 局部切平面，建筑街区尺度。保留首点经纬度以便复核。"""
        x,y=self.features[0]['parts'][0][0]
        self.origin=[x,y]
        lat=math.radians(y)
        d=1-.00669437999014*math.sin(lat)**2
        mx=math.pi/180*6378137*math.cos(lat)/math.sqrt(d)
        my=math.pi/180*6378137*(1-.00669437999014)/d**1.5
        def xy(p):
            if abs(p[0])>180 or abs(p[1])>90 or abs(y)>89.99:
                raise ValueError('经纬度超出有效范围，请切换为本地坐标')
            return ((p[0]-x+180)%360-180)*mx,(p[1]-y)*my
        for item in self.features:
            item['parts']=[tuple(map(xy,part)) for part in item['parts']]
        self.unit='m'
        self.factor=None
        self.warn('经纬度按首点投影到局部米制平面，适用于街区尺度。')


def _dwg(raw):
    if not re.match(rb'AC10\d\d',raw):
        raise ValueError('无法识别 DWG 文件头，请导出标准 DWG 或 DXF')
    node=os.getenv('ROAD_VECTOR_NODE') or shutil.which('node.exe') or os.getenv('CODEX_MCP_NODE_PATH')
    if not node or not Path(node).is_absolute() or not Path(node).is_file():
        raise ValueError('DWG 需要本地 Node.js，请检查安装或改用 DXF')
    try:
        p=subprocess.run([node,'--max-old-space-size=384',str(Path(__file__).with_name('dwg.mjs'))],
            input=raw,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=12,
            creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    except subprocess.TimeoutExpired:
        raise ValueError('DWG 解析超时，请单独导出中心线图层') from None
    if p.returncode or len(p.stdout)>48*1024*1024:
        raise ValueError('DWG 文件无效、过大或未安装本机 DWG 解析器，请检查图纸或转 DXF')
    return json.loads(p.stdout)


def _cad(doc,raw):
    import ezdxf
    from ezdxf import path
    if doc.kind=='dwg':
        data=_dwg(raw)
        dwg=ezdxf.new('R2010')
        model=dwg.modelspace()
        unit=data.get('units')
        for k,layer,handle,*attrs in data['rows']:
            try:
                if k=='LINE':
                    e=model.add_line(*attrs)
                elif k=='ARC':
                    e=model.add_arc(*attrs[:2],*map(math.degrees,attrs[2:]))
                elif k=='CIRCLE':
                    e=model.add_circle(*attrs[:2])
                elif k=='SPLINE':
                    degree,controls,fit,knots,weights=attrs
                    e=model.add_spline(fit or None,degree)
                    if controls:
                        e.control_points=[(*p,0) for p in controls]
                        if knots:e.knots=knots
                        if weights:e.weights=weights
                else:
                    e=model.add_lwpolyline(attrs[0],format='xyb',close=attrs[1])
                e.dxf.layer=layer
            except (TypeError,ValueError,ezdxf.DXFError):
                doc.warn('已跳过无效的 DWG 几何。')
    else:
        if raw.startswith(b'AutoCAD Binary DXF'):
            from ezdxf.document import Drawing as Dxf
            from ezdxf.lldxf.tagger import binary_tags_loader
            dwg=Dxf.load(binary_tags_loader(raw))
        else:
            try:
                text=raw.decode('utf-8-sig')
            except UnicodeError:
                text=raw.decode('gb18030',errors='replace')
            dwg=ezdxf.read(io.StringIO(text))
        model=dwg.modelspace()
        unit=dwg.units
    doc.unit=CAD_UNITS.get(unit,'m')
    if unit not in CAD_UNITS:
        doc.warn('图纸没有可识别的单位，暂按米处理，请核对。')
    doc.warn('仅使用模型空间内的独立线条，不展开块参照、外部引用和标注。')
    for e in model:
        k=e.dxftype()
        if k not in ('ARC','SPLINE','LINE','LWPOLYLINE','POLYLINE','ELLIPSE','CIRCLE') or e.dxf.get('invisible',0):
            continue
        try:
            p=path.make_path(e)
            current=p.start
            parts=[]
            for cmd in p:
                if hasattr(cmd,'ctrl1'):
                    parts.append((current,cmd.ctrl1,cmd.ctrl2,cmd.end))
                elif hasattr(cmd,'ctrl'):
                    parts.append((current,current.lerp(cmd.ctrl,2/3),cmd.end.lerp(cmd.ctrl,2/3),cmd.end))
                else:
                    parts.append((current,cmd.end))
                current=cmd.end
        except (ValueError,TypeError,ArithmeticError,ezdxf.DXFError):
            doc.warn('部分无效或不支持的 CAD 线型已忽略。')
            continue
        doc.add(e.dxf.layer,e.dxf.layer+' · '+k+' '+str(e.dxf.handle),parts)


def _xml(raw):
    from defusedxml import ElementTree
    return ElementTree.fromstring(raw,forbid_dtd=True,forbid_entities=True,forbid_external=True)


def _tag(e):
    return e.tag.rsplit('}',1)[-1]


def _svg(doc,raw):
    import svgelements as sv
    from xml.etree.ElementTree import tostring
    root=_xml(raw)
    if _tag(root)!='svg':
        raise ValueError('请选择标准 SVG 文档')
    # 只向路径解析器交付白名单图元，不加载脚本、图片、CSS、字体或复用链。
    for node in root.iter():
        for child in list(node):
            if _tag(child) not in ('g','line','polyline','polygon','path','circle','ellipse'):
                node.remove(child)
        for key in list(node.attrib):
            if key not in ('id','x','y','x1','x2','y1','y2','cx','cy','r','rx','ry','width','height','viewBox',
                           'points','transform','d','display','visibility','preserveAspectRatio'):
                if key.endswith('}label') and _tag(node)=='g':
                    node.set('id',node.get(key))
                node.attrib.pop(key)
    box=root.get('viewBox','')
    doc.unit='svg'
    doc.factor=UNITS['px']
    if box:
        x,y,w,h=map(float,re.split(r'[\s,]+',box.strip()))
        if w<=0 or h<=0:
            raise ValueError('SVG 视窗尺寸无效')
        factors=[]
        for key,size in (('width',w),('height',h)):
            m=re.fullmatch(r'\s*([0-9.eE+-]+)\s*(mm|cm|in|px|pt|pc|m)?\s*',root.get(key,''))
            if m:
                factors.append(float(m[1])*dict(UNITS,pt=2.54/72,pc=2.54/6)[m[2] or 'px']/size)
            root.set(key,str(size))
        if factors:
            doc.factor=min(factors)
        if len(factors)>1 and not math.isclose(*factors,rel_tol=.0001):
            doc.warn('SVG 横纵比例不同，按等比适配处理。')
    else:
        x=y=0
    if not math.isfinite(doc.factor) or doc.factor<=0:
        raise ValueError('SVG 单位无效')
    tree=sv.SVG.parse(io.BytesIO(tostring(root,encoding='utf-8')),on_error='raise')
    def pt(p):
        return p.x+x,-(p.y+y)
    def walk(group,layer):
        for shape in group:
            if isinstance(shape,sv.Group):
                walk(shape,shape.id or layer)
            elif isinstance(shape,sv.Shape):
                parts=[]
                for cmd in sv.Path(shape):
                    if isinstance(cmd,sv.Move):
                        doc.add(layer,shape.id,parts)
                        parts=[]
                    elif isinstance(cmd,sv.Arc):
                        for arc in cmd.as_cubic_curves(max(1,math.ceil(abs(cmd.sweep)/(math.pi/2)))):
                            parts.append(tuple(pt(p) for p in (arc.start,arc.control1,arc.control2,arc.end)))
                    elif isinstance(cmd,sv.CubicBezier):
                        parts.append(tuple(pt(p) for p in (cmd.start,cmd.control1,cmd.control2,cmd.end)))
                    elif isinstance(cmd,sv.QuadraticBezier):
                        a,b,c=cmd.start,cmd.control,cmd.end
                        parts.append(tuple(pt(p) for p in (a,a+(b-a)*(2/3),c+(b-c)*(2/3),c)))
                    else:
                        parts.append((pt(cmd.start),pt(cmd.end)))
                doc.add(layer,shape.id,parts)
    walk(tree,'SVG')

def _rhino(doc,raw):
    import rhino3dm as rh
    model=rh.File3dm.FromByteArray(raw)
    if not model:
        raise ValueError('3DM 图纸损坏或版本不支持')
    key=str(model.Settings.ModelUnitSystem).rsplit('.',1)[-1]
    units=dict(Millimeters='mm',Centimeters='cm',Meters='m',Decimeters='dm',Inches='in',Feet='ft',
               Kilometers='km',Yards='yd',Miles='mi')
    doc.unit=units.get(key,'m')
    if key not in units:
        doc.warn('3DM 使用自定义单位，暂按米换算。')
    def xy(p):
        return p.X,p.Y
    def trace(curve):
        if isinstance(curve,rh.PolyCurve):
            return [seg for c in curve.Explode() for seg in trace(c)]
        ok,pts=curve.TryGetPolyline()
        if ok:
            return lines([xy(p) for p in pts])
        if curve.IsLinear():
            return [(xy(curve.PointAtStart),xy(curve.PointAtEnd))]
        spline=curve.ToNurbsCurve()
        if not spline:
            return []
        if spline.Degree==3 and len(spline.Points)==4 and not spline.IsRational:
            return [tuple(xy(spline.Points[i]) for i in range(4))]
        # 分段三次插值，以 1/6、1/2、5/6 三个点检验误差。圆弧和非均匀曲线均保留切向。
        def fit(lo,hi,depth):
            sample=lambda t:xy(curve.PointAt(lo+(hi-lo)*t))
            a,b,c,d=map(sample,(0,1/3,2/3,1))
            u=tuple((-5*a[i]+18*b[i]-9*c[i]+2*d[i])/6 for i in range(2))
            v=tuple((2*a[i]-9*b[i]+18*c[i]-5*d[i])/6 for i in range(2))
            error=max(math.dist(sample(t),tuple(a[i]*(1-t)**3+3*u[i]*t*(1-t)**2+
                       3*v[i]*t*t*(1-t)+d[i]*t**3 for i in range(2))) for t in (1/6,.5,5/6))
            if depth<10 and error>max(.5/UNITS[doc.unit],math.dist(a,d)*.002):
                mid=(lo+hi)/2
                return fit(lo,mid,depth+1)+fit(mid,hi,depth+1)
            return [(a,u,v,d)]
        return fit(curve.Domain.T0,curve.Domain.T1,0)
    for obj in model.Objects:
        curve=obj.Geometry
        if not isinstance(curve,rh.Curve):
            continue
        attr=obj.Attributes
        layer=model.Layers.FindIndex(attr.LayerIndex)
        doc.add(layer.FullPath if layer else '3DM',attr.Name,trace(curve))


def _geojson(doc,raw):
    data=json.loads(raw.decode('utf-8-sig'))
    def walk(row,props):
        t=row.get('type')
        if t in ('FeatureCollection','GeometryCollection'):
            for feature in row['features' if t=='FeatureCollection' else 'geometries']:
                walk(feature,props)
        elif t=='Feature':
            walk(row.get('geometry') or {},row.get('properties') or {})
        elif t in ('LineString','MultiLineString'):
            layer=props.get('layer') or props.get('class') or props.get('highway') or 'GeoJSON'
            coords=row['coordinates']
            for points in ([coords] if t=='LineString' else coords):
                doc.add(layer,props.get('name'),lines(points))
    walk(data,{})
    crs=str(data.get('crs') or '')
    if crs and '4326' not in crs and 'CRS84' not in crs:
        doc.warn('投影坐标按本地 XY 读取，请核对图纸单位。')
        return False
    return all(abs(x)<=180 and abs(y)<=90 for f in doc.features for s in f['parts'] for x,y in s)


def _tracks(doc,raw):
    def walk(e,layer,name):
        tag=_tag(e)
        if tag in ('Folder','Placemark','rte','trk'):
            title=next((c.text for c in e if _tag(c)=='name'),None)
            if tag=='Folder':
                layer=title or layer
            else:
                name=title or name
        if tag=='LineString':
            for c in e:
                if _tag(c)=='coordinates':
                    doc.add(layer,name,lines([t.split(',') for t in (c.text or '').split()]))
        elif tag in ('trkseg','rte'):
            doc.add(layer,name,lines([(p.get('lon'),p.get('lat')) for p in e if _tag(p) in ('trkpt','rtept')]))
        elif tag=='Track':
            doc.add(layer,name,lines([p.text.split() for p in e if _tag(p)=='coord']))
        else:
            for child in e:
                walk(child,layer,name)
    walk(_xml(raw),doc.kind.upper(),None)


def _shape(doc,raw):
    import shapefile
    source=[('SHP',raw,'')]
    if doc.kind=='zip':
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            files=archive.infolist()
            if len(files)>256 or sum(f.file_size for f in files)>64*1024*1024:
                raise ValueError('压缩包解压后最多 64 MiB 和 256 个文件')
            source=[]
            names={f.filename.lower():f for f in files}
            for name,f in names.items():
                if not name.endswith('.shp'):
                    continue
                prj=names.get(name[:-4]+'.prj')
                projection=archive.read(prj).decode('ascii',errors='ignore').upper() if prj else ''
                source.append((name.rsplit('/',1)[-1][:-4],archive.read(f),projection))
    systems=set()
    for layer,raw,prj in source:
        geog=prj.lstrip().startswith(('GEOGCS[','GEOGCRS['))
        unit='ft' if 'FOOT' in prj or 'FEET' in prj else 'm'
        systems.add((geog,unit))
        if len(systems)>1:
            raise ValueError('压缩包含不同的坐标系或单位，请分批导入')
        doc.unit=unit
        with shapefile.Reader(shp=io.BytesIO(raw)) as reader:
            for n,shape in enumerate(reader.iterShapes()):
                if shape.shapeType not in (3,13,23):
                    continue
                starts=[*shape.parts,len(shape.points)]
                for a,b in zip(starts,starts[1:]):
                    doc.add(layer,'线 '+str(n+1),lines(shape.points[a:b]))
    return any(isgeo for isgeo,_ in systems)


def read(kind,raw,coordinates):
    if kind=='json':kind='geojson'
    doc=Drawing(kind)
    if coordinates not in ('auto','geo','local'):
        raise ValueError('坐标类型需选择自动、本地或经纬度')
    geo=False
    if kind in ('dwg','dxf'):_cad(doc,raw)
    elif kind=='svg':_svg(doc,raw)
    elif kind=='3dm':_rhino(doc,raw)
    elif kind=='geojson':geo=_geojson(doc,raw)
    elif kind in ('kml','gpx'):
        _tracks(doc,raw)
        geo=True
    elif kind in ('shp','zip'):geo=_shape(doc,raw)
    else:raise ValueError('请选择 DWG、DXF、SVG、3DM、GeoJSON、KML、GPX、SHP 或 ZIP 中心线图纸')
    if not doc.features:
        raise ValueError('图纸中没有独立的中心线，请先展开块并仅导出线条和曲线')
    if coordinates=='geo' or (coordinates=='auto' and geo):
        doc.project()
    return doc
