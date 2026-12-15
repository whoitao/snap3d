# ADR-0001：命令、事务与历史模型

- **状态**：接受
- **日期**：2026-12-15
- **关联计划**：M0-2；M1-1～M1-7
- **关联差距**：P0-1、P0-3、P0-4、P0-5

## 背景

当前编辑器的快捷键是 `editor-shell.tsx` 里的硬编码 `keydown`，变换、删除、成组、复制各自直接调用 store；撤销是 `editor-store.ts` 的整场景快照，最多 100 步，没有步骤名、没有历史面板。继续按功能加键会导致：

- 同一个键在不同组件/弹窗中语义不一致；
- 一次拖拽/输入产生多条撤销；
- 无法实现 `F3` 命令搜索、`F9` 调整上次、`Shift+R` 重复上次；
- 输入框内 `Ctrl+Z` 撤销场景、`Ctrl+D` 复制对象等焦点问题反复出现。

M1 要同时做轴约束、数值输入、框选、吸附、历史面板，必须先有一个统一的命令/事务底座。

## 决策

### 1. 命令是唯一入口

所有用户可见的编辑器动作都注册为命令，不允许业务组件直接监听 `keydown`。

```ts
type CommandContext = {
  hasSelection: boolean
  selectionCount: number
  activeTool: 'select' | 'translate' | 'rotate' | 'scale'
  editing: boolean      // 输入框/可编辑元素聚焦
  dialogOpen: boolean
}

type EditorCommand = {
  id: string
  labelKey: string
  category: 'transform' | 'select' | 'object' | 'view' | 'edit'
  shortcuts: string[]   // 例如 ['G'], ['Ctrl+Z'], ['Shift+Z']
  when?: (ctx: CommandContext) => boolean
  run: (ctx: CommandContext) => void | Promise<void>
  undoLabel?: string
  repeatable?: boolean
  adjustable?: boolean
}
```

- `id` 稳定、可序列化，用于命令面板、帮助、测试和埋点。
- `labelKey` 指向 `web-messages`，帮助面板与 `F3` 共用，禁止手写第二套文案。
- `when` 只做上下文过滤；命令内部仍需处理“无选中”等边界。
- `undoLabel` 是历史面板显示的用户语言，例如“移动 桌子”“删除 3 个对象”。
- `repeatable` / `adjustable` 决定 `Shift+R` / `F9` 是否可用；不可用时命令面板置灰并说明原因。

### 2. 快捷键解析统一在注册表层

- 统一解析 `Ctrl/Cmd`、`Shift`、`Alt`、`KeyX`、`Numpad`；平台差异在解析层处理。
- 优先级：输入框/弹窗/组合输入（IME） > 命令匹配；`Ctrl+S` 等全局命令例外。
- 匹配到命令后统一 `preventDefault`，避免浏览器 `Ctrl+D` 书签、`F3` 查找下一个等行为。
- 帮助面板、命令面板、快捷键表全部由注册表生成。

### 3. 变换使用显式事务

```text
begin(label) → update(preview) → commit() / cancel()
```

- `begin` 记录事务开始前的场景/选中快照；`update` 只改预览，不写历史；`commit` 写一条历史；`cancel` 恢复快照。
- 模态变换（`G/R/S`）、gizmo 拖拽、数值拖拽、材质批量修改都必须走事务。
- 一次事务只能产生一条历史；连续输入/拖拽在事务内合并。
- 事务执行期间禁止自动保存把中间态写云端；`commit` 后才允许保存。

### 4. 历史是“带标签的快照”

```ts
type HistoryEntry = {
  id: string
  label: string
  at: number
  snapshot: HistorySnapshot
}
```

- 继续使用不可变场景快照，M1 不重写为命令日志；先保证正确性和可回退。
- `jumpToHistory(index)` 恢复到目标快照，跳转本身不新增历史；`future` 保留用于重做。
- 100 步上限保留；M1 出口测量内存，连续两个里程碑回归 >10% 时再评估“命令日志 + 快照”。
- 输入框内 `Ctrl+Z`、`Ctrl+D`、`Delete` 不进入命令匹配；弹窗打开时同样不触发场景命令。
- `Ctrl+Y` 与 `Ctrl+Shift+Z` 都映射到 redo。

### 5. 焦点与弹窗策略

`shouldIgnoreSceneCommand(event)` 至少覆盖：

- `input` / `textarea` / `select` / `contenteditable`；
- `event.isComposing`（中文/日文输入法）；
- 存在 `[role="dialog"][aria-modal="true"]`；
- 当前有未提交的模态变换（只允许 `Enter/Esc/轴/数字`）。

全局保存、撤销/重做、命令面板可以在输入框中工作，但语义必须是“文本撤销”或“明确的全局面板”，不能误触发场景动作。

### 6. 与现有代码的迁移方式

1. 先建立注册表，把现有硬编码键映射为命令，**不改变行为**；
2. 帮助面板改为读注册表；
3. 再把 `TransformControls` 的拖拽包进事务；
4. 最后接历史面板、`F3`、`F9`、`Shift+R`。

每一步都可独立回滚，避免“大爆炸式重构”。

## 后果

**收益**：

- 轴约束、数值输入、框选、历史面板共享同一套上下文和撤销边界；
- 输入框/弹窗误触问题一次性解决；
- 帮助、命令面板、快捷键表不会漂移；
- 后续 M2 的布尔/材质槽操作可以直接注册为命令。

**代价**：

- M1 需要一个显式的 `commands/` 目录和迁移期双轨（旧 handler → 新注册表）；
- 历史仍为快照，步骤名需要人工在命令里填，漏填会显示“未命名操作”；
- `F9` 的“可调整参数”需要每个命令额外描述，首版只覆盖变换/添加/材质。

## 备选方案

| 方案 | 结论 |
| --- | --- |
| 继续在组件里加 `keydown` | 拒绝：上下文冲突与历史粒度无法统一 |
| 直接改成命令日志（无快照） | 暂缓：M1 风险过大；先用带标签快照，M3 后再评估 |
| 引入第三方快捷键库 | 不必要：解析逻辑简单，第三方会增加焦点/IME 边界 |

## 验证方式

- M1-1：现有快捷键全部有命令 ID；帮助面板由注册表生成。
- M1-2：`G X 1.5 Enter` 只产生一条历史；`Esc` 取消后场景与选中恢复。
- M1-6：输入框内 `Ctrl+Z` 只撤销文字；弹窗打开时 `Delete` 不删对象。
- M1-7：`F3` 可搜索命令；`Shift+R` 重复上次变换；`F9` 可改上次数值。
- 回归：现有 `editor-store` / 编辑器测试不改语义。

## 后续动作

- M1-1 建 `apps/web/components/editor/commands/`，先做命令表与焦点策略。
- M1-2 在 `editor-store.ts` 增加事务 API；M1-6 增加 `HistoryEntry.label` 与 `jumpToHistory`。
- M3 可编辑网格的每次拓扑操作也必须走事务，禁止直接改 `BufferGeometry` 后不入历史。
