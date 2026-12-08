# Snap3D Desktop Release Guide

Design doc: `docs/snap3d-desktop-plan.html` (M3). The desktop shell only loads `https://snap3d.top`, so web features go live as soon as the site is deployed; a new desktop release is only needed when the shell, update logic, or packaging configuration changes.

## 1. One-time setup

### 1.1 Updater signing key

Generated locally:

- Private key: `~/.tauri/snap3d-updater.key`
- Public key: `~/.tauri/snap3d-updater.key.pub` (already written to `plugins.updater.pubkey` in `apps/desktop/src-tauri/tauri.conf.json`)

Add the **full private key** to the GitHub repository secrets:

| Secret | Value |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | Full contents of `~/.tauri/snap3d-updater.key` |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | The password set when generating the key; if no password was set, **do not create** this secret |

Notes:

- The private key goes only into GitHub Secrets and an offline backup. Never commit it or paste it into chats, docs, or logs.
- If the private key is lost, installed older versions cannot verify signatures for new builds, and users must reinstall manually. Rotating the key also means a new public key, which must ship with a new version and causes a one-time "manual upgrade break".
- When rotating the key, update `pubkey` in `tauri.conf.json` as well.

### 1.2 GitHub repository and download proxy

- The site's `/desktop/latest.json` and `/desktop/releases.json` are proxied by `rewrites` in `apps/web/next.config.ts` to
  `https://github.com/whoitao/snap3d/releases/latest/download/...`.
- The repository must be public; otherwise the proxy cannot read Release assets anonymously.
- The updater endpoint is `https://snap3d.top/desktop/latest.json`, decoupled from the GitHub domain; future hosting changes only require updating the shell config in the next version.

### 1.3 Build platforms

| Platform | Runner | Artifacts |
| --- | --- | --- |
| macOS 13+ (Intel + Apple Silicon) | `macos-14` | `Snap3D.app.tar.gz`, `Snap3D.dmg` (Universal) |
| Windows 10/11 x64 | `windows-latest` | `Snap3D_<version>_x64-setup.exe` (NSIS) |

The Windows packaging target is overridden to `nsis` by `apps/desktop/src-tauri/tauri.windows.conf.json`, which also declares WebView2 `downloadBootstrapper`.

## 2. Release process

1. **Confirm what to release**: `git status` is clean and desktop changes are merged into `main`.
2. **Update the version**: desktop versions are managed by Changesets.
   - Add a changeset under `.changeset/` (interactive: `pnpm changeset`) declaring `"@snap3d/desktop": patch|minor|major`. Summaries default to English and feed into `CHANGELOG.md`.
   - Run `pnpm run version`: `changeset version` updates `apps/desktop/package.json` and generates `apps/desktop/CHANGELOG.md`, then `scripts/sync-desktop-version.mjs` syncs the version to `tauri.conf.json` and `Cargo.toml`.
   - All three versions (package.json / tauri.conf.json / Cargo.toml) must match the tag; CI validates the tag against the two Tauri configs.
3. **Update release notes**: edit `docs/desktop-release-notes.md`, keep the heading structure, and replace the "What's new / Fixes / Known issues" sections. This content is used for the Release body and both manifests.
4. **Local smoke test** (recommended, not a substitute for CI):
   ```bash
   pnpm --filter @snap3d/desktop tauri:dev
   ```
   Verify the "About Snap3D" and "Check for Updates…" menu items. In development the update check requests the production `latest.json`; when no update is available it should say "You're up to date". Do not use `tauri build` for local checks: `createUpdaterArtifacts` needs the signing private key, which only CI has.
5. **Commit and tag** (the tag must look like `desktop-v0.1.0`):
   ```bash
   git add apps/desktop apps/web .github/workflows/desktop.yml scripts docs/desktop-release.md docs/desktop-release-notes.md
   git commit -m "release(desktop): v0.1.0"
   git tag desktop-v0.1.0
   git push origin main --tags
   ```
6. **Wait for CI**: `.github/workflows/desktop.yml`
   - `prepare`: validates the tag against both version fields and creates a **draft** release.
   - `build`: macOS Universal + Windows NSIS; Tauri signs `.sig` files with the private key from Secrets.
   - `manifest`: downloads draft assets, runs `scripts/desktop-manifest.mjs`, and uploads `latest.json` and `desktop.json` back to the release.
7. **Review the draft** (required before publishing):
   - All assets present: `.dmg`, `.app.tar.gz`, `*-setup.exe`, and three `.sig` files.
   - `latest.json`: `version` matches the tag; `platforms` includes `darwin-aarch64`, `darwin-x86_64`, `windows-x86_64`; `signature` is non-empty.
   - `desktop.json`: `downloads[].sha256` is a 64-character hex string and `size` matches the asset.
   - Spot-check SHA256 locally:
     ```bash
     shasum -a 256 Snap3D.dmg
     ```
8. **Publish**: click "Publish release" on the draft in GitHub.
   - Only after publishing does `releases/latest` point to it, switching the download page and updater.
   - Verify immediately after publishing:
     ```bash
     curl -sL https://snap3d.top/desktop/latest.json | head
     curl -sIL https://snap3d.top/desktop/releases.json | head -n 1
     ```
9. **Install verification**: clean install on macOS and Windows once each; upgrade over an older version once (confirm download, signature verification, and version change after restart).

## 3. Rollback

The updater only moves forward; users who already upgraded cannot be downgraded automatically. The goal is to contain the issue as quickly as possible.

- **Problem found during draft**: delete the draft release and tag, fix, and tag again.
- **Published but nobody upgraded yet**: mark the release as **prerelease**. `releases/latest` falls back to the previous stable version, and the download page and updater stop distributing it.
- **Users already upgraded**: do not delete release assets (installed clients depend on them for update history); ship a higher version with the fix through the normal process.
- If `releases/latest` does not fall back immediately due to CDN caching, wait a few minutes and retry, then use `curl -sIL` to confirm `Location` points to the older tag.

## 4. Allowed simplifications and known limitations

- **No OS code signing/notarization**: macOS requires right-click → "Open" on first launch, and Windows may show SmartScreen. Consistent with the plan; store distribution is out of scope for now.
- **macOS update bundle is Universal**: the same `.app.tar.gz` is registered under `darwin-aarch64`, `darwin-x86_64`, and `darwin-universal` to avoid separate per-architecture builds.
- **Automatic check throttling**: checks run 12 seconds after launch and repeat at most once every 24 hours; manual "Check for Updates…" is not throttled. The enabled flag is persisted as `update.json` in the app config directory.
- **Signature failure**: the updater verifies `.sig` during download/install; on failure it refuses to install and points users to a manual download from the site. There is no silent fallback.
- **Web and shell are decoupled**: the web build identifier is reported via `set_web_build`, and the "About" panel shows both the shell version and the web build to make it easier to attribute issues.

## 5. Release checklist

- [ ] `tauri.conf.json` and `Cargo.toml` versions match and are greater than the previous version
- [ ] `docs/desktop-release-notes.md` updated
- [ ] Tag is `desktop-vX.Y.Z`
- [ ] All three CI jobs green
- [ ] Draft assets, `.sig` files, and both manifests present
- [ ] SHA256 matches what the download page shows
- [ ] `/desktop/latest.json` returns the new version after publishing
- [ ] Verified both upgrade from an older version and a clean install
