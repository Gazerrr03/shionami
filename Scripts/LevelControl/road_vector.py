"""矢量中心线在独立进程解析。只允许上传内存中的图纸，无外部路径或程序参数。"""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading

HERE=Path(__file__).resolve().parent
PROJECT=HERE.parents[1]
MAX_FILE=32*1024*1024
MAX_REQUEST=46*1024*1024
_SLOT=threading.BoundedSemaphore(2)


def dispatch(data):
    if not isinstance(data,dict) or data.get('action') not in ('inspect','build'):
        raise ValueError('无效的中心线操作')
    binary=data.get('file')
    if not isinstance(binary,str) or not 0<len(binary)<=4*((MAX_FILE+2)//3):
        raise ValueError('请上传非空图纸，大小不超过 32 MiB')
    raw=json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()
    if len(raw)>MAX_REQUEST:
        raise ValueError('图纸或选线参数过大')
    root=PROJECT/'Saved'/'CityV4'/'Road'/'Worker'
    root.mkdir(parents=True,exist_ok=True)
    if not _SLOT.acquire(timeout=1):
        raise ValueError('已有图纸正在解析，请稍后再试')
    try:
        with tempfile.TemporaryDirectory(dir=root) as tmp:
            env=dict(os.environ,TEMP=tmp,TMP=tmp,TMPDIR=tmp,XDG_CACHE_HOME=str(root/'cache'),XDG_CONFIG_HOME=tmp)
            for key in ('NODE_OPTIONS','NODE_PATH','EZDXF_CONFIG_FILE'):
                env.pop(key,None)
            proc=subprocess.run([sys.executable,'-I','-B','-X','utf8',str(HERE/'road_vector_worker.py')],
                cwd=tmp,env=env,input=raw,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=32,
                creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        if proc.returncode or not proc.stdout:
            raise ValueError('图纸解析中断，请检查格式、文件完整性或本机道路依赖')
        result=json.loads(proc.stdout)
        if 'error' in result:
            raise ValueError(result['error'])
        return result
    except subprocess.TimeoutExpired:
        raise ValueError('解析超过 32 秒，请按区域导出简化后的中心线') from None
    finally:
        _SLOT.release()
