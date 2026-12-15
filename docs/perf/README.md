# Snap3D 性能基线（V2.0 → V2.1.0 T0.3）

本目录记录 V2.1 各批次共同的性能对照基线。V2.1.0「契约与基线」只做采集，不做任何渲染优化；
后续批次（后处理、IBL、程序化几何、导入导出、性能 I）用同一命令重跑，与
`baseline-v2.0.json` 的中位数逐项对比。

## 复现

```bash
# 仓库根目录；会自动在 3002 启动 next dev，或复用已启动的 localhost:3002
pnpm perf:baseline

# 等价于
node apps/web/scripts/perf/run.mjs \
  --nodes=50,200,500 --reps=3 --duration=10 --warmup=2 \
  --out=docs/perf/baseline-v2.0.json
```

可选参数：

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| `--nodes` | `50,200,500` | 逗号分隔的总节点数（含 1 相机 + 3 灯光，10–500） |
| `--reps` | `3` | 每个规模的重复次数（中位数聚合） |
| `--duration` | `10` | 每轮采样秒数（不含预热） |
| `--warmup` | `2` | 每轮丢弃的预热秒数 |
| `--out` | `docs/perf/baseline-v2.0.json` | 输出 JSON 路径 |
| `--render` | `raw` | `raw` 直接渲染每个 mesh；`optimized` 经 `OptimizedMeshLayer`（实例化/静态合批） |
| `--geometry` | `shared` | `shared` 所有 mesh 共享几何（走实例化）；`unique` 每 mesh 独立几何（走静态合批） |
| `--autorotate` | `1` | `0` 关闭自动旋转，便于截图对比 |
| `--base-url` | `http://localhost:3002` | 复用已启动的服务 |
| `--chrome` | macOS 默认 Chrome 路径 | 或设置 `CHROME_PATH` |
| `--keep-open` | 关 | 保留 Chrome 供人工检查 |

注意事项：

- **必须用 `localhost`，不要用 `127.0.0.1`**。Next dev 会拦截来自未列入
  `allowedDevOrigins` 主机的 `/_next` 开发资源，页面不会水合，采集会一直等不到结果。
- 脚本每次规模先做一次**丢弃的预热导航**（覆盖路由编译），再跑 `--reps` 次正式采集。
- 依赖 Node ≥ 22.23（内置 `WebSocket`/`fetch`），不引入 puppeteer。
- 不读写数据库；`/perf` 只在开发环境或 `SNAP3D_PERF_HARNESS=1` 时开放，生产默认 404。

## 采集口径

| 项 | 值 |
| --- | --- |
| 页面 | `/perf?nodes=..&duration=..&warmup=..` |
| 浏览器 | 本机 Chrome 158 headless=new，CDP `Emulation` 固定 1280×800 / DPR 1 |
| 场景 | 确定性球体网格阵列：46 / 196 / 496 个 mesh，共享 1 个材质，1 个投影方向光 + 半球光 + 环境光 |
| 三角面 | 22,080 / 94,080 / 297,600（`estimateTriangles` 估算，与渲染统计差 2，来自地面） |
| Draw calls | 47 / 197 / 497 |
| 相机 | 每轮绕场景中心自动旋转（OrbitControls `autoRotate`，不做用户交互） |
| 帧率 | `useFrame` 的 2s 预热后连续 10s 采样；`fpsAvg = 帧数 / 总帧时间`，`fpsP1Low = 1 / p99 帧时间` |
| 首帧 | 自 `navigationStart` 起，到第一帧 R3F 渲染回调的毫秒数 |
| 导出 | GLB 走 `exportSceneToGlb`（含灯光/相机）；PNG 走独立离屏 WebGL 在 1920×1080 渲染一帧后编码；每轮页内各取 3 次中位数 |
| 内存 | 采样结束时 `performance.memory.usedJSHeapSize`（Chromium 专属，受 GC 影响） |
| 聚合 | 每个指标取 3 次重复的中位数；`deviationPercent = (max - min) / median` |

