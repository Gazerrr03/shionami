"""LiveLayout 的 Blender 5.3 固定入口。构件在离线模式运行，账号只提供显式的只读探测。"""
import json
import os
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[1]
SCRIPTS = HERE / "Blender"
DEFAULT = Path(r"E:\@workFlow\Blender 5.3\blender.exe")
TOOLS = {
    "layout_blender_status": (
        "查询 Blender 5.3、Sensei 构件库和 Marso 插件。只有 checkMarso=true 才使用已连接的账号只读核对绑定项目。无上传、生成或付费调用。",
        dict(type="object", properties={"checkMarso": {"type":"boolean", "default":False}},
             required=[], additionalProperties=False)),
}


def executable():
    candidate = Path(os.environ.get("LL59_BLENDER53") or DEFAULT)
    if not candidate.is_absolute() or candidate.name.lower() != "blender.exe":
        raise ValueError("LL59_BLENDER53 须为 Blender 5.3 可执行文件绝对路径")
    return candidate


def run(script, *args, account=False, timeout=100):
    binary = executable()
    if not binary.is_file():
        raise FileNotFoundError("未安装 Blender 5.3，或 LL59_BLENDER53 路径无效")
    if script not in {"verify_marso.py", "publish_facade.py", "check_facade.py"}:
        raise ValueError("未知 Blender 工作流")
    if account != (script == "verify_marso.py"):
        raise ValueError("账号模式仅适用于只读检查")
    temp = PROJECT / "Saved/Temp"
    temp.mkdir(parents=True, exist_ok=True)
    env = {k:v for k,v in os.environ.items() if not k.upper().startswith(("MARSO_", "BLENDER_", "PYTHON"))}
    env.update(TEMP=str(temp), TMP=str(temp), TMPDIR=str(temp), PYTHONDONTWRITEBYTECODE="1")
    cmd = [str(binary), "-b", "--disable-autoexec"]
    if not account:
        cmd.extend(["--factory-startup", "--offline-mode"])
    cmd += ["--python-exit-code", "1", "--python", str(SCRIPTS / script), "--", *map(str,args)]
    try:
        return subprocess.run(cmd, cwd=PROJECT, env=env, stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              timeout=timeout, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("Blender 检查超时") from exc


def status(args):
    if not isinstance(args,dict) or set(args)-{"checkMarso"} or type(args.get("checkMarso", False)) is not bool:
        raise ValueError("只支持可选布尔值 checkMarso")
    binary = executable()
    portable = binary.parent / "portable"
    manifest = PROJECT / "sensei/.install-manifest.json"
    index = PROJECT / "library/index.json"
    summary = {
        "available": binary.is_file(), "blender": str(binary),
        "marsoAddon": (portable / "extensions/user_default/marso/blender_manifest.toml").is_file(),
        "projectConfigured": (portable / "config/ll59_marso.json").is_file(),
        "senseiVersion": json.loads(manifest.read_text(encoding="utf-8"))["version"] if manifest.exists() else None,
        "kits": [x["id"] for x in json.loads(index.read_text(encoding="utf-8")) if x.get("type") == "kit"]
                if index.exists() else []
    }
    if args.get("checkMarso"):
        result = run("verify_marso.py",account=True,timeout=55)
        for line in result.stdout.splitlines():
            if line.startswith(b"LL59_MARSO "):
                data = json.loads(line[11:])
                if result.returncode:
                    data["ok"] = False
                summary["readOnly"] = data
                break
        else:
            raise RuntimeError("未能验证 Marso。请检查独立版 Blender 插件与网络。")
    return summary


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--check-marso",action="store_true",help="只读验证已登记的 Marso 项目")
    result = status({"checkMarso":parser.parse_args().check_marso})
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(0 if result.get("readOnly",{}).get("ok",result["available"]) else 1)
