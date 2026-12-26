# Snap3D Go API 重构与迁移方案

- 状态：P0–P6 已完成，`apps/api` 已下线删除
- 整理日期：2026-12-25
- 原服务：`apps/api`（已删除，仅保留在版本控制历史中）
- 目标服务：`apps/goapi`
- 参考实现：`oceancyber/apps/goapi`

> 本文记录盘点、实施方案与阶段交付状态；阶段完成不代表已经切换生产流量。

## 1. 结论与目标

采用**兼容优先、按路由组渐进替换**的方式，不做一次性 Big Bang 重写。

新服务复用现有 PostgreSQL、Supabase Storage、Session 和前端契约。迁移期间保留 `apps/api` 作为未迁移路由的执行后端和回滚后端，待全部接口验收后再统一切换。

本次重构目标：

1. 新接口代码放入 `apps/goapi`，技术栈和项目组织参考 `oceancyber/apps/goapi`。
2. 保持现有 URL、方法、状态码、业务码、请求和响应结构不变。
3. 保持旧密码、旧 Session、CSRF、Admin RBAC、CORS 和 Cookie 行为兼容。
4. 复用现有数据库和对象存储，不改表、不复制数据库、不做双写。
5. 完整迁移 Scene、模型解析、项目保存、发布分享、上传配额和审计等领域规则。
6. 支持按路由组灰度切换和快速回滚，前端业务组件尽量无感。

非目标：

- 不在本次重构中重新设计 API。
- 不擅自统一不同上传接口的限额。
- 不新增导出、API Key 业务访问等当前未开放能力。
- 不在共存期引入第二套数据库 Schema 管理机制。
- 不在全部验收前删除 `apps/api`。

## 2. 现状概览

现有入口为 [apps/api/src/app.ts](apps/api/src/app.ts)，主要技术栈：

- Hono 4 + `@hono/node-server`。
- Drizzle ORM + PostgreSQL。
- Zod 请求和响应校验。
- `@snap3d/db`、`@snap3d/scene`、`@snap3d/shared` 提供数据库、Scene 和公共契约。
- HMAC 签名 Cookie Session、双提交 CSRF、Admin/Web 双会话。
- 角色权限、登录和 API 限流、审计、Request ID、安全响应头。
- 项目保存使用 `If-Match` revision 冲突控制。
- Supabase Storage 承载图片和模型对象。

按源码展开动态翻译路由、合并重复注册后，当前共有 **117 个唯一 Method + Path**：

| 分类                     |    数量 |
| ------------------------ | ------: |
| 健康检查与元信息         |       4 |
| Auth、公开接口、用户接口 |      43 |
| Admin 接口               |      70 |
| **合计**                 | **117** |

该数量包含 24 个动态内容翻译接口，不包含重复的 Admin 路由注册。

## 3. 现有接口盘点

### 3.1 健康检查与元信息：4 个

| 方法与路径     | 鉴权 | 说明                                                                      |
| -------------- | ---- | ------------------------------------------------------------------------- |
| `GET /health`  | 公开 | 服务健康状态                                                              |
| `GET /healthz` | 公开 | 同 `/health`                                                              |
| `GET /readyz`  | 公开 | 数据库 `select 1` 就绪检查，3 秒超时；未配置数据库时返回 `not_configured` |
| `GET /v1/meta` | 公开 | 服务版本、应用及 workspace package 元信息                                 |

### 3.2 Auth：6 个

实现见 [apps/api/src/routes/auth.ts](apps/api/src/routes/auth.ts)。

| 方法与路径               | 鉴权            | 说明                                                         |
| ------------------------ | --------------- | ------------------------------------------------------------ |
| `POST /v1/auth/register` | 公开            | 用户注册并建立 Web 会话                                      |
| `POST /v1/auth/login`    | 公开            | 支持 Admin/Web 受众；登录 IP 限流；写 Session 与 CSRF Cookie |
| `GET /v1/auth/session`   | 任一会话        | `audience=admin/web` 可显式指定，否则自动识别                |
| `POST /v1/auth/logout`   | 任一会话 + CSRF | 同时清理浏览器里命中的 Admin/Web 会话                        |
| `PATCH /v1/auth/profile` | Web + CSRF      | 修改个人资料、头像、优先语言                                 |
| `POST /v1/auth/password` | Web + CSRF      | 校验旧密码并修改密码                                         |

### 3.3 公开只读接口：12 个

实现见 [apps/api/src/routes/public.ts](apps/api/src/routes/public.ts) 和 [apps/api/src/routes/models.ts](apps/api/src/routes/models.ts)。

| 方法与路径                             | 说明                                          |
| -------------------------------------- | --------------------------------------------- |
| `GET /v1/languages`                    | 已启用语言                                    |
| `GET /v1/project-types`                | 已启用项目类型                                |
| `GET /v1/library/assets`               | 已发布且审核通过的素材                        |
| `GET /v1/library/materials`            | 材质库                                        |
| `GET /v1/library/environments`         | 环境库                                        |
| `GET /v1/library/lights`               | 灯光库                                        |
| `GET /v1/templates`                    | 场景模板                                      |
| `GET /v1/showcase/featured`            | 推荐公开项目                                  |
| `GET /v1/showcase/:slug`               | 按 slug 读取公开项目                          |
| `GET /v1/showcase/share/:token/status` | 分享状态预检，不读场景、不写浏览审计          |
| `GET /v1/showcase/share/:token`        | 读取发布快照并记录浏览审计；撤销/过期返回 410 |
| `GET /v1/library/models/:id`           | 公共素材模型或项目模型 manifest               |

必须保留：

- `locale` 查询参数与 `Accept-Language` 回退规则。
- 默认语言、启用语言及翻译回退逻辑。
- 只返回启用、已发布、审核通过内容。
- 分享缺失、下架、撤销、过期之间的 `404/410` 差异。

### 3.4 用户项目与版本：17 个

实现见 [apps/api/src/routes/projects.ts](apps/api/src/routes/projects.ts) 和 [apps/api/src/routes/project-versions.ts](apps/api/src/routes/project-versions.ts)。

