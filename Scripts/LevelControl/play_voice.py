"""Windows 离线中文识别。每次只发送一个完整的按键片段，未通过阈值时不猜数字。"""
import os
import queue
import subprocess
import threading
import time
import uuid
from pathlib import Path

import live_layout as ll
import play_edit


def engine(test=False):
    temp = ll.PROJECT/'Saved/Temp/PlaySpeech'
    temp.mkdir(exist_ok=True,parents=True)
    source = Path(__file__).with_name('PlaySpeech.cs')
    # 在子进程内编译和释放识别器，编译缓存也限定在本工程。
    command = """$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$code=Get-Content -LiteralPath $env:LL59_SPEECH -Raw -Encoding UTF8
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Speech
[PlaySpeech]::Run('%s')""" % ('qa' if test else '')
    return subprocess.Popen([str(Path(os.environ['SystemRoot'])/'System32/WindowsPowerShell/v1.0/powershell.exe'),
                             '-NoProfile','-NonInteractive','-Command',command],
                            env=dict(os.environ,TEMP=str(temp),TMP=str(temp),LL59_SPEECH=str(source)),
                            stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
                            text=True,encoding='utf8',creationflags=subprocess.CREATE_NO_WINDOW)


def submit(line, run, anchor):
    if (not anchor or run.req.get('stop') or
            (run.req['id'],run.req['scope'],run.data['revision'])!=(anchor['id'],anchor['scope'],anchor['revision'])):
        raise ValueError('会话或对象已变化，请重说。')
    fields = line.strip().split('\t')
    if len(fields)!=3 or not 0.72<=float(fields[1])<=1:
        raise ValueError('没有听清，请重说目标和尺寸。')
    grammar,_,text=fields
    if grammar=='feedback':
        run.data['speechFeedback']=dict(text=text[:400],anchor=anchor,at=time.time(),id=uuid.uuid4().hex)
        run.report('recording','已收到跑测反馈',True)
        return '反馈已送到 Level Agent 上下文'
    if grammar!='command':
        raise ValueError('请重说。')
    target=anchor.get('target')
    if text.startswith('再'):
        target=None
    if not target and not text.startswith('再') and play_edit.intent(text)['action']!='undo':
        raise ValueError('请对准门框、楼梯或坡道再说。')
    play_edit.enqueue(run.req,text,target,uuid.uuid4().hex,anchor['revision'],'voice',anchor)
    return '正在应用 · '+text


class Hold:
    def __init__(self):
        self.process=engine()
        self.lines=queue.SimpleQueue()
        self.ready=False
        self.was=False
        self.anchor=None
        self.release=None
        self.started=None
        self.ticket=None
        threading.Thread(target=self.listen,daemon=True).start()

    def listen(self):
        for line in self.process.stdout:
            self.lines.put(line.strip())
        self.lines.put('error')

    def send(self,cmd):
        if self.process.poll() is None:
            self.process.stdin.write(cmd+'\n')
            self.process.stdin.flush()

    def close(self):
        self.anchor=None
        try:
            self.send('cancel')
            self.send('quit')
            self.process.stdin.close()
        except OSError:
            pass

    def update(self,down,focused,make_anchor,run,notify):
        now=time.monotonic()
        if self.anchor and (not focused or now-self.started>15):
            self.send('cancel')
            self.anchor=None
            notify('已取消收音')
        while not self.lines.empty():
            line=self.lines.get()
            if '\t' in line:
                ticket,line=line.split('\t',1)
                if ticket!=self.ticket:
                    continue
            if line=='ready':
                self.ready=True
                notify('按住 V 说出修改，松开执行')
            elif line=='error':
                self.anchor=None
                self.ready=False
                notify('语音不可用，请检查麦克风和中文识别组件')
            elif line=='recording':
                if self.anchor:
                    notify('正在收音 · 松开 V 提交')
            elif line!='cancelled' and self.anchor and self.release:
                snapshot,self.anchor=self.anchor,None
                try:
                    notify(submit(line,run,snapshot))
                except ValueError as e:
                    notify(str(e))
        if focused and down and not self.was and self.ready and not self.anchor:
            self.anchor=make_anchor()
            self.started=now
            self.release=None
            self.ticket=uuid.uuid4().hex
            self.send('start '+self.ticket)
        elif not down and self.was and self.anchor:
            self.release=now
            self.send('stop')
        self.was=down
