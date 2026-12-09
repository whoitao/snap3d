# 多对象动效设置与同步方案

- 状态：待评审（方案，不含代码）
- 日期：2026-12-09
- 范围：Web 编辑器 Inspector、选择工具、编辑器 store、i18n
- 关联：`docs/proposals/snap3d-motion.md`（V2.2 动效 MVP）、`docs/snap3d-motion-path.md`
- 目标：选中多个对象时也能看到并编辑动效，且“同步”有明确、可预期的语义
- 非目标：关键帧时间线、共享动效引用/动效预设库、动效导出 GLB、每对象独立时钟

---

## 1. 结论

这不是数据模型缺失，而是 **Inspector 的多选分支没有渲染动效块**。

当前实现中：

- `motion` 是挂在每个 group / mesh 节点上的可选字段，批量写入不需要改 schema；
- 运行时每个节点各自求值，同一个 `motion` 配置 + 相同相位就是同步运动；
- `patchNodes(ids, updater)` 已经支持一次事务修改多个节点（单条撤销记录）；
- `groupNodes(ids, name)` 已经能把选中对象收进一个组，父节点动效天然带动全部子节点。

因此建议分两层交付：

1. **多选批量动效（默认同步）**：在多选 Inspector 里补一个和单选一致的动效块，类型/参数/相位统一写入，所有对象同时、同相位运动；每个对象绕自己的原点或中心旋转。
2. **“作为整体动效”快捷动作**：把选中对象收进一个组，用**一条**动效驱动整体。适合“绕共同中心旋转”“整体沿路径运动”这类真·同步，也让后续参数只改一处。

不做“多个节点共享一个 motion 对象”的引用模型：会让撤销、复制、素材实例化、分享页快照都变复杂，本期收益不足。

---

## 2. 现状核查（复现截图中的问题）

| 现象 | 代码依据 | 说明 |
| --- | --- | --- |
| 选中两个对象后动效块消失 | `inspector-panel.tsx` 单节点分支约 3583 行才有 `messages.editorMotion` 块；`MultiNodeInspector`（约 2133 行起）只渲染名称、可见/锁定、Transform、Snap、几何、材质 | 不是数据被清空，纯粹是 UI 没渲染 |
| 没有“多个对象同时设置”入口 | `MultiNodeInspector` 没有动效相关调用，也无 `readMotionConfig` 聚合 | 需要新增 |
| 每个对象还是一个动效 | `schema-v3.ts` 的 `groupNodeV3Schema` / `meshNodeV3Schema` 各自可选 `motion` | 批量写入即可，无需 schema 变更 |
| 同步是否可靠 | `motion.ts` 的 `evaluateMotion` 是纯函数，以本地累计时间为输入；`editor-canvas.tsx` 用全局 `motionPreview` 同时启停 | 同配置 + 同相位 → 同帧同姿态，不会漂移 |
| 旋转中心差异 | `MotionNode`：`pivot: 'origin'` 绕节点原点；`pivot: 'center'` 绕子树包围盒中心 | 多对象“各转各的”还是“绕共同中心”要明确区分 |
| 沿路径 | `PathMotionNode` 把**动效节点的直接子节点**作为行进单元 | 路径不能直接加在多个 mesh 上；必须有一个组承载 |

---

## 3. 语义设计：两种“同步”

### 3.1 方案 A：批量同参数（默认）

对每个选中节点写入同一份 `motion`（`phaseDeg` 相同）：

| 类型 | 多对象表现 |
| --- | --- |
| 旋转 `spin` | 每个对象绕**自己的**原点/包围盒中心转，角度完全一致，相对朝向不变 |
| 往复 `oscillate` | 每个对象沿各自局部轴同相位往返，像方阵一起平移 |
| 浮动 `float` | 各自沿局部 Y 同相位上下 |
| 呼吸 `pulse` | 各自缩放同相位 |
| 沿路径 `path` | **不适用**：路径驱动的是节点的子节点，mesh 没有子节点 |

适用：风扇叶片、成排齿轮、多个独立产品一起浮动。旋转中心仍是各自动效节点的原点，这是当前 `spin.pivot` 的定义，不改变。

