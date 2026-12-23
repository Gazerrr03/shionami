"""本机城市目录与工作区。每个工程的采纳历史、预览和撤销栈独立，草稿不写入修订。"""

from contextlib import closing
import json
from pathlib import Path
import re
import sqlite3
import threading
import uuid

from .project import Project, Rejected, encode, validate_identity, validate_revision


MAX_WORK = 4 * 1024 * 1024


def _request(data, fields):
    if not isinstance(data, dict) or set(data) != set(fields):
        raise Rejected("INVALID_INPUT", "工程或工作区请求字段不正确。")
    if "opId" in fields and (not isinstance(data["opId"], str)
                             or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,96}", data["opId"])):
        raise Rejected("INVALID_INPUT", "需要有效且唯一的操作号。")


class Projects:
    """仅索引本机生成的工程键。显示名称不会用于拼接文件路径。"""

    def __init__(self, root, river):
        self.root = Path(root).resolve() / "Projects"
        self.lock = threading.Lock()
        self.opened = {"river": river}
        self.river_id = river.snapshot()["project"]["projectId"]
        if self.root.resolve() != self.root:
            raise Rejected("WRONG_SCOPE", "城市目录不可重定向到其他位置。")
        self.root.mkdir(exist_ok=True)
        with closing(self.connect()) as db, db:
            db.execute("""CREATE TABLE IF NOT EXISTS projects (
                key TEXT PRIMARY KEY, name TEXT NOT NULL, op TEXT UNIQUE NOT NULL)""")
            db.execute("""CREATE TABLE IF NOT EXISTS workspaces (
                key TEXT PRIMARY KEY, version INTEGER NOT NULL, op TEXT NOT NULL, work TEXT NOT NULL)""")

    def connect(self):
        db = sqlite3.connect(self.root / "index.sqlite3", timeout=5)
        db.execute("PRAGMA temp_store=MEMORY")
        return db

    def path(self, key):
        if not isinstance(key, str) or not re.fullmatch(r"city_[a-f0-9]{12}", key):
            raise Rejected("PROJECT_NOT_FOUND", "请从项目首页选择已有的城市工程。")
        path = self.root / (key + ".sqlite3")
        if path.resolve() != path:
            raise Rejected("WRONG_SCOPE", "城市工程不可重定向到其他位置。")
        return path

    def open(self, key):
        if key == "river":
            return self.opened["river"]
        path = self.path(key)
        with self.lock:
            if key not in self.opened:
                with closing(self.connect()) as db:
                    if not path.is_file() or not db.execute("SELECT 1 FROM projects WHERE key=?", (key,)).fetchone():
                        raise Rejected("PROJECT_NOT_FOUND", "城市工程不存在，请返回项目首页。")
                project = Project(self.root, key=key)
                if project.snapshot()["project"]["projectId"] != key:
                    raise Rejected("WRONG_SCOPE", "城市工程标识与目录不符。")
                self.opened[key] = project
            return self.opened[key]

    def summary(self, key, name):
        river = key == "river"
        path = self.opened["river"].path if river else self.path(key)
        # 只读取最新修订号，首页不载入各工程的路网、历史和预览。
        with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
            revision = db.execute("SELECT MAX(revision) FROM revisions").fetchone()[0]
        return dict(key=key, projectId=self.river_id if river else key, name=name,
                    kind="river" if river else "blank", revision=revision)

    def listing(self, data):
        _request(data, ())
        items = [self.summary("river", "河岸街坊")]
        with closing(self.connect()) as db:
            for key, name in db.execute("SELECT key,name FROM projects ORDER BY rowid DESC"):
                try:
                    items.append(self.summary(key, name))
                except (sqlite3.Error, Rejected, OSError):
                    # 单份工程被移动或损坏时，不自动重建，不妨碍其他工程打开。
                    continue
        return dict(projects=items)

    def create(self, data):
        _request(data, ("name", "opId"))
        name = data["name"].strip() if isinstance(data["name"], str) else ""
        if not 1 <= len(name) <= 48 or not name.isprintable():
            raise Rejected("INVALID_INPUT", "工程名需要 1 到 48 个可显示字符。")
        with self.lock, closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            prior = db.execute("SELECT key,name FROM projects WHERE op=?", (data["opId"],)).fetchone()
            if prior:
                if name != prior[1]:
                    raise Rejected("OP_CONFLICT", "同一操作号不能用于创建不同的工程。")
                return self.summary(*prior)
            key = "city_" + uuid.uuid4().hex[:12]
            while self.path(key).exists():
                key = "city_" + uuid.uuid4().hex[:12]
            db.execute("INSERT INTO projects VALUES (?,?,?)", (key, name, data["opId"]))
            project = Project(self.root, key=key, name=name)
            db.commit()
            self.opened[key] = project
            return self.summary(key, name)

    def read(self, key, data):
        _request(data, ())
        with closing(self.connect()) as db:
            row = db.execute("SELECT version,work FROM workspaces WHERE key=?", (key,)).fetchone()
        return dict(version=row[0], work=json.loads(row[1])) if row else dict(version=0, work=None)

    def save(self, key, project, data):
        """同时校验工程基线与独立工作区版本，两个标签页中只有先保存的一页会成功。"""
        _request(data, ("protocol", "projectId", "scope", "baseRevision", "opId", "version", "work"))
        version, work, op = data["version"], data["work"], data["opId"]
        if (type(version) is not int or version < 0 or not isinstance(work, dict)
                or type(work.get("revision")) is not int or work["revision"] != data["baseRevision"]):
            raise Rejected("INVALID_INPUT", "工作区版本或草稿的工程基线无效。")
        try:
            payload = encode(work)
            if len(payload.encode("utf-8")) > MAX_WORK:
                raise Rejected("BUDGET_EXCEEDED", "工作区最多保存 4 MiB，请只保留规则、选择与视图。")
        except (RecursionError, OverflowError, UnicodeError) as exc:
            raise Rejected("INVALID_INPUT", "工作区数据无效。") from exc
        with project.lock, closing(self.connect()) as db, db:
            saved = project.snapshot()["project"]
            validate_identity(saved, data)
            validate_revision(saved, data)
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT version,op,work FROM workspaces WHERE key=?", (key,)).fetchone()
            if row and row[1] == op:
                if row[0] == version + 1 and row[2] == payload:
                    return dict(version=row[0])
                raise Rejected("OP_CONFLICT", "同一操作号不能用于不同工作区请求。")
            if version != (row[0] if row else 0):
                raise Rejected("WORK_CONFLICT", "另一页已经保存过工作区。请重新读取，当前页内容未覆盖它。")
            db.execute("INSERT OR REPLACE INTO workspaces VALUES (?,?,?,?)", (key, version+1, op, payload))
        return dict(version=version+1)
