# M5 导出矩阵与验收记录（2026-12-16）

基线：`cbe8a35`（M4）+ M5 工作区改动。样例数据源：
`docs/examples/turntable-door.snap3d.json`（转台 + 柜门开合 + 2 个相机切换）。

## 1. 格式矩阵

| 能力 | GLB | glTF | OBJ | STL | USDZ | MP4 |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| 几何 / 层级 | ✅ | ✅ | ✅ | 合并 | ✅ | ✅ |
| 材质颜色 | ✅ | ✅ | MTL 近似 | ❌ | ✅ | ✅ |
| 贴图 | ✅ | ✅（内嵌/外部按导出器） | ❌ | ❌ | ✅ | ✅ |
| PBR 物性（clearcoat/transmission/sheen） | ✅ | ✅ | 近似 | ❌ | 近似 | ✅ |
| 灯光 | ✅（profile 合并） | ✅ | ❌ | ❌ | ❌ | ✅（渲染烘焙） |
| 相机 | ✅ | ✅ | ❌ | ❌ | ❌ | ✅（渲染烘焙） |
| 节点关键帧动画 | ✅ | ✅ | ❌ | ❌ | ❌ | ✅ |
| 相机切换 | 烘焙为专用相机轨迹（`camera_cuts_baked`） | 同 GLB | ❌ | ❌ | ❌ | ✅（逐帧切换） |
| 材质颜色 / 不透明度动画 | ❌（`material_animation_not_exported`） | ❌ | ❌ | ❌ | ❌ | ✅ |
| 动效预设（motion） | ❌（`motion_not_exported`） | ❌ | ❌ | ❌ | ❌ | ✅ |
| Draco 压缩 | ⚠️ 见 §3 | — | — | — | — | — |
| KTX2 纹理压缩 | ❌ 未接入 | — | — | — | — | — |

预检 UI（导出对话框「导出预检」）会把上表里命中的降级项逐条列出，未命中时显示「未发现不支持的项」。

## 2. 本轮实测结果

在无 GPU 的 headless Chrome（SwiftShader）中加载临时验证页，直接调用与产品同一套导出函数：

| 项 | 结果 |
| --- | --- |
| `parseSceneV3(turntable-door)` | ✅ 成功，2 条轨道 + 2 个相机切换 |
| 采样规则 | ✅ t=3 s 柜门四元数 `[0,-0.7660444,0,0.6427876]`（≈ -100°）；`cameraCutAt(3)=cam_close0001`，`cameraCutAt(1)=cam_wide000001` |
| GLB（含动画） | ✅ 20,428 B，glTF 2.0，`animations=2`、`nodes=17`；gltf-validator：**0 error**、3 warning（`KHR_MATERIALS_EMISSIVE_STRENGTH_ZERO_FACTOR` ×3）、6 info（未使用对象，来自导出器保留的空节点） |
| GLB 警告 | `camera_cuts_baked`（预期） |
| USDZ | ✅ 39,902 B，`PK\x03\x04` 头；警告 `usdz_animation_not_supported`、`camera_cuts_baked`（静态几何 + 材质，符合承诺） |
| MP4 | ✅ 64,512 B，原子 `ftyp`(28) / `moov`(869) / `mdat`(63615)，WebCodecs 直出、`fallback=false` |
| FBX 导入 | ✅ ASCII FBX 解析为 1 个 mesh / 12 三角面，warning `materials_approximated` |
| AnimationDriver 运行时 | ✅ 播放 0.7 s 后转台四元数 `y=0.3615`（关键帧驱动生效） |
| Draco（浏览器） | ❌ `Aborted(both async and sync fetching of the wasm failed)` → 自动回退未压缩 GLB |
| Draco（Node 管线） | ✅ 单独用 `@gltf-transform/*` + `draco3dgltf` 跑通：写回后扩展 `KHR_draco_mesh_compression` 存在且可重新读入 |

产物：[turntable-door.snap3d.json](./turntable-door.snap3d.json)、
[m5-turntable-door.glb](./m5-turntable-door.glb)、
[m5-turntable-door.mp4](./m5-turntable-door.mp4)、
[m5-turntable-door.usdz](./m5-turntable-door.usdz)、
[m5-turntable-door.png](./m5-turntable-door.png)。

## 3. 未通过 / 未验证项

| 项 | 状态 | 原因与后续 |
| --- | --- | --- |
| Draco（浏览器导出） | ⚠️ 阻塞 | `draco3dgltf` 只提供 Node 版 Emscripten 胶水（wasm 通过 `fs` 读取）。浏览器需要自行托管 `draco_encoder.wasm` 并手写胶水初始化，或把压缩放到 API/Worker 服务。当前实现为「可选 + 自动回退 + 预检提示」，不阻断导出。 |
| KTX2 纹理压缩 | ❌ 未实现 | 需要 Basis Universal 编码器与 wasm 资源，超出本轮范围；未在 UI 暴露。 |
| USDZ AR Quick Look | ⚠️ 未验证 | 需要 iOS 设备；仅验证了 ZIP 结构与静态几何/材质。 |
| 分享页发布播放 | ⚠️ 未验证 | 发布流程要求写 Supabase（本轮数据库只读），改用本地临时页验证同一套运行时。 |
| FBX 上传到素材库 | ⚠️ 未接入 | 上传会写 Storage/DB；当前 FBX 走「浏览器解析 → 自定义几何节点」，不进素材库。 |
| 桌面端 WebView2 / WKWebView | ⚠️ 未验证 | 需要在 Windows/macOS 客户端宿主中复测 `prefers-reduced-motion` 与 WebCodecs 支持差异。 |
