// Release validation: the desktop-v* tag must match the versions in
// tauri.conf.json and Cargo.toml.
// Usage: node scripts/check-desktop-version.mjs [tag]
import { readFile } from 'node:fs/promises'

const tag = process.argv[2] ?? process.env.GITHUB_REF_NAME ?? ''
const match = /^desktop-v(.+)$/.exec(tag)
if (!match) {
  console.error(`[desktop-version] tag must look like desktop-v0.1.0, got: ${tag || '(empty)'}`)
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
    `[desktop-version] version mismatch: tag=${version} tauri.conf=${conf.version ?? '(empty)'} Cargo=${cargoVersion ?? '(empty)'}`,
  )
  process.exit(1)
}

console.log(`[desktop-version] ${version} OK`)
