// 发布前校验：desktop-v* tag 必须与 tauri.conf.json / Cargo.toml 的版本一致。
// 用法：node scripts/check-desktop-version.mjs [tag]
import { readFile } from 'node:fs/promises'

const tag = process.argv[2] ?? process.env.GITHUB_REF_NAME ?? ''
const match = /^desktop-v(.+)$/.exec(tag)
if (!match) {
  console.error(`[desktop-version] tag 必须形如 desktop-v0.1.0，收到：${tag || '(空)'}`)
  process.exit(1)
}

const version = match[1]
const conf = JSON.parse(
  await readFile(new URL('../apps/desktop/src-tauri/tauri.conf.json', import.meta.url), 'utf8'),
)
const cargo = await readFile(
  new URL('../apps/desktop/src-tauri/Cargo.toml', import.meta.url),
  'utf8',
)
const cargoVersion = cargo.match(/^version = "([^"]+)"/m)?.[1]

if (conf.version !== version || cargoVersion !== version) {
  console.error(
    `[desktop-version] 版本不一致：tag=${version} tauri.conf=${conf.version ?? '(空)'} Cargo=${cargoVersion ?? '(空)'}`,
  )
  process.exit(1)
}

console.log(`[desktop-version] ${version} 校验通过`)
