**English** | [简体中文](docs/readme/README.zh-CN.md) | [繁體中文](docs/readme/README.zh-TW.md) | [日本語](docs/readme/README.ja-JP.md) | [한국어](docs/readme/README.ko-KR.md) | [Français](docs/readme/README.fr-FR.md) | [Deutsch](docs/readme/README.de-DE.md) | [Español](docs/readme/README.es-ES.md) | [Português](docs/readme/README.pt-BR.md) | [Русский](docs/readme/README.ru-RU.md) | [العربية](docs/readme/README.ar-SA.md) | [हिन्दी](docs/readme/README.hi-IN.md) | [Bahasa Indonesia](docs/readme/README.id-ID.md) | [Tiếng Việt](docs/readme/README.vi-VN.md)

# Snap3D

A ready-to-use, lightweight 3D modeling and scene composition tool. Drag in basic assets, tweak parameters, and assemble 3D models and scenes in minutes, then export to standard formats.

## Live Demo

[https://www.snap3d.top](https://www.snap3d.top)

## Interface Overview

### Project Types

- **General Scene** (m): products, installations, concept work
- **Appliance Showcase** (cm): product detail pages, e-commerce hero images
- **Space Layout** (m): residential and commercial spaces
- **Industrial Parts** (mm): fasteners, gears, bearings

When you create a project, you pick a type; the editor initializes the unit, default camera, available materials and environments, asset categories, and scene limits (node count, triangle count, shadow light count) for that type.

### Editor Layout

![Snap3D editor layout](docs/images/en/editor-layout.png)

The editor is a single-page workspace: project and actions at the top, the asset library on the left, the 3D canvas with its view toolbar in the middle, the hierarchy and inspector dock on the right, and the status bar at the bottom. The splitters between Hierarchy and Inspector, and between the canvas and the dock, are draggable.

### Area Guide

- **Top bar** (page top): project name and back on the left; save status centered; undo / redo, version history, save, publish / share, export menu, and account avatar on the right.
- **Asset library** (left): a single-column panel with Geometry, Assets, Materials, and Scene tabs plus a shared search box; click or drag to add objects; opens on Materials by default.
- **3D canvas** (center): view navigation, picking, drop preview, and single / multi-select transform handles; a collapse button for the right dock sits at the top-right.
- **View toolbar** (top of canvas): move / rotate / scale, world / local space, snapping, grid, focus selected, and align, distribute, group / ungroup buttons.
- **Right dock** (right): hierarchy on the left and inspector on the right, each collapsible; the hierarchy manages parent-child relationships, visibility, and locking, while the inspector edits transforms, geometry parameters, materials, lights, cameras, and the environment.
- **Status bar** (page bottom): current user on the left, copyright in the middle, and object count / triangle count, project rev, and shortcut help on the right.

## Object Editing

### Align

![Align diagram](docs/images/en/align.png)

With two or more unlocked top-level nodes selected, use the align buttons in the view toolbar to move one edge of each item to the same side of the selection bounds: left / right along X, bottom / top along Y, back / front along Z.

### Distribute

![Distribute diagram](docs/images/en/distribute.png)

With three or more items selected, use Horizontal Spacing (X) or Vertical Spacing (Y): items are sorted by their current center, the first and last centers stay fixed, and the remaining centers are inserted evenly so the spacing is equal.

## Project Previews

Publishing / sharing creates an immutable snapshot that can be viewed in the browser via a link, no sign-in required.

- **Bicycle**: [Open preview](https://www.snap3d.top/share/p1bYsYWyphMz-w0iSIBebLmBUfDC_PBk)
- **Electric fan**: [Open preview](https://www.snap3d.top/share/_l_-S3sWHc9zn4wkLQwqH-OlNpngK4Ru)

## Getting Started

Requires Node.js ≥ 22.23.4 and pnpm 12.

```bash
pnpm install
cp .env.example .env
pnpm db:bootstrap
pnpm dev
```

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
pnpm db:seed       # Roles (including regular users), super admin and business data (3 types / 16 materials / 5 environments / 36 assets)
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
