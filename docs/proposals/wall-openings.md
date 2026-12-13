# 程序化墙体与洞口（Phase 2）方案

- 状态：2A/2B 核心已实现并随本次提交上线；自动窗框/玻璃、画墙工具待做
- 日期：2026-12-13
- 范围：Snap3D 编辑器 / 场景 v3 / 分享与 GLB 导出
- 关联：`docs/proposals/scene-save-protection.md`（保存保护，已实现未部署）

## 0. 结论摘要

Phase 2 新增一个 `wall` 程序化几何：**一个墙体节点 = 一个 mesh**，墙体尺寸和洞口（窗）作为参数保存在节点上，几何用 `THREE.Shape` 外形 + `THREE.Path` 洞口 + `ExtrudeGeometry` 一次挤出，不做 CSG，也不再把墙拆成多块。

这样用户改墙长、墙高、窗位置时只改一个节点，不会出现拼缝、重复面和“挪一块墙就要重拼整面墙”的问题。

建议把 Phase 2 拆成两段交付：

- **2A（先做）**：墙体 + 矩形窗洞。覆盖“手动拼有窗的墙太慢”这个核心痛点。
- **2B（后做）**：门洞、拱窗、自动窗框/玻璃、视口拖拽洞口。

门洞不能直接当成普通“洞”处理：`THREE.Shape` 的 hole 必须完全位于外轮廓内部，落地门洞会碰到墙底边，需要把门洞做成外轮廓上的缺口（notch），并同步改漫游碰撞。因此门洞放到 2B，避免 2A 的几何和碰撞同时变复杂。

## 1. 现状与问题

已核对当前代码：

- `packages/shared/src/content.ts` 的 `PROCEDURAL_SHAPES` 只有曲面、紧固件、齿轮、带轮、轴、型材、轴承等，没有墙体。
- `packages/scene/src/procedural.ts` 的 `createProceduralGeometryObject` 按 `shape` 分派，未知 shape 直接抛“未注册的程序化曲面”。
- 场景里没有 CSG/布尔运算依赖；墙只能：
  1. 用多个 `box` 手工拼出窗洞四周（慢、拼缝多、改尺寸要重拼）；
  2. 墙面贴一个窗框/玻璃，墙本身不真开洞（没有真实透光）；
  3. 导入外部 GLB 墙体（不可参数化编辑）。

Phase 1 的“组合墙/贴面窗”只能缓解，不能解决。Phase 2 要把“墙 + 窗洞”变成可参数化编辑的单一构件。

## 2. 目标与非目标

### 2.1 目标

1. 一个墙体节点内可配置：墙长、墙高、墙厚、若干窗洞。
2. 窗洞是真实几何洞口，能透光、投影、从室内看到室外。
3. 无拼缝；改参数只重建这一个 mesh。
4. 编辑器、分享页、缩略图、GLB 导出使用同一套几何，不出现“编辑器有洞、导出没洞”。
5. 场景仍为 v3，不新增数据库迁移。
6. 属性面板可增删洞口、改洞口位置和尺寸，支持撤销/重做、复制/粘贴。
7. 三角面估算、AABB、场景预算、缓存键都纳入墙体。

### 2.2 非目标

- 不做 CSG/布尔运算。
- 不做墙体自动连接、斜接、转角柱、墙端斜切。
- 不做多层材质（一面墙内外两种材质）；仍是一节点一材质。
- 2A 不做门洞、自动窗框/玻璃、视口拖拽洞口手柄。
- 不替代现有素材库里的窗框、玻璃、门模型；它们仍可作为子节点或独立节点摆放。
- 不改变项目单位体系；场景内部仍以米存储。

## 3. 方案总览

### 3.1 几何模型

墙体局部坐标：

- X = 墙长方向，范围 `[-width/2, width/2]`
- Y = 墙高方向，范围 `[-height/2, height/2]`
- Z = 墙厚方向，范围 `[-thickness/2, thickness/2]`

节点原点在墙体包围盒中心；`groundOffset = height / 2`，所以从地面插入时墙底正好落在 y=0。

生成步骤：

