# Snap3D API 流量优化方案（大字段过滤 + 缓存）

- 日期：2026-12-27
- 状态：待评审，未实施
- 范围：`apps/goapi` 接口与查询、`apps/web` 调用方契约、Vercel CDN 缓存策略；不包含 PRD 修改
- 前置事实：自动保存已在 `edba323 feat: close autosave` 中暂停（`AUTO_CLOUD_SAVE_ENABLED = false`，防抖 300s）

## 0. 结论摘要

本轮溢出的主因不是公开目录接口，而是**一个 1.94 MB 的大项目（大教堂，`7dd78645-...`）在 4 天内保存 6746 次**，每次保存：

1. 浏览器把约 1.94 MB 完整场景 JSON 以 PUT 发给 Function（Vercel Incoming 的主要来源）；
2. 服务端为同一次保存从 Postgres 读取 3 次完整场景（每次约 1.94 MB，经 Shared Pooler 出网，Supabase Egress 主要来源）；
3. 保存后又把完整 `ProjectDetail`（含 `scene`）序列化回给浏览器（Vercel Outgoing 来源之一）。

优化分两层推进：

- **P0 止血（只改查询与返回体）**：项目列表/保存/改名/复制/封面/发布/下架/版本入口全部避免加载不必要的完整 `scene`；保存成功后不再回查完整场景，也不再回传完整场景。单次保存的数据库出网从约 5.8 MB 降到接近 0（仅元数据），响应体从约 1.9 MB 降到 < 1 KB。
- **P1 收口（版本列表 + 公开接口缓存）**：版本列表不再扫描每条历史的 `scene`；公开只读接口统一把 `locale` 放进查询串后交给 Vercel CDN 缓存，并修正当前“按 `Accept-Language` 变化但缓存键不含语言”的串语言风险；每请求只取一次语言/默认语言元数据，减少冷启动后的重复小查询。
- **P2（可选）**：素材/模板列表与详情拆分、分享内容缓存与撤销策略、场景写入体压缩/增量保存（解决剩余 Incoming 大包问题）。

> 注意：目前生产 API 探测返回 `402 DEPLOYMENT_DISABLED`。任何 API 改造都需要先恢复部署能力才能生效。本方案只做设计与排期，不改代码。

---

## 1. 根因与量化证据

### 1.1 线上证据

| 指标 | 数据 |
| --- | --- |
| Vercel Fast Origin Transfer | Incoming 14.11 GB（92.7%），Outgoing 1.11 GB（7.3%） |
| Supabase Egress | 34.01 GB（Shared Pooler 100%，Storage 可忽略），超配额 29.01 GB |
| 大教堂项目 | `7dd78645-f3f6-4a0f-a201-35580a9882ca`，创建 2026-12-24 00:57 UTC |
| 大教堂场景大小 | `octet_length(scene::text) = 1,935,982` 字节；`pg_column_size(scene) = 150,373`（压缩存储） |
| 大教堂保存次数 | 12-24：2175；12-25：2229；12-26：1421；12-27：921，合计 6746（占全部 `project.save` 96.6%） |
| 全部项目场景文本 | 32 个项目合计 4.31 MB，平均 135 KB |
| `project_versions` | 34 行合计 16.23 MB 场景文本，平均 477 KB，最大 1.98 MB |
| 审计日志 | 12-20 以来 `project.save` 6986 次；旧 Node `showcase_share.view` 290 次；Go `showcase_share_view` 121 次 |

估算核对：

- `6746 × 1.94 MB ≈ 13.1 GB`，与 Vercel Incoming 14.11 GB 同量级（早期场景较小，加页面/其他请求后吻合）。
- 每次保存 3 次完整场景读取约 5.8 MB，`6746 × 5.8 MB ≈ 39 GB`，考虑场景逐步增大，与 Supabase 34 GB 同量级。
- 压缩后的完整场景响应约 150 KB，`~7000 × 150 KB ≈ 1.05 GB`，与 Outgoing 1.11 GB 同量级。

### 1.2 时间线

- 12-24 00:57 大教堂创建，保存量从 12-23 的 203 次跳到 12-24 的 2186 次；流量尖峰从 12-24 开始。
- Go API 迁移发生在 12-26 前后（旧 Node `showcase_share.view` 最后出现在约 12-26 03:17 UTC，新 Go `showcase_share_view` 约 03:21 UTC 开始），**不是尖峰起点**。
- 但 Go 实现引入了额外放大：`projects.Store.List` 仍选择 `p.scene` 后丢弃；保存链路完整读取 3 次；版本列表读取每条历史完整场景。这些需要一并修掉。

### 1.3 当前保存链路（`PUT /v1/projects/:id`，含 scene）

