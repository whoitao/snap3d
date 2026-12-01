[English](README.md) | **简体中文**

# Snap3D

开箱即用的轻量级 3D 建模与场景布置工具。通过拖拽基础素材、调整参数，在分钟级时间内完成 3D 模型组合与场景布置，并导出为标准格式。

## 技术栈

- pnpm workspace + Turbo
- Next.js 16 + React 19（admin / web）
- Hono（api）
- Supabase PostgreSQL + Drizzle ORM
- Three.js / React Three Fiber

## 目录

```text
apps/
  admin/    # 平台管理后台（端口 3000）
  web/      # 用户工作台与展示（端口 3002）
  api/      # REST API（端口 3001）
packages/
  config/   # ESLint / TypeScript / Tailwind 共享配置
  db/       # Drizzle Schema、迁移、种子、Storage 与备份
  scene/    # 默认场景、层级工具、Three.js 构建与 GLB 导出
  shared/   # Zod 契约、错误码、权限与界面文案
  ui/       # Design Token
docs/       # PRD 与设计文档
```

## 在线演示

访问：[https://www.snap3d.top](https://www.snap3d.top)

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

## 联系我们

- 邮箱：[whoitao@163.com](mailto:whoitao@163.com)
- 微信：[whoitao](https://weixin.qq.com/whoitao)

## 协议

本项目基于 [GNU AGPL v3](LICENSE) 许可发布。
&copy; [whoitao](https://whoitao.top)
