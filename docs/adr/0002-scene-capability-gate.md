# ADR-0002：场景增量字段与能力协商

- **状态**：接受
- **日期**：2026-12-15
- **关联计划**：M0-3；M2 / M3 / M5
- **关联差距**：P0-6、P0-7、P0-8、P1-1、P1-8、P1-10

## 背景

场景写入版本仍为 v3（`SCENE_V3_SCHEMA_VERSION = 3`），但 M2 起会在同一版本内增加可选字段：

- `mesh.modifiers`（M2）
- `material.projection` / `projectionScale`（M2）
- `mesh.materialSlots` / `groupSlots` / `faceSlots`（M2/M3）
- `geometry.kind = 'custom'`（M3）
- `scene.animation`（M5）
- `scene.collections`（M4）

这些字段对旧客户端是未知键。Zod 的 `strictObject` 会在解析时直接 strip；旧客户端一旦保存，就会把新字段静默删除，造成数据损坏。仅靠 `detectSceneVersionGate` 不够，因为版本号没有变化。

## 决策

### 1. 保持 `schemaVersion = 3`，用能力协商保护增量字段

不为了每个批次升 v4；新增字段全部可选、迁移不写默认值，旧场景逐字节稳定。

能力清单是**有限枚举**，定义在 `packages/scene/src/capabilities.ts`：

```ts
SCENE_CAPABILITIES = [
  'modifiers',
  'uvProjection',
  'materialSlots',
  'meshEdit',
  'animation',
  'collections',
]
```

### 2. 场景侧：扫描原始 JSON

`requiredCapabilities(scene)` 只根据“实际使用了新字段”判定：

| 原始字段 | 要求能力 |
| --- | --- |
| `node.modifiers` 非空 | `modifiers` |
| `material.projection` 存在 | `uvProjection` |
| `node.materialSlots` / `groupSlots` / `faceSlots` 非空 | `materialSlots` |
| `node.geometry.kind === 'custom'` | `meshEdit` |
| `scene.animation` 为对象 | `animation` |
| `scene.collections` 非空 | `collections` |

空数组/空对象不算使用能力，避免“只要字段存在就要求升级”。

### 3. 客户端侧：显式声明

- 保存/发布请求携带 `X-Snap3D-Capabilities: modifiers,animation`。
- Web 端在 `apps/web/lib/api.ts` 的 `apiFetch` 统一加头；当前 M0 的
  `CURRENT_CLIENT_SCENE_CAPABILITIES` 为空，因此不会发头（等价于旧客户端）。
- M2/M3/M5 每落地一项能力，必须把能力名加入该常量；否则新场景无法保存/发布。
- CORS 允许该请求头（`apps/api/src/app.ts`）。

### 4. 服务端：在 Zod 解析之前拦截

关键点：**先读 raw body，再做能力检测**。如果先 `readJson`，`strictObject` 已经把新字段 strip，检测永远为空。

实现：

- `apps/api/src/http.ts` 的 `readJson` 返回 `{ ok, data, raw }`，`raw` 是 Zod 之前的原始对象；
- `apps/api/src/projects/capabilities.ts` 的 `rejectMissingSceneCapabilities(c, scene)` 计算
  `required - declared`，非空时返回 `409 UPGRADE_REQUIRED`，不写库、不产生副作用；
- 已接入：
  - `POST /v1/projects`（创建）
  - `PATCH /v1/projects/:id`（保存）
  - `POST /v1/projects/:id/publish`（发布）
  - `POST /v1/projects/:id/versions/:versionId/restore`（恢复版本）

错误契约：

```json
{
  "code": 40906,
  "message": "当前客户端不支持场景能力：modifiers；请刷新或升级后重试",
  "data": { "scene": "缺少场景能力：modifiers" }
}
```

### 5. 只读端：分享页/编辑器加载门槛

保存侧拦截只能防“旧客户端写”。旧缓存 bundle 仍可能读到新场景并在 `normalize` 时 strip，因此：

- `detectSceneCapabilityGate(scene, supported)` 返回缺失能力；
- `ShareViewer` 在 `normalizeSceneForRuntime` 之前检查，缺能力时渲染
  `SceneCapabilityGate`（刷新/返回首页），不渲染残缺场景；
