"""按项目配置启动独立 MCP 进程。默认不访问网络，--live 只读复核原版雨夜十字口。"""
from pathlib import Path
import argparse
import hashlib
import json
import os
import subprocess
import tomllib

ROOT = Path(__file__).resolve().parents[2]
LIVE = ROOT / "Saved/LiveLayout/NewMap"


def fingerprint():
    return {p: hashlib.sha256(p.read_bytes()).digest() if p.exists() else None
            for p in (LIVE/f"{name}.json" for name in ("draft","command","receipt","scene","sketch","manual-offsets"))}


def verify(live=False, marso=False):
    config = tomllib.loads((ROOT/".codex/config.toml").read_text(encoding="utf-8"))["mcp_servers"]["live-layout-59"]
    # 测试副本不借用主工程配置
    assert Path(config["cwd"]).resolve() == ROOT.resolve()
    assert Path(config["env"]["ST_LIVELAYOUT_ROOT"]).resolve() == LIVE.resolve()
    assert (ROOT/config["args"][-1]).resolve() == ROOT / "Scripts/LevelControl/live_layout_mcp.py"
    commands = [
        ("initialize", {"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"ll59-qa","version":"1"}}),
        ("notifications/initialized",{}),
        ("tools/list",{})
    ]
    tools = {"layout_kit_catalog":{}, "layout_blender_status":{"checkMarso":marso}}
    if live:
        tools.update(layout_planning={}, layout_buildings={},
                     layout_kit_assemble={"id":"verify/kit-trial-readonly","example":"corner_shop","nightPercent":0,"positionCm":[50000,30000,0]},
                     layout_building={"id":"rain/hub","action":"form","style":{"material":"metal"},
                                      "params":{"corner":"round","floors":9,"recess":"arcade"}})
    commands.extend(("tools/call", {"name":name,"arguments":args}) for name,args in tools.items())
    rows = [{"jsonrpc":"2.0","method":m,"params":args,**({} if m.startswith("notifications") else {"id":i})}
            for i,(m,args) in enumerate(commands)]
    before = fingerprint()
    p = subprocess.run([config["command"],*config["args"]],cwd=ROOT,env={**os.environ,**config["env"]},
                       input="".join(json.dumps(x)+"\n" for x in rows).encode(),
                       stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=115)
    assert p.returncode == 0, "MCP 进程执行失败"
    assert fingerprint() == before, "检查期间存档发生变化"
    received = [json.loads(x) for x in p.stdout.splitlines()]
    assert [x["id"] for x in received] == [x["id"] for x in rows if "id" in x]
    server = received[0]["result"]["serverInfo"]
    assert server["name"] == "live-layout-59"
    listing = received[1]["result"]["tools"]
    names = {row["name"] for row in listing}
    assert len(names)==len(listing) and names.issuperset({*tools,"layout_buildings","layout_building","layout_kit_assemble"})
    parsed = {}
    for tool,row in zip(tools,received[2:],strict=True):
        v = row["result"]
        assert not v.get("isError"), f"检查失败 {tool}"
        parsed[tool] = json.loads(v["content"][0]["text"])
    kit, bl = parsed["layout_kit_catalog"],parsed["layout_blender_status"]
    assert len(kit["parts"])==14 and len(kit["examples"])==4
    summary = dict(version=server["version"],tools=len(names),masters=len(kit["parts"]),
                   combinations=len(kit["examples"]),storageUnchanged=True,blenderInstalled=bl["available"],
                   pluginInstalled=bl["marsoAddon"],projectConfigured=bl["projectConfigured"])
    if marso:
        safe = {k:v for k,v in bl["readOnly"].items() if type(v) is bool}
        assert safe["ok"] and safe["project_bound"] and safe["project_found"] and safe["preference_empty"]
        assert not safe["listener"] and not safe["relay"]
        summary["marsoReadCheck"] = safe
    if live:
        plan, buildings, obj, trial = (parsed[n] for n in ("layout_planning","layout_buildings","layout_building","layout_kit_assemble"))
        assert not plan["issues"] and len(plan["scene"]["components"]) == 592
        assert buildings["count"] == 46 and not obj["conflicts"]
        assert not buildings["stale"] and not obj["stale"] and len(obj["versions"]) == 33
        assert all(d["written"] is False and d["revision"]==buildings["revision"] for d in (obj,buildings,trial))
        assert len(trial["sequence"]) == 7 and trial["nightPercent"] == 0 and trial["rooms"] == 0
        summary.update(components=592,buildings=buildings["count"],revision=buildings["revision"],
                       plannedMembers=len(obj["versions"]),assemblyMembers=len(trial["sequence"]),conflicts=0,
                       dryRuns=2)
    return summary


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--live",action="store_true",help="需要本工程本机网页服务，检查 592 件原场景")
    cli.add_argument("--check-marso",action="store_true",help="显式启用账号只读检查")
    opt = cli.parse_args()
    print(json.dumps(verify(opt.live,opt.check_marso),indent=2,ensure_ascii=False))
