# Snap3D 桌面端发布手册

对应方案：`docs/snap3d-desktop-plan.html`（M3）。桌面端外壳只承载 `https://snap3d.top`，因此 Web 功能随官网部署即时生效；只有外壳、更新逻辑、打包配置变化时才需要发版。

## 1. 一次性准备

### 1.1 更新签名密钥

已生成于本机：

- 私钥：`~/.tauri/snap3d-updater.key`
- 公钥：`~/.tauri/snap3d-updater.key.pub`（已写入 `apps/desktop/src-tauri/tauri.conf.json` 的 `plugins.updater.pubkey`）

把**私钥全文**加入 GitHub 仓库 Secrets：

| Secret | 值 |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | `~/.tauri/snap3d-updater.key` 的完整内容 |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | 生成密钥时设置的密码；生成时未设密码则**不要创建**该 Secret |

注意事项：

- 私钥只进 GitHub Secrets 和离线备份，不提交、不粘贴到聊天/文档/日志。
- 丢失私钥后，已安装的旧版本无法验证新包签名，只能让用户手动下载重装；重新生成密钥意味着换公钥，必须随新版本发布并接受一次「手动升级断点」。
- 轮换密钥时同步更新 `tauri.conf.json` 的 `pubkey`。

### 1.2 GitHub 仓库与下载代理

- 官网 `/desktop/latest.json`、`/desktop/releases.json` 由 `apps/web/next.config.ts` 的 `rewrites` 代理到
  `https://github.com/whoitao/snap3d/releases/latest/download/...`。
- 仓库必须公开，否则代理无法匿名读取 Release 资产。
- 更新器端点是 `https://snap3d.top/desktop/latest.json`，与 GitHub 域名解耦；以后换托管只改下一版外壳配置。

### 1.3 构建平台

| 平台 | Runner | 产物 |
| --- | --- | --- |
| macOS 13+（Intel + Apple Silicon） | `macos-14` | `Snap3D.app.tar.gz`、`Snap3D.dmg`（Universal） |
| Windows 10/11 x64 | `windows-latest` | `Snap3D_<version>_x64-setup.exe`（NSIS） |

Windows 的打包目标由 `apps/desktop/src-tauri/tauri.windows.conf.json` 覆盖为 `nsis`，并声明 WebView2 `downloadBootstrapper`。

## 2. 发布流程

1. **确认要发的内容**：`git status` 干净，桌面端改动已合并到 `main`。
2. **同步版本号**（两处必须一致，CI 会校验）：
   - `apps/desktop/src-tauri/tauri.conf.json` → `"version"`
   - `apps/desktop/src-tauri/Cargo.toml` → `[package] version`
3. **更新发布说明**：编辑 `docs/desktop-release-notes.md`，保留标题结构，替换「本次更新 / 修复 / 已知问题」。这份内容会进入 Release 正文和两份清单。
4. **本地自检**（建议，非 CI 替代）：
   ```bash
   pnpm --filter @snap3d/desktop tauri:dev
   ```
   确认菜单「关于 Snap3D」「检查更新…」可用；更新检查在开发环境会请求线上 `latest.json`，没有新版本时应提示「已是最新版本」。不要用 `tauri build` 自检：`createUpdaterArtifacts` 需要签名私钥，CI 才有。
5. **提交并打 tag**（tag 必须形如 `desktop-v0.1.0`）：
   ```bash
   git add apps/desktop apps/web .github/workflows/desktop.yml scripts docs/desktop-release.md docs/desktop-release-notes.md
   git commit -m "release(desktop): v0.1.0"
   git tag desktop-v0.1.0
   git push origin main --tags
   ```
6. **等 CI**：`.github/workflows/desktop.yml`
   - `prepare`：校验 tag 与两处版本号，创建**草稿** Release。
   - `build`：macOS Universal + Windows NSIS，Tauri 用 Secrets 里的私钥生成 `.sig`。
   - `manifest`：下载草稿资产，运行 `scripts/desktop-manifest.mjs`，把 `latest.json`、`desktop.json` 传回 Release。
7. **核对草稿**（发布前必做）：
   - 资产齐全：`.dmg`、`.app.tar.gz`、`*-setup.exe`，以及三个 `.sig`。
   - `latest.json`：`version` 与 tag 一致；`platforms` 含 `darwin-aarch64`、`darwin-x86_64`、`windows-x86_64`，`signature` 非空。
   - `desktop.json`：`downloads[].sha256` 为 64 位十六进制，`size` 与资产一致。
   - 本地抽验 SHA256：
     ```bash
     shasum -a 256 Snap3D.dmg
     ```
8. **发布**：在 GitHub 把草稿 Release 点「Publish release」。
   - 只有发布后 `releases/latest` 才会指向它，官网下载页与更新器随之切换。
   - 发布后立刻验证：
     ```bash
     curl -sL https://snap3d.top/desktop/latest.json | head
     curl -sIL https://snap3d.top/desktop/releases.json | head -n 1
     ```
9. **安装验证**：全新安装 macOS/Windows 各一次；旧版本覆盖升级一次（确认下载、签名校验、重启后版本号变化）。

## 3. 回滚

更新器只进不退，已升级用户无法自动降级；目标是尽快止血。

- **草稿阶段发现问题**：直接删除草稿 Release 与 tag，修复后重新打 tag。
- **已发布但尚未有人升级**：把该 Release 改为 **prerelease**。`releases/latest` 会回退到上一个稳定版，下载页和更新器随之中止分发。
- **已有人升级**：不要删除 Release 资产（已安装客户端的更新历史依赖它）；发一个更高版本号修复版，走正常流程。
- 若 `releases/latest` 因 CDN 缓存未立即回退，等待数分钟后重试并用 `curl -sIL` 确认 `Location` 指向旧 tag。

## 4. 允许的简化与已知限制

- **没有 OS 代码签名/公证**：macOS 首次打开需右键「打开」，Windows 可能触发 SmartScreen；与方案一致，商店上架不在当前范围。
- **macOS 更新包为 Universal**：同一份 `.app.tar.gz` 同时登记到 `darwin-aarch64`、`darwin-x86_64`、`darwin-universal`，避免拆分双架构构建。
- **自动检查节流**：启动 12 秒后检查，24 小时内不重复；手动「检查更新…」不受节流。开关状态持久化在应用配置目录 `update.json`。
- **签名失败**：更新器在下载/安装阶段校验 `.sig`，失败会拒绝安装并提示到官网手动下载；没有静默降级。
- **Web 与外壳解耦**：网页构建标识通过 `set_web_build` 上报，「关于」面板同时显示外壳版本与 Web 构建，便于区分问题归属。

## 5. 发布检查清单

- [ ] `tauri.conf.json` 与 `Cargo.toml` 版本一致且大于上一版
- [ ] `docs/desktop-release-notes.md` 已更新
- [ ] tag 为 `desktop-vX.Y.Z`
- [ ] CI 三个 job 全绿
- [ ] 草稿资产、`.sig`、两份清单齐全
- [ ] SHA256 与下载页展示一致
- [ ] 发布后 `/desktop/latest.json` 返回新版本
- [ ] 旧版本升级与全新安装各验证一次
