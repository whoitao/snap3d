# 链接实例（Linked Instances）设计方案

> 方案 B：源组件只定义一次，场景中通过「链接副本 / 链接实例」复用。
> 状态：设计确认，按里程碑实施。本文不修改 `docs/prd/SDS-PRD.md`。
> 适用版本：Scene v3（保存/发布仍写 `schemaVersion: 3`，只做可选字段加法）。

## 1. 背景与目标

大教堂项目只完成约 1/4 就已超过 1000 个节点：同一面墙在东西南北重复四次，
三、四楼墙面又重复。现有能力都无法解决结构级复用：

- `duplicateNode` 深拷贝整棵子树、克隆材质并生成新 ID，节点数线性增长；
- `array` 修改器只复制单个 mesh 的几何（2–50 份线性偏移），不能复制组树；
- 静态合批 / InstancedMesh 只降低 draw call，不减少 `scene.nodes` 与维护成本。

目标：

1. 新增组级「链接实例」：一个**源组件（source group）**的真实子树，加若干只保存
   自身变换、可见性、锁定、名称与集合引用的**链接实例**；
2. 修改源组件后，所有实例在编辑器、分享页、漫游与导出中立即同步；
3. 任意实例可随时**独立化（unlink / materialize）**为普通子树，不破坏源组件；
4. 保存体积与 `maxNodes` 口径按**存储节点**计算，链接实例不重复占节点配额；
   但渲染/导出按**展开后的有效场景**计算三角面，并设置展开节点硬上限；
5. 旧场景零迁移；不写 `linkedSourceId` 的场景字节完全不变。

非目标（本里程碑不做）：

- 嵌套链接（链接实例引用另一个链接实例）与跨项目/跨场景引用；
- 实例级局部覆盖（只覆盖源组件某个子节点的材质/几何）；
- 自动更新引用重命名、协同编辑冲突合并；
- 实例级 LOD/简化或 GPU 级共享几何（后续可在展开层上叠加）。

## 2. 术语

| 术语 | 含义 |
| --- | --- |
| 源组件 Source group | 场景中真实存在的普通 `group` 节点及其规范子树；保留渲染与编辑能力 |
| 链接实例 Linked instance | `group` 节点，带 `linkedSourceId` 指向源组件；规范状态下没有子节点 |
| 有效场景 Effective scene | 把每个链接实例的源组件子树按实例变换展开后的运行时场景 |
| 虚拟节点 Virtual node | 展开时由源组件子树克隆出来的运行时节点，不写库、不进入 store 历史 |
| 归属映射 Owner map | `virtualNodeId -> instanceId`，用于点选、选中高亮、实例化排除等 |

## 3. 数据模型

### 3.1 Schema

组节点新增可选字段（v2 编辑器底稿与 v3 保存契约同步支持）：

```ts
linkedSourceId?: string // nodeIdSchema，指向同场景中的普通 group
```

- 只允许出现在 `type: 'group'` 上；
- 源节点必须存在、类型为 `group`、自身不是链接实例（禁止链式引用）；
- 链接实例**不得有规范子节点**；源组件子树中**不得再包含链接实例**；
- 源组件不能是链接实例的后代（父子环/自引用一并拒绝）；
- 源组件子树内 mesh 的布尔/裁剪 `operandNodeId` 必须仍位于该子树内
  （否则同一操作数在不同实例下世界矩阵不一致）；
- 展开后节点总数（存储节点 + 各实例复制的源子树后代数）不得超过
  `MAX_LINKED_EXPANSION_NODES = 10000`，超出由 Schema 拒绝；
- 链接字段不改变父级、变换等基本语义，仍走现有 `refineSceneStructure`。

保存/发布写入 v3；新增能力名 `linkedInstances` 加入能力协商列表，当前客户端声明。

### 3.2 实例拥有的属性

链接实例自身保存：`id`、`name`、`parentId`、`transform`、`visible`、`locked`、
`collectionId?`，以及可选的 `motion` / `autoDoor` / `explode`。

