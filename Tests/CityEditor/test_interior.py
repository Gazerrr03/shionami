"""离线检查实例视差窗。Windows 用 D3DCompiler 在内存编译 DX11 的 VS/PS，不创建任何资源。"""
import ast
import ctypes
import math
import os
from pathlib import Path
import unittest


SOURCE = Path(__file__).resolve().parents[2]/'ArtSource/CityEditor'
CODE = (SOURCE/'CityInterior.hlsl').read_text(encoding='utf-8')
SCRIPT = ast.parse((SOURCE/'build_interior_ue.py').read_text(encoding='utf-8'))


def value(name):
    return next(ast.literal_eval(node.value) for node in SCRIPT.body if isinstance(node, ast.Assign)
                and isinstance(node.targets[0], ast.Name) and node.targets[0].id == name)


def aperture(width, height, u, v, phase):
    """根据以厘米计的原始开口计算裁切，返回房间内的 UV 与水平分段。"""
    room_h = max(280., height)
    count = max(1, math.floor(width/(1.5*room_h) + .75))
    span = width/count
    room_h = max(room_h, span/1.5)
    room_w = 1.5*room_h
    bay = min(math.floor(u*count), count-1)
    offset = .26 + .48*((phase*.9999 + bay*.618034) % 1.)
    return (((u*count-bay)*span + (room_w-span)*offset)/room_w,
            (v*height+(room_h-height)*.37)/room_h, bay, count)


def compile_dx11(source, profile):
    library = ctypes.WinDLL('d3dcompiler_47.dll')
    compiler = library.D3DCompile
    ptr = ctypes.c_void_p
    text = ctypes.c_char_p
    uint = ctypes.c_uint
    out = ctypes.POINTER(ptr)
    compiler.argtypes = [text, ctypes.c_size_t, text, ptr, ptr, text, text, uint, uint, out, out]
    compiler.restype = ctypes.c_long
    shader, error = ptr(), ptr()
    encoded = source.encode('utf-8')

    def method(blob, index, output):
        vtable = ctypes.cast(blob, ctypes.POINTER(ctypes.POINTER(ptr)))[0]
        return ctypes.WINFUNCTYPE(output, ptr)(vtable[index])(blob)

    try:
        result = compiler(encoded, len(encoded), b'CityInterior.hlsl', None, None, b'main', profile,
                          1 << 11, 0, ctypes.byref(shader), ctypes.byref(error))
        if result < 0 or not shader:
            message = ctypes.string_at(method(error, 3, ptr)).decode('utf-8', 'replace') if error else str(result)
            raise AssertionError(message)
        return method(shader, 4, ctypes.c_size_t)
    finally:
        for obj in (shader, error):
            if obj:
                method(obj, 2, ctypes.c_ulong)


class TestInterior(unittest.TestCase):
    def test_instance_data(self):
        self.assertEqual([s[0] for s in value('CHANNELS')],
                         ['OpeningWidthCm', 'OpeningHeightCm', 'RoomIndex', 'Brightness', 'Phase'])
        self.assertIn('step(.8,-LocalNormal.y)', value('PANE_CODE'))
        self.assertIn('LocalPos.xz*.01', value('PANE_CODE'))
        self.assertEqual(CODE.count('LL59_SAMPLE('), 5)

    def test_crop_and_density(self):
        for width in (12, 50, 229, 419.99, 420, 525, 865, 2320, 15000):
            for height in (51, 170, 280, 340, 600, 800):
                for phase in (0., .3, .7, 1.):
                    end = aperture(width, height, 1., 1., phase)
                    n = end[3]
                    self.assertEqual(end[2], n-1)
                    for bay in range(n):
                        a = aperture(width, height, (bay + .01)/n, .01, phase)
                        b = aperture(width, height, (bay + .99)/n, .99, phase)
                        self.assertEqual(a[2], b[2])
                        self.assertTrue(0 <= a[0] < b[0] <= 1 and 0 <= a[1] < b[1] <= 1)
                        self.assertAlmostEqual((b[0]-a[0])*1152*n/width, (b[1]-a[1])*768/height)
        self.assertEqual(aperture(420, 280, .5, .5, .15), (.5, .5, 0, 1))

    def test_original_room_depths_and_coordinates(self):
        shaded = (SOURCE.parent/'RainInteriors/InteriorGlass.hlsl').read_text(encoding='utf-8')
        keys = ('float mid = ', 'float nearD = ', 'float topD = ', 'float4 plate = ', 'plate = ')
        extract = lambda code: [''.join(line.split()) for line in code.splitlines() if line.startswith(keys)]
        self.assertEqual(extract(shaded), extract(CODE.replace('LL59_SAMPLE(', 'Texture2DSampleLevel(Atlas,AtlasSampler,')))

    @unittest.skipUnless(os.name == 'nt', '需要 Windows D3DCompiler')
    def test_dx11(self):
        vs = '''
        float4 makePane(float3 LocalPos, float3 LocalNormal, float Phase) {''' + value('PANE_CODE') + '''}
        float4 makeData(float OpeningWidthCm,float OpeningHeightCm,float RoomIndex,float Brightness) {
        ''' + value('DATA_CODE') + '''}
        float4 main(float3 p:POSITION,float3 n:NORMAL,float4 data:TEXCOORD0,float phase:TEXCOORD1,
                    out float4 pane:TEXCOORD0,out float4 values:TEXCOORD1) : SV_POSITION {
            pane = makePane(p,n,phase);
            values = makeData(data.x,data.y,data.z,data.w);
            return float4(p,1);
        }'''
        ps = '''
        Texture2D AtlasV2;
        SamplerState AtlasV2Sampler;
        Texture2D Atlas;
        SamplerState AtlasSampler;
        #define Texture2DSampleLevel(T,S,C,L) T.SampleLevel(S,C,L)
        float3 interior(float4 Pane,float4 WindowData,float3 Outward,float3 ToEye,float Radiance,float DepthScale) {
        ''' + CODE + '''
        }
        float4 main(float4 p:SV_POSITION,float4 pane:TEXCOORD0,float4 values:TEXCOORD1,
                    float3 n:TEXCOORD2,float3 view:TEXCOORD3) : SV_TARGET {
            return float4(interior(pane,values,n,view,1.35,1.),.92*pane.z);
        }'''
        self.assertGreater(compile_dx11(vs, b'vs_5_0'), 0)
        self.assertGreater(compile_dx11(ps, b'ps_5_0'), 0)


if __name__ == '__main__':
    unittest.main()
