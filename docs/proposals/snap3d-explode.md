# Snap3D 爆炸 / 拆解效果方案

- 状态：M1 / M2 / M3 已实现（未提交，待验收）
- 日期：2026-12-22
- 范围：场景 Schema v3、`@snap3d/scene`、Web 编辑器、公开分享页、GLB/glTF 与视频导出
- 关联：[动效方案](./snap3d-motion.md)、[多对象动效](./multi-object-motion.md)

## 1. 目标与结论

给装配体加一个可调进度的“拆解（explode）”效果：把容器的直接子件沿径向或某一轴向外移开，方便展示内部结构；分享页可拖动滑块或用播放按钮看拆装过程。

结论：**不要把爆炸做成现有 `motion` 的新预设，也不要在首期烘焙成大量关键帧**。建议新增独立的节点级可选配置 `explode`，挂在容器节点（通常是导入模型的根 `group`）上，只驱动它的**直接子节点**做刚性平移；子节点的子树整体跟随，嵌套容器可叠加各自的拆解位移。

推荐理由：

- `motion` 是时间循环函数，缺“0–1 进度”语义，编辑器无法拖动预览、分享页无法用同一进度对齐多个装配体；
- 直接为每个子件生成 keyframe 轨道会撞上 `ANIMATION_LIMITS`（200 轨道 / 20000 关键帧），且改配置要重建整段动画；
- 拆解是装配结构上的派生变换，用纯函数按 `progress` 求值最直接，编辑器、分享页、未来导出可共用同一套结果。

首期只做视觉拆解，不改碰撞、不引入物理、不解析单 mesh 内部的连通块。

## 2. 现状核查

- 场景 v3 节点已有可选 `motion`；`evaluateMotion` 按时间求值，编辑器 `MotionNode` / 分享页 `PathMotionNode` 用“外层 group 保留基础 transform、内层 group 施加每帧增量”的方式，不移动 gizmo 和节点基础坐标。
- 已有 M5 关键帧动画 `SceneAnimation`，支持 `position | rotation | scale | material.color | material.opacity`；`createAnimationClip` 可用于 GLB 导出。
- 导入模型 `createImportedModelNodes` 生成一个根 `group`，文件里的各 mesh 是它的直接子 `mesh`，天然适合在根组上做直接子件拆解。
- 渲染分两条路径：编辑器 `SceneNodeView`，分享页 `ViewerNode`；分享页还有 `planShareMotion` 的静态合批排除、编辑器 `planEditorInstancing` 的自动实例化排除，动效子树都已经被排除。
- `buildWalkWorld(scene, modelBoxes, excludeNodeIds)` 目前用动效/关键帧的 `renderMeshIds` 排除碰撞；`migrate-v3` 在 v3→v2 时会删除 `motion` 并记丢弃警告；`toEditorBase` 会保留未删除的 v3 扩展字段。

## 3. 交互语义

**通用**：拆解由 `progress ∈ [0, 1]` 决定，0 为装配态，1 为完全拆解；`progress` 是展示态，不写入场景文件。所有 `explode` 容器共用同一个全局进度；容器内部可配置错峰（后做）。

**编辑器**：

1. 选中一个带直接子节点的 `group`（或 `mesh`），属性面板出现「拆解」块（放在「动效」附近，独立 `InspectorBlock`）。
2. 开关启用；选择方式「径向 / 轴向」；轴向模式选 X/Y/Z；调「拆解距离」；下方有「预览进度」滑块 0–100%，本地状态、不进撤销栈、不保存。
3. 节点没有可拆的直接子件时，块内显示提示，不允许开启；单个 mesh 想拆要先拆分/编组为多个子节点。
4. 多选多个顶层节点时，后续提供「作为整体拆解」：复用分组能力把它们收进一个新 group（组原点建议取包围盒中心），对新组启用拆解。首期可先手动编组。
5. 拆解预览不受 `motionPreview` 开关影响；切换场景或关闭配置时预览进度归零。

**分享页**：