## V2.0 基线（2026-12-05）

机器：Apple M5 Pro / 24 GB / macOS 26（darwin 27.2.0）/ Chrome 158.0.8127.108，
ANGLE Metal Renderer（硬件 GPU，非 SwiftShader）。仓库 `efb6b69`（工作区含本批改动）。

| 规模 | 三角面 | Draw calls | FPS 平均 | 1% low | 首帧 | GLB | PNG 1080p | JS 堆 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 50 节点 | 22,080 | 47 | 60.0 | 56.5 | 245 ms | 8.6 ms | 30.6 ms | 29.5 MB |
| 200 节点 | 94,080 | 197 | 60.0 | 59.2 | 356 ms | 23.7 ms | 32.2 ms | 38.6 MB |
| 500 节点 | 297,600 | 497 | 60.0 | 56.8 | 615 ms | 49.0 ms | 38.4 ms | 56.8 MB |

重复偏差（3 次）：

| 指标 | 50 | 200 | 500 |
| --- | --- | --- | --- |
| fpsAvg | 0.0% | 0.0% | 0.0% |
| fpsP1Low | 1.7% | 9.6% | 0.6% |
| 首帧 | 4.7% | 2.7% | 2.1% |
| GLB | 50.0% | 5.5% | 17.1% |
| PNG | 2.6% | 2.5% | 2.9% |

说明：

- `fpsAvg` 全部贴着 60，说明这三档在该机器上都被 rAF 垂直同步封顶，还不构成压力；
  1% low 是更有区分度的指标。
- GLB 在 50 节点只有 7–11 ms，绝对值太小，JIT/GC 抖动会把相对偏差放大到 50%；
  500 节点的 44–53 ms 也存在同类抖动。因此脚本只对 `fpsAvg`/`fpsP1Low`
  施加「重复偏差 ≤10%」告警，其余指标记录绝对值与偏差供人工判断。
- JS 堆在每档首次采集偏高（JIT/预热），表中为中位数；它只用于发现数量级回归，
  不作为 §9.3 的 300 MB 上限判据（该上限对应 500 节点正式分享页）。
- 基线使用 `next dev`，包含 React 开发模式与模块加载开销；后续批次必须用同一命令、
  同一机器类别比较，不要把绝对值直接当作生产数据。

## 文档 §9.3 目标对照

本 fixture 是只读查看器（等价分享页渲染路径），不含编辑器 gizmo 与面板；
因此 200 节点的编辑器目标用同规模查看器数值作下界参考，真正的编辑器基线
需要在 V2.1.1 接入后另建一条包含编辑器外壳的采集。

| 指标 | 目标 | 本基线 |
| --- | --- | --- |
| 编辑器 200 节点环绕 FPS 平均 | ≥ 50 | 60.0 |
| 编辑器 200 节点 1% low | ≥ 30 | 59.2 |
| 分享页 500 节点 FPS 平均 | ≥ 30 | 60.0 |
| 分享页首帧（10 MB / 50 MB 场景） | ≤ 2.5 s / 6 s | 500 节点 0.62 s（fixture 场景远小于 10 MB） |
| GLB 导出 200 / 500 节点 | ≤ 8 s / 20 s | 0.024 s / 0.049 s |
| PNG 1920×1080 | ≤ 1.5 s | 0.031 s / 0.038 s |
| 后处理 200 节点 | ≥ 45 FPS | 未启用（V2.1.0 契约里默认关闭） |
| 导入 10 万 / 15 万三角面 | ≤ 3 s / 5 s | 本批未覆盖（导入功能属后续批次） |
| 500 节点内存 | ≤ 300 MB | 56.8 MB JS 堆（不含 GPU/纹理） |

## 结果文件

`baseline-v2.0.json` 顶层字段：