- 实例使用自己的 `transform` 定位整份源组件，**不复制**源组件根节点的 `transform`
  （根节点 transform 只是源组件作为“母版”在场景中的摆放）；
- 实例未显式设置 `explode` / `autoDoor` / `motion` 时，继承源组件根节点的对应行为；
  实例显式设置优先；
- 源组件根节点的 `name` 不覆盖实例名；源组件内部子节点保留原名称与变换；
- 虚拟子节点的 `collectionId`：实例自身有集合归属时使用实例集合，否则沿用源子节点
  的集合归属。

### 3.3 展开算法（纯函数）

新增 `packages/scene/src/linked-instances.ts`：

```ts
interface ExpandedLinkedScene {
  scene: Scene // 有效场景：规范节点 + 虚拟节点，动画轨道同步复制
  owners: Map<string, string> // 虚拟节点 id -> 实例根 id
  instanceSources: Map<string, string> // 实例根 id -> 源组件 id（含直接子节点）
  virtualSource: Map<string, string> // 虚拟节点 id -> 源节点 id
}
```

对每个链接实例 `I`（`linkedSourceId = S`）：

1. 递归收集 `S` 的规范子树（不改变顺序）；
2. 为每个源节点 `src` 生成虚拟 ID `linkedVirtualNodeId(I.id, src.id)`；
3. 克隆节点：`id`、`parentId` 重映射；根层子节点的父级是 `I.id`；内部修改器的
   `operandNodeId` 按映射改为虚拟 ID；`linkedSourceId` 按映射兜底；
4. 把源子树内部的动画轨道按同样的节点映射复制一份，属性、关键帧不变；
5. 有效场景中实例根节点补充继承的 `explode` / `autoDoor` / `motion`；
6. 源组件规范子树仍保留一次，继续作为母版渲染/编辑。

虚拟 ID 使用 `linked:${instanceId}:${sourceNodeId}`，带前缀，绝不与规范 ID 或
持久化 ID 冲突。展开函数是纯函数、确定性、带深度/数量保护；不抛错，坏数据最多
少展开。

### 3.4 独立化（materialize）

`materializeLinkedInstance(scene, instanceId)`：

- 保留实例根节点 ID、父级、变换、名称、可见/锁定/集合与行为配置；
- 去掉 `linkedSourceId`，按源组件子树克隆普通节点，生成全新规范 ID；
- 子树内修改器操作数重映射到新 ID；源子树内的动画轨道复制到新 ID；
- 材质暂不克隆（保持既有共享语义，与手动改节点引用一致）；
- 返回新的 Scene，不修改入参；源组件与其它实例完全不受影响。

## 4. 编辑器交互与数据流

### 4.1 创建与操作

- 入口：选中普通 group 后，Inspector 头部「创建链接副本」图标，或命令面板
  `object.duplicateLinked`（快捷键 `Ctrl/Cmd+Shift+D`）；SelectionTools 在单选
  普通 group 时显示链接图标；
- `createLinkedInstance(sourceId)`：新 group 与源组件同父级、同集合、偏移
  `+0.1 x/z`，名称为组内递增副本名，`linkedSourceId = sourceId`；创建后选中新实例；
- `duplicateNode` 对链接实例：只克隆实例根节点本身（保留 `linkedSourceId`），
  自然得到同一源组件的另一个实例，偏移与命名逻辑复用；
- `unlinkInstance(instanceId)`：调用 materialize，提交单条历史（`editorUnlinkInstance`）；
- `editLinkedSource(instanceId)`：选中源组件；层级/Inspector 展示来源；
- 删除源组件：级联删除所有引用它的实例（同一条历史，避免悬空引用）；
- 解组：源组件仍被实例引用时 `ungroupNode` 直接返回 `null`；链接实例本身
  不提供普通解组（用「独立化」）；
- 拖拽改父级：`canReparent` 拒绝把节点挂到链接实例下（实例没有规范子节点），
  `setParent` 同样兜底；
- 复制/粘贴：剪贴板中的链接实例在序列化时先独立化为普通子树，保证粘贴到任意
  场景/项目都不产生悬空引用；同场景普通复制/粘贴走现有路径；