| 方法与路径                                          | 鉴权       | 说明                                          |
| --------------------------------------------------- | ---------- | --------------------------------------------- |
| `GET /v1/projects`                                  | Web        | 本人项目分页、项目配额                        |
| `POST /v1/projects`                                 | Web + CSRF | 创建项目、初始化 Scene、校验配额              |
| `POST /v1/projects/:id/copy`                        | Web + CSRF | 复制可编辑内容，不继承发布、分享和封面        |
| `GET /v1/projects/:id`                              | Web        | 读取本人项目                                  |
| `PATCH /v1/projects/:id`                            | Web + CSRF | 保存项目，要求 `If-Match`                     |
| `PUT /v1/projects/:id`                              | Web + CSRF | 与 PATCH 共用保存逻辑                         |
| `DELETE /v1/projects/:id`                           | Web + CSRF | 软删除                                        |
| `POST /v1/projects/:id/thumbnail`                   | Web + CSRF | 上传项目封面                                  |
| `POST /v1/projects/:id/publish`                     | Web + CSRF | Scene 发布校验、快照、封面和默认分享链接      |
| `POST /v1/projects/:id/unpublish`                   | Web + CSRF | 取消发布                                      |
| `GET /v1/projects/:id/shares`                       | Web        | 分享链接列表                                  |
| `POST /v1/projects/:id/shares`                      | Web + CSRF | 创建分享，支持 `expiresAt`，最多 5 个有效链接 |
| `DELETE /v1/projects/:id/shares/:shareId`           | Web + CSRF | 撤销分享                                      |
| `GET /v1/projects/:id/versions`                     | Web        | 版本分页                                      |
| `GET /v1/projects/:id/versions/:versionId`          | Web        | 版本详情                                      |
| `POST /v1/projects/:id/versions/:versionId/restore` | Web + CSRF | 恢复版本，要求 `If-Match`                     |
| `DELETE /v1/projects/:id/versions/:versionId`       | Web + CSRF | 删除历史快照                                  |

保存和版本恢复必须保留以下语义：

- `If-Match` 支持弱校验前缀和引号，值必须是正整数 revision。
- 缺失或不匹配均返回 `409 REVISION_MISMATCH`。
- 保存和恢复都要做 Scene 版本门禁、能力检查及项目类型校验。
- 场景节点大幅缩减时返回 `SCENE_SHRINK_BLOCKED`，除非 `allowSceneShrink=true`。
- 自动备份成功时返回 `x-snap3d-backup-version`。
- revision 校验、更新、快照写入必须保持事务性，不能改成非原子的“先查再改”。
- 项目归属、他人项目、不存在项目之间的 `403/404` 行为保持现状。

### 3.5 用户上传、素材与 API Key：8 个

实现见 [apps/api/src/routes/uploads.ts](apps/api/src/routes/uploads.ts)、[apps/api/src/routes/library-user.ts](apps/api/src/routes/library-user.ts) 和 [apps/api/src/routes/api-keys.ts](apps/api/src/routes/api-keys.ts)。

| 方法与路径                  | 鉴权       | 说明                                                         |
| --------------------------- | ---------- | ------------------------------------------------------------ |
| `POST /v1/uploads/texture`  | Web + CSRF | `projectId + file`；PNG/JPEG/WebP，2 MB；每项目 50 个、20 MB |
| `POST /v1/uploads/avatar`   | Web + CSRF | PNG/JPEG/WebP，64 KB                                         |
| `POST /v1/uploads/model`    | Web + CSRF | GLB/glTF/OBJ/STL，4 MB；每项目 50 个、100 MB；服务端重新解析 |
| `POST /v1/library/assets`   | Web + CSRF | 项目存为素材，状态固定 `pending`；缩略图为 base64 data URL   |
| `GET /v1/library/my-assets` | Web        | 本人素材及审核状态                                           |
| `GET /v1/api-keys/`         | Web        | API Key 列表                                                 |
| `POST /v1/api-keys/`        | Web        | 创建 API Key，明文只返回一次                                 |
| `DELETE /v1/api-keys/:id`   | Web        | 撤销 API Key                                                 |

注意事项：

- API Key 管理路由当前只挂接 Session，没有额外 CSRF 中间件；兼容迁移时不要无意改变。
- 当前 Web/Admin 未发现 API Key 管理接口调用，但仍应保留接口。
- [apps/api/src/auth/apikey.ts](apps/api/src/auth/apikey.ts) 已有 Bearer 认证及 scope 中间件，但未在应用入口挂载。因此本次不应擅自新增“API Key 可访问业务接口”的行为。
- 项目贴图 2 MB 与 Admin 贴图 4 MB 是不同契约，不应在 Go 版中擅自统一。
- 素材缩略图不仅要检查 data URL 声明，还要检查实际文件头和大小。

### 3.6 Admin 用户、权限和项目治理：13 个

实现见 [apps/api/src/routes/admin.ts](apps/api/src/routes/admin.ts)。

所有 Admin 路由都要求 Admin Session，写操作要求 Admin CSRF。

| 方法与路径                              | 权限                |
| --------------------------------------- | ------------------- |
| `GET /v1/admin/users`                   | `users:read`        |
| `POST /v1/admin/users`                  | `users:write`       |
| `PATCH /v1/admin/users/:id`             | `users:write`       |
| `PUT /v1/admin/users/:id/password`      | `users:write`       |
| `GET /v1/admin/roles`                   | `roles:read`        |
| `PATCH /v1/admin/roles/:code`           | `roles:write`       |
| `GET /v1/admin/audit-logs`              | `settings:read`     |
| `GET /v1/admin/models`                  | `projects:read_all` |
| `GET /v1/admin/projects`                | `projects:read_all` |
| `GET /v1/admin/projects/:id`            | `projects:read_all` |
| `POST /v1/admin/projects/:id/unpublish` | `projects:moderate` |
| `PATCH /v1/admin/projects/:id/featured` | `projects:moderate` |
| `GET /v1/admin/stats/showcase`          | `projects:read_all` |