- `schema`/`version`/`label`/`generatedAt`：文件标识与生成时间；
- `method`：视口、采样时长、重复次数、聚合方式、导出方式；
- `targets`：§9.3 的目标值快照，便于后续批次自动比对；
- `environment`：OS/CPU/Node/Chrome/GPU、仓库 commit 与 dirty 标记；
- `results[]`：每个规模一条，含 `fixture`、`aggregate`（中位数）、
  `deviationPercent`、`maxDeviationPercent` 与 3 条 `reps` 原始记录。

后续批次对比建议：重跑 `pnpm perf:baseline --out=docs/perf/baseline-v2.1.x.json`，
对比同规模 `aggregate` 的 `fpsP1Low`、`frameTimeP99Ms`、`glbMs`、`pngMs`；
超过 10% 的退化先排查是否为机器负载/散热差异，再看代码。

## M0-7 基线（2026-12-15）

- 文件：`m0-baseline-2026-12-15.json` / `m0-baseline-2026-12-15.md`
- 环境：Linux 容器 + Chrome 157 `headless=new` + **SwiftShader 软件渲染**，不是硬件 GPU 基线。
- 用途：M1～M5 的同机回归阈值（draw calls/三角面必须相等；P50 +15%、P99 +20%、首帧 +20%、GLB +30%、PNG +20%、JS 堆 +15%）。
- 硬件 GPU 的 60 fps 绝对目标需另采基线，不能直接用本文件判断。


## V2.1.4 性能对比与回归阈值（D13.8）

```bash
# 1) 采集当前版本（同一机器、同一命令）
pnpm perf:baseline -- --label="V2.1.4 perf-I" \
  --out=docs/perf/v2.1.4-2026-12-05.json

# 2) 与改动前基线对比，生成 Markdown 报告
pnpm perf:compare -- \
  --baseline=docs/perf/v3-write-2026-12-05.json \
  --current=docs/perf/v2.1.4-2026-12-05.json \
  --out=docs/perf/v2.1.4-2026-12-05.md
```

对比脚本按 `requestedNodes` 对齐两份 JSON，输出：

- 环境与版本：两侧 label、生成时间、git commit/dirty、**Scene 版本**
  （`sceneVersion`，取自 fixture 的 `schemaVersion`）、OS/CPU/Node/浏览器/GPU；
- 每个规模的指标表：基线、本次、变化、阈值、判定；
- 本次重复采样的最大偏差，核心指标（`fpsAvg`/`fpsP1Low`）超过 10% 会单独提示；
- 超阈值项汇总。默认只打印 `::warning::` 且退出码 0（非阻断），本地要阻断时加 `--fail`。

默认阈值（可用 `--threshold` 全局覆盖）：

| 指标 | 方向 | 默认阈值 |
| --- | --- | ---: |
| 平均 FPS / 1% low | 越大越好 | 10% |
| P99 帧时间 | 越小越好 | 15% |
| 首帧 | 越小越好 | 25% |
| GLB / PNG 导出 | 越小越好 | 20% |
| Draw calls | 越小越好 | 10% |

CI 的 `perf-regression` job 为非阻断（`continue-on-error: true`）：在共享 runner 上
启动 `next dev`，以 `--nodes=50,200 --reps=1` 冒烟采集并上传
`perf-current.json` / `perf-report.md` artifact。共享 runner 通常没有真实 GPU，
因此该 job 使用宽松阈值（150%）只作数量级冒烟；正式回归应以同一台机器上的
before/after 报告为准。

## V2.1.4 实测对比（2026-12-05）

采集命令与报告：

```bash
node apps/web/scripts/perf/run.mjs --label="V2.1.4 perf-I" \
  --out=docs/perf/v2.1.4-2026-12-05.json
node apps/web/scripts/perf/compare.mjs \
  --baseline=docs/perf/v3-write-2026-12-05.json \
  --current=docs/perf/v2.1.4-2026-12-05.json \
  --baseline-label="V2.1.3（D13 前）" --current-label="V2.1.4 perf-I" \
  --out=docs/perf/v2.1.4-2026-12-05.md
```

