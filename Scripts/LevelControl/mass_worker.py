"""UE 配套 Python 独立进程入口。原始图纸只在进程内解析，不写入关卡或历史。"""
import base64
import binascii
import json
from pathlib import Path
import sys

HERE=Path(__file__).resolve().parent
LIBS=HERE.parents[1]/'Saved'/'Tools'/'Massing'/'py313'


def process(request):
    from shapely import Polygon
    from mass_compile import compile_plan,parts,outlines
    from mass_exchange import MAX_FILE
    from mass_plan import digest
    site=request['site']
    boundary=Polygon(site['boundaryCm'])
    if not boundary.is_valid or boundary.area<10:
        raise ValueError('用地边界自交或面积过小，无法导出')
    setback=boundary.buffer(-site['setbackCm'],join_style='mitre')
    site['setbacksCm']=[outlines(p)[0] for p in parts(setback)]
    fmt=request['format']
    if fmt=='3dm':
        import mass_rhino as codec
    else:
        import mass_mesh as codec
    warnings=[]
    if site.get('inferred'):
        warnings.append('未绑定地块，参考范围来自原楼投影。')
    if not site['setbacksCm']:
        warnings.append('退距线在此用地内消失，文件仍包含完整地界。')
    if request['action']=='export':
        binary=codec.export_site(site)
        return dict(data=base64.b64encode(binary).decode('ascii'),format=fmt,stamp=site['stamp'],
                    originCm=site['originCm'],yawDegrees=site['yawDegrees'],warnings=warnings,
                    areaM2=round(boundary.area/10000,2))
    try:
        binary=base64.b64decode(request['data'],validate=True)
    except (ValueError,binascii.Error):
        raise ValueError('文件传输不完整，请重新选择模型') from None
    if not 0<len(binary)<=MAX_FILE:
        raise ValueError('无法读取空文件或超过 32 MiB 的模型')
    opts=request['options']
    model=(codec.read_masses(binary) if fmt=='3dm' else
           codec.read_masses(binary,fmt,opts.get('unit','auto'),opts.get('axis','auto')))
    if request['action']=='frontage':
        # 只提取单一矩形体块，不把复杂模型悄悄拉平到包围盒。
        import hashlib
        bands=[band for obj in model['objects'] for band in obj['bands']]
        if len(bands)!=1 or len(bands[0]['ringsCm'])!=1:
            raise ValueError('街坊精修支持单个封闭矩形体块。多段塔楼和庭院请使用 P1 体块设计。')
        band=bands[0]
        shape=Polygon(band['ringsCm'][0])
        x,y,r,t=shape.bounds
        width,depth,height=r-x,t-y,band['topCm']-band['baseCm']
        if not shape.is_valid or abs(width*depth-shape.area)>.1:
            raise ValueError('请沿本地 X、Y 轴放置矩形体块，X 为面宽。')
        if not (300<=width<=4000 and 300<=depth<=4000 and 300<=height<=3960):
            raise ValueError('P1 面宽和进深须在 3–40 米之间，高度须在 3–39.6 米之间。')
        return dict(p1=dict(format=fmt,digest=hashlib.sha256(binary).hexdigest()[:24],
                            widthCm=round(width,3),depthCm=round(depth,3),heightCm=round(height,3)))
    result=compile_plan(site,model,opts)
    if site.get('inferred'):
        m=result['mass']
        m['referenceBoundaryCm']=site['boundaryCm']
        m['referenceOriginCm']=site['originCm']
        m['referenceYawDegrees']=site['yawDegrees']
        m['digest']=digest(m)
    result['warnings']=warnings+result['warnings']
    return result


def main():
    sys.path[:0]=[str(HERE),str(LIBS)]
    try:
        if not LIBS.is_dir():
            raise ImportError
        result=process(json.load(sys.stdin))
        raw=json.dumps(result,ensure_ascii=False,separators=(',',':'),allow_nan=False)
    except ImportError:
        raw=json.dumps(dict(error='缺少本地模型解析组件，请运行 Scripts/Install-Massing.ps1 安装本工程依赖'))
    except ValueError as e:
        raw=json.dumps(dict(error=str(e)[:420]))
    except Exception:
        raw=json.dumps(dict(error='无法识别模型几何，请检查文件、单位、实体的闭合与轮廓'))
    sys.stdout.buffer.write(raw.encode('utf-8'))


if __name__=='__main__':
    main()
