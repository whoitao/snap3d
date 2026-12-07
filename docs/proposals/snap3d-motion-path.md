# Snap3D 沿路径动效（path）方案

- 状态：方案评审中（未实现）
- 日期：2026-12-07
- 范围：场景 v3 契约、Web 编辑器、分享页运行时
- 前置：`docs/proposals/snap3d-motion.md`（节点级动效 MVP）
- 目标：在现有 loop 动效之上增加**通用的组级“沿路径行进”动效**，覆盖链条、同步带、传送带、履带、小火车/轨道车、缆车、流水线等场景；链条只是它的第一个预设
- 非目标：关键帧时间线、物理仿真、任意 3D 曲面路径、GLB 动画导出

---

## 1. 结论

当前动效只支持 4 种**单节点增量**类型（`spin` / `oscillate` / `float` / `pulse`），无法表达“一组构件沿闭合路径平移并随切线转向”，所以自行车链条（64 链节 + 64 链销）动不了。

建议新增**通用 `path`（沿路径）动效类型**，而不是 `chain` 专用类型：

- 一组子网格按弧长在路径上行进，速度用 m/s（物理单位），朝向跟随切线；
- 每个子节点的初始相位由**烘焙位置投影**自动得到，不需要给 128 个节点各写配置；
- 链条、同步带、传送带都是同一个类型的“预设工具”，schema 里只有 `path` 一个类型；
- 编辑器和分享页共用同一套纯函数求值；动效子树继续退出静态合批、不参与漫游碰撞；
- 旧客户端遇到未知动效类型**降级为静态**，不抬 v3 版本、不弹版本门。

相比“链条 + 滚动贴图”的特例方案，path 是一次性投入、后续所有“沿轨迹运动”的场景都能复用。

---

## 2. 现状核查

| 能力 | 当前状态 | 依据 |
| --- | --- | --- |
| 链条节点结构 | 128 个烘焙死的独立网格：`链条 1..64` + `链销 1..64`，是 `传动系统` 组的直接子节点 | 自行车项目 f20164cd rev57 |
| 链条环几何 | 牙盘 r≈0.101 @ 局部 (0,0)、飞轮 r≈0.042 @ (−0.5,0.025)、节距≈0.022 m、整环≈1.43 m | 同场景局部坐标 |
| 链速 | 曲柄 14 rpm → 链速 ≈ 0.148 m/s ≈ 6.6 节/秒 | 14/60 × 2π × 0.101 |
| 动效类型 | 只有单节点循环：`spin` / `oscillate` / `float` / `pulse` | `packages/scene/src/schema-v3.ts` `motionSchema` |
| 动效求值 | `evaluateMotion(config, t, center)` 返回单节点增量 | `packages/scene/src/motion.ts` |
| 渲染包装 | `MotionNode` 外层保留 base transform，inner group 每帧只写增量；一次 useFrame | `apps/web/components/scene/motion-node.tsx` |
| 子节点传播 | 父节点动效影响全部后代（`collectMotionNodeIds`） | 同文件 |
| 静态合批 | 动效子树退出 `OptimizedMeshLayer`，逐网格渲染 | `apps/web/components/share/share-motion.ts` |
| 漫游碰撞 | 动效子树整体不挡人 | `buildWalkWorld(..., excludeNodeIds)` |
| 编辑器帧循环 | 按需渲染，动效播放时靠 `invalidate()` 续帧 | `editor-canvas.tsx` + `MotionNode` |
| GLB / 缩略图 | 只取静态姿态 | `snap3d-motion.md` §10 |

结论：链路、合批排除、碰撞排除、暂停语义都已就绪，唯一缺口是**“一个组按路径驱动多个子节点”**这一种动效形态。

---

## 3. 目标与非目标

### 3.1 本期目标

- v3 新增 `motion.type = 'path'`：挂在 group（驱动全部 mesh 后代）或单个 mesh 上；
- 路径为平面路径：`xy`（竖直面，如链条）或 `xz`（地面，如传送带/轨道）；
- 闭合/开放两种模式；开放路径支持往返（pingpong）与单向截停（clamp）；
- 速度用 m/s（±5 上限），方向由符号表示；
- 子节点相位：默认按烘焙位置投影（`fromPosition`），可选均匀分布（`even`）；
- 朝向：跟随切线（保留子节点相对切线的初始偏转）或保持原朝向；
- 编辑器有“沿路径”动效面板 + 两个预设工具：**链条/同步带**（两圆+外公切线自动拟合）、**传送带/轨道**（从选中构件拟合路径）；
- 自行车链条一键转换为链条动效组（验收场景）；
- 分享页自动播放、暂停保留姿态、reduced-motion 暂停、后台标签暂停，语义与现有 loop 动效一致；
- 未知动效类型在旧客户端降级为静态渲染。

