"""只将受限的内嵌 PNG/JPEG 交给独立 Blender 进程，不使用源文件名。"""
import hashlib
import struct


def _dimensions(raw):
    if raw[:8]==b"\x89PNG\r\n\x1a\n" and raw[12:16]==b"IHDR" and len(raw)>=33:
        return ".png",*struct.unpack_from(">II",raw,16)
    if raw[:2]==b"\xff\xd8":
        pos=2
        while pos+9<=len(raw) and raw[pos]==255:
            marker=raw[pos+1]
            if marker in (192,193,194):
                h,w=struct.unpack_from(">HH",raw,pos+5)
                return ".jpg",w,h
            n=struct.unpack_from(">H",raw,pos+2)[0]
            if n<2:
                break
            pos+=n+2
    raise ValueError("只接受可识别的内嵌 PNG 或 JPEG 贴图")


def add(out, data, channel, metallic=1., ao=1.):
    if not 0<len(data)<=16*1024*1024:
        raise ValueError("单张贴图不能超过 16 MiB")
    if not all(type(n) in (int,float) and 0<=n<=1 for n in (metallic,ao)):
        raise ValueError("金属度与遮蔽系数必须在 0–1 之间")
    mode=channel
    h=hashlib.sha256(data)
    if metallic!=1 or ao!=1:
        # 同一张贴图可被多个槽以不同物理系数使用，转换后的贴图必须有独立资产标识。
        mode=f"{channel}:{float(metallic)!r}:{float(ao)!r}"
        h.update(mode.encode("ascii"))
    key="textures/T_P1D_"+h.hexdigest()[:16]+"_"+channel+".png"
    if key in out.images:
        return key
    suffix,w,h=_dimensions(data)
    if not 0<max(w,h)<=4096 or not min(w,h) or len(out.images)>=64:
        raise ValueError("贴图限定 4096 像素、64 张以内")
    total=getattr(out,"pixels",0)+w*h
    if total>128*1024*1024:
        raise ValueError("贴图解码总量超出预算")
    out.pixels=total
    out.images[key]=(suffix,bytes(data),mode)
    return key
