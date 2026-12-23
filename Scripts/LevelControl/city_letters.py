"""在本机将中文招牌采成 16×16 字形。仅用于无浏览器的建筑试算，不写出字体或贴图。"""
import ctypes as ct
from functools import lru_cache
import sys


@lru_cache(maxsize=512)
def han(char):
    if not isinstance(char,str) or len(char)!=1 or not '\u4e00' <= char <= '\u9fff':
        raise ValueError('招牌字形须为单个汉字')
    if sys.platform!='win32':
        raise RuntimeError('中文招牌的离线试算需要 Windows 字体，请在工作台内设置')
    gdi=ct.WinDLL('gdi32',use_last_error=True)
    H, I, U, S = ct.c_void_p, ct.c_int, ct.c_uint32, ct.c_wchar_p
    def proc(name,result,*args):
        fn=getattr(gdi,name)
        fn.restype,fn.argtypes=result,args
        return fn
    create_dc=proc('CreateCompatibleDC',H,H)
    bitmap=proc('CreateBitmap',H,I,I,U,U,H)
    font=proc('CreateFontW',H,*([I]*5),*([U]*8),S)
    select=proc('SelectObject',H,H,H)
    delete=proc('DeleteObject',I,H)
    release=proc('DeleteDC',I,H)
    color=proc('SetTextColor',U,H,U)
    background=proc('SetBkColor',U,H,U)
    clear=proc('PatBlt',I,H,I,I,I,I,U)
    write=proc('TextOutW',I,H,I,I,S,I)
    pixel=proc('GetPixel',U,H,I,I)
    dc=create_dc(None)
    surface=face=None
    try:
        surface=bitmap(16,16,1,1,None)
        face=font(-16,0,0,0,400,0,0,0,134,0,0,3,0,'SimSun')
        if not (dc and surface and face and select(dc,surface) and select(dc,face)):
            raise RuntimeError('无法创建本机招牌字形')
        color(dc,0xffffff)
        background(dc,0)
        if not clear(dc,0,0,16,16,0x42) or not write(dc,0,0,char,1):
            raise RuntimeError('无法绘制汉字 '+char)
        bits=tuple(''.join('1' if pixel(dc,x,y)==0xffffff else '0' for x in range(16)) for y in range(16))
        if not any('1' in row for row in bits):
            raise ValueError('本机缺少汉字 '+char)
        return bits
    finally:
        # 先删除临时绘图上下文，再释放曾选入的位图及字体。
        if dc:release(dc)
        if surface:delete(surface)
        if face:delete(face)
