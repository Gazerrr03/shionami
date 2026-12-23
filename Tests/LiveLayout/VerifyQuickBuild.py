"""仅用于 Saved/Temp 下独立拉取的 Whitebox Editor，实测搭建、跑图和现场编辑，不向模型发送数据。"""
from pathlib import Path
import json
import os
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
QA = ROOT
ENGINE = Path(os.environ["UE59_ROOT"]) / "Engine"
ALS = (ROOT / "Plugins/LiveLayout/Content/ALS4").is_dir()
PROOF = ROOT / "Saved/Temp/LLProof"
TOOL = ROOT / "Plugins/LiveLayout/Resources/Assistant/quick_build.py"
EXAMPLE = ROOT / "Plugins/LiveLayout/Resources/Examples/QuickRun.json"


def check(value, reason):
    if not value:
        raise RuntimeError(reason)


def run(name, data, expected=0):
    p = subprocess.run([sys.executable, "-I", "-B", "-X", "utf8", str(TOOL),
                        "--project", str(QA / "Whitebox.uproject"), "--input", "-"],
                       input=json.dumps(data, allow_nan=False).encode(), capture_output=True, cwd=QA, timeout=300)
    result = json.loads(p.stdout)
    (PROOF / (name+".json")).write_bytes(p.stdout)
    print(name, p.returncode, result.get("error") or result.get("status"), result.get("count"),
          result.get("run",{}).get("message",""), flush=True)
    check(p.returncode == expected, result.get("error", "unexpected exit status"))
    if result.get("log"):
        log = Path(result["log"]).read_text(encoding="utf-8", errors="replace")
        check("LiveLayout quick job complete" in log and "Ensure condition failed" not in log and
              "Fatal error:" not in log, "UE log failed")
        if data.get("run"):
            check(f"LiveLayout play ALS={int(ALS)}" in log, "unexpected character")
    return result


def verify_editor():
    """在独立窗口校验退出与重进、编辑中试跑、采纳与放弃，再走公开示例入口。"""
    sources = [ROOT / "Whitebox.uproject", *sorted((ROOT / "Config").glob("Default*.ini"))]
    before = [p.read_bytes() for p in sources]
    def drafts():
        return {p: p.read_bytes() for p in (ROOT / "Saved/LiveLayout/Plugin").glob("*/Drafts/*.json")}

    prior = drafts()
    tests = [
        ("Harness", ["-LLPortability"] + ([] if ALS else ["-LLNoAssets"]),
         f"LLQA PASS [Harness] project=Whitebox cycles=2 pluginALS={int(ALS)}"),
        ("DoubleLoop", ["-LiveLayoutStudio", "-LiveLayoutDoubleLoop", "-Seconds=6"],
         "LiveLayout DoubleLoop startup draft=1 blocks=310 stops=27"),
        ("Studio", ["-LiveLayoutStudio", "-WhiteboxStart", "-Seconds=6"],
         "草案独立于关卡，定位并确认后才会放入"),
    ]
    for name, flags, expected in tests:
        log = PROOF / (name + ".log")
        cmd = [str(ENGINE / "Binaries/Win64/UnrealEditor-Cmd.exe"), str(ROOT / "Whitebox.uproject"),
               "/Engine/Maps/Entry", "-unattended", "-RenderOffscreen", "-dx11", "-windowed",
               "-ResX=1366", "-ResY=768", "-nosplash", "-NoSharedDDC", "-NoZenAutoLaunch",
               "-DDC=(ProjectPak,EnginePak=InstalledEnginePak,Local)", "-LocalDataCachePath="+str(ROOT/"Saved/DDC"),
               "-UserDir="+str(ROOT), "-abslog="+str(log), "-NoLiveCoding", "-NoAnalytics", "-NoCrashDialog",
               "-NoSourceControl", "-nop4", "-nosound", "-LogCmds=LogAutomationTest Log",
               "-ini:EditorPerProjectUserSettings:[/Script/ModelContextProtocol.ModelContextProtocolSettings]:bAutoStartServer=False",
               *flags]
        with (PROOF / (name + "-console.log")).open("wb") as stream:
            run_editor = subprocess.run(cmd, stdout=stream, stderr=subprocess.STDOUT, cwd=ROOT, timeout=360)
        output = log.read_text(encoding="utf-8", errors="replace")
        check(run_editor.returncode == 0 and expected in output and "LogExit: Exiting." in output and
              "Ensure condition failed" not in output and "Fatal error:" not in output and
              "LLQA FAIL" not in output, f"{name} failed. See {log}")
        check(before == [p.read_bytes() for p in sources] and prior == drafts(), "host or drafts changed")
        print("PASS", expected, flush=True)


def main():
    check("/saved/temp/" in ROOT.as_posix().lower() and (QA/"Whitebox.uproject").is_file(), "missing isolated host")
    PROOF.mkdir(parents=True,exist_ok=True)
    host = ENGINE / "Content/Maps/Entry.umap"
    before = host.read_bytes()
    verify_editor()
    sample = json.loads(EXAMPLE.read_text(encoding="utf-8"))
    run("QuickDenied", {"edits":[{"op":"ue","tool":"AddToSceneFromClass"}]}, 1)
    sample["run"]=True
    created=run("QuickClimb",sample)
    report=created["run"]
    check(created["count"]==3 and created["steps"]==3 and report["status"]=="passed" and report["jumps"]==1 and
          report["climbs"]==1 and report["events"][0]["airFrames"]>1 and report["events"][1]["hangFrames"]>0, "unexpected traversal")
    folder = next((QA/"Saved/LiveLayout/Plugin").glob("Entry-*/Drafts/"+created["draftId"]+".json"))
    original=folder.read_bytes()
    block=next(b for b in created["blocks"] if b["baseCenterCm"]["x"]==1120)
    request={"base":created["draftId"],"version":created["version"],"preview":True,
             "edits":[{"op":"height","id":block["id"],"heightCm":125}]}
    preview=run("QuickPreview",request)
    check(preview["status"]=="preview" and "draftId" not in preview and
          next(b for b in preview["blocks"] if b["id"]==block["id"])["localSizeCm"]["z"]==125, "preview")
    del request["preview"]
    edited=run("QuickEdit",request)
    check(edited["draftId"]!=created["draftId"] and edited["version"]==preview["version"] and
          edited["count"]==3 and original==folder.read_bytes(), "base overwritten or preview diverged")
    sample["edits"]=sample["edits"][:2]
    sample["edits"][1]["baseCenterCm"][0]=2500
    blocked=run("QuickFall",sample,2)
    check(blocked["run"]["status"]=="blocked" and blocked["run"]["reached"]==0 and
          blocked["run"]["events"][-1]["point"]==1, "unexpected rescue")
    check(before==host.read_bytes(),"host changed")
    print("PASS quick build / preview / new draft / jump, climb and recovery / original preserved")


if __name__=="__main__":
    main()