### 3.2 方案 B：“作为整体动效”（建组）

选中 ≥2 个顶层节点 → 收进一个组（保留世界变换）→ 在组上挂一个 `motion`：

- 一个 `spin` + `pivot: 'center'`：整组绕**共同包围盒中心**旋转（类似公转）；
- 一个 `oscillate` / `float` / `pulse`：整组像一个刚体一起动；
- 一个 `path`：组内每个直接子节点沿同一条路径行进，链条/传送带语义。

这是严格意义的单一动效源：改速度、改相位只改一个节点，绝不出现“有一个忘改了”的不同步。

### 3.3 两层怎么配合

- 用户目标只是“一起动、节奏一致” → 方案 A 即可，不动层级；
- 用户目标是“绕同一个中心转”“沿路径走” → 方案 B；
- 方案 B 建组是**可逆**的，已有 `ungroupNode`，不会锁死场景结构。

---

## 4. 交互设计

### 4.1 多选 Inspector 的动效块

位置：`Transform` 之后、`SnapSettings` 之前，与单选面板保持一致。

```
[动效]                                    (开关)
  统一设置选中的 3 个对象；类型、参数、相位一致即为同步。
  [类型 v] [轴 v]
  [转速/幅度] [频率] [相位]
  [旋转中心 v]
  [ ] 预览动效
  [作为整体动效]  把选中对象收进一个组，用一条动效驱动整体
  沿路径需要一个组承载子节点；请先用「作为整体动效」。
```

状态规则：

| 状态 | 显示 | 编辑行为 |
| --- | --- | --- |
| 全部未启用 | 开关关，字段隐藏 | 打开开关：全部写入 `createDefaultMotion('spin')` |
| 全部启用且配置一致 | 正常值 | 修改即写全部，一次撤销 |
| 部分启用 | 开关 mixed（沿用 `TriStateCheck` 视觉） | 修改任一字段 = 给未启用的也写入同一配置（统一），并在 hint 里说明 |
| 配置不一致 | 数值字段显示 `editorMixedValue` 占位；类型/轴显示混合 | 修改某字段只覆盖该字段，其余字段保留各节点原值 |
| 选中包含 light/camera | 面板只对 group/mesh 生效，hint 标注“X 个对象不支持动效” | 不写入不支持节点 |

写入规则：

- 目标集合只取**顶层选中根**：若同时选中父组和其子节点，只改父组，避免父子动效叠加、位移翻倍；
- 类型切换用 `changeMotionType(node.motion, nextType)` 逐节点计算，保留仍适用的轴/相位/振幅/频率（与单选一致）；
- 数值拖动沿用 `NumberField` 的 `beginInteraction / endInteraction`，整段拖动合并为一条撤销；
- 开关一次性 `patchNodes`，单条撤销；
- 预览继续用全局 `motionPreview`，多选块不新增预览状态。

### 4.2 “作为整体动效”按钮

显示条件：选中 ≥2 个顶层 group/mesh，且未跨父子关系。

点击后：

1. 调 `groupNodes(ids, name)` 建组（默认名沿用 `editorNewGroup`）；
2. 组原点移到选中对象包围盒中心（见 5.2）；
3. 在组上启用 `spin`，`pivot: 'center'`（默认 30 RPM，可立即改）；
4. 选中新组，Inspector 自动显示单节点动效块。

如果用户后续想沿路径：单节点面板里的“按子节点拟合路径”直接可用（链条类要求 ≥3 个子节点；两个对象拟合闭合路径会退化，建议改用旋转/浮动）。

### 4.3 沿路径在多选下的处理

不在多选块里开放 `path` 类型，理由：`PathMotionNode` 只驱动直接子节点，挂在多个 mesh 上不会产生任何运动，属于“看起来能选、实际没效果”的坑。

多选块的类型下拉只列 `spin / oscillate / float / pulse`，并在路径相关 hint 里引导到“作为整体动效”。如果选中的恰好是同一个组的多个子节点，仍可先建组再拟合。

### 4.4 文案（新增 i18n key）