| 步骤 | 位置 | 读取/传输内容 |
| --- | --- | --- |
| 1 | `handler_user.go` `saveProject` → `h.store.Find` | 读取完整 `p.scene`，再查 `materials` 回填 7 个贴图通道 |
| 2 | `store_pg.go` `SaveScene` 事务 `select ... scene ... for update` | 再读完整旧 `scene`，内存计算 `nodeCount(oldScene)` |
| 3 | `SaveScene` 提交后 `s.Find` | 再读完整新 `scene` + 查 `materials` 回填 |
| 4 | `handler_user.go` 返回 `result.Project` | 序列化完整 `ProjectDetail`（含 `scene`）给浏览器 |

浏览器侧（`editor-shell.tsx` `saveCloud`）只使用返回值的 `saved.revision` 和 `saved.name`；`PublishDialog` 发布结果只使用 `share` / `showcaseUrl` / `modelStats`；项目工作台列表与复制只使用摘要字段。

---

## 2. 目标与非目标

### 目标

1. 列表、元数据与写接口**不加载、不返回**非必要的 `scene` / `geometry` 等大 JSON 字段。
2. 一次场景保存只保留**必要的单次场景读写**；正常保存时旧/新 `scene` 不出数据库网络。
3. 响应契约最小化，并同步更新 Web 与共享 schema，保持编辑器、工作台、分享页功能不变。
4. 公开只读接口真正命中 Vercel CDN；私密/会话接口保持 `no-store`；缓存键与语言维度正确。
5. 降低版本列表、公开目录在未命中缓存时的重复小查询。

### 非目标（本轮不做）

- 不恢复自动保存，不改变场景 JSON 结构、版本门禁（v2/v3）与发布快照语义。
- 不修改 `docs/prd/SDS-PRD.md`。
- 不做客户端/服务端场景增量 diff、分块保存、请求体压缩（列入 P2，单独方案）。
- 不删除/迁移现存大项目、历史版本数据；不调整 Supabase 套餐。

---

## 3. 设计原则

1. **列表只选摘要列**：列表 SQL 显式列出摘要字段，禁止沿用含 `scene` 的通用 `projectSelect`。
2. **写路径单次读取 + 最小返回**：写事务只读取判断乐观锁/缩小保护/版本门禁所需的标量；提交后不重新拼完整对象；返回摘要或专用保存结果。
3. **需要完整详情时走显式详情接口**：`GET /v1/projects/:id`、`GET /v1/projects/:id/versions/:versionId` 是明确需要完整场景的少数例外。
4. **CDN 缓存必须可区分**：缓存键能区分所有影响响应内容的维度（尤其是 `locale` 与过滤参数）；非公开/带会话语义的响应不缓存。
5. **契约变更前后端同批发布**：共享 schema、Web 调用方与 Go 处理器一起更新；旧客户端仍能读取的字段优先保留。

---

## 4. 接口与查询改造清单

### 4.1 项目接口（P0，最高优先级）

#### 4.1.1 `GET /v1/projects`（工作台列表）

- 现状：`store_pg.go` `List` 使用 `projectSelect`（含 `p.scene`），逐行 `scanProject` 解析完整场景后只保留 `ProjectSummary`，场景字段被丢弃。
- 改造：新增 `projectSummarySelect`，只查询摘要列（`id, name, description, project_type_id, code, type name, status, visibility, thumbnail_url, revision, last_saved_at, created_at, updated_at` 等），新增 `scanProjectSummary`。
- 效果：每页 20 条时不再读取最多约 40 MB 的无效 `scene`；列表响应不变（`ProjectListData`）。
- 顺带：`projectTypeNameSQL` 的相关子查询保留或改为一次 join，当前不是瓶颈。

#### 4.1.2 `GET /v1/projects/:id`（编辑器详情）

- 现状：`Find` 读取完整场景并按 `sourceMaterialId` 查 `materials` 回填贴图通道；`/editor/[id]` SSR 需要完整场景，保留。
- 改造：
  - 保留完整详情接口及其回填语义，供编辑器加载、放弃本地草稿等真正需要 `scene` 的调用。
  - 新增轻量元数据查询方法 `FindMeta(ctx, id, ownerID)`（不选 `scene`，只返回归属、`revision`、`project_type_id`、`schema_version` 等标量），供所有“只需要校验/版本号”的处理器复用。
  - 可选：提供 `GET /v1/projects/:id/meta`（或 `?fields=meta`）返回 `ProjectSummary`，供编辑器的覆盖保存/冲突检测只读取 `latest.revision`，不再拉取完整场景。当前 `editor-shell.tsx` 在 `overwrite` 和冲突分支用 `ProjectDetail` 只为拿 `revision`。
- 验收：`GET /v1/projects/:id` 仍返回 `ProjectDetail`；新增元数据接口响应无 `scene`。

#### 4.1.3 `PUT /v1/projects/:id` / `PATCH /v1/projects/:id`（保存场景/元数据）

改造后的目标链路（含 `scene` 的保存）：