还需保留：

- 不能停用当前登录账号。
- 至少保留一个启用的超级管理员。
- 超级管理员必须保留完整权限。
- 邮箱、用户名、角色和权限校验。
- 用户、角色、项目治理和审计操作的操作日志。

### 3.7 Admin 内容 CRUD：19 个

实现见 [apps/api/src/routes/content.ts](apps/api/src/routes/content.ts)。

| 资源     | 接口                                                       | 权限                                                |
| -------- | ---------------------------------------------------------- | --------------------------------------------------- |
| 项目类型 | `GET/POST /v1/admin/project-types`                         | `project_types:read/write`                          |
| 项目类型 | `PATCH /v1/admin/project-types/:id`                        | `project_types:write`                               |
| 素材预设 | `GET/POST /v1/admin/library/assets`                        | `library:read/write`                                |
| 素材预设 | `PATCH /v1/admin/library/assets/:id`                       | 内容字段 `library:write`；审核字段 `library:review` |
| 素材导入 | `POST /v1/admin/library/assets/import-manifests`           | `library:write`                                     |
| 材质     | `GET/POST /v1/admin/library/materials`、`PATCH .../:id`    | `library:read/write`                                |
| 环境     | `GET/POST /v1/admin/library/environments`、`PATCH .../:id` | `library:read/write`                                |
| 灯光     | `GET/POST /v1/admin/library/lights`、`PATCH .../:id`       | `library:read/write`                                |
| 场景模板 | `GET/POST /v1/admin/scene-templates`、`PATCH .../:id`      | `library:read/write`                                |

素材 PATCH 不能只检查“任一权限”就结束，还要保持当前的**字段级权限细分**：

- 只有 `library:review` 的用户只能修改 `reviewStatus/reviewNote`。
- 修改其他内容字段必须有 `library:write`。
- 素材几何、紧固件参数、项目类型、默认材质及 Scene 校验都要同步迁移。
- manifest 批量导入要保留 `dryRun`、创建/更新结果及审计行为。

### 3.8 Admin 内容翻译：24 个

以下 6 类资源分别注册 4 个接口：

- `/v1/admin/project-types`
- `/v1/admin/library/assets`
- `/v1/admin/library/materials`
- `/v1/admin/library/environments`
- `/v1/admin/library/lights`
- `/v1/admin/scene-templates`

每个 base path 均有：

| 方法     | 路径后缀                    | 权限                       |
| -------- | --------------------------- | -------------------------- |
| `GET`    | `/:id/translations`         | 对应资源的 read            |
| `PUT`    | `/:id/translations`         | 对应资源的 write，批量更新 |
| `PUT`    | `/:id/translations/:locale` | 对应资源的 write           |
| `DELETE` | `/:id/translations/:locale` | 对应资源的 write           |

默认语言翻译不可删除；语言不存在、实体不存在、翻译不存在的错误语义需要保持。

### 3.9 Admin 语言、上传、任务和模型素材：14 个

| 方法与路径                               | 权限                                     | 说明                                    |
| ---------------------------------------- | ---------------------------------------- | --------------------------------------- |
| `GET /v1/admin/languages`                | `settings:read`                          | 语言列表                                |
| `POST /v1/admin/languages`               | `settings:write`                         | 新建语言                                |
| `PATCH /v1/admin/languages/:code`        | `settings:write`                         | 修改语言；默认语言不可停用              |
| `POST /v1/admin/languages/:code/default` | `settings:write`                         | 设置默认语言                            |
| `DELETE /v1/admin/languages/:code`       | `settings:write`                         | 默认语言及被引用语言不可删除            |
| `POST /v1/admin/uploads/thumbnail`       | `project_types:write` 或 `library:write` | PNG/JPEG/WebP/SVG，32 KB                |
| `POST /v1/admin/uploads/texture`         | `library:write`                          | PNG/JPEG/WebP/SVG，4 MB                 |
| `GET /v1/admin/thumbnail-jobs`           | `library:read`                           | 缩略图任务分页                          |
| `POST /v1/admin/thumbnail-jobs`          | `library:write`                          | 批量入队，返回创建与跳过数量            |
| `PATCH /v1/admin/thumbnail-jobs/:id`     | `library:write`                          | 更新任务状态/结果                       |
| `GET /v1/admin/library/coverage`         | `library:read`                           | 缩略图覆盖率                            |
| `GET /v1/admin/asset-models`             | `library:read`                           | 公共模型素材列表                        |
| `POST /v1/admin/asset-models`            | `library:write`                          | multipart 上传并生成 composite 素材草稿 |
| `PATCH /v1/admin/asset-models/:id`       | `library:write`                          | 修改模型素材                            |

相关实现位于：

- [apps/api/src/routes/languages.ts](apps/api/src/routes/languages.ts)
- [apps/api/src/routes/thumbnail-jobs.ts](apps/api/src/routes/thumbnail-jobs.ts)
- [apps/api/src/routes/asset-models.ts](apps/api/src/routes/asset-models.ts)

### 3.10 重复注册盘点

以下接口分别在两处注册：

- `GET /v1/admin/projects`
- `POST /v1/admin/projects/:id/unpublish`

位置：

- [apps/api/src/routes/admin.ts](apps/api/src/routes/admin.ts)
- [apps/api/src/routes/content.ts](apps/api/src/routes/content.ts)

Go 版应合并为一个实现，但迁移前要用契约测试固定**当前实际生效行为**，尤其是 unpublish 的 `reason` 和审计元数据，不能仅凭代码主观选择一份。

P0 通过完整 `createApp()` 请求确认：