| key | zh-CN | en |
| --- | --- | --- |
| `editorMotionMultiHint` | 统一设置选中的对象；类型、参数、相位一致即为同步 | Applies to all selected objects; identical type, params and phase means synchronized |
| `editorMotionMakeGroup` | 作为整体动效 | Motion as one unit |
| `editorMotionMakeGroupHint` | 收进一个组，用一条动效驱动整体，可绕共同中心旋转 | Groups the selection and drives it with a single motion, e.g. orbit a shared center |
| `editorMotionPathMultiHint` | 「沿路径」需要一个组承载子节点，请先用「作为整体动效」 | Path motion needs a group; use “Motion as one unit” first |

混合值、开关、预览、64 节点提示全部复用现有 key。4 个新 key 需要补齐 12 个语言包（`packages/shared/src/locales/web/*`）与 `web-messages.ts` 的 zh/en 基础词典。

---

## 5. 技术方案

### 5.1 Inspector 复用

当前单选动效块是约 380 行内联 JSX，直接复制到多选会造成两套字段逻辑。建议：

1. 抽出 `MotionFields` 组件：入参 `motion`、`mixed`（字段级混合标记）、`displayFactor`、`projectType`、`onPatch(patch)`、`onTypeChange(type)`、`pathEnabled`；
2. 单选分支用 `MotionFields` + `patchNode`；
3. 多选分支用 `MotionFields` + `patchNodes` 聚合；
4. 动效开关与预览/提示留在各自块里。

多选聚合实现（示意）：

```ts
const motionTargets = nodes.filter((n) => n.type === 'group' || n.type === 'mesh')
const motions = motionTargets.map((n) => readMotionConfig(n))
const enabledCount = motions.filter(Boolean).length
const commonType = aggregateString(motions.map((m) => m?.type ?? 'none'))
const rpmValues = motions.flatMap((m) => (m?.type === 'spin' ? [m.rpm] : []))
const rpm = rpmValues.length ? aggregateNumber(rpmValues) : { value: 30, mixed: false }

const patchMotion = (build: (motion: MotionConfig | null) => MotionConfig) => {
  patchNodes(motionTargets.map((n) => n.id), (node) => ({
    ...node,
    motion: build(readMotionConfig(node)),
  }))
}
```

字段级 `mixed` 直接用 `aggregateNumber / aggregateString / aggregateBoolean` 的结果，与 Transform 多选一致。

### 5.2 建组原点

现有 `groupNodes` 把组节点放在世界原点、身份变换。对动效组有两个副作用：

- gizmo 移动/旋转组时绕世界原点，手感差；
- 单节点面板显示的组位置是 (0,0,0)，与视觉中心不符。

建议给 `groupNodes` 增加可选参数：

```ts
groupNodes(ids, name, options?: { origin?: 'world' | 'center' })
```

`center` 时：先建组，计算整组世界包围盒中心，把组的 `position` 设为中心，并把每个直接子节点的局部位置减去中心。默认仍为 `'world'`，不影响现有“编组”按钮和快捷键。只有“作为整体动效”传 `center`。

不改 `MotionNode` 的 pivot 计算：它本来就取子树包围盒中心，与组原点位置无关。

### 5.3 父子去重

`MultiNodeInspector` 内计算一次：

```ts
const selected = new Set(ids)
const isRoot = (node: SceneNode) => {
  let p = node.parentId
  while (p) { if (selected.has(p)) return false; p = getNode(scene, p)?.parentId ?? null }
  return true
}
```

只用 `isRoot` 的 group/mesh 作为批量写入目标；若存在被跳过的后代，hint 里补一句“已跳过 N 个位于选中父级下的对象”。

### 5.4 运行时/分享页

无需改动：

- 保存后每个节点各自带 `motion`，分享页 `collectMotionNodeIds` 仍正确排除静态合批；
- 同配置同相位由全局播放起点保证同步；`evaluateMotion` 纯函数无状态累积，除累计时间外无漂移源；
- 组动效时父节点动效带动全部后代，子节点原有动效仍可叠加（保留现状，不额外禁止）。

### 5.5 性能

