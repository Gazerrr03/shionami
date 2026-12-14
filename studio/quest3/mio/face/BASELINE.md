# 固定 Head V2 对照

使用授权的本地 Head V2 文件夹，包含 Mio.blend 和 Mio.glb。两者均校验 SHA-256。不要提交源文件或输出。使用 Blender 5.2 后台读取到全新目录，第二次对照请另选目录。

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 "$SOURCE/Mio.blend" \
  -P studio/quest3/mio/face/baseline.py -- .work/head-reference
```

在 Blender 中选 Review | Cameras 的正面、左右斜侧、纯侧、俯仰及近距机位，固定灯光和镜头，切换正常视图层与 Review | No hair。对照中性基形及第 112、146、160、179 帧，检查下巴轮廓、眼角和侧脸间隔、眼睑、睫毛、虹膜和唇线。勿将带表演的第一帧当作中性脸。

take.json 保存机位、网格及骨骼指纹和 408 帧权重。neutral.npy 是中性脸，v2.npy 是按帧和顶点排列的局部空间 XYZ，regions.npy 是各顶点对应的区域。比较同拓扑候选时按帧和区域求最大欧氏距离，米换毫米。以下为第 112 帧示例。

```py
import numpy as np
a = np.load('.work/head-reference/v2.npy', mmap_mode='r')
b = np.load('.work/candidate/v3.npy', mmap_mode='r')
groups = np.load('.work/head-reference/regions.npy')
delta = np.linalg.norm(b[111] - a[111], axis=1) * 1000
print({label: delta[groups == label].max() for label in np.unique(groups)})
```