1. 处理器前置校验：`h.store.FindMeta`（无场景）获取归属、`projectTypeId`、`revision`、`schema_version`。
   - 不再因前置校验读取完整场景与回填 `materials`。
   - 版本门禁 `h.writeVersion < 3 && 已存场景 >= 3` 改用 `schema_version` 列或 SQL 标量 `coalesce((scene->>'schemaVersion')::int, schema_version)`；落地前需核对现存项目列值与 `readSceneVersion(scene)` 一致（不一致时用标量表达式兜底）。
2. 请求体解析/校验入参 `scene`（必须，来自请求）不变。
3. `SaveScene` 事务：
   - `select owner_id, revision, schema_version, jsonb_array_length(coalesce(scene->'nodes', '[]'::jsonb)) as node_count, thumbnail_url, deleted_at from projects where id::text = $1 for update`
     - 用 SQL 标量计算旧节点数，只把 `node_count`（整数）返回 Go；**旧场景不跨网络**。
     - 注意：`scene->'nodes'` 在 Postgres 内部会解压 TOAST，但不会计入 Shared Pooler Egress。若后续 DB CPU 成为瓶颈，再把 `node_count` 存成列（见 P1）。
   - 仅命中“允许大幅缩小且需要备份”分支时，才在同事务中额外 `select scene` 取旧场景写 `project_versions`（现在放在 `update` 之前统一读取，改为先做缩小判断，缩小且允许时再读旧场景；缩小被阻止时直接返回，不读旧场景）。
   - `UPDATE projects SET scene=..., schema_version=..., last_saved_at=now(), updated_at=now(), revision=revision+1 ... RETURNING revision, name, last_saved_at, updated_at`，不再在提交后调用 `s.Find`，不再回填 `materials`。
   - `SaveResult` 改为携带保存结果元数据（`ID/Name/Revision/LastSavedAt/UpdatedAt`）及 `ExistingNodes`，不再携带完整 `Project`。
4. 处理器返回**最小保存结果**（建议在 `packages/shared` 增加 `saveProjectResultSchema`，只含 `id, name, revision, lastSavedAt, updatedAt`；如需要兼容旧调用方可附加 `status/visibility/thumbnailUrl` 等摘要字段）。保留现有 `If-Match` 乐观锁、`409` `REVISION_MISMATCH`、`SCENE_SHRINK_BLOCKED`、`x-snap3d-backup-version` 头与审计。
   - 审计中的 `existingNodes` 使用 `SaveScene` 返回的 SQL 节点数，不再使用 `nodeCount(existing.Scene)`。
5. 无 `scene` 的 `PATCH`（改名/描述）：
   - 处理器 `FindMeta` 校验 `If-Match`；`store.Update` 改为 `UPDATE ... RETURNING` 摘要字段（不调用 `s.Find`、不查 `materials`）。
   - 返回 `ProjectSummary`（工作台已经按 `ProjectSummary` 解析）。
6. 前端同步：
   - `editor-shell.tsx` `saveCloud` 改 `apiFetch<SaveProjectResult>`；仅读 `revision/name`，无需其他改动。
   - 覆盖保存/冲突分支改为请求轻量元数据接口（仅需 `revision`）；`discardLocal` 仍用完整 GET。

效果估算（单次 1.94 MB 保存）：

| 项目 | 改造前 | 改造后 |
| --- | --- | --- |
| DB 出网场景读取 | 3 × 1.94 MB ≈ 5.8 MB + materials 查询 | 0（正常路径；仅 SQL 返回标量）；极端缩小备份时才读 1 次旧场景 |
| 响应体 | 完整场景（压缩后约 150 KB） | < 1 KB |
| 浏览器请求体 | 约 1.94 MB（不变；见 P2） | 约 1.94 MB（不变） |

> 重要：P0 把每次保存的 DB Egress 和 Outgoing 几乎清零，但 **Incoming 的 PUT 大包仍在**。自动保存暂停期间它只剩手动保存；若将来恢复自动保存或需要降低 Incoming，必须做 P2 的写入体优化。

#### 4.1.4 `POST /v1/projects`（新建/复制场景创建）

- 现状：`store.Create` 插入后调用 `s.Find` 返回完整场景；调用方（编辑器新建、桌面导入、另存副本、工作台新建）实际只用 `id` 或摘要字段。
- 改造：`Create` 插入后只返回 `ProjectSummary`（必要时一次摘要查询），不读取完整场景与材质回填。
- 前端：`editor-shell.tsx`、`desktop-open-scene.tsx` 等类型从 `ProjectDetail` 调整为 `ProjectSummary`（只读 `created.id`）；共享 schema 如有创建响应类型同步更新。

#### 4.1.5 `POST /v1/projects/:id/copy`