- 原始数据：[`v2.1.4-2026-12-05.json`](./v2.1.4-2026-12-05.json)
- 对比报告：[`v2.1.4-2026-12-05.md`](./v2.1.4-2026-12-05.md)

结论：50/200/500 三档平均 FPS 均维持 60，1% low 均为 56.8 FPS（500 节点
相对基线 -4.0%，在 10% 阈值内）；GLB 导出耗时下降 75%–93%（几何缓存避免每次
重建），PNG 与首帧在噪声范围内。所有指标未触发阈值告警。GLB/PNG 绝对值较小，
单次 JIT/GC 抖动会放大 50 节点与 500 节点的极差，核心指标仍以 `fpsAvg`/`fpsP1Low`
为准。

报告中的「Scene 版本（fixture schemaVersion）」为 `/perf` fixture 自身的场景版本；
该 fixture 是 v2 底稿的只读查看器路径，不覆盖 v3 写入/迁移逻辑。

## V2.1.4 验收实测（2026-12-06）

在 HEAD `f7a4d48` 上补齐 D13.1/D13.3/D13.4/D13.5/D13.6/D13.8 的实测证据。
只改了 perf fixture/测试脚本与报告，未改编辑器/分享页产品行为。

### 实例化 / 静态合批 / 视觉一致性

```bash
# 四个性能场景（raw/optimized × shared/unique），每档 3 次重复
node apps/web/scripts/perf/run.mjs --nodes=50,200,500 --reps=3 \
  --duration=10 --warmup=2 --render=optimized --geometry=shared \
  --out=docs/perf/v2.1.4-acceptance-optimized-shared.json

# 固定相机截取 raw vs optimized 画布，逐像素比较
pnpm perf:visual -- --scenario=instancing --nodes=500
pnpm perf:visual -- --scenario=batch --nodes=500
```

- `instancing`：`geometry=shared`，验证实例化路径；50/200/500 的 draw calls
  47/197/497 → 2/2/2。
- `batch`：`geometry=unique`，实例化不成立，验证静态合批；draw calls 同样降到 2。
- 视觉差异均 <0.03% 像素（500 节点 0.027%），集中在校边缘单像素采样差。

### LOD 切档视觉

```bash
pnpm perf:visual -- --scenario=lod
```

`/perf/lod?preview=0|1` 固定相机对比：全精度 6,144 三角面 / 3,185 顶点，
预览档 1,536 / 825（-75%）；像素变化 0.24%，轮廓与位置无跳变。

### 编辑器按需渲染

```bash
pnpm perf:demand
# 等价于
node apps/web/scripts/perf/editor-demand.mjs --idle=30 --interaction=5 \
  --out=docs/perf/v2.1.4-editor-demand.json
```

探针包装 `requestAnimationFrame` 与 WebGL `draw*`，分别采集空闲 30s、轨道拖拽、
阻尼结束后的空转：

| 阶段 | rAF | Draw calls | 结果 |
| --- | ---: | ---: | --- |
| 空闲 30s | 0 | 0 | CPU 0.084%，按需渲染完全停止 |
| 拖拽交互 | 605 | 10,285 | 60.05 FPS，17 draw/帧 |
| 阻尼后空转 2s | 0 | 0 | 两张画布截图 SHA-256 一致 |

### 验收报告

- [`v2.1.4-acceptance-2026-12-06.md`](./v2.1.4-acceptance-2026-12-06.md)：
  含四场景总表、逐项重复偏差、LOD/视觉结论与限制。
- 核心指标（FPS/1% low/P99/draw calls）3 次重复最大偏差 4.73%，均 ≤10%；
  GLB/PNG/首帧为毫秒级噪声项，单独标注。
