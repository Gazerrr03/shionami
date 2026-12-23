"""一次性本机登记页。凭据只进当前 Windows 用户的凭据管理器。"""
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import secrets
import sys
import time
import webbrowser

sys.path.insert(0, str(Path(__file__).resolve().parent / "ll59_marso"))
import winvault


PAGE = """<!doctype html><html lang="zh-CN"><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>LiveLayout · 登记 Marso 连接</title>
<style>body{background:#101719;color:#ebf7fb;font:16px/1.65 system-ui;max-width:31rem;margin:15vh auto;padding:1.7rem}
main{padding:2rem;border:1px solid #32464c;border-radius:18px;background:#172125}
label,small{display:block;color:#adcbcf}input,button{font:inherit;box-sizing:border-box;width:100%;margin:8px 0;padding:.7em;border:1px solid #435055;border-radius:7px;background:#122123;color:white}
button{color:#072826;background:#72e8cc;border:none;font-weight:bold;cursor:pointer}</style>
<main><small>LiveLayout59　/　Blender 5.3</small><h2>连接 Marso</h2>
<p>将专用密钥保存到当前用户的 Windows 凭据管理器。此页面仅在本机使用，成功后自动停止服务。</p>
<form autocomplete="off" method="post" action="./save">
<label for="k">Marso API Key</label>
<input type="password" name="credential" id="k" maxlength="960" autocomplete="new-password" autofocus required>
<button type="submit">保存到 Windows 凭据管理器</button>
</form><small id="state">登记后请关闭此页。</small></main>
<script nonce="{nonce}">
const form=document.querySelector("form"),f=document.querySelector("#k"),info=document.querySelector("#state");
form.onsubmit=async e=>{e.preventDefault();const val=f.value.trim();f.value="";
try{const res=await fetch("./save",{method:"POST",headers:{"Content-Type":"text/plain","X-Session":"{ticket}"},body:val,cache:"no-store",credentials:"omit"});
if(res.ok){form.remove();info.textContent="已保存并回读验证。可以关闭此页。"}
else info.textContent="登记失败，请检查凭据格式及本机凭据状态。"}
catch{info.textContent="本机登记服务已关闭。"}};
</script></html>"""


class Register(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _send(self, status, content=""):
        data = content.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy",
                         "default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-" +
                         nonce + "'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get("Host") == host and self.path == route:
            self._send(200, PAGE.replace("{nonce}", nonce).replace("{ticket}", ticket))
        else:
            self._send(404)

    def do_POST(self):
        length = self.headers.get("Content-Length", "")
        if (self.headers.get("Host") != host or self.headers.get("Origin") != origin or
            self.path != route + "save" or self.headers.get("X-Session") != ticket or
            self.headers.get("Content-Type") != "text/plain" or
            not length.isdigit() or len(length) > 4 or not 20 <= int(length) <= 960):
            self._send(403)
            return
        try:
            value = self.rfile.read(int(length)).decode("ascii")
            winvault.enroll(value)
        except Exception:
            self._send(400)
            return
        self.server.enrolled = True
        self._send(200)


class Local(HTTPServer):
    def get_request(self):
        conn, addr = super().get_request()
        conn.settimeout(4)
        return conn, addr

    def handle_error(self, request, client_address):
        pass


if __name__ == "__main__":
    if winvault.read():
        sys.exit("Already configured")
    ticket = secrets.token_urlsafe(24)
    nonce = secrets.token_urlsafe(16)
    route = "/" + secrets.token_urlsafe(24) + "/"
    with Local(("127.0.0.1", 0), Register) as server:
        host = "127.0.0.1:" + str(server.server_port)
        origin = "http://" + host
        server.enrolled = False
        server.timeout = 1
        if "--open" in sys.argv:
            webbrowser.open(origin + route)
        else:
            print(origin + route, flush=True)
        deadline = time.monotonic() + 600
        while not server.enrolled and time.monotonic() < deadline:
            server.handle_request()
        print("CREDENTIAL_OK" if server.enrolled else "TIMEOUT")
