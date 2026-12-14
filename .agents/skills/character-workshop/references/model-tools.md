# 角色工具选择与导入检查

先给候选工具分配一个能验收的任务。已有母版优先做可撤回的局部试验，保留原始输入。完整重建时把结果作为单独候选，避免破坏现有表情和材质。

| 目标 | 起点 | 如何判断值得继续 |
| --- | --- | --- |
| 已定位到某束发、衣角或单个控制 | 在 Blender 的副本上用一个形态键试验原值、中值与较大改动 | 用相同相机比较三档，隐藏改动部件后检查其余画面是否保持不变。对照常用角度和非目标角度 |
| 缺少几何，手头有一致的参考图 | [Tripo 多视图](https://www.tripo3d.ai/product-doc/studio/model-generation/multi-view-to-3d)可用 2 至 4 张图，先以同尺度正面与侧面测试一个部件 | 先看无贴图轮廓、内侧空间、薄片与接缝。有粘连时先调整输入角度或拆件 |
| 现有模型需要材质候选 | [Tripo 贴图](https://www.tripo3d.ai/product-doc/studio/module-post-processing/texture-pbr)可接收外部模型 | 先选独立部件。检查 UV、原有顶点色、背面接缝和换光后是否仍成立 |
| 减少运行成本 | 先对单个高成本部件做局部减面，或将其副本作为重拓扑候选 | 同镜位看轮廓，检查变形、权重、UV 和表情映射。相同设备测帧时间 |
| 复用在线操作 | [Tripo Studio MCP](https://www.tripo3d.ai/product-doc/studio/mcp/mcp-guide)用于 Codex 连接 Studio。[Blender 插件](https://developers.tripo3d.ai/en/docs/plugins)可从编辑器生成并导入资产 | 先检查连接与可用工具。区分 Studio 积分和开发者 API 账户，按所选渠道核对当次费用 |

**一次小实验**　选一件可独立验收的配饰，记录名称、单位、枢轴、来源许可和参考图顺序。若需外传或计费，确认用户授权覆盖服务、文件与本轮额度。连接验证与生成任务分开。按已授权范围保存原始回传件、版本和参数，再做局部比较。缺图、效果不佳或任务失败时，先核对失败原因和已有任务状态，避免重复扣费。账号授权和密钥留在本机，分享报告时省略私有地址。

## 离线读回

在 Skill 目录执行。输入可为一个或多个 GLB 2 容器，包括 VRM。只读取本地容器元数据。

```sh
python3 scripts/inspect_glb.py original.glb candidate.glb
```

- mesh_definition_triangles 按网格定义统计三角形，每个定义只计一次。多实例、不同细节层级和不可见网格都会使它与某帧的绘制量不同。
- with_morphs、with_skin_attributes、with_vertex_colors、with_uv0 统计包含该类数据的图元数。原版存在而候选消失时，检查数据是否有意烘焙或丢失。单个配饰可以没有蒙皮。
- external_resources 大于零时，检查贴图或缓冲区是否仍需外部文件。required_extensions 列出加载器必须支持的扩展。
- 这份清点不解码顶点、不检查文件完整性或视觉效果。正式交付还要用格式校验器，并在目标加载器中读回姿态、材质与动画。