- 沿用 `motionNodeCount > 64` 提示；多选批量启用可能瞬间超过阈值，提示需在写入后立即出现；
- 批量写入本身是 O(n) 的内存 map，一次 commit，没有额外渲染循环；
- 100+ 对象同时动效属于预期外用法，提示即可，不做硬限制。

---

## 6. 改动清单

| 文件 | 改动 |
| --- | --- |
| `apps/web/components/editor/inspector-panel.tsx` | 抽出 `MotionFields`；`MultiNodeInspector` 增加动效块、聚合、顶层过滤、建组按钮 |
| `apps/web/components/editor/editor-store.ts` | `groupNodes` 增加 `origin: 'center'` 选项（可选）；无新 patch API |
| `apps/web/components/editor/selection-tools.tsx` | 可选：增加“作为整体动效”命令（与 Inspector 按钮同一实现） |
| `packages/shared/src/web-messages.ts` | 4 个新 key（zh/en） |
| `packages/shared/src/locales/web/*.ts` | 12 个语言包补齐 4 个 key |
| `apps/web/app/globals.css` | 只在需要时加多选 hint/按钮的组合样式，优先复用现有 `field-hint`、`inspector-row` |
| 文档 | 本文件；实现后更新 `snap3d-motion.md` 的行为说明 |

不需要：数据库迁移、场景 schema 升级、后端接口、GLB 导出改动。

---

## 7. 分阶段实施与验收

### M1 多选批量动效（建议先做）

范围：`MotionFields` 抽取 + 多选动效块 + 顶层去重 + 混合态 + 4 个 i18n key。

验收：

- 选中 2 个 mesh，动效块出现，打开开关两者同时以 30 RPM 绕 y 轴转；
- 改转速，四舍五入后两者一致，预览同步，无相位差；
- 类型切到“浮动”，两者同相位上下，一次撤销可回退；
- 选中父组 + 子网格，只写父组，子网格无重复动效；
- 混合配置时数值为空占位，改某一项只覆盖该项；
- 沿路径不在多选类型中出现，hint 可见；
- 单选动效面板行为与现状完全一致（回归）。

### M2 “作为整体动效”与建组原点

范围：`groupNodes` 的 `origin: 'center'`、按钮、自动启用 `spin`（center pivot）。

验收：

- 选中 2 个对象点按钮：生成一个组并选中，组位置在对象包围盒中心；
- 旋转组动效时整组绕共同中心转，相对位置不变；
- 撤销一次回到编组前（编组与动效启用是否分两条撤销见下方决策点）；
- 解散组后对象世界位置不变。

### M3（可选）沿路径引导

在“作为整体动效”之后提供一步“拟合路径”入口，或仅靠单节点面板现有按钮。两个对象拟合闭合路径会退化，文案需提示。

---

## 8. 决策点（需确认）

1. **建组 + 启用动效是否合并为一条撤销？** 建议合并：用户点一次“作为整体动效”，撤销一次回到原状，符合直觉。实现上先 `groupNodes` 再 `patchNode` 会留下两条记录，需要 store 支持组合事务或在 `groupNodes` 内一次完成。
2. **部分启用时编辑字段是否自动补齐未启用对象？** 建议是（统一优先），hint 说明；若希望“只改已启用的”，需要字段禁用直到开关全开。
3. **多选块是否包含“沿路径”？** 建议不包含（见 4.3），用组承载。
4. **是否需要“相位递增”快捷项（错峰动画）？** 本期不做；用户可逐节点改 `phaseDeg`。后续可作为“阵列/错峰”独立特性。

---

## 9. 风险与备选

- **风险：字段混合态样式膨胀。** 复用现有 `aggregate*` 与 `NumberField` 的 `mixed` 能力，不新造控件。
- **风险：用户误以为“旋转中心”在多选下会共享。** hint 必须写明：批量模式下各绕自身中心；共享中心请用“作为整体动效”。
- **备选（更省事但不满足需求）：** 多选时只显示“请先编组”提示，不做批量编辑。实现约 10 行，但用户仍需先编组才能设置动效，与“同时添加动效”的目标相悖，不建议作为主方案。
- **远期：** 动效预设（保存一组参数复用）和共享引用（一个 motion 被多节点引用）可在 M1/M2 稳定后单独立项，不与本期耦合。