1. 用 `THREE.Shape` 画墙体正面外轮廓（矩形）。
2. 每个窗洞生成一个 `THREE.Path`，加入 `shape.holes`；路径方向与外轮廓相反。
3. `new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, steps: 1, curveSegments })`。
4. 沿 Z 平移 `-thickness/2`，让厚度以原点对称。
5. 自定义 UV（见 5.4）。
6. 计算包围盒/包围球，交给现有缓存和渲染流程。

### 3.2 为什么不用其他方案

| 方案 | 问题 |
| --- | --- |
| 多个 box 拼墙 | 拼缝、重复面、改尺寸要重拼；节点多，选中和移动麻烦 |
| CSG 布尔 | 需要引入 CSG 依赖，三角化不稳定，桌面上更重；当前项目没有 CSG 基础 |
| 导入 GLB | 不可参数化；窗位置改不了 |
| 贴面窗（假洞） | 不透光、没有真实洞口，室内外视线不对 |
| Shape + holes + Extrude | 单 mesh、无拼缝、三角面少、洞口可参数化；Three.js 原生支持 |

### 3.3 2A / 2B 范围

**2A：矩形窗洞**

- `wall` 几何 + `openings` 数组。
- 洞口 `kind` 只允许 `window`，`rect` 形状。
- 洞口必须完全位于墙体外轮廓内部：不能碰墙底、墙顶、左右端。
- 不走漫游门洞逻辑；墙的碰撞仍是一个 AABB，窗洞不影响行走（窗台通常高于人）。
- 属性面板数字编辑 + 增删洞口。

**2B：门洞、拱窗、自动窗框、视口编辑**

- 落地门洞：外轮廓底边缺口（notch），不是 hole。已完成。
- 拱窗/拱门：拱顶半圆按 `archSegments` 采样，`archSegments` 加入墙参数。已完成。
- 漫游碰撞按门洞切分，门洞可通行；窗洞仍整面阻挡。已完成。
- 视口洞口位置手柄：选中墙后拖动洞口中心。已完成（尺寸仍在属性面板编辑）。
- “在洞口生成窗框/玻璃”动作：生成子节点或独立节点，仍然一节点一材质。待做。
- 两点画墙工具。待做。

## 4. 数据契约

### 4.1 建议 schema

放在 `packages/shared/src/content.ts`，作为 `proceduralGeometrySchema` 的新分支：

```ts
export const wallOpeningSchema = z.strictObject({
  id: z.string().min(1).max(40),
  kind: z.enum(['window', 'door']).default('window'),
  shape: z.enum(['rect', 'arch']).default('rect'),
  x: z.number().finite(), // 洞口中心到墙左端的距离，米
  y: z.number().finite().min(0), // 洞口下沿到墙底的距离，米
  width: z.number().positive(),
  height: z.number().positive(),
})

export const wallParamsSchema = z.strictObject({
  width: z.number().positive().default(4),
  height: z.number().positive().default(3),
  thickness: z.number().positive().default(0.2),
  archSegments: z.number().int().min(4).max(64).default(16),
})

export const wallGeometrySchema = z.strictObject({
  kind: z.literal('procedural').default('procedural'),
  shape: z.literal('wall'),
  params: wallParamsSchema.default({ width: 4, height: 3, thickness: 0.2, archSegments: 16 }),
  openings: z.array(wallOpeningSchema).max(8).default([]),
})
```

2A 只接受 `kind: 'window'` 和 `shape: 'rect'`；schema 可以先保留字段，由 `superRefine` 在 2A 阶段拒绝 door/arch，2B 再放开。

### 4.2 字段语义

| 字段 | 含义 | 说明 |
| --- | --- | --- |
| `width` | 墙长 | 米，大于 0 |
| `height` | 墙高 | 米，大于 0 |
| `thickness` | 墙厚 | 米，大于 0 |
| `openings[].x` | 洞口中心距墙左端 | 用左端而不是墙中心，符合施工“从这头量过去”的习惯；生成时转成局部 `x - width/2` |
| `openings[].y` | 洞口下沿距墙底 | 窗台高；门为 0 |
| `openings[].width` | 洞口宽 | 米 |
| `openings[].height` | 洞口高 | 米；拱形时含拱高 |
| `openings[].kind` | 窗/门 | 2A 只允许 window；用于 UI 默认值和后续窗框 |
| `openings[].shape` | 矩形/拱形 | 2A 只允许 rect |
| `openings[].id` | 稳定标识 | React key、后续窗框映射；不是全局 ID |
| `archSegments` | 拱形曲线段数 | 2A 不生效；预览可减半 |

