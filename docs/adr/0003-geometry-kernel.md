# ADR-0003：几何内核与修改器求值

- **状态**：接受（带范围限制）
- **日期**：2026-12-15
- **关联计划**：M0-4；M2-1～M2-4
- **关联差距**：P0-6、P1-2

## 背景

M2 需要布尔（差/并/交）与倒角，M3 需要 Mirror/Array/Solidify/Subdivision。浏览器端不能依赖 Blender，必须选择：

- 几何内核：`manifold-3d`（WASM）还是 `three-bvh-csg`；
- 求值位置：React 组件、编辑器 store，还是 `packages/scene` 的场景构建层；
- 倒角：现成库还是自研/受限实现。

M0-4 在仓库外建立了独立 Spike（不把实验依赖引入生产），用 Node 22 + three 0.182 对四类布尔和导入网格做了基准。

## 决策

### 1. 求值位置：只在场景构建层求值

```text
scene node
  → base geometry（primitive/procedural/sweep/model）
  → modifiers[]（按顺序）
  → evaluated BufferGeometry（缓存）
  → material groups
  → 编辑器 / 分享页 / 缩略图 / GLB 导出
```

- 实现落在 `packages/scene/src/modifiers/`，由 `buildSceneGroup` 调用；
- 禁止在 React 组件或 Inspector 里单独做布尔；
- 导出必须复用同一求值结果，确保编辑器 = 分享页 = GLB。

### 2. 布尔：Manifold 优先，CSG 兜底，全部 Worker 化

| 输入 | 选择 |
| --- | --- |
| 两个干净的流形网格（图元、Manifold 输出） | `manifold-3d`：更快、输出面数更少 |
| 导入模型/非流形/Manifold 拒绝的网格 | `three-bvh-csg` 兜底；先补齐 `position/normal/uv` 属性 |
| 两者都失败 | 修改器进入 error 状态，回退上一层几何，UI 提示，不静默导出 |

- 布尔必须在 Worker 内执行；主线程只传 `Float32Array/Uint32Array`，避免 10k+ 面输入阻塞。
- 求值结果缓存键：`node.id + geometry hash + modifiers hash + operand evaluated hash + groupSlots/faceSlots hash`。
- 布尔操作数作为节点引用，操作数在渲染时隐藏；禁止自引用/循环；删除操作数时修改器进入 invalid。
- 布尔结果默认不保证 UV；材质投影为 `box` 时可用，`uv` 模式明确提示。

### 3. 倒角：M2 只做受控凸边倒角

Spike 结论：`manifold-3d` 与 `three-bvh-csg` 都**没有通用倒角 API**。Manifold 只有 `refine/simplify/smoothByNormals/hull`，不能替代 Blender 的 Bevel。

因此：

- M2 只承诺“流形网格的凸边倒角”：amount / segments / angle limit / clamp overlap；
- 不支持顶点多条边交汇的斜接、重叠钳制、任意非流形输入；
- 布尔结果的倒角失败时保留原边并提示，不产生破面；
- 通用倒角/编辑模式倒角归 M3，与可编辑网格一起做；
- 若 M2 无法在预算内稳定实现，降级为“盒子/凸多面体倒角 + 布尔结果提示”，不阻塞 M2 的布尔/UV/材质槽交付。

### 4. 数据上限与预算

- 布尔输入建议 ≤ 20k 三角面；超过时提示简化或拆件。
- 修改器最多 8 个/节点、布尔最多 4 个/节点；求值后三角面计入 `budget.ts`。
- 预览可使用低分段；导出使用最终分段。修改器错误不进入 GLB。

## Spike 结果

环境：Node 22.23.4，three 0.182.0，three-bvh-csg 0.0.19，manifold-3d 4.0.0。完整数据见
`docs/perf/m0-geometry-kernel-spike.json`，复现步骤见 `docs/perf/m0-geometry-kernel-spike.md`。

| 操作 | three-bvh-csg 中位耗时 | Manifold 中位耗时 | 输出三角面（CSG / Manifold） |
| --- | ---: | ---: | ---: |
| 立方体 − 圆柱 | 8.27 ms | **1.49 ms** | 722 / 272 |
| 立方体 ∪ 立方体 | 1.76 ms | **0.29 ms** | 51 / 12 |
| 立方体 ∩ 球（6k 面） | 27.15 ms | **3.58 ms** | 5106 / 1892 |
| 立方体 − 高分段圆柱 | 53.97 ms | **9.06 ms** | 2756 / 1040 |
| 球 − 导入盒子 | — | 6.93 ms | 2244 |

关键发现：

1. **Manifold 明显更快、面数更少**，适合图元和已清理的流形网格。
2. **Manifold 对输入拓扑非常严格**：10,800 面的分段 BoxGeometry 和 SphereGeometry 在按位置焊接后仍报
   `ManifoldError: Not manifold`；导入模型不能假设一定可用。
3. **three-bvh-csg 能处理部分非流形输入，但要求两个 Brush 属性一致**；缺少 UV 时会报
   `Attribute uv not available on geometry`。因此需要在求值前统一补齐 `position/normal/uv`。
4. **5k–10k 面的 CSG 单次约 32 ms**，必须 Worker 化；图元级 < 10 ms，可交互预览。
5. Manifold WASM 约 602 KB，初始化约 13.6 ms；npm 包解压约 841 KB，许可证 Apache-2.0；`three-bvh-csg` 解压约 1.42 MB，许可证 MIT。包体可接受，但需按需加载。
6. Node 22 单进程测得 RSS 从 54.4 MB 升到 77.5 MB（含 three/CSG/Manifold 模块与一次 CSG、一次 Manifold 求值）；浏览器 Worker 峰值需在 M2 复测。
7. 两者都没有倒角 API，D3 的“受控凸边倒角”是必要限制。

## 后果

**收益**：

- 性能路径明确：图元/流形用 Manifold，导入/异常用 CSG 兜底；
- 求值统一在场景构建层，避免编辑器/导出两套结果；
- 倒角范围提前收敛，避免 M2 被“Blender 级倒角”拖垮。

**代价**：

- 需要维护两套内核适配层与属性归一化；
- 必须 Worker 化，增加构建/调试复杂度；
- 任意导入网格的布尔仍可能失败，需要 UI 明确提示；
- 倒角能力在 M2 是不完整的，产品文案不能承诺“任意圆角”。

## 备选方案

| 方案 | 结论 |
| --- | --- |
| 只用 Manifold | 拒绝：导入模型大量非流形，失败率高 |
| 只用 three-bvh-csg | 拒绝：面数多、速度慢，5k+ 面体验差 |
| 引入 Blender/服务端几何 | 拒绝：部署与延迟不可接受 |
| M2 不做倒角，只做布尔 | 可作为降级方案，但产品外壳卖点不足；优先做受控凸边 |

## 验证方式

- M0-4：Spike 数据已落库；D1/D3 签字。
- M2-2：同一场景在编辑器/分享页/GLB 导出中三角面、包围盒、材质数一致。
- M2-3：立方体开孔、并集、交集；失败输入有错误态，不白屏。
- M2-4：2 mm 凸边倒角；不支持场景明确提示。
- 性能：10k 面输入布尔在 Worker 内完成，主线程不阻塞超过 1 帧。

## 后续动作

- M2 引入 `manifold-3d`/`three-bvh-csg` 时按需加载，记录包体与许可证。
- M3 做可编辑网格倒角时，复用本 ADR 的属性归一化与 Worker 协议。
- 发布前把“布尔/倒角失败”纳入导出预检。