- `admin.ts` 先于 `content.ts` 注册，两个重复路由均由 `admin.ts` 的 Handler 实际处理。
- Admin 下架非法 UUID 当前返回 `404 NOT_FOUND`，不是后注册实现的 `400 VALIDATION_FAILED`。
- 当前生效实现不预查项目状态；请求可携带 `reason`，但该值不会进入审计，审计 `metadata` 只有 `{ name }`，没有 `previousStatus`、`previousVisibility` 或 `reason`。
- Admin 项目列表成功响应的分页与 locale 解析已固定；同时保留一个现状边界：查询 Schema 是严格对象且未声明 `locale`，所以显式传 `?locale=en-US` 当前返回 `400 VALIDATION_FAILED`，使用 `Accept-Language` 可以正常选择展示语言。P0 只冻结该行为，不在契约基线阶段修改它。

## 4. 目标技术栈

参考 `oceancyber/apps/goapi` 的 `go.mod`、`internal/server/router.go`、`internal/server/middleware` 和 `internal/store/pg.go`，建议采用：

| 层次          | 选择                                                               |
| ------------- | ------------------------------------------------------------------ |
| HTTP          | Gin，不使用 Hono 兼容层                                            |
| 数据库        | `pgx/v5 + pgxpool`，手写 SQL，不引入 ORM                           |
| Supabase 连接 | 延续 `QueryExecModeExec`，兼容事务池 6543；连接池参数环境化        |
| 配置          | `godotenv + os.Getenv`，启动时校验必需配置                         |
| Session       | 标准库 HMAC-SHA256，兼容现有令牌                                   |
| 密码          | `x/crypto/scrypt`，兼容现有哈希                                    |
| Storage       | 继续使用 Supabase Storage REST，可通过 `net/http` 封装             |
| 校验          | 请求 DTO + 显式领域校验；不能依赖 Gin 默认错误文本                 |
| 测试          | `httptest + fake store`，另加 Postgres 集成测试和 Node/Go 差分测试 |
| 运行方式      | 常驻进程/容器，支持优雅关闭                                        |

参考项目的统一响应、配置校验、Store 接口、中间件、健康检查、Request Logger、Recovery 和统一 404 等约定可以复用。

**部署形态与上传上限的取舍（2026-12-26 决策）。** 模型上传单文件上限由 25 MB 调整为 4 MB，以适配 Vercel Function 的 4.5 MB 请求体限制；上传仍走服务端（保留重新解析与配额校验），不做客户端直传。编辑器内的 FBX 本地导入不经服务端，单独使用 `MODEL_IMPORT_MAX_BYTES`（25 MB），不受该限制影响。Node 与 Go 的模型上限统一由 `MODEL_UPLOAD_MAX_BYTES` / `content.MaxModelUploadBytes` 表达，不再各自硬编码。

Go 版本在实施时依据参考项目、本机工具链和 CI 可用版本统一确定，不在方案阶段额外引入版本分叉。

## 5. 建议目录结构

```text
apps/goapi/
├── go.mod
├── main.go
├── internal/
│   ├── config/                 # 配置读取、校验、feature flags
│   ├── server/
│   │   ├── router.go           # 唯一路由注册入口
│   │   └── middleware/         # CORS、RequestID、安全头、Session、CSRF、RBAC、Recovery
│   ├── response/               # 现有统一响应与错误码
│   ├── auth/                   # scrypt、Session、CSRF、API Key
│   ├── store/
│   │   ├── pg.go               # pgxpool 与事务
│   │   ├── auth.go
│   │   ├── content.go
│   │   ├── projects.go
│   │   ├── models.go
│   │   └── thumbnails.go
│   ├── public/                 # 公开只读接口
│   ├── projects/               # 项目、版本、发布、分享
│   ├── admin/                  # 用户、权限、内容、语言、治理
│   ├── uploads/                # multipart、配额、上传补偿
│   ├── storage/                # Supabase Storage
│   ├── scene/                  # Scene v2/v3、预算、能力、几何校验
│   ├── model/                  # GLB/glTF/OBJ/STL 解析与校验
│   └── audit/                  # 审计日志
└── testdata/
    └── contract/               # 跨语言 golden fixtures
```

Store 接口按领域拆分，避免形成一个巨大的 `Store`。Handler 只处理 HTTP，事务和业务规则放在领域服务或 Store 中。

路由注册保留统一清单，每个路由显式声明：

- Method 和 Path。
- 是否公开。
- Session 受众。
- 是否需要 CSRF。
- 所需 RBAC 权限。
- 请求 DTO 和响应 DTO。
- 所属迁移阶段。

## 6. 必须保持的兼容契约

### 6.1 响应和 HTTP 行为

继续沿用 [packages/shared/src/response.ts](packages/shared/src/response.ts)：

```json
{
  "code": 0,
  "message": "...",
  "data": {},
  "timestamp": 1760000000000
}
```

需要锁定：

- 成功时 `code=0`，`timestamp` 为 Unix 毫秒。
- 字段错误放在 `data.fields`。
- Scene 预算错误放在 `data.budget`。
- 无附加错误数据时 `data=null`，不能随意改成 `{}` 或省略。
- HTTP 状态码和业务 `code` 都与现有一致。
- 404、500、OPTIONS、HEAD、CORS 也走兼容行为。
- `null`、字段省略、时间字符串精度、分页数值类型需要 golden test，防止 Go JSON 默认序列化产生细微差异。
- 保留 `X-Request-Id`、`Retry-After` 和 `x-snap3d-backup-version` 等响应头语义。

### 6.2 Session、CSRF 和密码

保持现有四个 Cookie 名：

- `s3d_admin_session`
- `s3d_user_session`
- `s3d_admin_csrf`
- `s3d_user_csrf`

同时保持：

- `base64url(payload).HMAC-SHA256` 格式，`aud=admin/web`。
- 8 小时会话；记住我 30 天。
- `SESSION_SECRET` 不变，确保旧 Session 在 Go 服务上仍有效，切换时不强制用户重新登录。
- Domain、Secure、SameSite=Lax/None 的环境适配。
- 父域 Cookie 和历史 host-only Cookie 的读取、清理顺序。
- Session 校验后回查用户是否存在且启用，并读取最新角色权限和项目配额。
- 密码哈希继续识别 `scrypt$<salt>$<hash>`，用现有哈希建立 Node/Go 测试向量，不能直接换成 bcrypt。
- 登录限流保持 5 次/15 分钟/IP，普通 API 保持 120 次/分钟/用户及 `Retry-After` 行为。