1. 场景里存在至少一个 `explode` 配置时，顶部/角落控制区出现「拆解」控制：播放/暂停按钮 + 0–100% 滑块。
2. 滑块拖动时暂停播放并直接改进度；播放按钮用缓动把进度从当前值推到 1（或可配置往复，后做）。
3. `explode.autoPlay` 为 true 且用户未开启“减少动态效果”时，进入后自动播放一次；`prefers-reduced-motion` 下停在 0 且不自动播放，手动滑块仍可用。
4. 切换页面不可见时暂停；重新加载页面进度回到初始。
5. 漫游/导览模式隐藏拆解控件，拆解固定按 0 渲染；轨道/展示模式完整可用。
6. 任何带 `explode` 的容器，其子节点内改了基础变换后，拆解方向与中心会在下一帧重算（不是固定值）。

## 4. 数据契约

`explode` 是可选字段，挂在 v3 的 `group` 和 `mesh` 节点上（推荐挂 `group`，因为导入模型根就是 group，且多选整体拆解会先生成 group）：

```ts
const explodeSchema = z.strictObject({
  mode: z.enum(['radial', 'axis']).default('radial'),
  axis: z.enum(['x', 'y', 'z']).default('y'), // 仅 mode=axis 使用
  spread: z.number().min(0).max(2).default(0.5), // 相对装配最大包围盒边长 1/6 的比例
  stagger: z.number().min(0).max(1).default(0), // 0 = 同时，1 = 每个子件依次启动
  autoPlay: z.boolean().default(false), // 分享页进入后自动播放一次
  duration: z.number().min(0.2).max(10).default(1.2), // 播放一次用时（秒）
})
```

- 存盘时只写必要字段（或按现有 motion 习惯写完整对象，读取时由 Zod 补默认值），场景读取/保存/分享页统一通过 `readExplodeConfig(node)` 读取并校验。
- 不做“每子件自定义偏移”首期字段；同心/同轴等特殊情况用确定性 fallback 处理，之后可扩展 `childOverrides`。
- `spread` 用比例而不是米：场景内部单位是米、项目有机械 mm/cm 显示单位，比例不会因为单位切换/模型等比缩放而失真；位移基准为装配最大包围盒边长的 1/6，UI 显示为百分比（默认 50%，约等于 8.3% 边长），避免默认强度直接把零件推出视野。
- 节点可同时有 `motion` / 关键帧和 `explode`。拆解偏移叠加在节点基础变换之上；不修改基础 transform 和节点注册结构。若同一子节点已有 `position` 关键帧，位置关键帧与拆解偏移会叠加，Inspector 给出提示即可，不阻止保存。

场景示例：

```json
{
  "id": "n_modelRoot",
  "type": "group",
  "name": "减速机",
  "explode": { "mode": "radial", "axis": "y", "spread": 0.5 }
}
```

## 5. 算法（纯函数，放 `packages/scene/src/explode.ts`）

### 5.1 输入与包围盒

- 容器为 `C`，取它的**直接子节点**中参与渲染的 `group/mesh`（跳过 light/camera、隐藏节点、布尔运算被隐藏的操作数、不可见集合里的节点）。
- 每个直接子件 `i` 计算其整棵子树在容器局部空间的基础包围盒 `box_i`（含几何/修改器/模型网格，使用基础 transform，**不含** motion、关键帧、父级或自身的其它 explode 位移）。取 `center_i = box_i.getCenter()`。
- 装配包围盒 `B = union(box_1 … box_n)`，中心 `C0 = B.getCenter()`，最大边 `S = max(B.size.x, B.size.y, B.size.z)`；`S < 1e-6` 时 `S = 1`。没有子件或只有一个子件时可视为无效果（UI 仍允许开，但不产生偏移，方便后续增减子件）。
- 包围盒只在节点结构、基础 transform、几何/修改器、模型加载完成时重算；拖动进度只重算偏移，不每帧量 Box3。不能用运行时的 `Box3.setFromObject(运行中节点)`，否则 animation/motion 会让中心漂移。

### 5.2 位移公式

对每个子件设 `p = clamp(progress, 0, 1)`；需要错峰时用局部进度：

```text
rank_i = 场景顺序归一化（0 … 1）
q_i    = clamp(p * (1 + stagger) - rank_i * stagger, 0, 1)
amp_i  = spread * S * (1/6) * q_i
```

偏移 `offset_i` 表示在**容器局部空间**的平移：

