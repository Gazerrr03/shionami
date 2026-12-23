"""LiveLayout 快速搭建。本机 CLI / JSON 标准输入，用独立离屏 UE 验证并生成新的草案。"""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from uuid import uuid4

DEFAULT_MAP = "/Engine/Maps/Entry"


def request(args):
    data = {}
    if args.input:
        raw = sys.stdin.buffer.read(1048577) if args.input == "-" else Path(args.input).read_bytes()
        if len(raw) > 1048576:
            raise ValueError("输入最多 1 MB")
        data = json.loads(raw.decode("utf-8-sig"))
        if isinstance(data, list):
            data = {"edits": data}
        if not isinstance(data, dict) or set(data) - {"prompt", "edits", "route", "base", "version", "run", "preview", "inspect"}:
            raise ValueError("只接受搭建文字、白盒操作、路线和基线参数")
    if args.prompt:
        data["prompt"] = args.prompt
    if args.base:
        data["base"] = args.base
    if args.version:
        data["version"] = args.version
    if "base" in data and not re.fullmatch("[0-9a-fA-F]{32}", str(data["base"])):
        raise ValueError("base 应为 32 位本机草案编号")
    if args.map != DEFAULT_MAP and not re.fullmatch(r"/Game/[\w]+(?:/[\w]+)*", args.map):
        raise ValueError("请填写 /Game/ 下的关卡包名")
    for key in ("run", "preview", "inspect"):
        if key in data and not isinstance(data[key], bool):
            raise ValueError("run、preview、inspect 需要布尔值")
        data[key] = data.get(key, False) or getattr(args, key)
    if (data["inspect"] and (data["run"] or data["preview"] or "edits" in data or "prompt" in data)) or (data["run"] and data["preview"]):
        raise ValueError("inspect、preview、run 不可混用")
    if "prompt" in data:
        if not isinstance(data["prompt"], str) or not 0 < len(data["prompt"].strip()) <= 4000 or "edits" in data:
            raise ValueError("文字与 edits 不可混用，文字最多 4000 字")
    elif "edits" in data:
        edits = data["edits"]
        if not isinstance(edits, list) or not 1 <= len(edits) <= 128:
            raise ValueError("需要 1 到 128 项白盒操作")
        for item in edits:
            if not isinstance(item, dict) or item.get("op") not in ("box","door","polygon","terrain","ramp","connect","rotate",
                    "move","height","vertex","edge","hole","merge","intersect","split","sculpt"):
                raise ValueError("不支持该操作，无头入口仅允许非删除白盒编辑")
    elif not (data.get("base") and (data["run"] or data["inspect"])):
        raise ValueError("请提供 --input、--prompt 或使用 --base 编号配合 --inspect / --run")
    data.update(shareScene=args.share_scene, map=args.map, token=uuid4().hex.upper())
    return data


def execute(args):
    data = request(args)
    projects = [Path(args.project)] if args.project else list(Path(__file__).resolve().parents[4].glob("*.uproject"))
    if len(projects) != 1 or projects[0].suffix.lower() != ".uproject" or not projects[0].is_file():
        raise ValueError("需要指定唯一宿主 --project <工程.uproject>")
    project = projects[0].resolve()
    root = project.parent
    editor = Path(args.engine).resolve() / "Engine/Binaries/Win64/UnrealEditor-Cmd.exe"
    if not editor.is_file() or not (root / "Plugins/LiveLayout/LiveLayout.uplugin").is_file():
        raise ValueError("请核对 UE 5.9 引擎路径与宿主 LiveLayout 插件")
    if args.map != DEFAULT_MAP and not (root / "Content" / (args.map[6:] + ".umap")).is_file():
        raise ValueError("未找到指定地图")
    folder = root / "Saved/Temp/LiveLayoutQuick" / data["token"]
    folder.mkdir(parents=True, exist_ok=False)
    job = folder / "input.json"
    log = folder / "UE.log"
    env = dict(os.environ)
    env.update(TEMP=str(folder), TMP=str(folder), TMPDIR=str(folder), PYTHONDONTWRITEBYTECODE="1")
    ddc = root / "Saved/DDC"
    env["UE-LocalDataCachePath"] = str(ddc)
    cmd = [str(editor), str(project), args.map, "-LiveLayoutStudio", "-LLQuickJob="+data["token"],
           "-unattended", "-RenderOffscreen", "-dx11", "-windowed", "-ResX=1280", "-ResY=800",
           "-nosplash", "-nosound", "-NoAnalytics", "-NoCrashDialog", "-NoSourceControl", "-nop4", "-NoLiveCoding",
           "-NoSharedDDC", "-NoZenAutoLaunch", "-DDC=(ProjectPak,EnginePak=InstalledEnginePak,Local)",
           "-LocalDataCachePath="+str(ddc), "-UserDir="+str(root), "-abslog="+str(log),
           "-ini:EditorPerProjectUserSettings:[/Script/ModelContextProtocol.ModelContextProtocolSettings]:bAutoStartServer=False"]
    try:
        job.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False), encoding="utf-8")
        with (folder / "console.log").open("wb") as stream:
            p = subprocess.run(cmd, cwd=root, env=env, stdin=subprocess.DEVNULL, stdout=stream, stderr=subprocess.STDOUT,
                               creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), timeout=2200 if data["run"] else 360)
        result = folder / "result.json"
        if not result.is_file():
            return {"ok":False, "error":"未取得 UE 回执，请检查插件版本与构建日志", "log":str(log)}
        body = json.loads(result.read_text(encoding="utf-8-sig"))
        if body.get("token") != data["token"]:
            raise ValueError("UE 回执不匹配")
        if p.returncode:
            body.update(ok=False, error=f"UE 进程异常结束 {p.returncode}")
        body["log"] = str(log)
        if args.compact:
            body.pop("blocks", None)
        return body
    finally:
        job.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project")
    parser.add_argument("--engine", default=os.environ.get("UE59_ROOT", ""))
    parser.add_argument("--map", default=DEFAULT_MAP)
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--input", help="JSON 文件，- 表示 UTF-8 标准输入")
    source.add_argument("--prompt", help="交给此工程配置的 Codex 的文字")
    parser.add_argument("--base", help="从已暂存的草案派生新版本，原文件不变")
    parser.add_argument("--version", help="期待的基线版本")
    parser.add_argument("--share-scene", action="store_true", help="仅文字请求附附近白盒参数")
    for flag in ("inspect","preview","run","compact"):
        parser.add_argument("--"+flag, action="store_true")
    args = parser.parse_args()
    try:
        answer = execute(args)
    except (ValueError, OSError, TypeError, subprocess.TimeoutExpired) as exc:
        answer = {"ok":False, "error":str(exc)[:450]}
    sys.stdout.buffer.write((json.dumps(answer, ensure_ascii=False, allow_nan=False)+"\n").encode("utf-8"))
    if not answer.get("ok"):
        return 1
    if answer.get("run",{}).get("status") == "blocked":
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