- 现状：`Find` 读取并回填完整场景，`Create` 再读回完整场景并返回完整 `ProjectDetail`。
- 改造：
  - 用 `FindMeta` 获取 `name/projectTypeId/description` 与归属；配额、项目类型启用校验沿用。
  - 复制场景在数据库内完成：`INSERT INTO projects (owner_id, project_type_id, name, description, scene, schema_version, revision, status, visibility, last_saved_at) SELECT ... FROM projects WHERE id::text=$src AND owner_id::text=$owner AND deleted_at IS NULL RETURNING ...`，避免 1.9 MB 场景经过 Function ↔ Pooler。
  - 返回 `ProjectSummary`（工作台按摘要解析；与 `Create` 一致）。
  - 说明：原实现复制的是 `Find` 回填过贴图通道的场景；改为复制原始存储场景后，读取副本时 `Find` 仍会回填，展示效果一致。

#### 4.1.6 `POST /v1/projects/:id/thumbnail`

- 现状：`handler_publish.go` 用 `h.store.Find` 加载完整项目场景，只为判断项目归属存在。
- 改造：改用 `owned`/`FindMeta` 校验归属存在，不读取场景；响应仍为 `{path}`。

#### 4.1.7 `POST /v1/projects/:id/publish`

- 现状：
  - `handler.publishProject` 调 `h.store.Find`（完整场景 + 回填）做校验；
  - `store.Publish` 再次 `s.Find`（完整场景 + 回填）读取现有项目，写 `project_versions` 快照，提交后又 `s.Find` 返回完整项目；
  - 返回 `{project: 完整 ProjectDetail, share, showcaseUrl, modelStats}`，前端只用 `share/showcaseUrl/modelStats`。
- 改造：
  - 保留**一次**完整场景读取（发布校验与快照必须看到当前场景，且需要回填贴图通道以维持现有快照语义）。
  - `store.Publish` 改为接收处理器已加载的 `existing`（或同一事务内单次读取），避免第二次读取与提交后的第三次读取；提交后返回摘要/最小结果。
  - 响应中的 `project` 改为 `ProjectSummary`（或删除，推荐改为 `projectSummarySchema` 以减少其他客户端的破坏）；`PublishProjectResult` 共享 schema 与 `publish-dialog.tsx` 类型同步更新。
  - `projectModelStats(project.Scene, catalog)` 继续使用已加载场景，不额外读取。
  - 保留现有 Thumbnail 补偿逻辑与校验顺序。

#### 4.1.8 `POST /v1/projects/:id/unpublish`

- 现状：`store.Unpublish` 更新后 `s.Find` 返回完整 `ProjectDetail`；前端忽略响应体。
- 改造：`UPDATE ... RETURNING` 摘要字段或返回 `null`；不读取场景、不查材质。建议返回 `{id, status, visibility}` 或摘要，前端把类型从 `ProjectDetail` 改为 `unknown/null`。

### 4.2 版本历史接口（P1）

#### 4.2.1 `resolveVersionProject`（list/get/restore/delete 共用）

- 现状：每次版本请求先 `h.store.Find` 加载完整当前项目场景。
- 改造：换为轻量归属查询（`FindMeta` 或 `owned`），只取 `revision`、`projectType_id` 等；`restore` 需要 `ProjectTypeID`，其他接口不需要场景。403/404 语义保持（归属不符返回 403，不存在返回 404）。

#### 4.2.2 `GET /v1/projects/:id/versions`（版本列表）

- 现状：`store_versions.go` `versionSelect` 包含 `v.scene`；`ListVersions` 对每页最多 20 条历史逐条 `scanVersion`，在 Go 中解析完整场景并计算 `sceneMetrics`，随后丢弃 `Scene` 只返回 `VersionSummary`。单页最坏可读取约 38 MB（20 × 1.9 MB），34 条历史共 16 MB。
- 改造：
  - `ListVersions` 使用**不含 `scene` 的摘要查询**：`id, version, label, thumbnail_url, created_by, created_at, author_name` + 预先存储的 `node_count, triangle_count, byte_size`。
  - 指标列建议新增到 `project_versions`（`node_count integer not null default 0`、`triangle_count integer not null default 0`、`byte_size bigint not null default 0`），并在所有写入路径同步写入：
    - `store.Publish` 插入发布版本快照时：用已加载的现有场景调用 `sceneMetrics`；
    - `store_versions.RestoreVersion` 插入恢复快照时：已有 `sceneMetrics(input.Scene)` 结果；
    - `SaveScene` 缩小备份插入 `project_versions` 时：旧场景仅在缩小备份分支已读取，调用 `sceneMetrics(oldScene)`；
    - 迁移后对现有 34 行执行一次性 Go 回填（读一次旧数据写指标），避免上线后列表再读大字段。
  - 语义保持一致：`byte_size/node_count/triangle_count` 必须继续等于 `sceneMetrics(scene)` 的结果（不要用 `pg_column_size`，那是压缩存储大小）。
  - `VersionSummary` / 前端 `projectVersionSummarySchema` 不变。