- **radial**：`dir_i = normalize(center_i - C0)`，`offset_i = dir_i * amp_i`。
- **axis**：设轴向单位向量 `a`；`d_i = dot(center_i - C0, a)`，通常 `sign_i = d_i >= 0 ? 1 : -1`，`offset_i = a * sign_i * amp_i`。
- **退化 fallback**（必须确定性，保证每次打开视觉一致）：
  - radial 中 `|center_i - C0| < eps` 的子件（同心零件、同轴垫片、中心螺栓等）组成一组，按场景顺序沿配置的 `axis` 均匀错开，归一化位置 `(index + 1) / (n + 1) - 0.5`，位移量按 `2 * spread * S * offset` 映射；单件时给 `+axis` 方向一个小偏移或保持 0（推荐单件也沿 `+axis` 移动半个 `spread * S`，与相邻拆解视觉一致）。
  - axis 中 `|d_i| < eps` 的子件按场景顺序交替分到 `+a / -a`（奇数索引取 `+a`），避免全部堆在原平面。
- 播放动画时把时间线映射为 `p = smoothstep(t / duration)`，算法本身对 `progress` 保持线性；手动滑块拖到 0.5 就得到公式上的 0.5。
- 位移基准固定为 `S / 6`：默认 `spread = 0.5` 时完全拆解仅把整体尺寸拉开约 16.7%（径向/轴向一致），预览、分享与导出共用同一系数。

### 5.3 应用到子节点局部坐标

`offset_i` 在容器局部空间，但子节点自身可能有旋转、非等比缩放、非零基础位置。渲染时把偏移换算到子节点局部坐标，并加在子节点**基础变换外层 group 的内层**（与 motion 的包装结构一致，`ObjectRegistry` / 选中框 / gizmo 仍读基础 transform）：

```text
deltaLocal = inverse(child.rotation) * (offset_i / child.scale)   // 分量除法
innerGroup.position = deltaLocal
```

- 只平移，不旋转、不缩放子件本身；
- 子件是 group 时整棵子树刚性跟随；子件自己也有 `explode` 时，其内部再按同样规则产生第二层偏移，两者叠加；
- 负缩放/零缩放不支持（现有 schema 应已限制）；若子件 rotation/scale 运行时被关键帧改，需按当帧基础值换算。

## 6. 渲染与性能改造

### 6.1 编辑器

- 新增共享运行时组件/辅助（建议 `apps/web/components/scene/explode-node.tsx` 或在节点组件内接一个 context）：容器节点给每个直接子节点提供 `offsetLocal`，子节点在自己的外层 group 内、motion 包装层外（或按与 motion 一致的内层顺序）应用该偏移，确保基础 transform、gizmo、动效各自独立。
- `SceneNodeView` 读取 `readExplodeConfig(node)`；`useEditorPreviewStore` 新增 `explodeProgress`（默认 0）与可选 `explodePlaying`；预览滑动只改 store，不触发场景 dirty/撤销；
- 需要保证预览变化触发 R3F 重绘（store 变更或 `invalidate`），静止且进度不变时不持续渲染。

### 6.2 分享页

- `ViewerNode` 用同样的共享求值函数和 `explodeProgress` 状态渲染；新增控制条样式复用现有 share 动画/动效控制条（滑块 + 播放/暂停 + 减少动态效果提示）。
- `planShareMotion` 扩展：新增 `explode` 子树收集（`collectExplodeNodeIds(nodes)` 返回根与所有后代 mesh id），把 `explode` 子树并进 `renderMeshIds` 与 `excludedMeshIds`，让它退出静态合批、按层级渲染。
- **碰撞要单独处理**：`buildWalkWorld` 的 `excludeNodeIds` 不要包含仅因 `explode` 才动态的网格。漫游时拆解固定为 0，若把整栋建筑的 group 开了拆解，把它的墙从碰撞里排除会让房子穿模。建议 `ShareMotionPlan` 返回单独的 `renderMeshIds`（含 explode，用于渲染/合批）和 `walkExcludeMeshIds`（不含 explode，用于碰撞）。
- 播放循环单独用轻量 rAF/需求帧推进 `explodeProgress`，结束时停；`document.visibilityState` 隐藏时暂停；`reduced-motion` 下不自动播放。

### 6.3 静态合批 / 自动实例化