### 3.2 本期不做

- 手绘路径编辑器（推杆/贝塞尔手柄）——第二期；
- 任意 3D 路径/倾斜平面（如楼梯扶手）——第二期，用平面基向量扩展；
- 沿路径的加速度曲线、关键帧、事件点；
- 骨骼/蒙皮、物理、粒子；
- GLB/视频动画导出；
- 路径与路径之间的换乘（立交轨道）；
- 材质/贴图动效。

---

## 4. 方案总览

### 4.1 为什么是通用 path，而不是 chain

| 维度 | chain 专用 | 通用 path（本方案） |
| --- | --- | --- |
| 覆盖场景 | 链条、同步带 | 链条、同步带、传送带、履带、轨道车、缆车、流水线、扶手带…… |
| 路径来源 | 只能两圆+切线 | 任意平面点集（预设生成点集） |
| 编辑器 | 双圆参数 | 预设工具 + 数值路径 |
| 引擎 | 闭环采样专用 | 弧长参数化通用采样 |
| 后续扩展 | 每个特例加类型 | 加预设，不加类型 |

### 4.2 为什么不选滚动贴图（备选方案 B）

单网格皮带 + 滚动贴图实现快（1–1.5 天）、动画天然顺滑，但：

- 每个项目都要重做网格与 UV，不能复用；
- 近看没有立体链节，牙盘/飞轮啮合对不上；
- 属于渲染特例，沉淀不了能力。

保留为“只要远处效果”的降级选项，不作主线。

### 4.3 核心思路

- **数据层**：动效仍挂在节点 `motion` 字段上，新增一个判别类型 `path`；
- **计算层**：新增纯函数，输入“路径定义 + 时间 + 子节点烘焙姿态”，输出每个子节点的位置/朝向；
- **渲染层**：新增组级驱动组件，替代逐节点 `MotionNode`；编辑器与分享页共用；
- **兼容层**：motion 解析失败/未知类型时剥离该字段（静态渲染），其余字段保持严格。

---

## 5. 数据契约

### 5.1 字段位置

沿用 `packages/scene/src/schema-v3.ts` 的节点 `motion` 字段，group 与 mesh 都可挂：

- 挂在 **group**：组内全部 mesh 后代沿路径运动（沿用“父动效影响全部后代”的既有规则）；
- 挂在 **mesh**：单个构件沿路径运动（缆车吊厢、单个浮动件）。

约定：链条类场景需要把链节收进一个**专用组**（只含链条/链销），组上挂 path 动效。自行车项目通过编辑器工具自动重组。

### 5.2 Schema

```ts
const pathPointSchema = z.tuple([z.number().finite(), z.number().finite()])

export const pathMotionSchema = z.strictObject({
  type: z.literal('path'),
  /** xy：竖直面（链条、砂带机）；xz：地面（传送带、轨道）。 */
  plane: z.enum(['xy', 'xz']).default('xy'),
  mode: z.enum(['closed', 'open']).default('closed'),
  /** 路径控制点，组内局部坐标；2D（平面内 u/v），第三轴保持子节点自身数值。 */
  points: z.array(pathPointSchema).min(2).max(256),
  /** 曲线方式：spline 为 centripetal Catmull-Rom，polyline 为折线（带圆角阈值）。 */
  curve: z.enum(['spline', 'polyline']).default('spline'),
  /** 行进速度（m/s）；负值反向。 */
  speed: z.number().finite().min(-5).max(5).default(0.5),
  /** 开放路径两端的处理方式。 */
  loop: z.enum(['pingpong', 'clamp']).default('pingpong'),
  /** tangent：贴切线（保留初始相对偏转）；fixed：保持烘焙朝向。 */
  orientation: z.enum(['tangent', 'fixed']).default('tangent'),
  /** 子节点初始相位来源。 */
  offsetMode: z.enum(['fromPosition', 'even']).default('fromPosition'),
  phaseDeg: motionPhaseSchema,
})
```

`MOTION_TYPES` 增加 `'path'`；仍用 `z.discriminatedUnion('type', [...])`。

### 5.3 语义