### 4.3 校验规则

墙体验证：

- `width >= 0.1`、`height >= 0.1`、`thickness >= 0.02`；建议 `thickness <= 1`。
- 洞口数量 ≤ 8。
- 每个洞口 `width >= 0.1`、`height >= 0.1`。
- 洞口必须完全在墙内：
  - `x - width/2 >= 0`
  - `x + width/2 <= wall.width`
  - `y >= 0`
  - `y + height <= wall.height`
- 2A 窗洞不能碰边界，建议留最小边距 `0.05m`，避免零面积侧壁和退化三角面。
- 任意两个洞口 AABB 不重叠，并留最小间距 `0.02m`（窗间墙垛）。
- 拱形：`height > opening.width / 2`，保证拱顶是半圆且不超过洞口总高。
- 门（2B）：`y = 0`，且 `height <= wall.height`，不做强制过梁；通高门洞允许，几何上把墙拆成左右片段（拱门额外保留拱肩）。
- 2B 门洞如果与窗洞重叠，同样拒绝。

校验分两层：

1. schema 负责结构、类型、正数、上限。
2. `superRefine` 负责“洞口在墙内、互不重叠、最小边距”等依赖墙尺寸的规则。

### 4.4 `openings` 为什么放在 geometry 顶层

如果放进 `params`，`params` 就必须从 `Record<string, number>` 变成混合对象，会波及：

- `scaleGeometryParams`
- `previewGeometryParams`
- `estimateTriangles`
- 属性面板对 `params` 的通用遍历
- 现有所有程序化曲面的参数类型

放在 geometry 顶层，`params` 继续是纯数字对象，只有墙分支多一个数组。代价是缩放和预览要单独处理，但影响面更小、类型更干净。

### 4.5 缩放与单位

现有 `scaleGeometryParams(shape, params, factor)` 只缩放注册表里 `valueType: 'length'` 的参数，不会处理顶层 `openings`。需要新增一个统一入口，例如：

```ts
export function scaleGeometryInstance(
  geometry: ProceduralGeometry,
  factor: number,
): ProceduralGeometry
```

内部：

- 调 `scaleGeometryParams` 缩放 `params`。
- 若 `shape === 'wall'`，把每个洞口的 `x / y / width / height` 同乘 `factor`。
- `archSegments`、`kind`、`shape`、`id` 不变。

`scene-factory.ts` 的素材/程序化几何实例化路径改为调用这个入口，避免以后再加结构字段时又漏缩放。

`unitScale` 语义不变：场景参数永远是米。由于当前 `interior` 项目 `unitScale = 1`，墙在空间布置项目里默认 4m 是合理的；`industrial`/`appliance` 的 `unitScale` 分别是 0.001/0.01，默认 4m 会被缩成 4mm/4cm，因此建议 2A 的墙体库入口**只在 `interior` 项目显示**，不要放进工业/家电项目。

## 5. 几何生成

### 5.1 文件与分派

建议：

- 新增 `packages/scene/src/geometry/wall.ts`，导出 `createWallGeometry(params, openings, options)`。
- `packages/scene/src/procedural.ts` 的 switch 增加 `case 'wall'`，调用上面的 builder。
- 共享入口仍是 `createGeometryObject`，编辑器、分享页、缩略图、GLB 全部走同一条路径。

不要把墙体做成 `box` 的特例，也不要让分享页单独实现一份；否则四端会漂移。

### 5.2 外轮廓与窗洞

矩形墙体正面：

```
(-W/2, -H/2) -> (W/2, -H/2) -> (W/2, H/2) -> (-W/2, H/2) -> close
```

窗洞路径（局部坐标）：

```
left   = (opening.x - opening.width/2) - W/2
right  = (opening.x + opening.width/2) - W/2
bottom = opening.y - H/2
top    = (opening.y + opening.height) - H/2
```

按 `moveTo(left, bottom) -> lineTo(right, bottom) -> lineTo(right, top) -> lineTo(left, top) -> close` 构造 `THREE.Path`，加入 `shape.holes`。

