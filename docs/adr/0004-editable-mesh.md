# ADR-0004：可编辑网格数据模型

- **状态**：接受（带范围限制）
- **日期**：2026-12-15
- **关联计划**：M0-5；M3-1～M3-5
- **关联差距**：P1-1、P0-8

## 背景

M3 要让用户对导入模型做轻量修补（挤出、内插、倒角、合并、分离、细分），但 Snap3D 的节点几何是“参数 + 最终 BufferGeometry”，没有可编辑拓扑。若直接上完整半边网格/重拓扑，会牵动：

- 场景 Schema（几何不再是参数）；
- UV/法线/材质索引的往返；
- 撤销粒度；
- 导出/分享页/预算；
- 参数化对象的编辑语义。

M0-5 的目标是先用一个**最小原型**验证数据模型与转换边界，而不是提前实现 M3 的 UI。

## 决策

### 1. 使用显式 `EditableMesh` 中间表示

原型位于 `packages/scene/src/editable-mesh.ts`：

```ts
interface EditableMesh {
  positions: Float32Array   // 顶点 × 3
  indices: Uint32Array      // 三角面 × 3
  uvs: Float32Array | null  // 顶点 × 2
  normals: Float32Array | null
  faceSlots: Uint16Array | null // 三角面 → 材质槽
}
```

- 只存三角面；M3 的拓扑操作在此之上建立边邻接/半边；
- `faceSlots` 与 M2 的 `materialSlots`/`groupSlots` 对齐；
- 不在 M0 引入半边结构：先验证往返与配额，M3 再加邻接。

### 2. 转换必须无损往返

`editableMeshFromBufferGeometry` / `bufferGeometryFromEditableMesh` 必须保证：

- 索引/非索引几何都能转；
- `position/uv/normal` 数量与 itemSize 正确；
- `faceSlots` 能从 geometry groups 读取，并还原为连续 material groups；
- 空 UV/法线保持 null，不伪造属性；
- 超过 20k 三角面抛出 `EditableMeshLimitError`。

M0 原型测试已覆盖：BoxGeometry 往返、无索引几何、groups/faceSlots 往返、焊接、UV seam、20k 上限。

### 3. 焊接以“位置 + UV”为键

- 默认只合并位置与 UV 都相同的顶点；UV seam 上位置相同但 UV 不同的顶点保留两份，避免贴图错位。
- 合并重复点后丢弃退化三角形；`faceSlots` 随三角形保留。
- 跨 seam 强制合并必须由 M3 显式选择，并在 UI 提示 UV 会破坏。
- 法线不作为键：焊接后由 M3 重算法线/保留硬边策略。

### 4. 可编辑对象必须“转换”，参数化对象默认只读

M3 的编辑入口：

1. 选中一个 mesh（≤20k 三角面）；
2. 点击“转换为可编辑网格”，确认源参数将丢失；
3. 把当前 evaluated geometry 转成 `EditableMesh`，写入新的 `geometry.kind = 'custom'`；
4. 原参数快照保留在历史中，可撤销一次；UI 不再展示参数化字段。

禁止：

- 直接编辑 primitive/procedural 的参数几何而不转换；
- 多对象同时编辑；
- 在 M3 做 UV 展开/缝合、重拓扑、顶点组、形态键、骨骼权重。

### 5. 自定义几何写入 Schema（M3 实现）

```ts
type CustomGeometry = {
  kind: 'custom'
  positions: number[]
  indices: number[]
  uvs?: number[]
  normals?: number[]
  source?: { kind: 'primitive' | 'procedural' | 'sweep' | 'model'; label?: string }
}
```

- 数组直存 JSON，配合 20k 面/字节预算；压缩/量化不在 M3 做；
- 能力名为 `meshEdit`，由 ADR-0002 的能力协商保护；
- 导出直接构建 BufferGeometry，走同一 `buildSceneGroup`。

### 6. 撤销与性能

- 每次拓扑操作（挤出/内插/倒角/合并/分离/细分）提交一条事务历史；
- 连续拖拽参数只在提交时写一条；
- M3 出口测量 20k 面编辑的历史内存；超过阈值时再评估“操作日志 + 快照”；
- 编辑模式内不允许自动保存中间态。

## M0 原型验证结果

代码：`packages/scene/src/editable-mesh.ts`
测试：`packages/scene/src/editable-mesh.test.ts`（6 个用例，全部通过）

| 用例 | 结果 |
| --- | --- |
| BoxGeometry 往返（位置/索引/UV/法线） | 通过 |
| 无索引几何补索引 | 通过 |
| faceSlots 从 groups 读取并按连续槽还原 | 通过 |
| 位置+UV 相同的重复顶点合并 | 通过 |
| 位置相同但 UV 不同的 seam 顶点保留 | 通过 |
| 20k 三角面上限 | 通过（20,001 抛出 `EditableMeshLimitError`） |

## 后果

**收益**：

- 数据模型足够小，M3 可以在其上迭代拓扑操作；
- UV seam 保护规则提前明确，避免“合并点后贴图坏掉”；
- 20k 上限和“参数化转网格”语义提前定死，避免范围蔓延；
- `faceSlots` 与 M2 材质槽共用一套索引。

**代价**：

- 三角网格上的环切/倒角/UV 保持仍很难，M3 只能承诺修补子集；
- 数组直存 JSON 会增大场景体积，需要预算与后续压缩；
- 参数化对象转换后不可逆（只能撤销），用户需要明确确认。

## 备选方案

| 方案 | 结论 |
| --- | --- |
| 直接编辑 BufferGeometry，不建中间表示 | 拒绝：拓扑操作和撤销都不可控 |
| 引入完整半边网格库 | 暂缓：M3 先做三角面最小邻接，避免过度设计 |
| 保留参数化 + 编辑操作叠加 | 拒绝：参数与编辑结果冲突，无法稳定往返 |
| 自定义几何用二进制资源而非 JSON | M3 暂不做；先走 JSON + 预算 |

## 验证方式

- M0：上述 6 个单测通过；`pnpm --filter @snap3d/scene test` 全绿。
- M3-1：5k/20k 面导入模型转换往返；UV/材质索引不丢。
- M3-4：`custom` 几何保存/刷新/发布/GLB 一致；旧客户端被能力协商拦截。
- M3-5：面级材质分配后 groups 与 GLB 多材质正确。

## 后续动作

- M3 在 `EditableMesh` 上增加边邻接/半边与拓扑操作；不要修改本 ADR 的数据形状，除非新增 ADR。
- M3 的 `custom` 几何必须补配额、迁移、预算、导出测试。
- 若 20k 上限在实际导入中过于保守，用 benchmark 决定是否提高；不要凭感觉放宽。