- `editor-shell` 在服务端加载、本地草稿、丢弃草稿、版本恢复四处检查，
  缺能力时进入只读升级提示，不允许继续编辑后保存；
- 新增 2 个 UI 文案 key，已补 14 种语言。

> **M0 的边界**：M0 尚未给 `meshNodeV3Schema` 增加 `modifiers` 等字段，因此“已声明能力”的请求虽然能通过 409 门槛，仍会被 Zod `strictObject` 以 400 拒绝。这不是缺陷：M0 不允许任何新字段落库；M2 必须同时完成“Schema 增量 + 客户端能力常量 + 能力门槛”三件事，缺一不可。

### 6. 迁移/兼容矩阵

| 输入/入口 | 含新字段、未声明能力 | 含新字段、已声明能力 | 不含新字段 |
| --- | --- | --- | --- |
| v1 场景打开 | 不存在新字段；迁移到 v2/v3 后正常 | 同左 | `sceneLegacySchema` → 迁移 → 正常 |
| v2 场景打开 | 不存在新字段；迁移到 v3 后正常 | 同左 | `sceneSchema` → 迁移 → 正常 |
| v3 场景打开（编辑器/分享页） | 能力门槛 → 只读升级提示，不 normalize | 正常渲染 | 正常渲染 |
| 创建/保存（旧客户端） | `409 UPGRADE_REQUIRED`，不写库 | — | 正常写入 |
| 创建/保存（M0 客户端，声明能力） | 409 门槛通过，但 Zod 仍 400（M0 无字段） | 同左 | 正常写入 |
| 创建/保存（M2 客户端，声明能力） | M2 增加 Schema 后正常写入 | 正常写入 | 正常写入 |
| 发布/恢复版本 | 先过能力门槛，再走预算/版本逻辑 | 正常执行 | 正常执行 |

### 7. 失败时的 fallback

如果 M0 评审发现服务端无法可靠拿到 raw body（例如框架在中间件层提前解析并丢弃未知字段），则在 M2 前改为：

- 升级 `schemaVersion = 4`；
- 提供 v3 ↔ v4 迁移；
- 旧客户端由现有 `detectSceneVersionGate` 直接阻断；
- 代价是每个能力批次都要处理版本迁移，因此这是 fallback，不是默认方案。

## 后果

**收益**：

- 旧客户端不会静默删除新字段；
- 新字段可以继续保持 v3，避免频繁版本迁移；
- 分享页/编辑器有统一的只读门槛；
- 能力清单是显式枚举，便于测试和发布检查。

**代价**：

- 每个新能力必须同时更新：场景探测、客户端常量、CORS/头、测试；
- 客户端声明不属于场景内容，不能替代真实的渲染支持；
- 409 需要前端有清晰的升级提示，否则用户只看到保存失败。

## 备选方案

| 方案 | 结论 |
| --- | --- |
| 每个批次升 `schemaVersion` | 最安全但迁移成本高；作为 fallback |
| 依赖 `strictObject` 的 strip + 自动保存冲突 | 拒绝：冲突不一定触发，数据会丢 |
| 服务端保存整段 raw JSON、不做 Schema | 拒绝：无法校验，破坏现有预算/安全边界 |
| 只在分享页拦截 | 拒绝：编辑器保存仍会丢字段 |

## 验证方式

- 单元测试：`packages/scene/src/capabilities.test.ts` 覆盖字段探测、空数组、声明解析、缺失计算、分享门槛。
- API 测试：`apps/api/src/auth/routes.test.ts` 覆盖：
  - 含 `modifiers` 且无能力声明 → 409 / code 40906；
  - 普通场景无声明 → 201。
- 回归：v1/v2/v3 夹具仍通过 `sceneLegacySchema` / `sceneSchema` / `sceneV3Schema`。
- 手工：旧客户端保存新场景被拒绝；刷新后编辑器/分享页显示能力门槛，不渲染残缺场景。

## 后续动作

- M2 实现 `modifiers` 时，把 `modifiers` 加入 `CURRENT_CLIENT_SCENE_CAPABILITIES`，并补 PATCH/发布/恢复的端到端测试。
- M3 增加 `meshEdit`，M4 增加 `collections`，M5 增加 `animation`；每次更新能力清单与 CORS。
- 发布检查表加入“旧客户端保存被 409 拦截”的演练项。