- 效果：版本抽屉翻页不再从 Pooler 拉取完整历史场景。

#### 4.2.3 `GET /v1/projects/:id/versions/:versionId`（版本详情/预览）

- 需要完整 `scene` 供版本预览，保留 `FindVersion` 的完整读取；`resolveVersionProject` 改为轻量后少一次完整当前场景读取。
- 私密接口继续不缓存。

#### 4.2.4 `POST /v1/projects/:id/versions/:versionId/restore`

- 现状：`resolveVersionProject` 读当前项目完整场景；`FindVersion` 读版本完整场景；`RestoreVersion` 事务内先查版本元数据，提交后又 `s.Find` 读恢复后的完整项目场景并回填材质。恢复一次最多 3 次大场景读取。
- 改造：
  - `resolveVersionProject` 用轻量元数据（只取 `revision`/`project_type_id`）。
  - 处理器仍从 `FindVersion` 读取一次版本场景（校验必需，返回给编辑器也必需）。
  - `RestoreVersion` 不再读取项目完整场景；使用传入的 `input.Scene` 更新项目并插入新版本快照；提交后通过 `UPDATE ... RETURNING` 的元数据 + `input.Scene` + 原有 `projectType` 信息组装 `RestoreProjectVersionResult` 的 `project`（保留完整 `scene`，因为 `editor-shell.tsx` `handleVersionRestored` 需要 `project.scene`），不再执行 `s.Find` 和材质回填（恢复后的编辑器使用本地场景，贴图通道在下次 GET 时回填；若必须与 GET 完全一致，需确认当前恢复响应是否含回填后的场景——现状 `RestoreVersion` 用了 `s.Find` 所以有回填，应改为在内存中对 `input.Scene` 做同样的贴图回填或保留单次回填查询，二者取一，避免额外整场景回读）。
  - 文档化例外：`restore` 响应仍返回完整 `ProjectDetail` 是编辑器刷新所需，不纳入“最小响应”范围。

#### 4.2.5 `DELETE /v1/projects/:id/versions/:versionId`

- 归属校验改为轻量查询即可；删除本身已不读取场景；无返回体变化。

### 4.3 公开目录/分享接口（P1/P2）

#### 4.3.1 现状审计

- 公开接口 `public/handler.go` 已对部分 GET 设置 `Cache-Control: public, s-maxage=N, stale-while-revalidate=300`：
  - 300s：`/v1/languages`、`/v1/meta/bootstrap`、`/v1/project-types`
  - 60s：`/v1/library/assets|materials|environments|lights|catalog`、`/v1/templates`、`/v1/showcase/featured`
  - 无缓存：`/v1/showcase/share/:token/status`、`/v1/showcase/share/:token`、`/v1/showcase/:slug`、`/v1/library/models/:id`
- 公开目录单个列表会查询翻译、默认语言、项目类型配置；`catalog` 顺序执行 4 个列表（材质、环境、灯光、素材），冷请求会产生十余条小查询。
- 公开接口的语言解析顺序是 `query.locale → Accept-Language → 默认语言`；但大多数 Web 调用只带 `Accept-Language`，**未带 `locale` 查询参数**（例如 `workspace-panel.tsx` 的 `/v1/templates?projectTypeId=...`、`editor-shell.tsx` 的 `/v1/project-types` 与 `/v1/library/catalog?...`、`api.ts` 的 `cachedFetch`/`apiFetch` 未自动附加 locale）。
- Vercel CDN 缓存键不包含 `Accept-Language`（且 `Vary` 不能可靠地作为缓存键维度）。当前若命中缓存，可能把 A 语言的响应发给 B 语言用户——**这是加缓存前必须先修的缺陷**。

#### 4.3.2 公开缓存改造（推荐方案）

1. **locale 进入 URL**：
   - 所有 Web 侧公开只读请求显式附加 `locale=<当前语言>`：`apiFetch` / `cachedFetch` 对公开 GET 自动加（或各调用点显式拼接），覆盖编辑器首屏、工作台模板/项目类型/素材加载、分享页 SSR 的公开目录请求、`proxy.ts` 的分享状态请求。
   - 服务端行为：当 `locale` query 存在时按它解析；当 `locale` 缺失时仍兼容按 `Accept-Language` 解析，但对这类响应禁止 CDN 缓存（返回 `Cache-Control: private, no-store` 或不设置 public 缓存头），避免串语言；也可以统一强制要求公开客户端传 `locale`。
2. **CDN 头**：
   - 在现有 `Cache-Control` 基础上增加 Vercel 优先识别的 `Vercel-CDN-Cache-Control`（例如 `public, s-maxage=300, stale-while-revalidate=300`），`Cache-Control` 保留为兜底；保持 `s-maxage` 不给浏览器 `max-age`，避免浏览器缓存旧目录。
   - 只对成功的 `200` 响应设置可缓存头；`4xx/5xx`（尤其分享 token/revoked、slug 未发布）不要缓存，防止短暂 404 或已撤销状态被边缘固化。
   - 确保公开响应不设置 `Set-Cookie`、不带 `Vary: Cookie` / `Vary: *`；公开路由不读取登录态，满足 Vercel 可缓存条件（浏览器即使带 Cookie 也不影响 CDN 缓存资格）。
