"""城市工作台发布回归。使用随工程的测试样例与隔离 QA，只写 E 盘本地回归目录和测试副本。"""
from datetime import datetime
from pathlib import Path
import json
import os
import re
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[2]
TESTS = ROOT/'Tests/CityEditor'
PY = Path(os.environ.get('UE59_ROOT', 'E:/epic game/UE_5.9'))/'Engine/Binaries/ThirdParty/Python3/3.13/Win64/python.exe'
HOST = Path(os.environ.get('LL_PYTHON', 'E:/python/python.exe'))
ARCHIVE = Path(os.environ.get('LL_CITY_QA', 'E:/AAA_UE/LiveLayout59_Local/QA/LL59_CityEditor_20261213'))

# 明列入口避免扫描执行需要真实编辑器、清空场景或生成资产的脚本。
ENTRIES = """
../VerifyOffline.py
test_access_editor.cjs
test_building_grade.cjs
test_catalog.cjs
test_city_ads_editor.cjs
test_city_mcp.py
test_courtyard.cjs
test_detail_bridge.py
test_detail_editor.cjs
test_detail_import.py
test_detail_page.py
test_editor.cjs
test_fbx.py
test_facade_finish.py
test_facade_finish_page.cjs
test_finishes.py
test_form.cjs
test_instance_geometry.py
test_interior.py
test_city_program.cjs
test_city_plan_symbols.cjs
test_city_patterns.cjs
test_city_patterns_editor.cjs
test_city_gray.cjs
test_city_gray_drawing.cjs
test_city_ai_editor.cjs
test_gray_showroom.cjs
test_plan_ai.cjs
test_gray_finish.py
test_interior_editor.cjs
test_indoor_surfaces.py
test_panel_preview.cjs
test_vertical_cores.py
test_vertical_editor.cjs
test_kit.cjs
test_lot_detail.cjs
test_lots.cjs
test_mass_ai.py
test_mass_editor.cjs
test_mass_mesh.py
test_mass_plan.py
test_mass_reference.cjs
test_mass_rhino.py
test_original_roads.cjs
test_original.cjs
test_panes.py
test_parcel_editor.cjs
test_parcel_levels.cjs
test_pbr_release.py
test_pbr.py
test_pipeline.py
test_priority_editor.cjs
test_rain_browser.cjs
test_rain_library_art.cjs
test_rain_library.cjs
test_rain_library.py
test_rain_live.py
test_road_import_editor.cjs
../test_road_vector.py
test_street_clear.cjs
test_street_markings.cjs
test_street_original.py
test_street_prop_plan.py
test_terrain_editor.cjs
test_ue_export.py
test_web_preview.cjs
test_whiteview.cjs
../VerifyArcBrowser.cjs
../VerifyArcGeometry.py
../VerifyBrowser.cjs
../VerifyCity.py
../VerifyComponentGroups.cjs
../VerifyCurveStreets.py
../VerifyEnvironment.py
../VerifyLargeSceneBrowser.cjs
../VerifyParcelEdit.py
../VerifyRainCrossing.py
../VerifyRainSurfaces.py
../VerifyStreetBatch.py
../VerifyStreetBrowser.cjs
../VerifyStreetLots.py
../VerifyStreetNetwork.py
../VerifyStreetReopen.cjs
../VerifySubsystems.py
../VerifyTerrain.py
test_street_reopen.cjs
test_receipt_delivery.py
../VerifyRenderCache.cjs
Scripts/LevelControl/sensei_bridge.py
test_original_glints.py
test_workbench_reconnect.py
test_review_page.cjs
test_performance_page.cjs
test_street_lod_release.py
""".split()


def command(name):
    file = ROOT/name if name.startswith('Scripts/') else (TESTS/name).resolve()
    relative = file.relative_to(ROOT).as_posix()
    if file.suffix == '.py':
        args = [str(HOST if file.name=='test_pbr.py' else PY), '-B', relative]
    else:
        args = ['node', relative]
    if file.name=='sensei_bridge.py':
        args.append('check')
    if file.name=='VerifyRenderCache.cjs':
        args.append('Examples/RainCrossing.json')
    if file.name=='test_original.cjs':
        args.append('--chrome')
    return relative, args


def run():
    if not __debug__ or ROOT.drive.upper() != 'E:':
        raise RuntimeError('请在 E 盘使用启用断言的 Python 运行')
    if not PY.is_file() or not HOST.is_file() or not (ARCHIVE/'Saved/CityEditor/Finishes/Palette.json').is_file():
        raise RuntimeError('请检查 UE59_ROOT、LL_PYTHON 和 LL_CITY_QA。调色与 PBR 检查需 Pillow 和已验收的签收单。')
    stamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    folder = ROOT/'Saved/CityV4/Regression'/stamp
    folder.mkdir(parents=True)
    temp = folder/'temp'
    temp.mkdir()
    env = {**os.environ, 'PYTHONUTF8':'1', 'PYTHONDONTWRITEBYTECODE':'1',
           'TMP':str(temp), 'TEMP':str(temp), 'TMPDIR':str(temp), 'LABPY':str(PY), 'LL_CITY_QA':str(ARCHIVE)}
    print(folder,flush=True)
    rows = []
    for test in ENTRIES:
        path, argv = command(test)
        log = folder/(Path(path).name + '.log')
        start = time.monotonic()
        try:
            with log.open('wb') as stream:
                proc = subprocess.run(argv, cwd=ROOT, env=env, stdout=stream, stderr=subprocess.STDOUT,
                                      creationflags=subprocess.CREATE_NO_WINDOW, timeout=300)
            code = proc.returncode
        except subprocess.TimeoutExpired:
            code = 124
        text = log.read_text(encoding='utf-8',errors='replace')
        skipped = sum(int(x) for x in re.findall(r'skipped=(\d+)',text))
        row = dict(run=stamp,test=path,code=code,millis=round((time.monotonic()-start)*1000),skipped=skipped)
        rows.append(row)
        (folder/'Results.json').write_text(json.dumps(rows,indent=2),encoding='utf-8')
        if code or skipped or len(rows)%10==0:
            print(len(rows),path,code,skipped,flush=True)
    bad = [r for r in rows if r['code'] or r['skipped']]
    print('Tests',len(rows),'failed or skipped',len(bad),flush=True)
    return bool(bad)


if __name__=='__main__':
    sys.exit(run())