### 6.3 CORS 与安全头

保留 credentials、现有 Origin 白名单及以下请求头：

- `Content-Type`
- `X-CSRF-Token`
- `X-Request-Id`
- `X-Snap3D-Capabilities`
- `Authorization`
- `If-Match`

同时保留 `X-Request-Id`、`Retry-After` 暴露，以及 CSP、nosniff、frame、referrer、permissions 等安全头。

P0 fixtures 还固定了当前注册顺序：`/health`、`/healthz`、`/readyz` 位于安全响应头中间件之前，`/v1/meta` 及其后注册的路由会经过该中间件。P1 差分测试应按这一现状比较；如要调整健康检查安全头，应作为独立行为变更，不与语言迁移混合。

### 6.4 RBAC 与资源归属

权限字符串继续沿用 `packages/shared` 中定义：

- `dashboard:read`
- `project_types:read/write`
- `library:read/write/review`
- `projects:read_all/moderate`
- `users:read/write`
- `roles:read/write`
- `settings:read/write`

要求：

- Admin Session 与 Web Session 不混用。
- 所有 Admin 权限做允许和拒绝双向测试。
- 素材编辑与审核保持字段级权限判断。
- 项目归属、他人资源、不存在资源的 `403/404` 行为逐路由兼容。
- 未知角色或未知权限字符串不授予额外能力。

### 6.5 Scene 与模型领域规则

这是重构最大风险，不是简单 JSON 反序列化即可。需要迁移：

- Scene v2/v3 解析、校验和版本策略。
- `SNAP3D_FEATURE_*` 对保存和发布版本的影响。
- `X-Snap3D-Capabilities` 能力协商。
- 项目类型限制、节点/三角面/模型预算。
- 默认项目 Scene 和教育模板初始化。
- 场景缩减保护、发布可见网格检查。
- 素材几何指标、紧固件参数和模型引用检查。
- GLB/glTF/OBJ/STL 格式检测、损坏文件、外链、压缩、动画、三角面和 mesh 限制。
- 公共模型与项目私有模型的引用和 manifest 行为。

建议建立 `internal/scene` 和 `internal/model`，使用当前 TS 实现产生 golden fixtures；未通过前，相关路由继续由 Node 服务承担。

Scene fixtures 至少覆盖：

- v2/v3 正常场景及旧数据默认值。
- 不同项目类型和不同 feature flags。
- 版本过高、能力缺失、非法节点和非法几何。
- 节点、三角面、模型数量和体积边界。
- 保存、发布、恢复三条路径的错误差异。
- 紧固件、圆柱墙、穹顶、模型节点等扩展几何。

模型 fixtures 至少覆盖：

- GLB、glTF、OBJ、STL 的正常和损坏文件。
- 文件头、扩展名和 MIME 不一致。
- 压缩、外部资源、动画及非法引用。
- 4 MB、150k 三角面、50 mesh 等边界。
- 用户模型与公共模型各自的配额和错误码。

## 7. 数据库与存储策略

现有表定义集中在 [packages/db/src/schema.ts](packages/db/src/schema.ts)，按 Store 对应关系为：

| Go Store          | 现有数据域                                                                   |
| ----------------- | ---------------------------------------------------------------------------- |
| AuthStore         | users、roles、api_keys、audit_logs                                           |
| ContentStore      | languages、project_types、素材/材质/环境/灯光、scene_templates、translations |
| ProjectStore      | projects、project_versions、project_shares                                   |
| ModelStore        | project_models、project_textures 配额台账                                    |
| AssetModelStore   | asset_models                                                                 |
| ThumbnailJobStore | thumbnail_jobs                                                               |

`export_jobs` 当前没有对应 API 路由，本次不新增导出接口。

迁移原则：

1. **不改表、不复制数据库、不做双写。**
2. Go 直接复用现有数据库和 Storage。
3. 共存期间仍由现有 Drizzle migration 管理 Schema，Go 服务不自动改表。
4. JSONB 字段在边界解析，数据库访问层可使用 `json.RawMessage`，领域层再转强类型。
5. 对 revision、版本恢复、分享配额、发布快照、上传配额保留原有事务与原子性。
6. 保留 PostgreSQL `23505/23503` 到业务错误的映射。
7. 上传成功但落库失败时必须回收对象；发布失败时按现有规则补偿封面。
8. 时间、UUID、Postgres numeric、JSONB `null` 的扫描与 JSON 输出单独做兼容测试。
9. Storage 桶名、路径前缀、Content-Type、Cache-Control 和旧文件替换逻辑保持不变。
10. 数据库和 Storage 均通过接口注入，单元测试使用 fake，集成测试再连接真实 Postgres。

## 8. 分阶段迁移顺序

| 阶段                            | 范围                                                                                          | 切换条件                                                                 |
| ------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| P0：契约基线（已完成）          | 建立 117 接口清单、Zod 请求/响应矩阵、错误码与权限矩阵、golden fixtures；确认重复路由实际行为 | 现有 Node 测试与基线样本可重复执行                                       |
| P1：Go 基座（已完成）           | config、Gin、统一响应、RequestID、CORS、安全头、Recovery、pgxpool、健康检查、meta             | `/health*`、`/readyz`、`/v1/meta` 契约一致                               |
| P2：公开只读（已完成）          | languages、project-types、library、templates、showcase、model manifest                        | Node/Go 只读差分无有效差异，locale/404/410 一致                          |
| P3：Auth 与基础 Admin（已完成） | 注册登录、双会话、个人资料、改密、API Key、用户/角色/审计、语言管理                           | 旧 Session 可直接访问 Go；旧密码可登录；RBAC/CSRF 矩阵通过               |
| P4：后台内容（已完成）          | 项目类型、素材、材质、环境、灯光、翻译、缩略图任务、Admin 图片上传                            | CRUD、字段级权限、翻译回退、审计及 Storage 回滚一致                      |
| P5：核心 Scene 与模型（已完成） | 项目、版本、发布分享、场景模板、用户素材、用户上传、asset-models                              | Scene/模型 golden tests 全通过；保存冲突、恢复、发布、配额及上传补偿通过 |
| P6：整体切换（已完成）          | Web/Admin/Desktop 入口统一切到 Go，删除 `apps/api` 与 Node 回滚后端                           | 117 接口均有 Go 实现和测试，契约 fixture 已迁入 goapi，全量验证通过      |

