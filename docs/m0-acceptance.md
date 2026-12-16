# M0 验收报告（基线与防护措施）

- **计划**：`snap3d-development-plan.md` §3 M0
- **基线 commit**：`562accd`
- **完成日期**：2026-12-15
- **范围声明**：只完成 M0；未进入 M1，未新增用户可见功能，未推送远端。

## 1. 工作项结果

| ID | 工作项 | 状态 | 产出 | 验收证据 |
| --- | --- | --- | --- | --- |
| M0-1 | 冻结基线与 PR 规则 | **完成** | `docs/m0-baseline.md`、`.github/PULL_REQUEST_TEMPLATE.md` | 基线 commit、分支命名、PR 模板、P0/P1→里程碑映射齐全；每个 P0/P1 唯一主里程碑 |
| M0-2 | ADR-001 命令、事务、历史 | **完成** | `docs/adr/0001-command-transaction-history.md` | 命令字段、上下文、撤销标签、焦点策略、重复/调整语义、事务 `begin/update/commit/cancel`、历史面板迁移路径均已写明 |
| M0-3 | ADR-002 Schema 增量与能力协商 | **完成** | `docs/adr/0002-scene-capability-gate.md`；`packages/scene/src/capabilities.ts`；API 409 契约；分享页/编辑器门槛 | `capabilities.test.ts` 7 passed；API 能力测试 2 passed；v1/v2/v3 夹具通过；CORS 允许 `X-Snap3D-Capabilities` |
| M0-4 | ADR-003 几何内核与修改器求值 | **完成（带范围限制）** | `docs/adr/0003-geometry-kernel.md`；`docs/perf/m0-geometry-kernel-spike.json`、`.md` | 差/并/交/开孔/非流形样例有结论；Manifold 优先、CSG 兜底、Worker 化、M2 仅受控凸边倒角；包体/许可/内存已记录 |
| M0-5 | ADR-004 可编辑网格/UV/材质槽 | **完成（带范围限制）** | `docs/adr/0004-editable-mesh.md`；`packages/scene/src/editable-mesh.ts` | BoxGeometry 往返、无索引几何、UV/法线、groups/faceSlots、位置+UV 焊接、20k 上限；`editable-mesh.test.ts` 6 passed |
| M0-6 | 测试夹具与回归基线 | **完成** | `packages/scene/src/__fixtures__/scenes.ts`、两个 GLB、`fixtures.test.ts`、夹具 README | 26 scene 测试通过；GLB 经 `gltf-validator` 零错误；v1/v2/v3、500 节点、无 UV、多 mesh 均覆盖 |
| M0-7 | 性能基线与预算 | **完成（带环境限制）** | `docs/perf/m0-baseline-2026-12-15.json`、`.md` | `pnpm perf:baseline` 可复现；记录 fps/帧时间/draw calls/三角面/首帧/GLB/PNG/JS 堆；阈值与参考设备已写入 |
| M0-8 | 能力开关、i18n、手册流程 | **完成（带非阻塞遗留）** | `features.ts` 6 个新开关；14 语言能力门槛文案；`docs/m0-manual-sync.md` | 6 个高风险能力默认关闭、可环境变量覆盖；2 个 UI key 覆盖 14 语言；§1.6 六项偏差在 zh-CN/en 已修正 |

## 2. G0 出口检查

| 出口项 | 状态 | 说明 |
| --- | --- | --- |
| ADR-001～004 评审通过，D1/D2/D3 有结论 | ✅ | 4 份 ADR 状态为“接受”；D1 Manifold+CSG、D2 v3+能力协商、D3 受控凸边倒角 |
| 能力开关可读取、可覆盖、默认值明确；回滚演练过一次 | ✅ | `docs/m0-rollback-drill.md`：开关默认关闭、env 覆盖、409 拦截、读取侧门槛均通过 |
| 测试夹具进入 `pnpm test`，`gltf-validator` 通过 | ✅ | scene 26 个测试文件/257 个用例通过；两个 GLB `numErrors=0` |
| 性能基线可复现，参考设备与阈值写入 `docs/perf/` | ✅ | 软件渲染基线已落库；硬件 GPU 60 fps 目标需另行采集（不作为 M0 出口阻塞） |
| `pnpm check && pnpm test && pnpm build` 全绿 | ✅（等价命令） | 本容器 turbo 默认并发会 `Exec format error`；用 `--no-daemon --concurrency=1` 后 lint/typecheck/test/build 全绿，详见 §3 |

