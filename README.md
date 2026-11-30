# Snap3D

开箱即用的轻量级 3D 建模与场景布置工具。通过拖拽基础素材、调整参数，在分钟级时间内完成 3D 模型组合与场景布置，并导出为标准格式。

## 技术栈

- pnpm workspace + Turbo
- Next.js 16 + React 19（admin / web）
- Hono（api）
- Supabase PostgreSQL + Drizzle ORM
- Three.js / React Three Fiber（M6 已接入编辑器）

## 目录

```text
apps/
  admin/    # 平台管理后台（端口 3000）
  web/      # 用户工作台与展示（端口 3002）
  api/      # REST API（端口 3001）
packages/
  config/   # ESLint / TypeScript / Tailwind 共享配置
  db/       # Drizzle Schema、迁移、种子、Storage 与备份
  scene/    # Scene Schema v1、默认场景、层级工具、Three.js 构建与 GLB 导出
  shared/   # Zod 契约、错误码、权限与界面文案
  ui/       # Design Token
docs/       # PRD 与设计文档
```

## 本地启动

要求 Node.js ≥ 22.23.4、pnpm 12。

```bash
pnpm install
cp .env.example .env
# 填入 Supabase DATABASE_URL、SUPABASE_URL、SERVICE_ROLE_KEY 与 SEED_ADMIN_*
pnpm db:bootstrap  # 迁移 + 种子 + Storage 桶（首次初始化）
pnpm dev
```

启动后：

- Admin：http://localhost:3000
- Web：http://localhost:3002
- API：http://localhost:3001/healthz

## 常用脚本

```bash
pnpm dev           # 并行启动三个应用
pnpm build         # 全仓构建
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm test          # 单元测试
pnpm format        # Prettier
pnpm check         # format:check + lint + typecheck
```

数据库与 Storage：

```bash
pnpm db:bootstrap  # 迁移 + 种子 + Storage（可重复执行）
pnpm db:generate   # 根据 Schema 生成迁移
pnpm db:migrate    # 执行迁移 + RLS / 守卫
pnpm db:seed       # 角色（含普通用户）、超级管理员与 M4 业务配置（3 类型 / 16 材质 / 5 环境 / 36 素材）
pnpm db:storage    # 创建 covers / thumbnails / textures 桶并验证读写
pnpm db:backup     # pg_dump 备份并恢复到临时库演练
pnpm db:reset      # 重置 public / drizzle schema（仅开发环境）
```

## M5 边界

当前为 M5 Web 基座与账户（M4 的 Admin 业务配置保持可用）：

- 用户账户：`POST /api/v1/auth/register` 邮箱注册，密码策略与后台一致（8–200 位，含字母与数字）；注册后自动写入 `s3d_user_session` Web 会话。
- 登录与会话：`POST /api/v1/auth/login` 按来源区分 `admin` / `web` 受众；`GET /api/v1/auth/session` 同时接受两类会话并返回实际受众，同域双 Cookie 时可用 `?audience=admin|web` 指定；`POST /api/v1/auth/logout` 清理对应受众 Cookie。
- 会话隔离：Admin 与 Web 使用不同 Cookie 名称与 `aud`，Web 令牌不能访问 Admin 接口；本机不同端口共享 `localhost` Cookie，因此 Web 页面与 API 会话互通。
- 项目壳：`GET/POST /api/v1/projects`、`GET/PATCH/DELETE /api/v1/projects/:id`，按所有者隔离；更新要求 `If-Match: {revision}`，不匹配返回 409；删除为软删除进入回收站。
- 工作台：`/workspace` 项目列表、搜索、类型与状态筛选、空项目创建、重命名与删除；项目数量受 `S3D_MAX_PROJECTS`（默认 50）限制。
- 设置页：`/settings` 维护昵称、头像地址、优先语言、密码与默认项目类型；默认项目类型保存在当前浏览器。
- 体验：首页与账户页提供中英文切换与亮 / 暗 / 跟随系统主题，偏好写入 Cookie 并由服务端首帧读取。
- 未登录访问 `/workspace` 或 `/settings` 会跳转 `/login?next=...`，登录成功回到来源页。
- 分享页 `/share/[token]` 读取发布快照，支持轨道 / 漫游 / 巡游三种只读展示模式；发布与分享接口在 M7 接入。

## M6 边界

当前为 M6 3D 编辑器最小闭环（M5 账户与工作台保持可用）：

- Scene Schema v1：`@snap3d/scene` 冻结节点、变换（四元数）、材质引用、相机与灯光结构；场景统一以米存储，`appliance` 等以 cm 配置的项目类型在入场景时按 `exportDefaults.unitScale` 换算。
- 编辑器：`/editor/[id]` 提供 R3F 画布、8 种基础几何、素材库拖拽落位、`TransformControls` 变换、层级树换父、Inspector 参数编辑，以及环境与灯光切换。
- 历史与保存：撤销 / 重做上限 100 步；改动先写入 `localStorage` 草稿（`s3d:editor:{projectId}`，700ms 防抖），云端保存要求 `If-Match: {revision}`，冲突时提供「覆盖云端 / 另存副本 / 放弃本地修改」。
- 导出：`导出 GLB` 在浏览器端构建场景并下载；Node 测试使用 Khronos `gltf-validator` 校验导出结果无错误。
- 性能：空场景至 6 节点 / 约 3.3k 三角面实测约 60 FPS（开发构建、采样 120 帧）；PRD 预算为 ≥ 45 FPS @ 200 节点 / 30 万三角面 / 1440p / 集显。
- 发布、分享与展示页在 M7 接入；M6 不包含素材上传、材质编辑与发布流程。

## M7 边界

当前为 M7 3D 打磨与交付（M6 编辑器与保存保持可用）：

- 模板场景：`createTemplateScene` 为 `generic` / `appliance` / `interior` 生成展台、冰箱与室内模板；工作台新建项目默认从对应模板开始。
- 材质与环境：Inspector 可编辑基础色、金属度、粗糙度、不透明度、自发光颜色与强度，并支持「复制为新材质」分叉复用；材质与环境预设沿用 M4 配置。
- 导出：编辑器顶栏支持 `导出 GLB`、`导出 PNG`（1920×1080，16:9 cover 裁剪）与 `导出场景 JSON`。
- 发布：`POST /api/v1/projects/:id/publish` 生成不可变 `project_versions` 快照并设置可见性（默认未列出），`POST /api/v1/projects/:id/unpublish` 下架；发布校验名称、Scene v1 与至少 1 个可见网格。
- 分享：`GET/POST /api/v1/projects/:id/shares`、`DELETE /api/v1/projects/:id/shares/:shareId`；每项目最多 5 个有效链接，超出返回 422；`GET /api/v1/showcase/share/:token` 读取发布快照，撤销或过期返回 410。
- 展示页：`/share/[token]` 为全屏只读 viewer，提供轨道、第一人称漫游（1.6 m 视高、WASD + 拖动视角、地面限制）与自动巡游；移动端显示方向键完成漫游，不包含任何编辑入口。
- 访客：`/editor/new?type=appliance` 免登录进入模板场景，本地草稿写入 `s3d:editor:guest:{code}`；「登录并保存」在登录后把作品创建为云端项目并跳转编辑器。
- 分享页与工作台不提供编辑入口；发布后继续编辑草稿不会改变已发布快照，直到再次发布。

## 与 OceanCyber 的关系

Snap3D 参考 OceanCyber 的工程结构与设计体系，并复制了可复用的配置、Token 与界面基础组件。OceanCyber 原仓库不会被修改；所有调整只发生在 Snap3D 工作区。