- 创建链接副本前校验源组件子树无链接实例且大小不超展开上限。

### 4.2 渲染（编辑器）

`EditorCanvas` 用 `expandLinkedInstances(scene)` 得到有效场景用于 R3F 树、
修改器求值、`ExplodeScope`、`MotionNode`、`AnimationDriver`、实例化规划。

- 树递归改读有效场景；规范节点与虚拟节点同构渲染；
- 对象注册表只注册规范节点（实例根或源节点）；虚拟节点不注册，避免
  TransformControls/ObjectRegistry 绑定到会重建的虚拟对象；
- 指针点选虚拟节点时，通过 `owners` 映射选中实例根；对虚拟节点传入映射后的
  `selected` 与选择目标 ID（可抽 `selectionTargetId`）；
- 选中实例根时整个实例高亮：`selected = selectedIds.has(owners.get(node.id) ?? node.id)`；
- 实例化规划对有效场景执行；排除“归属实例被选中/孤立不可见”的虚拟网格；
  实例化点击也通过 owner 映射选中实例根；
- 孤立模式：孤立集合同时包含虚拟节点 ID（实例根选入孤立时包含其全部虚拟后代），
  或用 owner 判定可见；
- 相机/灯光/墙洞手柄/扫掠点编辑仍读取规范场景（编辑只发生在规范节点上）。

### 4.3 层级、Inspector、命令与文案

- 层级：`flatten` 仍按规范节点；链接实例不展开（没有规范子节点），节点名前显示
  Link 图标，title 提示链接自哪个源组件；源组件被引用时显示引用数徽标；
- Inspector：链接实例顶部显示「链接自 {name}」信息条与「编辑源组件」「独立化」
  两个操作；普通 group 且存在链接实例引用时提示被引用次数、禁用/隐藏解组并说明；
- 头部操作：普通 group 显示「创建链接副本」；链接实例头部复制按钮仍可用；
- 选择工具条：单选普通 group 显示链接副本按钮；
- 命令面板：`object.duplicateLinked`（`duplicateLinkedSelection`，仅普通 group 可用）；
- 消息：`editorLinkedInstance`、`editorLinkedFrom`、`editorLinkedSource`、
  `editorLinkedInstancesCount`、`editorLinkInstance`、`editorUnlinkInstance`、
  `editorEditLinkedSource`、`editorLinkedUngroupBlocked`、`editorDuplicateLinked`
  等写入 `web-messages.ts`，并补齐 12 个 locale 文件（共 14 语言）。

### 4.4 选择、包围盒与变换

- `align-distribute.localBoxOf` 对链接实例改用源组件子树的本地包围盒（不乘源根变换、
  不重复乘实例自身变换），保证选中包围盒、聚焦、对齐、分布、吸附与真实几何一致；
- `buildWorldMatrices` / `getDescendantIds` / `topLevelSelectionIds` 仍基于规范树；
  实例作为一个整体参与变换；`setLocked/visible` 作用于实例根，由层级可见性级联到
  虚拟子节点；
- 变换手柄挂在已注册的实例根对象上，拖动只写实例根 transform，多实例互不影响；
- 编辑源组件内的节点时，所有实例同步变化（有效场景重算）。

## 5. 分享页、漫游、导出

### 5.1 分享页与只读渲染

在 `ShareSceneViewer` 的 `normalizeSceneForRuntime` 之后统一展开一次：
`const expanded = useMemo(() => expandLinkedInstances(scene), [scene])`，后续渲染、
`OptimizeMeshLayer`、`AnimationDriver`、`ShareDoors`、`WalkRig`、walkWorld、
motion/explode、相机列表全部消费 `expanded.scene`。`ReadonlyScene` 同样在内部
展开一次，覆盖编辑器画中画等只读入口。

- 布尔/裁剪操作数：`collectBooleanOperandIds(expandedScene)` 已包含虚拟操作数；
  虚拟操作数不渲染、不计碰撞；
