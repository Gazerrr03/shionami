"""仅从 stdin 接收 JSON。图纸不落盘，不执行外部引用。"""
import base64
import binascii
import json
from pathlib import Path
import sys

HERE=Path(__file__).resolve().parent
TOOLS=HERE.parents[1]/'Saved'/'Tools'
sys.path[:0]=[str(HERE),str(TOOLS/'RoadVectors'/'py313'),str(TOOLS/'Massing'/'py313')]


def handle(data):
    from road_vector import MAX_FILE
    from Vector.readers import read
    from Vector.lines import convert
    try:
        raw=base64.b64decode(data['file'],validate=True)
    except (ValueError,binascii.Error):
        raise ValueError('图纸不是有效的 Base64 数据') from None
    if not 0<len(raw)<=MAX_FILE:
        raise ValueError('图纸为空或超过 32 MiB')
    kind=str(data.get('kind') or str(data.get('name','')).rsplit('.',1)[-1]).lower().lstrip('.')
    return convert(read(kind,raw,data.get('coordinates','auto')),data)


if __name__=='__main__':
    try:
        answer=handle(json.load(sys.stdin))
        payload=json.dumps(answer,ensure_ascii=False,allow_nan=False,separators=(',',':'))
    except ImportError:
        payload=json.dumps(dict(error='缺少本地矢量依赖，请运行 Install-RoadVectors.ps1'))
    except Exception as exc:
        msg=str(exc)[:350]
        if not isinstance(exc,ValueError) or not any('\u4e00'<=c<='\u9fff' for c in msg):
            msg='中心线图纸格式或坐标有误，请导出完整、未加密的二维线条'
        payload=json.dumps(dict(error=msg))
    sys.stdout.write(payload)
