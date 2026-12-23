"""独立资产入口和离线目录导出。复用城市服务的回环、会话和输入校验。"""

import argparse
import csv
from http.server import ThreadingHTTPServer
import io
import json
import os
import secrets
import uuid
import webbrowser

from CityPlanning.asset_library import AssetLibrary, ROOT
from CityPlanning.project import DEFAULT_DATA, encode
from CityPlanning.server import Handler


def write(path, data):
    temp = path.with_suffix("." + uuid.uuid4().hex + ".tmp")
    try:
        temp.write_bytes(data.encode("utf-8"))
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def export(snapshot):
    out = ROOT / "Docs/城市资产"
    out.mkdir(parents=True, exist_ok=True)
    # 离线目录只载入资产和任务定义。负责人、开发备注留在各自工作区。
    catalog = {k: v for k, v in snapshot.items() if k not in ("revision", "records", "approved")}
    buffer = io.StringIO(newline="")
    table = csv.writer(buffer)
    table.writerow(["管理键", "名称", "来源", "类型", "写实审核",
                    "建议开发包", "优先级", "入口", "原始键", "母件",
                    "配方行或实例", "尺寸 cm", "网格包", "关联件", "接口", "预览图", "目录或配方", "契约", "源文件"])
    packs = {p["id"]: p for p in catalog["plan"]["packs"]}
    for r in catalog["rows"]:
        if r["key"] not in snapshot["approved"] or r["pbr"]["state"] != "已入库":
            continue
        pack = packs.get(snapshot["records"].get(r["key"], {}).get("pack", r.get("pack")), {})
        ports = [p["id"] + " · " + p["type"] for p in r.get("ports", [])]
        cols = [r["key"], r["title"], catalog["sources"].get(r["source"], r["source"]), r["type"],
                r["pbr"]["state"],
                pack.get("name", ""), pack.get("priority", ""), r["route"], r.get("original", r["key"]),
                r.get("master", ""), r["count"], " × ".join(str(v) for v in r.get("size") or []),
                "\n".join(r["meshes"]), "\n".join(r.get("linked", [])),
                "\n".join(ports or r.get("connectors", []) or list(r.get("sockets", {}))),
                r.get("image", ""), r["origin"], r.get("contract", ""), r.get("blend", "")]
        table.writerow(["'" + x if isinstance(x, str) and x.lstrip().startswith(("=", "+", "-", "@")) else x
                        for x in cols])
    write(out / "构件清单.csv", "\ufeff" + buffer.getvalue())
    write(out / "inventory.js", "window.cityInventory=" + encode(catalog).replace("<", r"\u003c") + ";\n")


class AssetHandler(Handler):
    def do_GET(self):
        if self.path not in ("/assets.html", "/assets.css", "/assets.js"):
            return self.send(404, b"{}")
        super().do_GET()


def open_board(library):
    DEFAULT_DATA.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(("127.0.0.1", 0), AssetHandler) as server:
        server.request_queue_size = 32
        server.dispatch = library.dispatch
        server.token = secrets.token_urlsafe(32)
        print("城市资产库已启动。关闭此窗口可停止独立服务。", flush=True)
        url = f"http://127.0.0.1:{server.server_port}/assets.html#{server.token}"
        if os.name == "nt":
            os.startfile(url)
        else:
            webbrowser.open(url)
        server.serve_forever()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--export", action="store_true", help="刷新离线图录和 CSV")
    parser.add_argument("--open", action="store_true", help="独立打开资产开发台")
    args = parser.parse_args()
    library = AssetLibrary(DEFAULT_DATA)
    if args.export or not args.open:
        snapshot = library.snapshot()
        print(json.dumps(snapshot["stats"], ensure_ascii=False, indent=2))
        if snapshot["stats"]["missing"]:
            raise SystemExit("请先补齐缺失网格，已保留上次离线清单。")
        if args.export:
            export(snapshot)
    if args.open:
        open_board(library)
