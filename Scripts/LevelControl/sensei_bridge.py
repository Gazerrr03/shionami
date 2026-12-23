"""LiveLayout · Sensei 构件库发布。构建与复验使用本机离线 Blender，不需要 Marso 凭据。"""
from pathlib import Path
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile

import blender_workflow
import city_mcp
from kit_facade import ROOT, HERE, FOLDER, KIT

CHECK=ROOT/"Saved/CityEditor/Sensei"
STAGE=CHECK/"library"
ENV=ROOT/"environments/modern_crossing"
SOURCE=HERE/"Web/city_kit.js"
REVISION="5993b4fa01657d24c0a62ff5a29c30d6a50e0d18"


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def dump(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,mode="w",encoding="utf-8",delete=False,newline="\n") as out:
        json.dump(data,out,indent=2,ensure_ascii=False)
        out.write("\n")
    os.replace(out.name,path)


def verify_install():
    manifest=read(ROOT/"sensei/.install-manifest.json")
    if not REVISION.startswith(manifest["version"]):
        raise RuntimeError("上游版本变动，请复核 Sensei 的三个质量检查和发布脚本")
    for path,value in manifest["files"].items():
        if not path.startswith("sensei/"):continue
        f=(ROOT/path).resolve()
        if not f.is_relative_to((ROOT/"sensei").resolve()) or not f.is_file() or digest(f)!=value:
            raise RuntimeError("上游校验不一致 "+path)
    return manifest["version"]


def node(args):
    try:
        result=subprocess.run([str(city_mcp._node()),str(HERE/"city_kit.cjs")],cwd=HERE,
            env={k:v for k,v in os.environ.items() if not k.upper().startswith(("NODE_", "MARSO_"))},
            input=json.dumps(args,ensure_ascii=False,allow_nan=False).encode("utf-8"),
            stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=20,
            creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        payload=json.loads(result.stdout)
    except (OSError,subprocess.TimeoutExpired,ValueError) as exc:
        raise RuntimeError("无法运行本机 Node 立面求解器") from exc
    if result.returncode or "error" in payload:
        raise ValueError(str(payload.get("error","立面装配失败")))
    return payload


def blender(script,*args):
    result=blender_workflow.run(script,*args,timeout=240)
    log=CHECK/(script+".log")
    log.write_bytes(result.stdout)
    if result.returncode:
        raise RuntimeError("Blender 复核未通过，详见 "+str(log))


def thumbnails(copy=False):
    """浏览器按需加载同一批 Blender 资产预览。校验目录、文件名、版本和像素尺寸。"""
    folder=FOLDER/"previews"
    index=folder/"index.json"
    hashes=read(index) if index.is_file() else {}
    updated={}
    changes=[]
    for row in read(FOLDER/"catalog.json")["parts"]:
        if not re.fullmatch("[a-z0-9_]+", row["id"]):
            raise ValueError("无效的预览文件名")
        name=row["id"]+".png"
        target=folder/name
        source=CHECK/"previews"/name if copy else target
        if not source.is_file() or source.stat().st_size>1048576:
            raise ValueError("构件预览缺失或过大 "+name)
        with source.open("rb") as png:
            if png.read(24)!=bytes.fromhex("89504e470d0a1a0a0000000d494844520000010000000100"):
                raise ValueError("需要 Blender 输出的 256 像素预览 "+name)
        updated[name]=digest(source)
        if copy and (not target.is_file() or digest(target)!=updated[name]):
            if target.exists() and digest(target)!=hashes.get(name):
                raise ValueError("保留本地预览改动 "+name)
            changes.append((source,target))
    if copy:
        folder.mkdir(exist_ok=True)
        for source,target in changes:
            tmp=target.with_suffix(".pending")
            shutil.copyfile(source,tmp)
            if digest(tmp)!=updated[target.name]:
                raise ValueError("预览写入失败 "+target.name)
            tmp.replace(target)
        if hashes!=updated:
            dump(index,updated)
    elif hashes!=updated:
        raise ValueError("预览与发布记录不一致")


def publish():
    report=read(CHECK/"reopen.json")
    folder=STAGE/"kits"/KIT
    example=CHECK/"example"
    if (not report["ok"] or not report["checkedLibrary"] or report["source"]!=digest(SOURCE)
            or report["libSHA256"]!=digest(folder/(KIT+".blend"))
            or report["assemblySHA256"]!=digest(example/"MetroFacade.blend")
            or report["previewSHA256"]!=digest(example/"corner_shop.png")
            or read(CHECK/"catalog.json")!=node({"action":"export"})):
        raise RuntimeError("复核结果已过期，请重新构建")
    index=ROOT/"library/index.json"
    entries=read(index)
    pilot=next(e for e in read(STAGE/"index.json") if e["id"]==KIT)
    if any(e.get("id")==KIT and e.get("source")!=pilot["source"] for e in entries):
        raise RuntimeError("库内已有同名的其他套件")
    FOLDER.mkdir(parents=True,exist_ok=True)
    ENV.mkdir(parents=True,exist_ok=True)
    prior=read(FOLDER/"reopen.json") if (FOLDER/"reopen.json").is_file() else {}
    for target,key in [(ENV/"MetroFacade.blend","assemblySHA256"),(FOLDER/(KIT+".blend"),"libSHA256"),
                       (ENV/"corner_shop.png","previewSHA256")]:
        if target.is_file() and digest(target) not in (prior.get(key),report[key]):
            raise RuntimeError("保留本地编辑，请先另存并核对 "+str(target))
    sources=[folder/(KIT+".blend"),folder/"kit.md",folder/"thumb.png",CHECK/"catalog.json",CHECK/"reopen.json"]
    for f in [*sources,example/"MetroFacade.blend",example/"corner_shop.png"]:
        target=(ENV if f.parent==example else FOLDER)/f.name
        tmp=target.with_suffix(target.suffix+".pending")
        shutil.copyfile(f,tmp)
        if digest(tmp)!=digest(f):raise RuntimeError("写入校验失败")
        tmp.replace(target)
    pilot.update(catalog="kits/metro_facade/catalog.json",report="kits/metro_facade/reopen.json",
                 thumbnail="kits/metro_facade/thumb.png")
    dump(index,[e for e in entries if e.get("id")!=KIT]+[pilot])
    thumbnails(copy=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action",choices=["build","check","verify-source","commit-stage"])
    task=parser.parse_args().action
    print("Sensei",verify_install())
    if task=="verify-source":return
    CHECK.mkdir(parents=True,exist_ok=True)
    if task=="build":
        dump(CHECK/"catalog.json",node({"action":"export"}))
        blender("publish_facade.py")
        blender("check_facade.py")
    if task in ("build","commit-stage"):publish()
    if node({"action":"export"})!=read(FOLDER/"catalog.json"):
        raise RuntimeError("网页构件与已发布版本不一致，请复核再生成")
    thumbnails()
    blender("check_facade.py","--installed")
    result=read(CHECK/"installed.json")
    if result!=read(FOLDER/"reopen.json"):
        raise RuntimeError("发布前后 Blender 复查不一致")
    print(json.dumps({k:v for k,v in result.items() if k not in ("surfaces","examples")},indent=2))


if __name__=="__main__":
    main()
