"""回执轮询必须跳过老文件，并允许蓝图独占写入和同一版本的短读重试。"""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from types import SimpleNamespace
import json
import sys
import unittest

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'Scripts/LevelControl'))
import live_layout as ll


class Receipt:
    def __init__(self):
        self.ticks=0
        self.opens=[]
        self.body=''

    def stat(self):
        self.ticks+=1
        if self.ticks==5:
            raise PermissionError()
        return SimpleNamespace(st_mtime_ns=0 if self.ticks<6 else (1 if self.ticks<8 else 2),
                               st_size=500000,st_ino=99)

    def read_text(self,encoding):
        self.opens.append(self.ticks)
        if self.ticks<6:
            raise AssertionError('在蓝图写回之前重复打开旧文件')
        if self.ticks<8:
            return '{"requestId":"late"}'
        if self.ticks==8:
            raise PermissionError('busy')
        if self.ticks==9:
            return '{"parts":['
        return self.body


class ReceiptDelivery(unittest.TestCase):
    def test_changed_and_locked(self):
        with TemporaryDirectory(dir=ROOT/'Saved',prefix='Receipt_') as name:
            folder=Path(name)
            receipt=Receipt()
            receipt.body=json.dumps(dict(requestId='send',preview=True,parts=[]))
            with patch.multiple(ll,ROOT=folder,COMMAND=folder/'command.json',SCENE=folder/'scene.json',
                                RECEIPT=receipt),patch.object(ll.layout_state,'verify'),patch.object(ll.time,'sleep'):
                actual=ll._submit({'components':[]},preview=True,request_id='send',base={},timeout=2)
                self.assertEqual(actual['ticket']['requestId'],'send')
                self.assertEqual(receipt.opens,[6,8,9,10])
                self.assertFalse(ll.SCENE.exists())

    def test_unchanged_does_not_confirm(self):
        with TemporaryDirectory(dir=ROOT/'Saved',prefix='Receipt_') as name:
            folder=Path(name)
            receipt=folder/'receipt.json'
            ll.atomic(receipt,dict(requestId='repeated',preview=True,parts=[]))
            with patch.multiple(ll,ROOT=folder,COMMAND=folder/'command.json',SCENE=folder/'scene.json',
                                RECEIPT=receipt),patch.object(ll.layout_state,'verify'):
                with self.assertRaises(TimeoutError):
                    ll._submit({'components':[]},preview=True,request_id='repeated',base={},timeout=.04)
                self.assertFalse((folder/'preview-ticket.json').exists())


if __name__=='__main__':
    unittest.main()