- 漫游：`buildWalkWorld`、`collectSceneDoors`、`useWalkModelBoxes`、`planShareMotion`
  都接收展开后的场景，虚拟网格带虚拟 ID，和 `excludedMeshIds`/门扇网格一一对应；
- 自动门/拆解/动效/关键帧：虚拟节点保留各自配置，动画轨道已复制，实例行为继承
  在展开时写回实例根；
- 相机切换：源组件内相机也会被展开成虚拟相机；`cameraCuts` 只引用规范相机 ID，
  不受影响；活动相机/相机列表使用规范相机列表优先（分享页相机选项从
  `expanded.scene` 过滤虚拟 ID，避免出现重复虚拟相机）。

### 5.2 导出与离屏

- `buildSceneGroup` 入口先 `expandLinkedInstances(scene)`，GLB/GLTF、缩略图、
  视频导出自动获得完整体；`selectedIds` 导出模式下，选中实例根需要展开为实例根 +
  其虚拟后代集合，选中源子节点时保持原语义；布尔操作数继续隐藏；
- `renderSceneThumbnail` / `video-export` 无需各自改逻辑；
- 预算：`computeSceneBudget` 用有效场景统计 mesh/三角面/灯光/阴影灯（阴影灯上限
  按展开后计算），但 `totals.nodes` 与 `maxNodes` 仍按存储节点数；字节数按原始
  场景（未展开）计算；`unknownGeometry` 也按展开后节点上报。

### 5.3 兼容与能力协商

- 新增 `linkedInstances` 能力：原始场景中存在任一 `node.linkedSourceId` 时
  `requiredCapabilities` 返回它；服务端通过既有能力头机制拒绝旧客户端写入；
- 读取侧 `parseSceneV3` 严格校验（含展开上限）；旧数据不受影响；
- 分享页发布快照含链接字段时，旧版客户端会走能力门槛提示升级（旧版发布页 JS
  若未带该门槛，可能出现读取失败；发布前建议刷新/发布新版 Web）。

## 6. 里程碑与验收

### M1：Scene 包（schema + 展开 + 独立化 + 预算 + 导出树）
- schema/v2/v3：`linkedSourceId` 字段与结构校验（来源、类型、周期、无子节点、
  子树无嵌套链接、修改器操作数闭合、展开上限）；
- `linked-instances.ts`：展开、虚拟 ID、owner、独立化、引用查询、计数；
- `budget.ts`、`three.ts` 接入展开；`capabilities.ts` 增加能力；
- 单测：展开节点/变换/修改器操作数重映射/动画复制/行为继承、独立化保 ID 与
  世界变换、校验负例（自引用、链式、嵌套、环、外部操作数、超上限）、预算与 GLB
  导出可见性。

### M2：编辑器
- store：创建链接实例、独立化、源删除级联、解组/改父级守卫、复制粘贴独立化；
- 画布：有效场景渲染、虚拟节点点选映射、注册表隔离、孤立/实例化适配、包围盒；
- UI：层级链接标识/引用数、Inspector 来源条与操作、SelectionTools 链接副本按钮、
  命令面板命令、14 语言文案。

### M3：分享、漫游与回归
- 分享页/ReadonlyScene 展开；漫游、自动门、拆解、动效、关键帧、静态合批一致；
- 导出选中实例的节点集合；
- 回归测试 + typecheck；本次不自动提交/推送/部署。

## 7. 已知限制与后续

- 不支持嵌套链接；需要时在 M4 草案中扩展为“允许链接实例作为源”，展开改递归 +
  循环检测，并同步修改展开上限算法；
- 实例不支持局部覆盖；需要“覆盖源组件某子项”时建议先独立化或拆分子组件；
- 材质共享：独立化后与原/源节点共享材质，修改材质会影响共享该材质的所有节点；
  若需完全隔离，可复用 `duplicateNode` 的材质克隆策略作为后续选项；
- 卸载源组件/实例的关系只通过 ID；跨项目复制会自动独立化，不做跨项目引用；
- 展开是运行时复制节点，渲染 draw call 仍由实例化/静态合批优化；本方案首要收益
  是场景数据、层级维护与编辑同步。
