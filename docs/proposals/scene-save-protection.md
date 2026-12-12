# 场景保存保护（防灾难性覆盖）排期

- 状态：M1–M3 已实现（2026-12-12，未部署）
- 优先级：P0（已发生 3 次草稿被空/默认场景覆盖：rev63、rev65、rev1040）
- 影响面：`apps/api`（保存接口）、`apps/web`（编辑器保存交互）、`packages/shared`（错误码/请求体）
- 不需要数据库迁移

## 目标

1. 自动保存永远不能把大场景覆盖成空/默认场景。
2. 用户明确确认的大幅删除仍可保存，但覆盖前必须自动留一份历史快照。
3. 保存失败能定位到客户端与规模变化，不再只能靠推测。

## 非目标

- 不改变发布链路（发布已有不可变版本快照）。
- 不改变“恢复历史版本”接口（恢复本身就是显式操作且会生成新快照）。
- 不做场景自动合并或 CRDT。

## 判定规则

在 `apps/api/src/routes/projects.ts` 的 `saveProject` 中，仅当请求带 `scene` 时检查：

- 旧场景节点数 `existingNodes`（从 `projects.scene.nodes` 读取，v1/v2 缺失按 0）
- 新场景节点数 `incomingNodes`（通过校验后的 v3 场景）
- 触发保护：`existingNodes >= 50` 且 `incomingNodes < max(20, floor(existingNodes * 0.1))`

示例：547 节点 → 新场景少于 20 个节点时拦截；100 节点 → 少于 20 个节点时拦截。

无 `scene` 的 PATCH（只改名称/简介）不受影响。

## API 契约

- `packages/shared/src/projects.ts` 的 `updateProjectBodySchema` 增加可选字段：
  `allowSceneShrink: z.boolean().optional()`
- 新增错误码 `ERROR_CODES.SCENE_SHRINK_BLOCKED: 40905`（HTTP 409），并补 `error-messages.ts` 的中英文案。
- 拦截响应 message 带出规模信息：`场景规模从 547 个节点降到 1 个节点，已阻止自动覆盖；确认删除请重新保存并允许大幅度缩小`。
- `allowSceneShrink !== true` 时返回 409，不写库。
- 同时把 revision 校验下沉到 UPDATE 的 `WHERE revision = expectedRevision`，与恢复版本接口一致，消除当前“先查后写”的 TOCTOU 竞态；命中 0 行返回 409 `REVISION_MISMATCH`。

## 覆盖前快照

允许缩小并真正执行保存时，在同一个事务内：

1. 先读取旧 `scene`、`thumbnail_url`、`revision`
2. 计算 `version = max(project_versions.version) + 1`
3. 插入 `project_versions`：label 为 `覆盖前备份 rev {旧 revision}`，内容为旧场景
4. 再更新 `projects.scene`、`schema_version`、`last_saved_at`、`updated_at`、`revision + 1`

只在“触发保护且用户允许”时留快照，普通保存不产生版本，避免版本表膨胀。

## 编辑器交互

`apps/web/components/editor/editor-shell.tsx`：

- `saveCloud` 捕获 `ApiError.code === SCENE_SHRINK_BLOCKED`：
  - 自动保存（`source === 'auto'`）：只提示，不重试，不设置 `allowSceneShrink`
  - 手动保存：弹 ConfirmDialog，展示“547 → 1 个节点”；确认后带 `allowSceneShrink: true` 重发一次
- 冲突面板的「覆盖服务器」：拉取最新 revision 后仍受缩小保护，需同样确认，不能静默强制
- `pagehide` keepalive flush：不携带 `allowSceneShrink`，大缩小会被服务端拒绝，属预期
- 新增 Web 文案 key（如 `editorSceneShrinkTitle/editorSceneShrinkBody`）：按现有规则同步 14 种语言

## 保存审计（P1）

`audit_logs` 增加 `project.save` 记录：actor、IP、User-Agent、requestId、metadata `{ revision, existingNodes, incomingNodes, allowedShrink, backupVersion }`。只在保存成功时写，供后台/脚本排查“是谁覆盖的”。

## 排期

| 阶段 | 内容 | 预估 | 交付 |
| --- | --- | --- | --- |
| M1 | shared 错误码/请求体；API 缩小保护；revision 下沉到 UPDATE；覆盖前快照；API 测试 | 0.5 天 | 可先部署 API |
| M2 | 编辑器确认弹窗；自动保存不强制；覆盖服务器同样确认；14 语言文案 | 0.5 天 | 部署 Web |
| M3 | `project.save` 审计日志 + 后台动作标签 | 0.5 天 | 部署 API |

建议顺序：M1 → 部署 API → M2 → 部署 Web → M3。M1 单独上线期间，旧 Web/桌面端遇到大缩小会收到 409 并显示冲突提示，不会丢数据；这正是期望的降级行为。

## 验收

- 测试：547 节点项目提交 1 节点场景 → 409，库中场景不变
- 测试：带 `allowSceneShrink: true` 同场景 → 200，`projects.revision + 1`，`project_versions` 新增“覆盖前备份”
- 测试：两个并发保存同一 revision → 只有一个成功，另一个 409
- 测试：只改名称不触发保护、不生成快照
- 测试：自动保存路径永远不发送 `allowSceneShrink`
- 手工：编辑器里全选删除后保存，出现规模确认；取消则保留原场景，确认后可在版本历史看到备份

## 风险与回滚

- 合法的“删掉大半场景”会被拦一次，需要确认；属于有意设计。
- 版本表增长仅发生在显式强制缩小，单次一条。
- 回滚只需移除拦截分支；`allowSceneShrink` 字段与错误码保留不影响旧逻辑。
- 旧客户端无法确认强制缩小，只能保持原场景；接受该限制。
