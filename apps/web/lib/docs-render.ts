import { Marked, Renderer, type Tokens } from 'marked'

import { DOCS_CHAPTER_IDS, DOCS_SUB_IDS, DOCS_UNIT_IDS } from './docs'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function plainHeading(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function headingId(depth: number, title: string): string | undefined {
  if (depth === 2) return DOCS_UNIT_IDS[title]
  if (depth === 3) return DOCS_CHAPTER_IDS[title]
  return DOCS_SUB_IDS[title]
}

const renderer = new Renderer()

renderer.heading = function renderHeading(
  this: Renderer,
  { tokens, depth }: Tokens.Heading,
): string {
  const inner = this.parser.parseInline(tokens)
  const plain = plainHeading(inner)
  const numbered = /^(\d+(?:\.\d+)*)\s+(.+)$/.exec(plain)
  const number = numbered?.[1] ?? ''
  const title = (numbered?.[2] ?? plain).trim()
  const id = headingId(depth, title)

  if (!id) return `<h${depth}>${inner}</h${depth}>\n`

  const unitAnchor =
    depth === 2 && id.endsWith('-title')
      ? `<span id="${id.slice(0, -'-title'.length)}" class="docs-anchor" aria-hidden="true"></span>`
      : ''
  const numberSpan = number ? `<span class="docs-no">${escapeHtml(number)}</span>` : ''

  return `<h${depth} id="${id}" class="docs-heading">${unitAnchor}${numberSpan}${escapeHtml(title)}</h${depth}>\n`
}

const manualMarked = new Marked({
  gfm: true,
  breaks: false,
  renderer,
})

/** 把手册 Markdown 渲染为可注入的 HTML；标题锚点沿用原 HTML 的 id。 */
export function renderManualMarkdown(markdown: string): string {
  return manualMarked.parse(markdown) as string
}
