// Sync the version from apps/desktop/package.json to the two Tauri version fields:
// - "version" in apps/desktop/src-tauri/tauri.conf.json
// - [package] version in apps/desktop/src-tauri/Cargo.toml
// Run automatically by `pnpm run version` after `changeset version`, so the
// check in CI (scripts/check-desktop-version.mjs) passes.
import { readFile, writeFile } from 'node:fs/promises'

const { version } = JSON.parse(
  await readFile(new URL('../apps/desktop/package.json', import.meta.url), 'utf8'),
)

if (!/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(version)) {
  console.error(`[desktop-version] invalid version in apps/desktop/package.json: ${version}`)
  process.exit(1)
}

const confUrl = new URL('../apps/desktop/src-tauri/tauri.conf.json', import.meta.url)
const confText = await readFile(confUrl, 'utf8')
const confVersion = JSON.parse(confText).version
if (!confVersion) {
  console.error('[desktop-version] tauri.conf.json is missing the "version" field')
  process.exit(1)
}
const syncedConf = confText.replace(`"version": "${confVersion}"`, `"version": "${version}"`)
await writeFile(confUrl, syncedConf)

const cargoUrl = new URL('../apps/desktop/src-tauri/Cargo.toml', import.meta.url)
const cargoText = await readFile(cargoUrl, 'utf8')
const cargoVersion = cargoText.match(/^version = "([^"]+)"/m)?.[1]
const cargoName = cargoText.match(/^name = "([^"]+)"/m)?.[1]
if (!cargoVersion || !cargoName) {
  console.error('[desktop-version] Cargo.toml is missing [package] name/version')
  process.exit(1)
}
await writeFile(cargoUrl, cargoText.replace(/^version = "[^"]+"/m, `version = "${version}"`))

// Keep the root crate version in Cargo.lock in sync so builds do not rewrite the lockfile.
const lockUrl = new URL('../apps/desktop/src-tauri/Cargo.lock', import.meta.url)
const lockText = await readFile(lockUrl, 'utf8')
const escapedName = cargoName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const lockPattern = new RegExp(`(name = "${escapedName}"\\nversion = ")[^"]+(")`)
if (!lockPattern.test(lockText)) {
  console.error(`[desktop-version] no version entry for ${cargoName} in Cargo.lock`)
  process.exit(1)
}
await writeFile(lockUrl, lockText.replace(lockPattern, `$1${version}$2`))

console.log(`[desktop-version] synced ${version} -> tauri.conf.json / Cargo.toml / Cargo.lock`)
