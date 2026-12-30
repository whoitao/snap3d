import { readFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * AI 引擎可直接消费的完整英文用户手册（Markdown 原文，与 /docs 英文版同源），
 * 由 llms.txt 的 Full documentation 区块指向。
 * 部署时需在 next.config.ts 的 outputFileTracingIncludes 里带上该 Markdown。
 */
const MANUAL_PATH = path.join(process.cwd(), 'docs', 'manual.en.md')

export async function GET(): Promise<Response> {
  const content = await readFile(MANUAL_PATH, 'utf8')
  return new Response(content, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  })
}