- **坐标**：`points` 是动效节点（组/网格）内的局部坐标。`plane: 'xy'` 时点 `[u, v]` → `(x=u, y=v)`，z 保持子节点烘焙值；`plane: 'xz'` 时 → `(x=u, z=v)`，y 保持烘焙值。
- **相位**：
  - `fromPosition`：把子节点烘焙 local position 投影到路径上，得到初始弧长 `s0`（厘米级精度，链节误差 < 1 mm）；
  - `even`：按子节点在层级树中的顺序均匀分布（列车车厢）。
- **时间**：与 `MotionNode` 相同的本地累计时钟（暂停不跳相、delta 截断 0.1 s）。
- **位置**：每帧 `s = s0 ± speed × t`；闭合路径按总长取模，开放路径按 `loop` 往返或截停。
- **朝向**：`tangent` = 绕平面法线旋转到切线角，并**保留**子节点“烘焙朝向 − 初始切线角”的差值（链销、链板各自的相对朝向不乱）；`fixed` = 不改变朝向。
- **速度换算**：链条预设按“驱动节点 rpm × 牙盘半径”换算并写入 `speed`（14 rpm × 0.101 m → 0.148 m/s）。运行时不做节点绑定，避免和动效时钟耦合；驱动转速变更时由工具重新换算。
- **缩放**：不改。
- **与其它动效的关系**：同一节点只能有一个 `motion`；path 与 `autoDoor` 互斥时自动门优先（沿用现状）。

### 5.4 示例：自行车链条组

```json
{
  "id": "n_chaingroup01",
  "name": "链条",
  "type": "group",
  "parentId": "n_drive00001",
  "transform": { "position": [-0.03, 0.315, 0.056], "rotation": [0, 0, 0, 1], "scale": [1, 1, 1] },
  "motion": {
    "type": "path",
    "plane": "xy",
    "mode": "closed",
    "points": [[0.101, 0], [0.0995, 0.0175], "...", [-0.5, 0.067], "...", [-0.5, -0.017], "..."],
    "curve": "spline",
    "speed": 0.148,
    "orientation": "tangent",
    "offsetMode": "fromPosition",
    "phaseDeg": 0
  }
}
```

`points` 由工具从“牙盘圆心/半径 + 飞轮圆心/半径 + 外公切线”生成（每段圆 32 点），拟合后校验所有链节投影误差 < 1 mm。

### 5.5 兼容策略

- **写入严格、读取宽松**：新端保存时仍是 strict schema；读取时若某节点 `motion` 解析失败（含未知 `type`），**剥离 motion 并静态渲染**，其余字段照常严格校验。
  - 实现上：节点 schema 把 `motion` 放宽为未知值，场景加载/发布归一化阶段用 `motionSchema.safeParse` 逐节点校验并丢弃非法项，同时记录 warning。
- 不提升 `SCENE_V3_SCHEMA_VERSION`，旧客户端打开新场景表现为“链条静止”，而不是整页报错或版本门。
- v3 → v2 降级：删除动效（沿用现有迁移规则）。
- 发布快照、分享页、编辑器预览共享同一份数据，不需要数据库迁移。

---

## 6. 采样数学

纯函数放在 `packages/scene/src/motion-path.ts`，与 `motion.ts` 同级导出。

1. **路径构建**（一次预计算，按 config 记忆化）
   - `curve: 'spline'`：centripetal Catmull-Rom（α=0.5）穿过控制点；闭合时首尾相连，每段固定 16 细分；`polyline`：直接使用折线顶点（角点圆角由预设工具保证）。
   - 生成近似折线后计算**弧长表**（累积长度 + 1024 档等距采样 LUT）。
2. **采样**：给定弧长 `s`（对总长取模）→ 二分/插值得位置 `P(s)` 与切线 `T(s)`（相邻采样点差分）；`xy` 平面取 `atan2(ty, tx)`，`xz` 平面取同样极角（绕 Y 轴）。
3. **投影**：子节点烘焙位置 → 遍历 LUT 找最近采样点，再在相邻两段内二分细化，得到 `s0`。
4. **闭环连续性**：CR 曲线天然 C1，接缝切线误差 < 1e-3；开放 + pingpong 在端点反射时保持切线连续（速度反向）。
5. **精度目标**：链节环拟合误差 < 1 mm（32 点/圆 + 16 细分足够）。

接口草案：