注意：

- hole 路径方向必须与外轮廓相反；Three.js 的三角化对方向敏感，必须用单测覆盖。
- 洞口不能碰外轮廓，否则不是 hole，会三角化失败或产生自交。这就是 2A 要求最小边距的原因。
- 多个窗洞各自一个 hole；`ExtrudeGeometry` 会一次性处理。

### 5.3 挤出与法线

```ts
const geometry = new THREE.ExtrudeGeometry(shape, {
  depth: thickness,
  bevelEnabled: false,
  steps: 1,
  curveSegments: archSegments,
})
geometry.translate(0, 0, -thickness / 2)
```

- 不启用 bevel，避免窗洞边缘出现圆角和不必要的三角面。
- 不合并其他节点；墙就是一个 mesh。
- `ExtrudeGeometry` 自带前后盖和洞口侧壁；检查法线方向和 `material.side`，默认 `FrontSide` 即可，墙是封闭实体。
- 如果发现盖面法线朝内，用 `geometry.computeVertexNormals()` 或对索引做一次方向修正；以单测/实机为准，不靠猜。

### 5.4 UV

首版不做世界坐标 UV，保持与 `BoxGeometry` 一致的“整面 0..1”行为：

- 前后大面：`u = (x + W/2) / W`，`v = (y + H/2) / H`。
- 洞口侧壁：`u = (z + T/2) / T`，`v = (y + H/2) / H`，或按洞口周长展开；实现时选一种并写死，避免每个面拉伸不一致。
- 材质平铺仍由现有 texture repeat/offset 控制。

已知限制：长墙上的砖纹会被整面拉伸。后续可以加 `uvScale` 或“按米平铺”参数，但不放进 2A。

### 5.5 三角面估算

场景预算和素材指标都依赖 `estimateTriangles`。矩形墙 + n 个矩形窗洞的保守估算：

```
V = 4 + 4n          // 外轮廓 4 + 每个洞 4
H = n               // 洞数
capTriangles = 2 * (V + 2H - 2)
sideTriangles = 2 * V
total = capTriangles + sideTriangles
      = 12 + 20n
```

- 无洞：12 个三角面。
- 1 个窗：32。
- 2 个窗：52。
- 8 个窗：172。

拱形洞按 `archSegments` 增加顶点，估算时把每个拱洞的顶点数按 `archSegments + 3` 计，再套同一公式；宁可略高，不要低报导致预算超限。

`previewGeometryParams` 对墙没有 length 参数可缩，2B 拱形时把 `archSegments` 减半即可。缓存键要包含 `openings`，现有 `normalizeGeometryKey` 会递归排序对象键，数组顺序也会保留；洞口顺序变化会产生不同 key，这是可接受的（同一面墙的洞口顺序不影响外观，但会影响缓存命中；UI 增删后重建一次即可）。

### 5.6 AABB / support

`packages/shared/src/asset-metrics.ts` 的 `proceduralSupport` 增加 wall：

```ts
(width / 2) * Math.abs(d[0]) +
(height / 2) * Math.abs(d[1]) +
(thickness / 2) * Math.abs(d[2])
```

洞口不改变外包围盒；即使有门洞，AABB 仍是整面墙。不要为了洞口去缩小 AABB，否则选中框和阴影范围会不对。

### 5.7 缓存与重建

- 几何缓存 key 由 shape + params + openings 生成。
- 只有属性面板提交、撤销/重做、复制粘贴等场景变更才重建；渲染循环里不重建。
- 墙体几何释放交给现有缓存引用计数，不新增手动 dispose。
- 分享页/缩略图/GLB 导出复用同一个缓存/构建入口；如果导出路径不走缓存，也必须走同一个 builder。

## 6. 编辑器交互

### 6.1 素材库入口

- 在程序化几何/曲面列表增加“墙体”，描述写清楚“带窗洞的参数化墙体”。
- 2A 仅在 `interior` 项目显示；`industrial`、`appliance`、`basic` 不显示，避免单位缩放把 4m 墙变成 4mm。
- 点击后按当前放置点插入默认墙：4m × 3m × 0.2m，无洞口，底面落地。
- 后续 2B 可增加“画墙”工具（两点拉墙），但 2A 不做。

