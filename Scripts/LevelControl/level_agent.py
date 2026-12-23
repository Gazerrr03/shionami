"""工作台专用的 Level Agent 启动器。控制管道只传启动参数和一次性连接票据。"""
import json
import os
from pathlib import Path
from queue import Empty, Queue
import re
import subprocess
import threading
import tomllib

import live_layout as ll


def _disabled_servers(folder):
    """收集本机与项目配置中的 MCP 名称，绝不把配置内容或登录凭据交给网页。"""
    home = Path(os.environ.get("CODEX_HOME") or Path.home()/".codex")
    files = {home/"config.toml", *(p/".codex/config.toml" for p in (folder, *folder.parents))}
    names = {}
    try:
        for file in files:
            if not file.is_file():
                continue
            config = tomllib.loads(file.read_text(encoding="utf-8-sig"))
            for section in (config, *config.get("profiles", {}).values()):
                for name, value in section.get("mcp_servers", {}).items():
                    transport = "url" if "url" in value else "command"
                    if names.setdefault(name, transport) != transport:
                        raise ValueError
        if any(not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", name) for name in names):
            raise ValueError
        return names
    except (ValueError, OSError, TypeError, AttributeError):
        raise RuntimeError("无法隔离现有 MCP 配置，Level Agent 未启动。请核对本机 Codex 配置。") from None


def _read_control(stream, responses):
    try:
        for line in stream:
            responses.put(line)
    finally:
        responses.put(b"")


class Gateway:
    """每个本机工作台只有一个网关，不在草案锁内启动子进程。"""
    def __init__(self, port, root=None):
        self.root = root or ll.ROOT
        self.origin = f"http://127.0.0.1:{port}"
        self.lock = threading.Lock()
        self.process = None

    def _start(self):
        from city_mcp import _node
        from plan_ai import _codex

        gateway = ll.PROJECT/"LevelAgent/gateway"
        if not (gateway/"node_modules/ws/package.json").is_file():
            raise RuntimeError("缺少网关依赖。请在 LevelAgent/gateway 执行 npm ci --omit=dev --ignore-scripts。")
        cli = _codex()
        if not cli:
            raise RuntimeError("未找到 Codex，请先安装并登录本机 Codex。")
        state = (self.root/"LevelAgent").resolve()
        work = state/"work"
        work.mkdir(parents=True, exist_ok=True)
        config = dict(origin=self.origin, codex=str(cli), state=str(state), disabled=_disabled_servers(work))
        node = _node()
        env = {k: v for k, v in os.environ.items() if not k.upper().startswith(
            ("NODE_", "MARSO_", "OPENAI_", "CODEX_THREAD_", "CODEX_TURN_", "CODEX_INTERNAL_", "LIVE_LAYOUT_"))}
        env.update(TMP=str(work), TEMP=str(work), TMPDIR=str(work), RUST_LOG="off")
        self.responses = Queue()
        self.process = subprocess.Popen(
            [str(node), "src/server.ts"], cwd=gateway, env=env, stdin=subprocess.PIPE,
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        threading.Thread(target=_read_control, args=(self.process.stdout, self.responses), daemon=True).start()
        self.process.stdin.write(json.dumps(config).encode() + b"\n")

    def _ensure(self):
        if self.process is None or self.process.poll() is not None:
            self._stop()
            self._start()

    def warm(self):
        """只在用户打开工作台时预热，绝不发送提问。不可用时由面板报告。"""
        with self.lock:
            try:
                self._ensure()
                self.process.stdin.write(b"warm\n")
                self.process.stdin.flush()
            except (RuntimeError, OSError, ValueError):
                self._stop()

    def ticket(self):
        with self.lock:
            try:
                self._ensure()
                self.process.stdin.write(b"issue\n")
                self.process.stdin.flush()
                data = json.loads(self.responses.get(timeout=8))
                port, ticket = data["port"], data["ticket"]
                if type(port) is not int or not 1024 <= port <= 65535 or not re.fullmatch(r"[\w-]{43}", ticket):
                    raise ValueError
                return {"port": port, "ticket": ticket}
            except (OSError, Empty, KeyError, ValueError, TypeError):
                self._stop()
                raise RuntimeError("无法连接本机网关，请检查 Node.js 22.18+ 和 LevelAgent 依赖。") from None

    def _stop(self):
        proc, self.process = self.process, None
        if proc:
            try:
                proc.stdin.close()
            except OSError:
                pass
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
            proc.stdout.close()

    def close(self):
        with self.lock:
            self._stop()
