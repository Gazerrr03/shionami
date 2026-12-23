"""浏览器到真实 PIE 的广告试装。原场景只从隔离快照读取，完整恢复 QA。"""
from datetime import datetime
from pathlib import Path
import shutil
import verify_street_v4 as scene
import verify_street_v4_runner as runner


def main():
    assert scene.QA.resolve()==scene.QA and scene.OUTPUT.resolve().is_relative_to(scene.QA)
    base=scene.OUTPUT/'SourceFromMainV4.json'
    assert base.is_file() and base.resolve().is_relative_to(scene.QA)
    folder=scene.OUTPUT/datetime.now().strftime("Boards_%Y%m%d_%H%M%S_%f")
    folder.mkdir()
    print(folder,flush=True)
    shutil.copy2(base,folder/'Original.json')
    runner.run(scene.PROJECT,scene.QA,folder,False,boards=True)


if __name__=='__main__':
    main()
