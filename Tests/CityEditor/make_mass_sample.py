"""用工作台实际导出的 03 号地块绘制三段体块，保留全部参照对象和用地标记。"""
from pathlib import Path
import sys

PROJECT=Path(__file__).resolve().parents[2]
sys.path[:0]=[str(PROJECT/'Saved/Tools/Massing/py313')]
import rhino3dm as rh
from shapely import Polygon
from shapely.geometry.polygon import orient


def build(source,target):
    document=rh.File3dm.Read(str(source))
    assert document and document.Settings.ModelUnitSystem==rh.UnitSystem.Meters
    layer=next(l.Index for l in document.Layers if l.Name=='MASS')
    border=next(o.Geometry for o in document.Objects if o.Attributes.Name=='Parcel')
    poly=Polygon([(border.Point(i).X,border.Point(i).Y) for i in range(border.PointCount)])
    outline=list(orient(poly.buffer(-1.05,join_style='mitre')).exterior.coords)[:-1]
    def extrude(ring,base,top,name):
        curve=rh.PolylineCurve([rh.Point3d(x,y,base) for x,y in ring+[ring[0]]])
        attr=rh.ObjectAttributes()
        attr.Name=name
        attr.LayerIndex=layer
        extr=rh.Extrusion.Create(curve,top-base,True)
        assert extr and extr.IsSolid
        document.Objects.AddExtrusion(extr,attr)
    def rect(x0,y0,x1,y1):
        return [(x0,y0),(x1,y0),(x1,y1),(x0,y1)]
    extrude(outline,0,7.9,'弧形裙房')
    extrude(rect(-4.10,-3.40,4.85,3.85),7.9,18.35,'中部退台')
    extrude(rect(-3.10,-2.40,3.50,2.85),18.35,24.5,'塔楼')
    assert document.Write(str(target),8)


if __name__=='__main__':
    build(*sys.argv[1:])