3. **TTL 建议**（可按后台改价/素材更新及时性调整）：

| 接口 | `s-maxage` | `stale-while-revalidate` | 说明 |
| --- | --- | --- | --- |
| `/v1/languages`、`/v1/meta/bootstrap`、`/v1/project-types` | 1800s | 300s | 变更极少，后台修改最多延迟约 30 分钟 |
| `/v1/library/assets`、`materials`、`environments`、`lights`、`catalog` | 60s | 60~300s | 公开目录；与现有 60s 一致 |
| `/v1/templates` | 60s | 60~300s | 模板场景随响应返回，命中缓存收益大 |
| `/v1/showcase/featured` | 60s | 300s | 需确认下架/精选变更的可接受延迟 |
| `/v1/library/models/:id` | 60~300s | 300s | 模型 manifest 若无用户私有语义可缓存；需确认所有调用方无鉴权依赖 |
| `/v1/showcase/:slug` | 60s 或先不缓存 | 0 或短 | 公开作品页；下架后最多 stale 60s（若要求立即生效则改为更新时 CDN purge，或先保持不缓存） |
| `/v1/showcase/share/:token` | **先保持 no-store** | — | 撤销/过期需立即生效；且当前每次访问写 `showcase_share_view` 审计，CDN 命中会丢审计。若后续要缓存，采用短 TTL（如 30s）+ 撤销时 purge，或明确接受审计口径变化 |
| `/v1/showcase/share/:token/status` | 保持 no-store | — | 作为撤销/过期的权威检查，查询已很小，仅优化重复查询 |
| 项目/用户/管理端接口 | `no-store` | — | 带会话与个人数据，绝不设 public 缓存 |
| 分享页 SSR 的 `/v1/showcase/share/:token` 文档请求 | 保持 no-store | — | 同上，撤销语义优先 |

4. **ETag/304（可选，P2）**：公开响应可基于响应数据（排除每次都变的 `meta.timestamp`）生成 ETag，命中 `If-None-Match` 返回 304；主要用于减少重复传输，不减少首次 MISS 的 DB 查询，优先级低于 CDN TTL 与 locale 键修正。
5. **验收**：部署后对同一 URL 连续请求两次，第二次 `x-vercel-cache: HIT`；分别用 `locale=zh-CN` / `locale=en-US` 验证两份缓存独立；`/v1/showcase/share/...` 与项目接口响应头保持 `no-store`；分享撤销后立即返回 410。

#### 4.3.3 未命中缓存时的查询优化（P1）

- `readLocale` 目前每个请求调用 `ListLanguages`；`ListPublic*` 每个列表又各自读取默认语言和项目类型配置。改造为：
  - **请求级快照**：在请求上下文一次性读取 `languages`、`defaultLocale`，并把 `projectTypeConfig` 在同一请求内复用（可挂在 `gin.Context` 或作为参数传入 store 方法），`catalog` 的 4 个列表共享同一份元数据。
  - **合并翻译查询**：如果列表方法当前对每个列表分别查翻译，保持每次列表 1 次翻译查询；不要按行 N+1。
  - **并行 `catalog`（可选）**：材质/环境/灯光/素材四个列表在同一个 `projectTypeConfig` 元数据下可并行；需评估连接池并发与共享 Pooler 连接数，避免瞬时连接放大。先做请求级缓存再做并行。
  - **进程内短 TTL 缓存（可选）**：语言表、项目类型配置可加 30~60s 内存缓存（只影响暖实例，每实例独立，容错靠 TTL）；不做跨实例失效通知，后台修改允许 TTL 延迟。若引入必须明确“非强一致”。
- 公开 `catalog` 当前响应体包含素材 `geometry`（当前 208 条总量约 320 KB）和模板 `scene`（16 条约 214 KB），绝对量不大，且 Web 端 `buildStarterScene` 依赖素材列表里的 `geometry` 直接构建初始场景；**P0/P1 不拆公开素材/模板字段**，避免改坏编辑器新建流程。

---

## 5. 列表/详情字段拆分（P2，面向素材与用户素材）

### 5.1 管理端与用户素材列表