### 6.2 属性面板

几何区块增加墙体的专用表单：

- 墙长 / 墙高 / 墙厚：复用 `NumberField`，单位显示跟随项目显示单位，内部仍存米。
- 洞口区块：
  - 空状态：“暂无洞口，添加窗洞后在墙上开洞。”
  - “添加窗洞”按钮：默认 `x = width/2`、`y = 0.9`、`1.2 × 1.2`，自动选一个不重叠的位置；如果放不下，提示先加宽墙或删洞。
  - 每个洞口一行/一张紧凑卡片：类型（窗）、距左端、窗台高、宽、高、删除。
  - 2B 再加：门/窗切换、矩形/拱形、拱高说明。
  - 使用现有 `InspectorBlock` 作为可折叠容器；不要新造一套面板样式。
- 校验错误就地显示在对应字段下方或行内，不要只弹 toast。
- 改墙长/墙高导致洞口越界时，建议**阻止提交并提示**，不要静默缩放洞口；用户明确删改洞口后再改墙尺寸。这样不会出现“我只是把墙缩短 20cm，窗自己变小了”的意外。
- 所有增删改都走 editor-store 命令，保证一次操作一个 undo 步。

### 6.3 复制、粘贴、撤销、重做

- 墙体几何是纯 JSON，现有复制/粘贴会自然带上 `openings`。
- 洞口 id 在粘贴时重新生成，避免同一场景内重复；渲染不依赖全局唯一，但后续窗框映射需要唯一。
- 撤销/重做恢复整个 `openings` 数组，不做逐洞口 diff。

### 6.4 多语言

新增 key 至少包括：

- `editorSurfaceWall`
- `editorSurfaceWallDesc`
- `editorWallWidth`
- `editorWallHeight`
- `editorWallThickness`
- `editorWallOpenings`
- `editorWallAddWindow`
- `editorWallOpeningOffset`
- `editorWallOpeningSill`
- `editorWallOpeningWidth`
- `editorWallOpeningHeight`
- `editorWallOpeningDelete`
- `editorWallOpeningEmpty`
- `editorWallOpeningOutOfBounds`
- `editorWallOpeningOverlap`
- `editorWallOpeningLimit`
- `editorWallOpeningMinGap`
- `editorWallOpeningArch`
- `editorWallAddDoor`（2B 先占位或到时再加）

按当前规则同步 14 种语言：`packages/shared/src/locales/web` 的 12 个包 + `web-messages.ts` 里的 zh-CN/en-US。不要只写英文占位；新增 key 必须每个语言都有译文。

## 7. 运行时集成

### 7.1 渲染

- `buildSceneGroup` 通过 `createGeometryObject` 拿到墙体 mesh，正常应用 transform、可见性、阴影。
- 窗口洞口自然透光：阴影贴图会按实际几何遮挡，不需要额外“剪影”逻辑。
- 墙是单材质，前后大面和洞口侧壁共用；如果用户要内外不同材质，2B/后续再考虑材质组或拆节点。

### 7.2 分享页、缩略图、GLB

- 分享页和缩略图使用同一套 `packages/scene` 构建代码，只需要保证 wall 分支注册。
- GLB 导出走 `buildSceneGroup`；墙体是普通 mesh，`ExtrudeGeometry` 可直接导出。
- 导出前检查 `groundOffset` 和节点变换，确保墙底不悬空。
- 不把窗框/玻璃自动写进墙体 mesh；它们是独立节点/子节点，导出时正常带出。

### 7.3 场景预算

- `estimateTriangles` 返回 `12 + 20n`（拱形按段数增加）。
- `unknownGeometry` 不应把 wall 算作未知；否则带墙场景会被预算误判。
- 8 个洞最多约 172 个三角面，远低于预算，不是性能瓶颈。

### 7.4 漫游碰撞

2A：

- 墙仍按整体 AABB 做碰撞；窗洞在窗台以上，不影响行走，符合预期。
- 不要在 2A 给窗洞做“可穿过”碰撞，否则人会从窗户走出去。

2B 门洞：

