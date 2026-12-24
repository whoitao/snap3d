# 通用裁剪修改器（Clip Modifier）

## 背景

大教堂项目中，八面锥屋顶的底部溢出了东/西三角墙。方案 A（缩小圆锥半径 6 → 4.2）会改变尖顶比例导致失真；方案 B（布尔求交 + 盒体）依赖 CSG 封盖，面数与拓扑更重；因此采用方案 C：新增通用的非破坏裁剪修改器，用操作数网格的包围盒作为裁剪体，按三角面切分几何，只保留盒内或盒外部分，且不生成封盖面。

## 方案

### Schema

- `modifierSchema` 新增 `clip`：
  - `id`：修改器 ID（与现有修改器共用规则）
  - `type: 'clip'`
  - `enabled`
  - `keep: 'inside' | 'outside'`，默认 `inside`
  - `operandNodeId`：裁剪体来源网格
- `MODIFIER_LIMITS.clipPerMesh = 4`，与 `booleanPerMesh` 一致；每个网格总修改器上限仍为 8。
- `refineModifierGraph` 将 `boolean` / `clip` 统一按操作数边校验：拒绝自引用、缺失操作数、循环引用、重复 ID 与数量超限。
- 操作数节点保留在层级中，但参与 `collectBooleanOperandIds` / `collectModifierOperandIds` 后从渲染、导出、实例化、预算中排除。

### 几何求值

`clipGeometry(geometry, bounds, relative, keep)`：

1. 裁剪体为操作数网格在操作数局部空间的 AABB，经 `relative = targetWorld⁻¹ × operandWorld` 映射到目标局部空间。
2. 对 `relative⁻¹` 取行向量构造 6 个半空间平面，因此支持旋转、非均匀缩放、负缩放及层级组合产生的错切；奇异矩阵或无效包围盒返回失败。
3. `inside`：依次用 6 个平面对每个三角面做 Sutherland–Hodgman 裁剪；`outside`：拆成 6 个互不重叠的“违反平面 i 且满足平面 0..i-1”区域分别裁剪，避免盒外角部重复。
4. 保留/线性插值法线与 UV；不新增封盖面，退化三角面被过滤。
5. 结果为空时返回空几何，不抛出异常；调用方按空几何处理。

`evaluate.ts` 中的 `clip` 分支：

- 与 `boolean` 相同地递归求值操作数并记录 `operandIds` / `cacheKey`。
- 操作数缺失/循环 → `missing_operand`，包围盒或矩阵无效 → `clip_failed`，均保留上一层几何。
- 裁剪成功后标记 `topologyChanged`，阻止后续 `bevel` 对已改变拓扑的网格误用。
- `hasBoolean` 仍仅表示布尔修改器；裁剪通过操作数隐藏与预算排除参与系统联动。

### UI 与命令

- 属性面板「添加裁剪」按钮，按 `clipPerMesh` 与 `perMesh` 禁用；可切换 `保留盒内 / 保留盒外`、选择操作数，并显示缺失提示与说明。
- 命令面板新增 `modifier.clip.inside` / `modifier.clip.outside`，要求恰好选中两个网格，操作数为非活动选中项；预先过滤循环与上限。
- 14 种语言的 `editorModifierAddClip`、`editorModifierClip`、`editorModifierClipKeepInside`、`editorModifierClipKeepOutside`、`editorModifierClipHint` 已补齐。

### 缓存与草稿安全

- `useEvaluatedMeshGeometry` 的签名递归包含 `boolean` / `clip` 操作数及其祖先链（变换、几何、修改器），移动操作数或祖先分组会触发表格重新求值。
- `pruneModifierReferences`：编辑器删除节点时同步清理指向已删除节点的布尔/裁剪修改器，可撤销。
- `pruneDraftModifiers`：载入本地草稿时若存在悬空操作数引用，清理后重试合成，避免整份草稿回退默认场景。

## 大教堂应用方式

1. 恢复此前被隐藏的东/西「三角墙」可见。
2. 在场景中添加一个覆盖塔身 footprint 的盒体作为裁剪操作数（覆盖范围按塔身宽度与高度调整；操作数会自动隐藏）。
3. 对八面锥添加 `clip` 修改器，`keep = inside`，操作数选择该盒体。
4. 保存并回查确认溢出的锥面被裁掉、三角墙完整露出；发布前按需导出 GLB/缩略图确认一致。
5. 生产库写入与发布需单独确认后执行。

## 验证与限制

- `packages/scene`：389 项测试通过；`src/clip.test.ts` 覆盖 Schema 校验、inside/outside 面积守恒、旋转/非均匀缩放 OBB、空结果、求值、缓存键、预算、分组隐藏与 GLB 导出（gltf-validator 无错误）。
- `@snap3d/scene`、`@snap3d/shared`、`@snap3d/web` typecheck 通过；编辑器相关测试通过。
- 当前裁剪体仅支持操作数局部 AABB 经仿射变换后的平行六面体，不支持任意凸体/多操作数布尔组合；裁剪不生成封盖，适合表面壳体裁剪，若需要实体剖切封盖需另行扩展。
