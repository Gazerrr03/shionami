"""把同一批源码和预编译模块封装成 UE 工程的 Plugins/LiveLayout。仅在本地生成，不上传。"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[2]
ENGINE = Path(os.environ.get("UE59_ROOT") or r"E:\epic game\UE_5.9") / "Engine"
SOURCE = ROOT / "Plugins/LiveLayout"
QA = ROOT / "Saved/Temp/LLStudioQA/Plugins/LiveLayout"
BIN = Path("Binaries/Win64")


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def collect(staged):
    tested = QA if staged else SOURCE
    descriptor = read(SOURCE / "LiveLayout.uplugin")
    engine = read(ENGINE / BIN / "UnrealEditor.modules")["BuildId"]
    modules = read(tested / BIN / "UnrealEditor.modules")
    if modules["BuildId"] != engine or set(modules["Modules"]) != {row["Name"] for row in descriptor["Modules"]}:
        raise RuntimeError("引擎构建号或模块清单不匹配")
    result = {"LiveLayout.uplugin": SOURCE / "LiveLayout.uplugin"}
    for folder in ("Source", "Content", "Resources"):
        for file in (SOURCE / folder).rglob("*"):
            if file.is_file() and file.suffix in (".cpp", ".h", ".cs", ".uasset", ".py", ".png", ".svg", ".json", ".ini"):
                result[file.relative_to(SOURCE).as_posix()] = file
    for name, file in result.items():
        if file.resolve() != file or digest(tested / name) != digest(file):
            raise RuntimeError("测试版与源码不一致，请先重新构建 " + name)
    binaries = [*modules["Modules"].values(), "UnrealEditor.modules", "UnrealEditor.uclasses"]
    for name in binaries:
        file = tested / BIN / name
        if file.is_file():
            if file.resolve() != file or file.parent != tested / BIN:
                raise RuntimeError("意外的二进制文件")
            result[(BIN / name).as_posix()] = file
        elif name != "UnrealEditor.uclasses":
            raise RuntimeError("缺少模块 " + name)
    if (SOURCE / "README.md").is_file():
        result["README.md"] = SOURCE / "README.md"
    if len([n for n in result if n.endswith(".uasset")]) < 18:
        raise RuntimeError("缺少已验证的 ALS 4 角色包")
    return result, descriptor["VersionName"], engine


def package(staged=True, release=False):
    if ROOT.drive.lower() != "e:":
        raise RuntimeError("仅限本机 E 盘")
    files, version, build = collect(staged)
    folder = ROOT / ("Distributions" if release else "Saved/Temp/LLPackages")
    if folder.resolve() != folder:
        raise RuntimeError("禁止链接目录")
    folder.mkdir(parents=True, exist_ok=True)
    info = read(ENGINE / "Build/Build.version")
    ue = ".".join(str(info[name]) for name in ("MajorVersion", "MinorVersion", "PatchVersion"))
    base = f"LiveLayout-{version}-UE{ue}-{build}"
    result = {"version": version, "engine": ue, "build": build, "archives": {}, "files": {}}
    files = dict(sorted(files.items()))
    result["files"] = {key: digest(file) for key, file in files.items()}
    variants = {"Win64": (), "Source": ("Binaries/",), "Lite": ("Content/",)}
    for kind, excluded in variants.items():
        path = folder / f"{base}-{kind}.zip"
        temp = path.with_suffix(".part")
        if temp.resolve() != temp or path.resolve() != path:
            raise RuntimeError("禁止链接目标")
        with zipfile.ZipFile(temp, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for relative, file in files.items():
                if not relative.startswith(excluded):
                    archive.writestr(zipfile.ZipInfo("LiveLayout/" + relative, (2026, 1, 1, 0, 0, 0)),
                                     file.read_bytes(), compress_type=zipfile.ZIP_DEFLATED)
        with zipfile.ZipFile(temp) as archive:
            if archive.testzip() is not None:
                raise RuntimeError("压缩校验未通过")
        temp.replace(path)
        result["archives"][kind] = {"file": path.name, "bytes": path.stat().st_size, "sha256": digest(path)}
        print(path, path.stat().st_size)
    (folder / "LiveLayout.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf8")
    # 同目录附带只读核验工具，兼容 Windows PowerShell 5.1 的中文脚本读取。
    checker = Path(__file__).with_name("Check-LiveLayout.ps1")
    check_copy = folder / checker.name
    if check_copy.resolve() != check_copy:
        raise RuntimeError("校验脚本路径不能是链接")
    check_copy.write_text(checker.read_text(encoding="utf-8-sig"), encoding="utf-8-sig")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--main", action="store_true", help="从当前工程编译结果取 DLL")
    parser.add_argument("--release", action="store_true", help="写入本工程 Distributions")
    args = parser.parse_args()
    package(not args.main, args.release)