```ts
interface PathSample { position: [number, number, number]; angle: number }

export function buildPath(config: PathMotionConfig): PathModel   // LUT、总长、平面基
export function samplePath(model: PathModel, distance: number): PathSample
export function projectOntoPath(model: PathModel, point: [number, number, number]): number
```

---

## 7. 运行时

### 7.1 驱动组件

新增 `apps/web/components/scene/path-motion-node.tsx`：

- 外壳与 `MotionNode` 相同：外层保留 base transform（gizmo/选择框不受影响）；
- 内部收集**直接子节点**（组模式下为组内 mesh 后代）的 ref 与烘焙 `position/quaternion`；
- 一次性构建 `PathModel` 与每个子节点 `s0`、初始偏转角；
- 单个 `useFrame` 统写全部子节点；播放时 `invalidate()` 续帧；
- 暂停：编辑器复位到烘焙姿态（`resetOnStop`），分享页停在当前姿态（与 `MotionNode` 一致）。

### 7.2 编辑器 / 分享页接入

- 编辑器画布与分享页 `<Canvas>` 的动效挂载点不变：`motionActive` / `motionPreview`、页面可见性、`prefers-reduced-motion` 全部复用。
- `collectMotionNodeIds` 不变：path 根节点标记后，子树 mesh 自动退出合批、自动忽略碰撞。

### 7.3 渲染开销与实例化兜底

- 链条 128 个网格将从合批中退出，变为逐网格渲染（draw call +128）。先按现状测量；若超过性能预算，P2 增加**同几何同材质子节点的 InstancedMesh 驱动**（每帧写 `instanceMatrix`，1 个 draw call/材质）。
- 顶点数不变；CPU 每帧约 128 次 position/quaternion 写入（≈0.2–0.3 ms）。

### 7.4 静态输出

- 缩略图、GLB、分享页封面：取动效第一帧姿态（与原 motion 一致），不导出动画。
- 漫游碰撞：动效子树已整体排除，链节不会产生隐形墙。

---

## 8. 编辑器设计

### 8.1 动效面板

`inspector-panel.tsx` 动效区新增类型“沿路径”：

| 字段 | 控件 | 说明 |
| --- | --- | --- |
| 平面 | 分段：XY / XZ | 链条 XY，地面类 XZ |
| 模式 | 分段：闭合 / 开放 | |
| 速度 | 数值（m/s，带符号） | 负值反向 |
| 相位 | 数值（°） | |
| 朝向 | 分段：贴切线 / 保持朝向 | |
| 相位来源 | 分段：按位置 / 均匀分布 | |
| 路径点 | 只读摘要（点数 + 包围尺寸） | 第一期不做逐点编辑 |

- 文案进 14 种语言（`packages/shared/src/web-messages.ts` + `locales/web/*`）。
- 动效数量提示（现有“超过 64 个”）：按**动效根节点**计数，链条组只算 1 个，避免 128 节点误报。

### 8.2 预设工具（体验关键）

1. **链条/同步带**
   - 入口：选中链节/链销 → “创建链条动效” ；或选中牙盘 + 飞轮两个节点；
   - 行为：自动建“链条”组（保持世界变换，可撤销）→ 读取两轮圆心/半径 → 生成两圆 + 外公切线路径点 → `offsetMode: fromPosition` → 速度按驱动节点（曲柄组）rpm 与牙盘半径换算 → 写入组动效；
   - 校验：所有链节投影误差 > 1 mm 时给出警告，允许手动调圆半径。
2. **传送带/轨道**
   - 入口：选中沿路径摆放的构件 + 两端点（或选择矩形/折线形状）；
   - 行为：生成折线/圆角路径，`offsetMode: even` 默认，`plane: xz`。

### 8.3 撤销与复制

- 重组、写动效、工具生成路径全部走现有 undo 栈；
- 复制动效节点：`motion` 随节点复制；`fromPosition` 依赖烘焙位置，复制后自动成立，无需重算。

---

## 9. 性能预算

| 项 | 预算 | 说明 |
| --- | --- | --- |
| 路径预计算 | < 1 ms / 次 | 1024 点 LUT；config 变化才重建 |
| 每帧 CPU | < 0.5 ms | 单组 128 子节点、单 useFrame |
| Draw call | 不超过基线 +128（无实例化） | 兜底：InstancedMesh 驱动 |
| 帧率 | 自行车场景 60 FPS 不下降 | 现有实测 60 FPS |

---

## 10. 测试计划

### 10.1 契约

- path 类型 save → load 保持；非法点/NaN/超长路径被拒绝；
- 未知 `motion.type` 读取时剥离并静态渲染，不阻塞整场景；
- v3 → v2 降级删除 motion。

