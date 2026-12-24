"""Build a private, local-only 09C demo. Only include allowlisted runtime files."""
from pathlib import Path
import sys,zipfile,shlex

here=Path(__file__).resolve().parent
root=here.parents[4]
def put(bundle,arc,path):
    bundle.write(path,'白银画室/'+arc)

dest=Path(sys.argv[1])
with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED) as z:
    for name in ['chat.css','chat.js','chat.html','persona.mjs','server.mjs','export.mjs','启动白银画室.command']:
        p=here/name
        put(z,p.relative_to(root).as_posix(),p)
    for p in (root/'server/model.mjs',here.parent/'relationship-08C/relationship.mjs'):
        put(z,p.relative_to(root).as_posix(),p)
    for name in ['work.mp4','return.mp4','lift.mp4','agree.mp4','light.png','sea.png','original.png']:
        local=root/'.local/silver-09C'/name
        put(z,'.local/silver-09C/'+name,local if local.exists() else here/'preview'/name)
    downloads={}
    for line in (root/'scripts/setup-models.sh').read_text().splitlines():
        if line.strip().startswith('download '):
            _,file,url,sha=shlex.split(line)
            if file in ('.local/llama.tar.gz','.local/llama/qwen-4b.gguf'):
                assert url.startswith('https://') and len(sha)==64
                downloads[file]=(url,sha)
    assert len(downloads)==2
    launcher='''#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v node >/dev/null || { echo "需要先安装 Node.js 22.16 或以上版本"; exit 1; }
if [ "$(uname -sm)" != "Darwin arm64" ]; then echo '此启动器适用于 Apple Silicon Mac'; exit 1; fi
umask 077
mkdir -p .local/llama
download(){
  if [ ! -f "$1" ]; then
    curl -fL --retry 2 --connect-timeout 15 -C - -o "$1.part" "$2"
    echo "$3  $1.part" | shasum -a 256 -c -
    mv -n "$1.part" "$1"
  fi
  echo "$3  $1" | shasum -a 256 -c -
}
'''
    for name in ['.local/llama.tar.gz','.local/llama/qwen-4b.gguf']:
        cmd=shlex.join(['download',name,*downloads[name]])+'\n'
        if name.endswith('tar.gz'):
            launcher+='if [ ! -x .local/llama/llama-server ]; then\n'+cmd+'tar -xzf .local/llama.tar.gz --strip-components 1 -C .local/llama\nfi\n'
        else:
            launcher+="if [ ! -f .local/llama/qwen-4b.gguf ]; then\n"+cmd+'fi\n'
    launcher+='exec "studio/characters/silver/studies/chat-09C/启动白银画室.command"\n'
    info=zipfile.ZipInfo('白银画室/启动.command')
    info.external_attr=0o100755<<16
    z.writestr(info,launcher)
    z.writestr('白银画室/请先阅读.txt','''白银 09C · 雪山画室
适用于 Apple Silicon Mac。请先安装 Node.js 22.16 以上版本。
解压后运行「启动.command」。第一次需要联网下载约 3 GB 的 llama.cpp 与 Qwen3.5 4B 量化模型。下载后会核对项目指定的 SHA-256。再次打开可离线使用。
聊天仅在本机生成，浏览器访问 127.0.0.1 的 5199 端口。结束时可在运行服务的终端按 Ctrl+C。若已有同端口的画室在运行，会打开正在运行的版本。
每个关系的记录和便签分开。便签保留在浏览器的本机站点存储中，同浏览器使用相同地址的其他副本也可以读取。请勿写入隐私数据。
使用预渲染镜头，没有真实语音。此包不含个人记录、模型权重和游戏存档。''')
with zipfile.ZipFile(dest) as z:
    assert not z.testzip()
    print(len(z.namelist()),dest.stat().st_size)