- 先把墙的碰撞体按门洞切成若干段（左右墙垛 + 门上方过梁不参与地面碰撞），或者给碰撞系统增加“带洞口的墙”类型。
- 门洞区域允许通过，门框/门扇如果作为独立节点，再按各自 AABB 处理。
- 需要新增碰撞单测：人能从门洞穿过，不能从窗洞穿过，门洞两侧墙垛仍然阻挡。

## 8. 兼容性与发布

### 8.1 场景 schema

- `wall` 是 v3 程序化几何的新分支，属于**加法变更**，不需要数据库迁移。
- 老场景没有 `openings` 时默认 `[]`，打开后就是一面实墙。
- 顶层 `sceneV3Schema` 是 `strictObject`，不要为了这个功能新增未知顶层字段（如 `features`），否则老客户端解析会失败。

### 8.2 老客户端

风险：老版本桌面端不认识 `shape: 'wall'`，打开含墙项目时会在场景解析阶段报错或白屏。

建议：

1. Web 与 API 同批部署，Web 端不存在版本差。
2. 桌面端先发一个支持 wall 的版本，再在素材库放开墙体入口；老桌面端不显示入口。
3. 如果桌面端已有最低版本/强制更新机制，复用它在打开项目前拦截；如果没有，需要先确认桌面端是否上报版本号，再决定服务端是否按版本拒绝加载。
4. 在最低版本机制落地前，含墙项目只在 Web 端编辑/分享；不要承诺老桌面端可打开。
5. 旧场景不受影响；不要为了兼容老客户端把墙降级成多个 box，否则又回到拼缝问题。

### 8.3 功能开关

建议加一个代码级开关（环境变量或项目类型能力），按顺序放开：

1. 内部/开发环境。
2. 生产 Web，仅 `interior` 项目。
3. 桌面端新版本。
4. 全量。

开关只控制“素材库入口”和“属性面板墙体分支”；已经含墙的场景仍要能正常渲染，避免关开关导致项目打不开。

## 9. 测试与验收

### 9.1 单元测试

- schema：
  - 默认墙 4×3×0.2，`openings=[]`。
  - 接受合法窗洞。
  - 拒绝越界、重叠、数量超限、负尺寸、2A 的 door/arch。
- 几何：
  - 无洞墙的包围盒正好是 `width × height × thickness`。
  - 1 个窗洞的三角面数不超过估算值，且实际有洞（可用射线或三角形数量断言）。
  - 多个窗洞不互相吞并。
  - 窗洞路径方向正确，三角化不报错。
  - `groundOffset = height / 2`。
- 缩放：
  - `scaleGeometryInstance` 同时缩放墙参数和洞口。
  - `archSegments`、`id`、`kind` 不变。
- 缓存：
  - 改洞口位置产生不同 key；改材质不产生几何 key 变化。
- 指标/预算：
  - `estimateTriangles` 随洞口数增长。
  - support 与 AABB 不受洞口影响。
- 旧场景：
  - 没有 `openings` 的 wall 仍能解析。
- GLB：
  - 导出包含墙体 mesh，节点变换正确。

### 9.2 手工/集成验收

在 `interior` 项目：

1. 插入默认墙，确认底面落地、无拼缝。
2. 改成 6m × 3m × 0.24m。
3. 加 3 个 1.2m × 1.4m 窗，窗台 0.9m，分别放在 x=1.2/3.0/4.8。
4. 旋转 90°、移动、缩放节点，确认洞口跟随。
5. 给墙贴砖/涂料材质，确认 UV 可接受、洞口侧壁没有明显拉伸。
6. 保存、刷新、重新打开，确认参数和洞口完整。
7. 分享页打开，确认洞口透光、阴影正确。
8. 重新生成缩略图，确认有洞。
9. 导出 GLB，用外部查看器确认洞口存在。
10. 撤销/重做增删洞口，确认一步一回。
11. 复制墙体，确认洞口复制且 id 不冲突。
12. 老场景（无墙）打开、保存、分享无回归。

2B 额外验收：

- 落地门洞能透光、能在漫游中穿过。
- 窗洞不能穿过。
- 拱窗/拱门曲线平滑，三角面不爆。
- 自动窗框/玻璃尺寸贴合洞口。