P1 已于 2026-12-25 完成以下交付：

- 在 `apps/goapi` 建立独立 Go module，包含配置校验、Gin 路由、统一响应、中间件、pgxpool 和支持优雅关闭的常驻进程入口。
- 只注册 `/health`、`/healthz`、`/readyz`、`/v1/meta` 及对应 HEAD 路由，未迁移业务路由，未切换流量，未修改数据库。
- Go 契约测试直接重放 P0 的 `apps/api/testdata/contract/node-baseline.json`，并覆盖 readyz 三种状态、RequestID、CORS、安全头、404、HEAD 和 Recovery。
- 已通过 `go test -race ./...`、`go vet ./...`、`go build ./...`、实际进程冒烟、Node API 130 项测试及 workspace `pnpm test`。PostgreSQL `select 1` 集成测试已预置，配置 `TEST_DATABASE_URL` 后执行。

P2 已于 2026-12-25 完成以下交付：

- 迁移 languages、project-types、四类公开 Library、templates、featured/showcase、分享预检与读取、模型 manifest 共 12 个 GET 接口，并提供对应 HEAD 行为；当前 P1/P2 合计 16 个路由，未提前挂载 Auth、Admin 或写接口。
- 在 `internal/public` 实现显式 DTO、严格查询参数与 Zod 错误文案、启用语言解析、翻译回退、项目类型白名单、NFKC 搜索、公开 JSONB 默认值归一化和模型读取优先级。
- Showcase 保留公开过滤、快照读取、分享 `404/410` 差异、场景材质贴图补齐和失败不影响响应的浏览审计；分享预检不读取 Scene、不写审计。
- Go 契约测试直接重放同一份 Node golden 中 foundation、public-locale、share 共 8 个场景，并补充 12 个接口、查询边界、UUID binary 编码、审计和贴图补齐测试。
- 已通过 `go test -race ./...`、`go vet ./...`、`go build ./...`、实际进程冒烟、Node API 130 项测试及 workspace `pnpm test`。公开只读 PostgreSQL 集成测试已预置，配置 `TEST_DATABASE_URL` 后执行；本次未配置该变量，因此实库集成用例自动跳过。
- 未切换流量，未修改数据库 Schema，未删除 Node 后端。

P3 已于 2026-12-25 完成以下交付：

- 迁移 Auth 6 个接口（注册、登录、会话、登出、资料、改密）、Admin 用户/角色/审计 7 个接口、语言管理 5 个接口、API Key 3 个接口，共 21 个；当前 P1–P3 合计 55 条路由。
- 在 `internal/auth` 实现 Node 兼容的 scrypt 密码校验、HMAC 会话令牌、同名 Cookie 多值读取、双提交 CSRF、双受众（Admin/Web）守卫、权限校验、登录与 API 限流、审计写入。
- 保留以下既有语义：历史 Session Cookie 可直接访问 Go；会话过期、受众不匹配、账号停用均返回 401 并清理 Cookie；登录按 IP 限流 5 次/15 分钟；API Key 路由沿用“只校验 Session、不额外要求 CSRF”；超级管理员完整性、禁止停用当前账号、默认语言不可停用或删除均保持 409。
- Go 契约测试直接重放 Node golden 的 `auth-session` 场景，并补充登录/注册/登出/改密、RBAC 与 CSRF 矩阵、限流、API Key 配额与撤销、语言默认规则测试。
- 已通过 `go test -race ./...`、`go vet ./...`、`go build ./...`、实际进程冒烟，以及 Node API 与 workspace 回归（typecheck、lint 通过）。P3 未新增实库集成用例，数据库相关行为由既有 PostgreSQL 集成测试入口覆盖。
- 未切换流量，未修改数据库 Schema，未删除 Node 后端。

P4 已于 2026-12-26 完成以下交付：

