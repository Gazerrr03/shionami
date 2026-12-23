"""UE 5.9 离屏复验。按 LOD0 的实际索引验证 UV 面积，包含所有玻璃和招牌截面。"""
import json
import math
from pathlib import Path
import unreal as u

ROOT=Path(__file__).resolve().parent

def audit():
    source=json.loads((ROOT/"source.json").read_text(encoding="utf8"))
    assets=json.loads((ROOT/"ue.json").read_text(encoding="utf8"))
    totals=dict(triangles=0,zeroAreaUV=0,degenerate=0,nonFinite=0,sections=0)
    report=dict(engine=u.SystemLibrary.get_engine_version(),threshold=1e-12,totals=totals,assets={})
    for key,info in assets.items():
        mesh=u.load_asset(info["assetPath"])
        assert mesh and mesh.get_num_sections(0)==len(info["slots"]),key
        sections=report["assets"][key]=[]
        for section in range(len(info["slots"])):
            assert mesh.get_material(section).get_path_name()==info["slots"][section]
            vertices,indices,_,uv,_=u.ProceduralMeshLibrary.get_section_from_static_mesh(mesh,0,section)
            assert len(vertices)==len(uv) and len(indices)>0 and not len(indices)%3
            area_min=1e30
            points=[(v.x,v.y,v.z) for v in vertices]
            coords=[(v.x,v.y) for v in uv]
            result=dict(vertices=len(vertices),triangles=len(indices)//3,zeroAreaUV=0,degenerate=0,nonFinite=0)
            result["nonFinite"]=sum(not math.isfinite(x) for p in points+coords for x in p)
            for i in range(0,len(indices),3):
                a,b,c=indices[i],indices[i+1],indices[i+2]
                (x,y),(s,t),(m,n)=coords[a],coords[b],coords[c]
                area=abs((s-x)*(n-y)-(m-x)*(t-y))*.5
                area_min=min(area_min,area)
                result["zeroAreaUV"]+=int(area<1e-12)
                ax,ay,az=points[a]
                x,y,z=points[b]
                s,t,r=points[c]
                x,y,z=x-ax,y-ay,z-az
                s,t,r=s-ax,t-ay,r-az
                result["degenerate"]+=int((y*r-z*t)**2+(z*s-x*r)**2+(x*t-y*s)**2<1e-18)
            totals["sections"]+=1
            for label in ("triangles","zeroAreaUV","degenerate","nonFinite"):
                totals[label]+=result[label]
            result["minAreaUV"]=area_min
            sections.append(result)
        assert sum(s["triangles"] for s in sections)==source[key]["triangles"],key
    report["status"]="PASS" if not any(totals[k] for k in ("zeroAreaUV","degenerate","nonFinite")) else "FAIL"
    (ROOT/"Validation").mkdir(exist_ok=True)
    (ROOT/"Validation/lod0.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf8")
    u.log("CITY_LOD0 "+str(totals))
    assert report["status"]=="PASS"
    return totals

if __name__=="__main__":
    try:
        audit()
    finally:
        u.SystemLibrary.quit_editor()
