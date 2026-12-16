# Snap3D M5 发布说明：动画与交付扩展（2026-12-16）

基线：`cbe8a35`（M4）。M5 聚焦「动态展示」：关键帧时间轴、相机序列、GLB 动画、MP4，
以及 FBX / USDZ / 导出预检等交付能力。不做 NLA、驱动器与视频剪辑。

## 新增能力

### 动画数据（M5-1）

- `Scene.animation`（可选）：`duration`、`loop`、`tracks`、`cameraCuts`。
- 轨道属性：`position` / `rotation` / `scale` / `material.color` / `material.opacity`。
- 上限：200 轨 / 每轨 500 关键帧 / 全场景 20,000 关键帧 / 100 个相机切换 / 时长 0.1–600 s。
- 校验：非法时间、空轨道、分量数量不符、重复轨道、未知节点或相机引用、材质轨道未绑定材质都会被拒绝；v3→v2 迁移遇到 `animation` 返回 blocker，旧客户端不会静默丢动画。

### 时间轴与播放（M5-2）

- 底部时间轴：播放/暂停、回到开头、循环、1/30 秒吸附、时长输入、按节点分组的轨道与相机切换行。
- 关键帧：按钮或 <kbd>K</kbd> 添加，拖动改时间，双击或「删除关键帧」删除，全部可撤销。
- 快捷键：<kbd>Space</kbd> 播放/暂停，<kbd>K</kbd> 为选中对象写入位置/旋转/缩放关键帧。

### 统一动画运行时（M5-3）

- 编辑器、分享页、MP4 离屏渲染共用 `sampleSceneAnimation`（slerp + easing），避免三端插值差异。
- 同一节点同时存在动效预设与关键帧时，**关键帧优先**，时间轴会提示冲突。
- 分享页提供播放/暂停与进度条；`prefers-reduced-motion` 生效时默认暂停。
- 关键帧节点及其子树自动退出静态合批/自动实例化，避免动画被吞掉。

### 导出（M5-4 / M5-5）

- GLB / glTF：写入 `animations`，相机切换烘焙为专用相机轨迹（`camera_cuts_baked` 提示）。
- MP4：WebCodecs H.264 + `mp4-muxer`；浏览器不支持或编码失败时自动降级 MediaRecorder → WebM（`editorVideoFallback` 提示）。支持 960×540 / 1280×720 / 1920×1080、24/30/60 fps、时长与码率选择、进度与取消。
- USDZ：静态几何 + 材质；动画不支持时预检明确提示。
- FBX 导入：ASCII/二进制，浏览器内解析为自定义几何直接进场景；动画/骨骼丢弃并提示（不写素材库/数据库）。
- 导出预检：把格式固有限制与当前场景触发的降级项逐条列出（材质物性近似、灯光链接、IES、面光、材质动画、motion 预设、USDZ 动画等）。
- 导出预设：Web/通用（GLB + 动画）、AR（USDZ）、3D 打印（STL）。

## 验收结果（G5）

| 出口标准 | 结果 |
| --- | --- |
| 转台 + 柜门 + 2 相机切换可编辑、播放 | ✅ 样例 `docs/examples/turntable-door.snap3d.json` 通过 `parseSceneV3`；临时页验证 AnimationDriver 播放生效 |
| GLB 动画可播放、相机切换正确 | ✅ 20,428 B，`animations=2`，gltf-validator 0 error；相机切换在 t=3 生效 |
| MP4 可下载/播放，Safari 降级 WebM 有提示 | ✅ MP4（ftyp/moov/mdat 完整）；WebM 降级路径已实现（WebCodecs 不可用/编码失败时） |
| FBX 导入 / USDZ 导出 / Draco / KTX2 各一例 | ⚠️ FBX ✅、USDZ ✅；Draco 仅 Node 管线通过，浏览器回退；KTX2 未实现 |
| WebView2 / WKWebView、移动端分享页 | ⚠️ 未验证（需桌面宿主与真机） |
| 性能/内存、无 P0 回归、发布说明与手册 | ✅ 采样 0.095 ms/200 轨；四包 tsc + 单测 + build 通过；手册新增 5.5，发布说明即本文 |

详细实测数据见 [m5-export-matrix.md](./examples/m5-export-matrix.md)、[m5-2026-12-16.md](./perf/m5-2026-12-16.md)。

## 兼容性

- 场景 Schema 保持 v3，`animation` 为可选字段；未包含动画的旧场景序列化结果逐字节不变。
- 能力协商新增 `animation`：旧客户端打开含动画的场景会被能力门槛拦截，而不是渲染成静态。
- `share` 播放依赖浏览器动画帧；页面不可见时自动暂停。

## 已知问题与限制

1. **Draco 浏览器导出不可用**：`draco3dgltf` 只发布 Node 版 Emscripten 胶水（wasm 通过 `fs` 读取），浏览器需要自行托管 `draco_encoder.wasm`。当前勾选后会回退未压缩并提示，不阻断导出。
2. **KTX2 未接入**：需要 Basis Universal 编码器与 wasm 资源，未在 UI 暴露。
3. **USDZ AR Quick Look 未在 iOS 实机验证**，仅校验 ZIP 结构与静态几何/材质。
4. **发布流程未在 M5 验证**：本轮数据库只读，分享页播放改用本地临时页验证同一套运行时。
5. **FBX 不进素材库**：FBX 走浏览器解析 → 自定义几何节点；上传会写 Storage/DB，留待后续里程碑。
6. **长视频导出内存**：上限 30 s / 1920×1080 / 60 fps；编码队列已节流到 4 帧，但长时间高分辨率仍需真机复测。