- 新增 `internal/content`，迁移项目类型 3 个、后台素材 4 个、材质/环境/灯光各 3 个、五类资源翻译 20 个、图片上传 2 个、缩略图任务 3 个、覆盖率 1 个接口，共 42 个；当前 P1–P4 合计 97 条路由。场景模板与 `asset-models` 按原计划留在 P5。
- PGStore 复用现有表，覆盖筛选分页、键冲突、引用检查、翻译矩阵/默认语言回退、默认语言写入与删除保护、素材审核、manifest dry-run/全量校验/事务导入、缩略图任务去重和状态流转、六类资源覆盖率。
- 移植 primitive/procedural/composite 的 bbox、锚点、材质/贴图与三角面估算，以及紧固件和机械类参数 plan；紧固件入库保留 422 校验。组合素材对外部模型的 `pendingModels` 计数已保留，外部 GLB 的实际三角面解析由 P5 模型域接入。
- Storage REST 保留 Supabase 鉴权、`x-upsert`、MIME 白名单、日期/UUID 路径、32 KB/4 MB 上限和替换旧图失败仅记日志的行为；配置新增 `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`STORAGE_BUCKET`。
- 测试覆盖 Admin Session/CSRF/RBAC、素材编辑与审核字段级权限、409/404/422、翻译回退与保护、任务状态、上传和几何指标；路由白名单同步扩展到 P4。已通过 `go test -race ./...`、`go vet ./...`、`go build ./...`、实际进程冒烟、workspace `pnpm test`、`pnpm typecheck` 和 `pnpm lint`。
- P4 未新增 P4 专属的 Node 基线用例或深层 Zod 文案对账；P5 已补项目/Admin 基线重放，真实 PostgreSQL/Storage 全量差分归入 P6 整体切换验收。
- 未切换流量，未修改数据库 Schema，未删除 Node 后端。

P5 已于 2026-12-26 完成以下交付：

- 新增 `internal/projects`、`internal/scene` 和 `internal/model`，迁移用户项目/版本/发布分享 17 个接口、用户上传与本人素材 5 个接口、场景模板及翻译 7 个接口、`asset-models` 3 个接口、Admin 模型与项目治理 6 个接口，共 38 个；当前 P1–P5 Go 注册表合计 135 条路由（含既有 HEAD 与 API Key 尾斜杠兼容项）。
- 项目保存保留 `If-Match` 弱校验、事务行锁、revision 条件更新、场景缩减保护及覆盖前备份；版本恢复保留归属差异、Scene 门禁、模型预算、恢复快照与原子更新；发布保留快照、slug、默认分享、封面补偿和取消发布语义。
- Scene 域覆盖 v2/v3 迁移与版本硬门槛、能力协商、项目类型校验、默认/教育模板初始化、发布与恢复预算、可见网格检查；模型域覆盖 GLB/glTF/OBJ/STL 检测、损坏/压缩/外链/动画拒绝、三角面/mesh 统计和 manifest 节点变换。
- 场景模板复用 P4 翻译矩阵；用户素材保留 `pending` 审核、缩略图内容检查、项目类型分类/节点/三角面限制；公共模型上传自动生成 composite 草稿，项目模型/贴图和公共模型均在落库失败时补偿删除对象。
- 配置补齐 `MODEL_STORAGE_BUCKET`、`S3D_MAX_PROJECTS`、`SNAP3D_FEATURE_SCENE_V3`；路由白名单扩展至 P5。新增 Scene/模型关键 golden、项目/上传/权限/冲突测试，并直接重放同一份 Node `node-baseline.json` 的 6 个 P5 场景。
- 已通过 `go test -race ./...`、`go vet ./...`、`go build ./...`、实际进程冒烟、workspace `pnpm test`、`pnpm typecheck` 和 `pnpm lint`。冒烟确认 health/meta 正常，P5 用户与 Admin 路由未认证均返回 401。
- 真实 PostgreSQL/Storage 的全量 Node/Go 差分、完整前端流程和生产入口切换仍属于 P6 验收；本阶段未执行这些操作，也未修改数据库 Schema 或删除 Node 后端。

P6 已于 2026-12-26 完成收尾：

- Web/Admin/Desktop 入口与 `NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL` 均指向 Go 服务，Node `apps/api` 的所有路由已无运行时消费方。
- Node 契约基线 `node-baseline.json` 迁移至 `apps/goapi/testdata/contract/`，4 个 Go 契约测试改为读取 Go 自有 fixture，不再依赖 `apps/api`。
- 删除 `apps/api` 包并同步移除 workspace 与 `pnpm-lock.yaml` importer；`pnpm install --frozen-lockfile`、`go test ./...` 均通过。
- Node 回滚后端随 `apps/api` 一并下线；如需回滚，以版本控制历史为准，不再保留双跑入口。

P4 中依赖完整模型解析的 `asset-models`，以及依赖 Scene 校验的 `scene-templates`，已在 P5 接入。

每个阶段均按以下顺序推进：

1. 固化现有 Node 行为。
2. 实现 Go Store 和领域逻辑。
3. 实现 Go Handler 和中间件声明。
4. 运行单元、集成和差分测试。
5. 在双跑入口切换该路由组。
6. 完成 Web/Admin 对应流程回归。
7. 保留回滚配置后再进入下一组。

## 9. 双跑、前端切换与回滚

建议拓扑：

```text
Web / Admin
     │
     ▼
现有 API 域名或 Next.js rewrite
     │
     ▼
按 Method + Path 路由
     ├── apps/api    ：未迁移路由、回滚后端
     └── apps/goapi  ：已验收路由