- `content/store_assets.go` 的 `assetSelect` 包含 `geometry, variant_params, bbox, anchors, metrics`；`ListAssets`、`ListUserAssets`（`/v1/library/my-assets`，编辑器 `limit=100`）及管理端素材列表都全量返回。
- 改造为“摘要列表 + 详情”：
  - 列表字段：`id, key, project_type_id, category, kind, material_id, thumbnail_url, triangle_count, family_key, tags, is_system, is_active, sort_order, source, review_status, created_at, updated_at`（及翻译统计/名称），返回 `AssetPresetSummary`。
  - 详情接口：保留 `GET /v1/admin/library/assets/:id` 返回全量；公开/用户侧新增 `GET /v1/library/assets/:id`（校验 `is_active`、已审核/归属）返回 `geometry, variant_params, bbox, anchors, metrics`。
  - 编辑器 `library-panel.tsx`：网格先拿摘要与缩略图；用户点击添加到场景时再请求详情，拿到 `geometry` 等后调用现有 `addAsset`。工作台 `buildStarterScene` 当前依赖 `assets` 的 `geometry`，需改为按需拉取或保留该内部路径的全量调用（需改 `workspace-panel.tsx` 与 `buildStarterScene` 调用方）。
  - 管理端编辑抽屉若直接把列表行当编辑记录，改为打开时按 id 拉详情。
- 风险：增加一次点击请求与加载态；需确认素材详情接口支持未审核用户素材的权限边界。若 UI 体验不接受额外延迟，可仅对管理端列表与超过阈值（如单条 geometry > 16 KB 或用户素材）启用拆分。

### 5.2 公开素材/模板

- 当前总量小（素材 geometry 约 320 KB、模板 scene 约 214 KB），不列入首批改造；后续可结合前端按需加载再拆，避免破坏 `buildStarterScene` 与教育类默认模板。

---

## 6. 数据库/写入层补充建议

1. **项目节点数/指标列（可选，P2）**：如果 SQL `jsonb_array_length(scene->'nodes')` 在数据库侧造成 CPU 压力，可给 `projects` 增加 `node_count`（或 `scene_stats`）并在所有写入路径维护；当前自动保存暂停期间非必需。
2. **版本指标列与回填（P1，版本列表需要）**：
   - 新增迁移给 `project_versions` 增加 `node_count`、`triangle_count`、`byte_size`（编号按仓库迁移 journal 顺延，实施前核对当前最大编号与生产迁移状态）。
   - 写入路径与一次性回填见 4.2.2；回填校验所有 34 行指标与旧 `sceneMetrics` 一致。
3. **`fillMaterialTextures` 调用收敛**：只在完整详情 GET（以及需要保持现状的发布/恢复单次构建）调用；`List`/`Update`/`SaveScene`/`Create`/`Copy`/`Unpublish`/存在性检查不得触发。
4. **查询日志验证**：上线后在测试/预发用相同请求对比 SQL 次数与返回字节；`pg_stat_statements` 若可用，观察 `projects` 查询的 `rows/bytes`（当前生产重启后历史统计不完整，不能作为基线证据）。

---

## 7. 分阶段落地与验收

### P0（先止血，1 个 PR 可完成）

范围：

- `projects.Store.List` 摘要查询；
- 保存链路：`FindMeta`、`SaveScene` 单次/标量读取、最小保存结果、无提交后 `Find`、无材质回填；
- `PATCH /projects/:id` 摘要返回；
- `Create`/`Copy` 摘要返回与 DB 内复制；
- `thumbnail`、`publish`、`unpublish` 轻量归属校验与最小返回（发布保持单次完整场景读取）；
- 工作台/编辑器/分享调用方与 `packages/shared` 响应类型同步。

验收标准（上线前在预发/本地用测试项目验证，生产部署后回查）：

| 指标 | 目标 |
| --- | --- |
| `GET /v1/projects` 查询是否包含 `scene` | 否；20 条列表响应无 `scene` |
| 单次含场景 `PUT /v1/projects/:id` 的 Pooler 返回数据 | 不再返回完整场景（正常路径仅元数据/标量；对比改造前约 3 次完整场景） |
| 单次保存响应体 | 仅摘要字段，不含 `scene` |
| 保存业务行为 | `If-Match` 冲突、v3 门禁、缩小保护、备份版本头、审计 metadata（节点数）与旧版一致 |
| 项目加载/另存副本/发布/版本恢复 | 编辑器首屏可加载；副本含完整场景；发布快照与旧版一致；恢复后场景与版本一致 |
| Supabase Egress 日增量 | 自动保存关闭 + P0 上线后显著下降（手动保存次数级别）；关注 Shared Pooler 曲线 |
| Vercel Incoming | 自动保存关闭后应回落到手动保存级别；若仍高需检查 pagehide flush/旧客户端/编辑器外的保存调用 |

### P1（版本与公开缓存）

1. 版本历史：`resolveVersionProject` 轻量；新增版本指标列 + 回填；`ListVersions` 不选 `scene`；`RestoreVersion` 合并读取并保留恢复响应契约。
2. 公开缓存：
   - 全量 Web 公开 GET 传 `locale`；
   - 服务端缺 `locale` 时禁用 CDN 缓存或按语言显式化；
   - `Vercel-CDN-Cache-Control` + 仅 200 缓存 + 错误不缓存；
   - 确认 public 路由无 `Set-Cookie`/`Vary` 隐患。
   - 请求级元数据复用与 `catalog` 查询收敛。