- `packages/scene/src/performance.ts`：`hasAncestorMotion` 以及节点的动效判断都纳入 `readExplodeConfig(parent)` / `readExplodeConfig(node)`，explode 子树的 mesh 一律不参与 `planEditorInstancing`；否则实例化矩阵在进度 0 烘焙后，拖进度不会动。
- 分享页同理，静态合批必须排除所有 explode 子树，不能只在有 motion 时才排除。

### 6.4 与现有功能的关系

- **motion / 关键帧**：都叠加在基础 transform 之上；现有 motion 的 center pivot 计算若用 `Box3.setFromObject` 要确认不受拆解偏移影响（建议拆解偏移不参与 motion center 的计算，反之 motion 位移也不影响 explode 的包围盒）。
- **自动门 / 漫游**：自动门保持优先；漫游不执行 explode；导览镜头不做自动缩放（相机仍按原配置）。后续可加“自动适配拆解后包围盒”，首期不做。
- **离屏封面/缩略图**：拆解按 0 渲染（装配态），与拆解前的渲染结果一致；不需要改 `RenderProfile`。
- **导出**：首期 GLB 导出保持装配静态姿态（与现有 motion 不导出动画的口径一致）；编辑器导出前可考虑提示“拆解效果仅用于展示，不会写入 GLB”。GLB 里的 `explode` 字段不会成为 three 对象，`buildSceneGroup` 无需改动；但 `migrate-v3` v3→v2 要删除 `node.explode` 并记录丢弃警告（与 `motion` 一致）。

### 6.5 版本兼容与发布

- `explode` 是 v3 的可选扩展字段，与上次新增 `motion` 同一策略；`toEditorBase` 保留扩展字段，schema-v3 需要登记 `explode`。
- 风险：旧客户端若用严格 schema 解析 v3，遇到未知的 `explode` 可能直接拒绝打开项目。发布顺序应先把 Web 编辑器/分享页和桌面端支持 `explode` 的版本发出去，再开放保存写 `explode`；或沿用版本门禁提示升级。若确认旧桌面端会 strict 拒绝未知字段且无法强制升级，则需要考虑升 schema 版本或在保存时按客户端版本剥离（需另行决定）。

## 7. UI 文案与 i18n

新增文案（中文/英文，并同步 `packages/shared/src/locales/web/*` 的语言包，沿用现有 share/motion key 的命名）：

- 属性块：`拆解` / `Explode`、`启用拆解`、`拆解方式`、`径向`、`轴向`、`轴向`、`拆解距离`、`预览进度`、`请选择包含子对象的组`、`仅移动直接子对象`、`与位置关键帧叠加` 等；
- 分享页：`拆解`、`播放拆解`、`暂停拆解`、`拆解进度`、`减少动态效果，已关闭自动播放`；
- 编辑器多选命令（若同批做）：`作为整体拆解`。

实际 key 集合在实现时按面板已有分组习惯定，避免连字符/驼峰混用。

## 8. 文件改动清单

新增：

- `packages/scene/src/explode.ts`：schema 读取、枚举、`evaluateExplodeOffsets`、`collectExplodeNodeIds`、包围盒/退化 fallback、单测；
- `apps/web/components/scene/explode-node.tsx`（名称可随实现调整）：编辑器/分享页共用的子节点偏移运行时与进度状态；
- 测试文件（scene 单测 + share 计划/编辑器渲染相关测试）。

修改：

- `packages/scene/src/schema-v3.ts`：`explodeSchema`、group/mesh 节点可选字段；
- `packages/scene/src/index.ts`：导出；
- `packages/scene/src/migrate-v3.ts`：v2 降级删除 `explode` 并记录 dropped warning；
- `packages/scene/src/performance.ts`：实例化排除 ancestor explode；
- `apps/web/components/editor/editor-canvas.tsx`：读取配置、包装子节点偏移、进度重绘；
- `apps/web/components/editor/inspector-panel.tsx`：拆解 `InspectorBlock`、预览滑块、冲突/不可用提示；
- `apps/web/components/editor/preview-settings.ts`：预览进度/播放状态；
- `apps/web/components/share/share-viewer.tsx`：拆解控件、播放/暂停、滑块、reduced-motion、漫游禁用；
- `apps/web/components/share/share-motion.ts`：collect explode 子树，拆分渲染排除与漫游碰撞排除；
- `apps/web/components/editor/editor-store.ts`（若做多选整体拆解）：带中心原点的分组命令；
- `packages/shared/src/web-messages.ts` 与 `packages/shared/src/locales/web/*`：中英文及现有语言包文案；
- `docs/proposals/snap3d-explode.md`：本方案；实现后更新状态与验收记录。