### 10.2 计算（`motion-path.test.ts`）

- 闭合路径：`samplePath(L)` 与 `samplePath(0)` 一致（误差 < 1e-6）；
- 弧长单调、往返对称；`speed` 符号反转方向；
- 圆上控制点投影误差 < 1 mm；链节初始相位连续（相邻链节弧长差 ≈ 节距）；
- 切线角在接缝处连续；`even` 分布等距；
- `pingpong` 在端点反射后位置连续；
- 暂停/恢复不跳相（沿用累计时钟）。

### 10.3 集成/回归

- 自行车链条：与曲柄同速，无滑移、无跳节；
- 传送带 demo：XZ 平面、开放+pingpong；
- 分享页：播放/暂停、reduced-motion、后台标签、漫游碰撞不受影响；
- 合批排除正确；缩略图/GLB 静态姿态为第一帧；
- 编辑器撤销/复制；14 语言文案无 fallback。

---

## 11. 里程碑

| 阶段 | 内容 | 出口 | 估算 |
| --- | --- | --- | --- |
| P0 | 契约定稿、fixture（自行车链条 JSON、传送带样例） | 评审通过 | 0.5 天 |
| P1 | schema + `motion-path.ts` 采样/投影 + 单测 | 单测全绿 | 1 天 |
| P2 | `PathMotionNode` 驱动、编辑器/分享页接入、合批/碰撞/暂停、draw call 实测 | 自行车链条手动可动 | 1 天 |
| P3 | 动效面板、链条拟合与传送带工具、i18n 14 语言、undo | 编辑器可用 | 2 天 |
| P4 | 自行车正式转换、性能记录、回归、手册补章 | 验收通过 | 0.5–1 天 |

前置条件：先收口动效 MVP 的 M2–M5 与人工走查，避免 schema 并行冲突。

---

## 12. 文件影响面

| 区域 | 文件 |
| --- | --- |
| 契约 | `packages/scene/src/schema-v3.ts` |
| 采样数学 | 新增 `packages/scene/src/motion-path.ts` + `motion-path.test.ts` |
| 导出入口 | `packages/scene/src/index.ts` |
| 读取宽松化 | `packages/scene/src/migrate-v3.ts` / 场景归一化处 |
| 组驱动组件 | 新增 `apps/web/components/scene/path-motion-node.tsx` |
| 编辑器画布 | `apps/web/components/editor/editor-canvas.tsx` |
| 编辑器面板 | `apps/web/components/editor/inspector-panel.tsx`（动效区 + 类型） |
| 预设工具 | 新增 `apps/web/components/editor/motion-path-tools.ts`（拟合/重组） |
| 分享页 | `apps/web/components/share/share-viewer.tsx`、`share-motion.ts` |
| 动效计数 | `readMotionConfig` 使用处（限制提示按根节点） |
| 文案 | `packages/shared/src/web-messages.ts`、`locales/web/*` |
| 手册 | `docs/snap3d-manual.html` 与 `/docs` Markdown 双载体同步 |

数据库不变；场景 JSON 自承载。

---

## 13. 风险与待决问题

1. **曲线保真**：CR 曲线对圆弧的逼近误差需 < 1 mm；用密集控制点 + 单测兜底，不达标时链条预设切换为“圆弧+直线段精确构造”。
2. **Draw call 上升**：128 网格退出合批；先测量，超预算再上 InstancedMesh 驱动。
3. **旧端兼容**：必须落实“宽松读取”，否则新场景在旧构建上报错。
4. **编辑体验**：第一期不做手绘路径；复杂轨道先用工具生成点集，必要时提供 points 文本编辑。
5. **驱动同步**：不做运行时节点绑定；链条速度写入时按曲柄 rpm 换算，曲柄改转速需重新应用预设（提示文案说明）。
6. **平面限制**：楼梯扶手等倾斜路径第二期用“平面基向量（origin + u + v）”扩展，不影响本方案 schema 结构。

### 已定决策（按建议默认）

- 做通用 path：是；chain 只作预设。
- 平面支持 XY/XZ 两种：是；第三轴保持子节点数值。
- 速度单位 m/s：是；链条预设自动换算。
- 相位默认 `fromPosition`：是。
- 未知动效类型降级为静态：是（不抬 v3 版本）。

---

## 14. 状态

未开始。等待动效 MVP M2–M5 收口与人工走查后立项。