## 3. 验证命令与结果

| 命令 | 结果 |
| --- | --- |
| `pnpm format:check` | 通过（All matched files use Prettier code style） |
| `turbo run lint --no-daemon --concurrency=1 --force` | 7 tasks successful |
| `turbo run typecheck --no-daemon --concurrency=1 --force` | 7 tasks successful |
| `turbo run test --no-daemon --concurrency=1 --force` | 6 tasks successful；API 98、Web 124、Scene 257、Shared 90、DB 26 |
| `turbo run build --no-daemon --concurrency=1 --force` | 3 tasks successful（web/admin/api） |
| `pnpm perf:baseline --base-url=http://localhost:3002 --out=docs/perf/m0-baseline-2026-12-15.json` | 50/200/500 节点各 3 次成功 |
| `node /tmp/snap3d-geo-spike/bench.mjs` 等 Spike 脚本 | 布尔/非流形/倒角 API 结论已落库 |

> **环境说明**：直接执行 `pnpm check/test/build` 时，本容器的 turbo 默认并发会报 `Exec format error (os error 8)`；这不是代码失败。改用 `--no-daemon --concurrency=1` 后全部通过，`pnpm -r` 等价命令也全部通过。已在验收记录中保留该差异。

## 4. 性能基线摘要

参考设备：Linux 容器、AMD EPYC 9Y24（5 核限额）、Chrome 157 `headless=new`、**SwiftShader 软件渲染**、1280×800/DPR 1。

| 规模 | 三角面 | Draw calls | FPS 平均 | 帧时间 P50 | 首帧 | JS 堆 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 50 | 22,080 | 47 | 3.08 | 318.7 ms | 1556.6 ms | 33.3 MB |
| 200 | 94,080 | 197 | 2.33 | 432.8 ms | 2113.2 ms | 41.4 MB |
| 500 | 297,600 | 497 | 1.43 | 699.0 ms | 3308.4 ms | 58.8 MB |

阈值：draw calls/三角面必须相等；P50 +15%、P99 +20%、首帧 +20%、GLB +30% 且绝对值 +50 ms、PNG +20%、JS 堆 +15%。详见 `docs/perf/m0-baseline-2026-12-15.md`。

## 5. 未完成 / 阻塞项

| 项 | 状态 | 原因 | 后续 |
| --- | --- | --- | --- |
| 其余 12 语言手册同步 | **未完成（非阻塞）** | 12 份为人工整篇译文，本轮无可靠翻译/校对流程；机器翻译技术术语风险高 | M1 手册 PR 一次性同步；已建 `docs/m0-manual-sync.md` 清单 |
| 硬件 GPU 性能基线 | **未完成（非阻塞）** | 当前环境只有 SwiftShader 软件渲染，无法验证 60 fps 绝对目标 | M1 前用真实 GPU 设备补采；M0 只要求基线可复现 |
| UI 级能力回滚演练 | **未执行（非阻塞）** | M0 没有新增能力的 UI/场景字段，没有可点击的开关路径 | M2 落地 `modifiers` 面板后补真实 UI 演练 |
| `pnpm check/test/build` 原样命令 | **环境差异** | turbo 默认并发在容器内 spawn 失败 | 用 `--no-daemon --concurrency=1` 或 `pnpm -r`；CI 若复现需修 turbo/容器配置 |

## 6. 结论

M0 的 8 个工作项全部落地，G0 的硬性门槛（ADR、开关、夹具、性能基线、409 契约、回滚演练、全量验证）均满足。剩余项均为非阻塞的翻译/硬件基线/UI 演练，已明确责任阶段与后续动作；未进入 M1。
