"""从已整理的本工程 ALS 资源生成可直接放入 LiveLayout 插件的跑图资源。"""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

BASE = Path(__file__).resolve().parents[2]
ENGINE = Path(os.environ.get("UE59_ROOT") or r"E:\epic game\UE_5.9") / "Engine"
HERE = BASE / "Saved/Temp/LLPluginALS"
SOURCE = BASE / "Content/AdvancedLocomotionV4"
PLUGIN = BASE / "Plugins/LiveLayout"
MOUNT = "/LiveLayout/ALS4/"
if BASE.drive.lower() != "e:" or HERE.resolve() != HERE or not (BASE / "LiveLayout59.uproject").is_file():
    raise RuntimeError("只在本工程 E 盘隔离目录工作")


def content(name):
    return HERE / name / "Plugins/LiveLayout/Content/ALS4"


def copy_keys(items, source, destination):
    for virtual in items:
        if not virtual.startswith(MOUNT) or ".." in virtual:
            raise RuntimeError(virtual)
        relative = Path(virtual[len(MOUNT):] + ".uasset")
        src = source / relative
        dst = destination / relative
        if not src.is_file() or src.resolve() != src or dst.resolve() != dst:
            raise RuntimeError(str(src))
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst)


def run(name, packages):
    stage = HERE / name
    assets = content(name)
    saved = stage / "Saved"
    for item in (stage / "Config", stage / "Content", saved / "Temp", saved / "DDC", assets):
        if item.resolve() != item:
            raise RuntimeError(item)
        item.mkdir(parents=True, exist_ok=True)
    actor = (PLUGIN / "Source/LiveLayoutRuntime/Private/LLPlayCharacter.cpp").read_text(encoding="utf8")
    rig = MOUNT + "CharacterAssets/MannequinSkeleton/"
    inputs = [rig + "Meshes/AnimMan", MOUNT + "Data/Curves/CameraBlendCurves/CameraLerp_1"]
    inputs.extend(rig + "AnimationExamples/" + path for path in
                  re.findall(r'Add\(TEXT\("[^"]+"\), TEXT\("([^"]+)"\)\)', actor))
    if len(inputs) < 18:
        raise RuntimeError("请核对角色的动作表")
    (saved / "keys.json").write_text(json.dumps(inputs), encoding="utf8")
    project = stage / "LLContent.uproject"
    project.write_text(json.dumps({"FileVersion": 3, "EngineAssociation": "5.9", "Plugins": [
        {"Name": k, "Enabled": True} for k in ("LiveLayout", "PythonScriptPlugin", "EditorScriptingUtilities")]}))
    (stage / "Plugins/LiveLayout/LiveLayout.uplugin").write_text(json.dumps({
        "FileVersion": 3, "Version": 1, "VersionName": "1", "FriendlyName": "LLContent",
        "CanContainContent": True, "EnabledByDefault": True}))
    copy_keys(packages, SOURCE if name == "Repack" else content("Repack"), assets)
    ini = ["[/Script/EngineSettings.GameMapsSettings]", "EditorStartupMap=/Engine/Maps/Entry"]
    if name == "Repack":
        ini += ["[CoreRedirects]"]
        for p in sorted(packages):
            old = p.replace(MOUNT, "/Game/AdvancedLocomotionV4/", 1)
            ini.append(f'+PackageRedirects=(OldName="{old}",NewName="{p}")')
    (stage / "Config/DefaultEngine.ini").write_text("\n".join(ini) + "\n", encoding="utf8")
    cmd = [str(ENGINE / "Binaries/Win64/UnrealEditor-Cmd.exe"), str(project), "-run=pythonscript",
           "-script=" + Path(__file__).with_name("studio_plugin_als_ue.py").as_posix(), "-unattended",
           "-NoSharedDDC", "-nullrhi", "-NoSound", "-NoLiveCoding", "-NoZenAutoLaunch", "-NoAnalytics",
           "-NoCrashDialog", "-NoSourceControl", "-NoAssetRegistryCache",
           "-DDC=(ProjectPak,EnginePak=InstalledEnginePak,Local)", "-DDC-ForceMemoryCache",
           f"-LocalDataCachePath={saved / 'DDC'}", f"-UserDir={stage}", f"-abslog={saved / 'run.log'}",
           "-ini:EditorPerProjectUserSettings:[/Script/ModelContextProtocol.ModelContextProtocolSettings]:bAutoStartServer=False"]
    env = dict(os.environ, TEMP=str(saved / "Temp"), TMP=str(saved / "Temp"), PYTHONDONTWRITEBYTECODE="1",
               LL_ASSET_STAGE=str(stage))
    env["UE-LocalDataCachePath"] = str(saved / "DDC")
    with (saved / "console.log").open("wb") as out:
        result = subprocess.run(cmd, cwd=stage, env=env, stdout=out, stderr=subprocess.STDOUT, timeout=360)
    print(name, result.returncode, saved / "run.log", flush=True)
    report = json.loads((saved / "result.json").read_text(encoding="utf8"))
    if result.returncode or report.get("status") != "DONE" or report.get("missing"):
        raise RuntimeError(report.get("error") or "资产验证未通过")
    print(name, "packages", len(report["objects"]), flush=True)
    return report["objects"]


if __name__ == "__main__":
    available = [MOUNT + file.relative_to(SOURCE).with_suffix("").as_posix()
                 for file in SOURCE.rglob("*.uasset")]
    repacked = run("Repack", available)
    verified = run("Verify", repacked)
    if repacked != verified:
        raise RuntimeError("转存前后清单不一致")
    if sys.argv[1:] == ["install"]:
        install = PLUGIN / "Content/ALS4"
        for key in verified:
            rel = Path(key[len(MOUNT):] + ".uasset")
            target = install / rel
            if target.exists() and target.read_bytes() != (content("Verify") / rel).read_bytes():
                raise RuntimeError("已有不同版本 " + str(target))
        copy_keys(verified, content("Verify"), install)
        print("installed", install)