## 10. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| 老桌面端不认识 wall | 打开项目失败 | 先发桌面版，再做最低版本拦截；未覆盖前仅 Web |
| 洞口碰边导致三角化失败 | 墙体不显示/破面 | schema + superRefine 强制最小边距；几何层再兜底 |
| 拱形路径方向错 | 洞被填死或外轮廓翻转 | 单测 + 实机检查；方向不对就反转 Path |
| UV 拉伸 | 长墙砖纹变形 | 2A 接受；后续加 uvScale/按米平铺 |
| 墙体缩放后洞口越界 | 数据非法 | 阻止提交并提示，不静默缩放 |
| 单位缩放 | 工业项目里墙变成 4mm | 2A 仅在 interior 显示；缩放入口统一处理 openings |
| 门洞碰撞 | 人穿墙/被门洞挡住 | 2B 单独做洞口感知碰撞 + 单测 |
| 三角面估算偏低 | 场景预算超限 | 用保守公式；单测对比实际三角形数 |
| 单材质限制 | 内外墙不能分别贴材质 | 2A 接受；需要时拆两个墙节点或后续材质组 |
| 多语言漏翻 | UI 英文占位 | 新增 key 按 14 语言清单核对，CI/脚本检查 |

## 11. 工作拆分

### 2A（建议先交付）

1. **契约与注册表**：wall schema、openings、校验、注册表元数据、默认值、三角面估算、support。
2. **几何核心**：wall builder、Extrude、UV、groundOffset、缓存键、单测。
3. **实例化与缩放**：`scaleGeometryInstance`、scene-factory 接入、复制粘贴。
4. **编辑器 UI**：素材库入口（仅 interior）、属性面板墙体表单、洞口增删改、撤销/重做、校验提示。
5. **多语言**：14 语言 key。
6. **导出/分享/缩略图/预算**：确认同一 builder，补集成测试。
7. **发布**：Web 先开；桌面端版本确认后再放量。

### 2B（后续）

1. 门洞 notch 外轮廓；通高门洞拆片段 + 拱肩补齐。
2. 拱形洞口 + 曲线段参数。
3. 门洞感知的漫游碰撞。
4. 自动窗框/玻璃生成（独立节点/子节点）。
5. 视口洞口选中与拖拽手柄。
6. 画墙工具（两点拉墙）。

## 12. 待确认决策（附建议）

1. **2A 是否只做窗、不做门？**
   建议是。门洞涉及外轮廓缺口和碰撞，放到 2B 更稳。

2. **`openings` 放顶层还是 `params`？**
   建议顶层。代价是缩放/预览要单独处理，但保住了现有 `params: Record<string, number>` 的类型稳定性。

3. **`x` 用“距左端”还是“距墙中心”？**
   建议距左端。施工和摆放更直观；生成时再转局部坐标。

4. **墙是否只在 interior 项目出现？**
   建议 2A 是。工业/家电的 `unitScale` 会把默认 4m 缩成 4mm/4cm，体验不对；等有“按项目单位给默认值”的机制再放开。

5. **2A 是否支持拱窗？**
   建议不。矩形窗已经覆盖核心痛点；拱窗放到 2B，避免曲线方向和 UV 一起增加风险。

6. **窗框/玻璃是否自动生成？**
   建议 2B。2A 先把“真洞”做对，窗框继续用现有素材/组合资产，避免一次引入参数化框料系统。

7. **老桌面端如何处理？**
   建议先确认桌面端是否上报版本、是否已有最低版本拦截；没有就先用 Web-only 发布，不要假设老客户端能安全打开含墙项目。

8. **墙长/墙高缩小导致洞口越界时怎么办？**
   建议阻止提交并提示，不静默缩小洞口；用户先调整/删除洞口，再改墙尺寸。

## 13. 验收标准（2A）

- 一个墙体节点即可完成“6m 墙 + 3 个窗洞”，不需要任何辅助 box。
- 洞口真实透光，分享页、缩略图、GLB 与编辑器一致。
- 墙体和洞口在保存/刷新/撤销/复制后数据完整。
- 三角面估算覆盖实际值，场景预算不误报。
- 老场景无回归；老桌面端风险有明确发布 gate。
- 14 语言无新增英文占位。

---

本方案只描述设计与实施边界，未修改任何代码。
