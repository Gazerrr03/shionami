"""仅访问本连接的 Windows 通用凭据。调用方不得记录返回值。"""
import ctypes as C
from ctypes import wintypes as W
import re

TARGET = "LiveLayout59/Marso/Blender53"
_GENERIC, _LOCAL_MACHINE, _NOT_FOUND = 1, 2, 1168


class _Entry(C.Structure):
    _fields_ = [
        ("Flags", W.DWORD), ("Type", W.DWORD), ("TargetName", W.LPWSTR),
        ("Comment", W.LPWSTR), ("LastWritten", W.FILETIME),
        ("CredentialBlobSize", W.DWORD), ("CredentialBlob", C.POINTER(W.BYTE)),
        ("Persist", W.DWORD), ("AttributeCount", W.DWORD), ("Attributes", C.c_void_p),
        ("TargetAlias", W.LPWSTR), ("UserName", W.LPWSTR)
    ]


_Ptr = C.POINTER(_Entry)
_api = C.WinDLL("Advapi32.dll", use_last_error=True)
_api.CredReadW.argtypes = [W.LPCWSTR, W.DWORD, W.DWORD, C.POINTER(_Ptr)]
_api.CredReadW.restype = W.BOOL
_api.CredFree.argtypes = [C.c_void_p]
_api.CredFree.restype = None
_api.CredWriteW.argtypes = [_Ptr, W.DWORD]
_api.CredWriteW.restype = W.BOOL


def valid(secret):
    return isinstance(secret, str) and re.fullmatch(r"mxr_live_[!-~]{12,950}", secret) is not None


def read():
    handle = _Ptr()
    if not _api.CredReadW(TARGET, _GENERIC, 0, C.byref(handle)):
        error = C.get_last_error()
        if error == _NOT_FOUND:
            return ""
        raise C.WinError(error)
    try:
        entry = handle.contents
        if not 2 <= entry.CredentialBlobSize <= 2048 or entry.CredentialBlobSize % 2:
            raise ValueError("凭据长度异常")
        value = C.wstring_at(entry.CredentialBlob, entry.CredentialBlobSize // 2)
        if not valid(value):
            raise ValueError("凭据类型不匹配")
        return value
    finally:
        _api.CredFree(handle)


def enroll(secret):
    """空槽首次登记。已有凭据必须由用户在凭据管理器中主动删除后才可替换。"""
    if not valid(secret):
        raise ValueError("需要 Marso 生产密钥")
    if read():
        raise FileExistsError(TARGET)
    buf = C.create_unicode_buffer(secret)
    try:
        entry = _Entry(Type=_GENERIC, TargetName=TARGET, UserName="Marso Studio",
                       Comment="LiveLayout59 Blender 5.3", Persist=_LOCAL_MACHINE,
                       CredentialBlob=C.cast(buf, C.POINTER(W.BYTE)),
                       CredentialBlobSize=len(secret) * 2)
        if not _api.CredWriteW(C.byref(entry), 0):
            raise C.WinError(C.get_last_error())
        if read() != secret:
            raise RuntimeError("Windows 凭据回读失败")
    finally:
        C.memset(C.addressof(buf), 0, C.sizeof(buf))