## 9. 分阶段实施

### M1：核心拆解（MVP）

- 数据层：`explodeSchema`、`readExplodeConfig`、v2 降级丢弃、单测；
- 算法层：径向/轴向、退化 fallback、直接子件 bbox（排除隐藏/灯/相机）、嵌套叠加、单位换算到子节点局部；
- 渲染层：编辑器预览 + 分享页滑块/播放；静态合批与实例化排除；漫游按 0 渲染且保留基础碰撞；
- Inspector 单组配置与预览滑块；i18n；现有场景零回归（无 `explode` 时输出不变）。
- 验收：
  - 一个 group 内 3–5 个 mesh：拖动预览 0→100%，各子件按径向/轴向对称分离，回到 0 完全复位；
  - 同轴零件 fallback 不重叠且每次打开一致；隐藏子件不参与中心计算；
  - 子件有旋转/非等比缩放、父组有缩放时，位移方向仍沿容器局部轴/径向，无拉伸；
  - 嵌套 group 拆解时整组刚性移动；子组自己也有拆解时叠乘；
  - 保存重载后配置保留、进度回到 0；分享页拖滑块与编辑器的进度 0/50/100 姿态一致；
  - 分享页动效/关键帧场景原行为不变；漫游不显示拆解；`reduced-motion` 不自动播放；
  - `pnpm typecheck`、scene 单测、分享页相关单测通过。

M1 实现记录（2026-12-23）：

- Schema/算法：`explodeSchema`、`readExplodeConfig`、`evaluateExplodeOffsets`、`collectExplodeNodeIds` 已落地；`stagger`/`autoPlay`/`duration` 已进 schema 与分享页运行时，Inspector 暂不暴露（归 M2）。
- 运行时：新增 `apps/web/components/scene/explode-node.tsx`（`ExplodeScope` 测量基础场景几何包围盒、context 下发偏移并换算到子节点局部）；编辑器与分享页共用。
- 反馈调整（2026-12-23）：预览拆解程度过大，位移幅度基准先降为装配最大边长的 1/4，随后按反馈进一步降为 1/6（默认 50% 约 8.3% 边长）；编辑器、分享页、视频与 GLB/glTF 导出共用同一 `evaluateExplodeOffsets`，同步生效。
- 编辑器：Inspector 新增拆解区块（开关、方式、轴向、距离、预览进度）；进度存 preview store，不写场景/撤销栈；节点切换或关闭时归零。
- 分享页：orbit 模式下显示拆解滑块与播放/暂停；`autoPlay` 仅自动播放一次且尊重 `reduced-motion`；切出 orbit、页面不可见时暂停；漫游/导览按进度 0 渲染。
- 合批/实例化：拆解节点及子树退出编辑器实例化与分享页静态合批；漫游碰撞仅排除动效/关键帧网格，拆解网格保留基础碰撞；自动门仍优先。
- i18n：15 个新 key 覆盖 zh-CN/en-US 与 12 个语言包。
- 验证：`@snap3d/scene`（含 explode/m4 单测）、`@snap3d/web`（share-motion）单测通过；scene/web/shared typecheck 与 lint 通过。未做浏览器截图验证；GLB 维持静态姿态（M3）。

### M2：体验完善

- 错峰 `stagger`、自动播放 `autoPlay`/时长（若 M1 未做全）、往复/循环选项；
- 多选「作为整体拆解」：`groupNodes(..., { origin: 'center' })` 收组并启用拆解，选区去重、只写顶层目标、一条 patch 一条撤销；
- 分享页拆解后自动适配相机/播放结束提示（可选）、进度在分享控制区持久到本次会话（不落库）；
- 性能：大装配（>100 直接子件）测量与阈值提示；必要时对包围盒按 revision 缓存。

M2 实现记录（2026-12-23）：