3. 验收：
   - 版本列表 SQL 不出现 `v.scene`，响应仍为 `ProjectVersionSummary`；
   - 连续请求公开接口 `x-vercel-cache` 由 `MISS` 变 `HIT`；不同 `locale` 返回各自语言且互不污染；
   - `share/status` 与 `share/:token` 在撤销后立即 410，不返回缓存旧内容；
   - 公开接口冷请求 DB 查询数下降（记录改造前后对比）。

### P2（可选优化）

- 素材/用户素材/管理端列表拆分摘要与详情；
- 分享页/公开作品页缓存策略（短 TTL 或 CDN purge + 审计口径确认）；
- 场景写入体优化：请求 gzip/brotli 解码（同时确认浏览器端压缩实现）、增量/分块保存、保存频率与场景大小联动；这是降低 Vercel Incoming 的关键，P0 不解决它；
- 项目 `node_count` 等指标列与 DB CPU 监控；
- `GET /v1/projects/:id/meta` 若在 P0 未加，编辑器覆盖/冲突分支改用最小字段读取。

---

## 8. 风险与兼容性

| 风险 | 应对 |
| --- | --- |
| Web 与 API 分属 Vercel 项目，发布不同步 | P0 响应保留旧客户端真正读取的字段（保存响应保留 `id/name/revision` 并新增字段）；发布结果 `project` 改成摘要前先同步 Web 类型与部署顺序；避免删除旧字段直到确认无调用方 |
| 旧客户端/桌面端仍依赖完整响应 | 保留 `GET /v1/projects/:id` 与版本详情完整返回；`Create`/`Copy`/`Update`/`Save` 去除场景前全局检索确认调用方（当前仓库内调用方只读 `id` / `revision` / `name`）；如有外部客户端需兼容期 |
| 版本指标回填不一致 | 迁移脚本逐行按旧 `sceneMetrics` 口径回填并比对 34 行；列表额外断言指标非负 |
| `schema_version` 列与场景内 `schemaVersion` 不一致 | P0 元数据 SQL 用 `coalesce((scene->>'schemaVersion')::int, schema_version)` 标量兜底；落地前抽查所有项目与版本 |
| 版本恢复响应去掉 `Find` 后材质贴图通道未回填 | 对恢复输入场景执行与 `fillMaterialTextures` 等价的内存回填（或保留一次材质查询），保证响应与改造前 `GET` 视角一致 |
| 公开缓存串语言 | locale 必须进入 query；缺 locale 不返回 public 缓存头；上线后双语/多语实测 |
| 公开缓存导致下架/撤销延迟 | 分享 token 先不缓存；公开 slug/featured 评估可接受延迟或失效 purge；状态接口保持 no-store |
| 分享 CDN 缓存导致审计次数下降 | 分享内容接口默认不缓存；若后续缓存，更新审计口径（例如仅记录首次/非缓存访问） |
| 后台更新后目录延迟 | TTL 设短（60s）并文档说明；必要时在管理端保存后触发 CDN purge（P2） |
| 增加 DB 查询数或连接竞争（并行 catalog） | 先请求级缓存，后评估并行；监控 Pooler 连接与延迟 |
| 生产 API 当前 `402 DEPLOYMENT_DISABLED` | 先恢复 API 部署/项目可用性，否则任何 P0 代码无法上线；自动保存关闭已提交但需确认 Web 端新版本已实际部署 |

---

## 9. 明确不做 / 后续单独立项

- 客户端场景增量 diff、分块上传、压缩请求体：需要改保存协议与冲突模型，单独立项；在此之前恢复自动保存必须同时设置大场景保护（例如按场景大小降低保存频率或禁止超大场景自动上传）。
- 场景存储拆表/对象存储（scene 存 Supabase Storage/外部对象存储后 DB 只存指针）：能根治大 JSON 读写，但涉及读取链路、分享快照、版本备份与导出，放在 P3 评估。
- 修改 Supabase 套餐/迁移组织空间：属于运维决策，不在本接口方案内。

---

## 10. 实施前需确认的少量决策点

1. `publish` 响应是否保留 `project` 字段（推荐改为 `ProjectSummary`，前端零使用）。
2. 公开 `showcase/:slug`、`featured` 是否接受 60s 级别下架延迟；分享内容接口在撤销即时性与缓存收益之间，默认选择**先不缓存**。
3. 素材列表摘要/详情拆分是否本轮做（推荐放到 P2，先完成项目/版本/公开元数据缓存）。
4. P0 发布顺序：API 与 Web 同批部署，或 API 先上线兼容字段、Web 后切换类型。

以上确认后再进入代码实施与迁移。