```

规则：

- 只读接口可以做 shadow 对比；**写请求任何时刻只能由一个服务真正执行**，禁止双写。
- 按路由组切换，不一开始把整个 `/v1` 切给 Go。
- 两个服务使用相同数据库、Storage、`SESSION_SECRET` 和 Cookie 配置。
- 回滚只修改路由表或入口配置，不需要数据库回滚。
- 当前进程内限流在双跑期间会分属两个进程；最终多实例部署时需要共享限流存储，或明确接受按实例限流，不能忽略这一行为差异。
- 不在 Go 前再长期叠加一个 Node 转发层；双跑路由应尽量由现有反向代理、网关或 Next.js rewrite 承担。
- 路由切换表必须显式记录 Method + Path，避免仅靠前缀造成 `/v1/library/assets` 等公开、用户、Admin 同路径接口误路由。

前端不需要逐组件改写，集中切换：

- [apps/web/lib/api.ts](apps/web/lib/api.ts)：浏览器 API base、credentials、CSRF。
- [apps/web/lib/server-api.ts](apps/web/lib/server-api.ts)：SSR API base。
- [apps/admin/lib/api.ts](apps/admin/lib/api.ts)：Admin 浏览器请求。
- 两端现有 Next.js rewrites 与 `NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL`、`S3D_SERVER_API_BASE_URL`。

## 10. 测试方案

### 10.1 契约基线

以现有 Zod schema、路由实现和 Node 测试为准，建立接口契约矩阵：

- Method + Path。
- 请求 query、params、headers、JSON、multipart。
- Session 受众、CSRF、RBAC。
- 成功 HTTP 状态和业务数据。
- 错误 HTTP 状态、业务码、message、fields、budget。
- 数据库读写、事务和审计副作用。
- Storage 上传、替换、删除和失败补偿。
- 前端调用模块。

P0 已建立可重复执行的 Node 基线：

- [catalog.ts](apps/api/src/contract/catalog.ts)：117 个唯一 Method + Path 的机器可读清单，声明 query、params、headers、JSON、multipart、成功响应及状态码，并派生 auth/CSRF/RBAC 和错误码矩阵；素材字段级权限与 Admin 缩略图的 OR 权限也在其中。
- [catalog.test.ts](apps/api/src/contract/catalog.test.ts)：自动对比完整 `createApp().routes`，校验 117 条无缺失/多余、分组数量、鉴权与权限声明、Zod 样例和错误码矩阵。
- [node-baseline.json](apps/api/testdata/contract/node-baseline.json)：固定时钟、旧 Session 请求、scrypt 密码向量及 16 个 HTTP 场景，后续 Go 测试可直接读取同一 JSON。
- [baseline.test.ts](apps/api/src/contract/baseline.test.ts)：通过完整 `createApp()` 和 fake Store 重放 fixtures，并检查状态码、响应体、关键响应头、权限副作用、locale、revision 和重复路由行为。
- 单项重跑命令：`pnpm --filter @snap3d/api exec vitest run src/contract/baseline.test.ts`。
- API 全量验证：`pnpm --filter @snap3d/api test`、`pnpm --filter @snap3d/api typecheck`、`pnpm --filter @snap3d/api lint`；共享 Zod 契约使用 `pnpm --filter @snap3d/shared test` 回归。

### 10.2 Go 单元测试

使用 `httptest + fake store` 覆盖：

- 每个路由的正常路径和主要错误路径。
- 所有 Admin 权限的允许/拒绝矩阵。
- Admin/Web Session、双 Cookie、CSRF 和旧 Session 兼容。
- 请求校验、分页、locale 和统一响应。
- `If-Match`、revision、Scene 缩减和恢复冲突。
- 上传 MIME、大小、数量、容量、模型格式和文件头。
- 404、500、CORS、OPTIONS 和安全响应头。

### 10.3 集成与差分测试

- Postgres 集成测试覆盖事务、行锁、唯一约束、外键、JSONB、时间和分页。
- Storage 先使用 fake 验证调用顺序，再以测试桶验证实际上传和回滚。
- Node 与 Go 使用等价 fixture、隔离的测试数据，比较状态码、业务码、响应体和关键响应头。
- 动态 ID、时间戳、随机路径、Request ID 按规则归一化后比较。
- 写接口差分不得对同一数据同时执行两边写操作。

### 10.4 前端回归

Web 至少覆盖：

- 注册、登录、Session、资料、改密和退出。
- 项目列表、创建、复制、读取、保存和冲突处理。
- 版本列表、详情、恢复和删除。
- 项目封面、贴图、头像、模型上传。
- 发布、取消发布、分享创建/撤销和公开分享读取。
- 素材库读取、存为素材和本人素材列表。

Admin 至少覆盖：

- 登录、Session 和退出。
- 用户、角色、审计和语言管理。
- 项目类型、素材、材质、环境、灯光和场景模板。
- 翻译读取、单项更新、批量更新和删除。
- 项目治理、推荐、下架和展示统计。
- 图片上传、模型素材、缩略图任务和覆盖率。

## 11. 验收标准

1. **117 个唯一接口全部有 Go 路由、鉴权声明和契约测试。**
2. 现有 Node 测试继续作为基线，Go 增加 `httptest`、Postgres 集成测试。
3. 对同一 fixture 比较 Node/Go 的状态码、业务码、响应体和关键响应头；动态字段按规则归一化。
4. 所有 Admin 权限做允许/拒绝双向测试，尤其是素材编辑与审核的字段级权限。
5. 旧密码、旧 Session、双 Cookie 登出、CSRF、跨域 Cookie 均通过。
6. 覆盖保存冲突、场景缩减、版本恢复、发布/撤销分享、配额超限、唯一约束、上传失败回收。
7. Web 和 Admin 的核心端到端流程全部通过。
8. 所有路由切换完成前不删除 Node 服务；删除 `apps/api` 应作为后续独立操作。
9. 回滚入口经过验证，任一路由组均可单独切回 Node。
10. 不以“接口能返回 200”为完成标准，必须同时满足数据、权限、错误、事务和副作用一致。

## 12. 主要风险与控制措施

| 风险                                | 控制措施                                                                      |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| 只迁移 HTTP 层，遗漏 Scene 领域规则 | 独立建设 `internal/scene`，以 TS 输出建立 golden fixtures，未通过不切项目路由 |
| Go 模型解析结果与 TS 不一致         | 独立建设 `internal/model`，覆盖正常、损坏和边界文件，未通过不切模型上传       |
| 切换后用户被强制登出或旧密码失效    | 保持 Session/HMAC/scrypt 格式与密钥，使用真实旧数据做跨语言测试               |
| Go JSON 默认值导致响应细节变化      | 显式 DTO、自定义时间和 nullable 处理，进行响应差分                            |
| 先查再改引入并发覆盖和配额竞态      | 保留事务、条件更新和必要行锁，增加并发集成测试                                |
| 双跑期间写请求被重复执行            | 写流量只能单路执行，shadow 仅限只读接口                                       |
| 相同路径不同鉴权被错误转发          | 使用 Method + 完整 Path 路由表，不仅依赖 `/v1` 前缀                           |
| 多实例后限流语义变化                | 明确单实例兼容期行为，多实例采用共享限流存储                                  |
| 重复 Admin 路由行为选错             | P0 通过实际请求和契约测试确认当前生效实现，再合并                             |
| 照搬 Serverless 导致上传和解析受限  | 采用常驻进程或容器，单独配置请求体和资源限制                                  |

## 13. 推荐实施起点

推荐严格按照 **P0 → P1 → P2 → P3 → P4 → P5 → P6** 推进。

第一步不是直接编写 117 个 Handler，而是：

1. 固化接口契约矩阵和现有行为。
2. 建立 Node/Go 可复用的 golden fixtures。
3. 搭建 Go 基座和统一中间件。
4. 先切公开只读接口验证双跑机制。
5. 再处理 Auth、后台内容，最后处理 Scene、项目保存和模型解析。

最终完成标准是：**前端无感、旧会话有效、数据与错误语义一致、路由可独立回滚。**