- 配置：`explodeSchema` 新增 `playback`（`once` / `loop` / `pingpong`，默认 `once`）；Inspector 补齐错峰、播放时长、播放方式、自动播放开关；`stagger`/`autoPlay`/`duration` 全量可编辑。
- 多选整体拆解：`groupNodes(ids, name, { origin: 'center', explode: true })` 以选区包围盒中心为新组原点并启用拆解；工具栏与命令面板新增「作为整体拆解」，只写顶层目标、单条历史可撤销。
- 分享页：播放支持单次 / 循环 / 往复；进度写入 `sessionStorage`（按分享 token 隔离，不落库），刷新后在本次会话内恢复且不覆盖为自动播放；页面不可见/切换模式暂停并保留方向。
- 性能与提示：拆解容器直接子件超过 100 个时 Inspector 显示提示；包围盒只随场景结构/基础变换重算，进度拖动不重复测量。
- 验证：scene explode/m4 单测、web editor-store/share-motion 单测、scene/web/shared typecheck 与相关 lint 通过。未做浏览器截图验证；可选的拆解后相机自动适配与播放结束提示未做。

### M3：导出与进阶（可选）

- GLB / 视频导出拆解动画：用同一 `evaluateExplodeOffsets` 采样，为直接子件生成 position 关键帧（0s 基础位置、duration 拆解位置），再由 `createAnimationClip` 写入；受 `ANIMATION_LIMITS`（200 轨道/20000 关键帧）限制，超限时提示或只导出静态姿态；
- 导出当前进度快照（“导出为拆解态模型”），或在导出面板选择 0 / 1 / 动画；
- 子件自定义偏移方向、按材质/组件过滤、拆解后自动 fit 相机、物理/碰撞忽略爆炸子件等，按实际反馈再定。

M3 实现记录（2026-12-23）：

- 导出核心：新增 `packages/scene/src/explode-export.ts`，复用基础 transform + 几何包围盒测量与 `evaluateExplodeOffsets`；支持静态装配态（进度 0）、静态拆解态（进度 1）与拆解动画（直接子件 position 轨道 0s 基础位置 → duration 拆解位置，错峰时生成启动/结束关键帧），动画由 `createAnimationClip` 生成独立 `Snap3D Explode` clip。
- 上限与降级：拆解动画与场景动画合计受 `ANIMATION_LIMITS`（200 轨道 / 20000 关键帧）约束；超限时跳过动画 clip、按静态装配姿态导出并给出 `explode_animation_limits_exceeded` 预检提示；非 GLB/glTF 选择动画时给出 `explode_animation_not_supported` 并按装配态导出。
- 导出面板：存在拆解容器时显示「拆解导出」选择（装配态 / 拆解态 / 拆解动画），GLB/glTF 默认拆解动画，其它格式默认装配态；同一选择同时作用于视频导出。
- 视频导出：`exportSceneVideo` 支持 `explodeMode`，逐帧按容器 duration 叠加 `evaluateExplodeOffsets` 偏移；先恢复基础位置再叠加关键帧与拆解偏移，避免累计漂移。
- i18n：6 个新 key（模式选项与两条预检提示）覆盖 zh-CN/en-US 与 12 个语言包。
- 验证：scene explode/m4 与 web 相关单测、scene/web/shared typecheck 与 lint 通过；未做浏览器截图/视频渲染实测。可选的子件自定义偏移、过滤、自动 fit 相机与碰撞忽略未做。

## 10. 待确认（建议默认）

1. **首期范围**：只做节点级直接子件拆解（导入模型根 group / 手动编组），不做单 mesh 内部连通块拆分、不做蒙皮智能拆分。建议采纳。
2. **分享页默认行为**：有 `explode` 配置才显示控件，初始进度 0，作者可开 `autoPlay` 自动播放一次，`reduced-motion` 下不自动播放。建议采纳。
3. **GLB 导出**：首期保持装配静态姿态，拆解动画导出放 M3；导出面板给出说明。建议采纳。
4. **旧客户端兼容**：确认当前桌面旧版本解析 v3 遇到未知字段的行为；若严格拒绝，需要把“先更新读取端再允许写入”作为发布硬前置，或改用版本号升级方案。建议按现有 motion 的兼容路径先核对再实施。
