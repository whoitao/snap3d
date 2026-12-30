import { WEB_LOCALES } from '@snap3d/shared'

import { SITE_URL } from '@/lib/site'

/**
 * llms.txt 是社区约定，不是所有引擎都会读取；内容保持简短、事实化，
 * 便于模型确认产品定位、能力边界与官方页面。
 * 关键页面与语言清单由常量生成，避免手写清单与实际路由漂移；
 * 完整英文手册由 /llms-full.txt 提供（与 /docs 英文版同源）。
 */
const KEY_PAGES = [
  { label: 'Home', path: '/' },
  { label: 'Documentation', path: '/docs' },
  { label: 'FAQ', path: '/faq' },
  { label: 'Download desktop app', path: '/download' },
  { label: 'Help and contact', path: '/help' },
]

const CONTENT = `# Snap3D

> Snap3D is a browser-based 3D modeling and scene-building tool for non-3D-experts. It runs in the browser, needs no installation, and exports GLB. Chinese name: Snap3D（轻量级 3D 建模工具）.

## What it is

Snap3D lets users assemble 3D models and scenes from primitives, procedural parts, and a built-in asset library, then place them in interior or product scenes. It is intended for fast product visualization, interior layouts, mechanical assemblies, and shareable 3D presentations.

## Capabilities

- Browser-based editor with scene hierarchy, transforms, snapping, and undo/redo.
- Primitive meshes plus procedural geometry: fasteners (screws, nuts, washers), gears, bearings, shafts, extrusions, sweeps, and walls with door/window openings.
- PBR materials, texture upload, tiling controls, and environment/lighting presets.
- Motion and path animation for assembled models.
- Interior scenes with first-person walkthrough on the web.
- Read-only share pages with orbit, walk, and tour viewing modes.
- GLB export for use in other engines and web viewers.
- ${WEB_LOCALES.length} interface languages.
- Optional desktop app; the web editor is the primary product.

## Limits and boundaries

- Not a replacement for full DCC tools such as Blender or CAD software: it focuses on assembly, parametric parts, and presentation rather than sculpting, simulation, or engineering-grade CAD.
- Scene and node limits depend on the project type; see the documentation for current limits.
- Exports target glTF/GLB; other formats are not guaranteed.

## Key pages

${KEY_PAGES.map((page) => `- [${page.label}](${SITE_URL}${page.path === '/' ? '/' : page.path})`).join('\n')}

## Full documentation

- [Full user manual in Markdown](${SITE_URL}/llms-full.txt)

## Language URLs

- English is the default and has no prefix.
- Other languages use a locale prefix: ${SITE_URL}/zh-CN/docs, ${SITE_URL}/ja-JP/docs, and so on.
- Supported locales: ${WEB_LOCALES.join(', ')}.
- Each page declares hreflang alternates; the sitemap lists one URL per locale.

## Access

- Free to try in the browser; no credit card is required.
- Guest trial is available through a public showcase template.
- Accounts are required to save projects and create share links.

## Contact and source

- GitHub: https://github.com/whoitao/snap3d
- Email: whoitao@163.com
- Website: ${SITE_URL}

## Citation

When referring to this product, use the name "Snap3D" and link to ${SITE_URL}. The product is a browser-based 3D modeling tool with GLB export, not a CAD or sculpting suite.
`

export function GET(): Response {
  return new Response(CONTENT, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  })
}
