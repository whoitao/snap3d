**English** | [简体中文](README.zh-CN.md)

# Snap3D

A ready-to-use, lightweight 3D modeling and scene composition tool. Drag basic assets, tweak parameters, and assemble 3D models and arrange scenes in minutes, then export to standard formats.

## Tech Stack

- pnpm workspace + Turbo
- Next.js 16 + React 19 (admin / web)
- Hono (api)
- Supabase PostgreSQL + Drizzle ORM
- Three.js / React Three Fiber

## Structure

```text
apps/
  admin/    # Platform admin console (port 3000)
  web/      # User workspace and showcase (port 3002)
  api/      # REST API (port 3001)
packages/
  config/   # Shared ESLint / TypeScript / Tailwind config
  db/       # Drizzle schema, migrations, seed, Storage and backups
  scene/    # Default scenes, hierarchy utilities, Three.js builders and GLB export
  shared/   # Zod contracts, error codes, permissions and UI copy
  ui/       # Design tokens
docs/       # PRD and design documents
```

## Live Demo

Visit: [https://www.snap3d.top](https://www.snap3d.top)

## Getting Started

Requires Node.js ≥ 22.23.4 and pnpm 12.

```bash
pnpm install
cp .env.example .env
# Fill in Supabase DATABASE_URL, SUPABASE_URL, SERVICE_ROLE_KEY and SEED_ADMIN_*
pnpm db:bootstrap  # migrate + seed + Storage buckets (first-time setup)
pnpm dev
```

Once started:

- Admin: http://localhost:3000
- Web: http://localhost:3002
- API: http://localhost:3001/healthz

## Scripts

```bash
pnpm dev           # Start all three apps in parallel
pnpm build         # Build the whole workspace
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm test          # Unit tests
pnpm format        # Prettier
pnpm check         # format:check + lint + typecheck
```

Database and Storage:

```bash
pnpm db:bootstrap  # Migrate + seed + Storage (idempotent)
pnpm db:generate   # Generate migrations from the schema
pnpm db:migrate    # Run migrations + RLS / guards
pnpm db:seed       # Roles (including regular users), super admin and M4 business data (3 types / 16 materials / 5 environments / 36 assets)
pnpm db:storage    # Create covers / thumbnails / textures buckets and verify read/write
pnpm db:backup     # Back up with pg_dump and rehearse restoring into a temp database
pnpm db:reset      # Reset public / drizzle schemas (development only)
```

## Contact

- Email: [whoitao@163.com](mailto:whoitao@163.com)
- WeChat: [whoitao](https://weixin.qq.com/whoitao)

## License

Released under the [GNU AGPL v3](LICENSE) license.
&copy; [whoitao](https://whoitao.top)
