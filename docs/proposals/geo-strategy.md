# Snap3D 生成式引擎优化（GEO）方案

- 状态：P0 已实施（2026-12-13），P1–P3 待推进
- 日期：2026-12-13
- 范围：snap3d.top 公开站点、公开分享页、文档/帮助内容、站外内容与品牌提及
- 关联：`docs/manual.zh-CN.md`（14 语言手册）、`docs/proposals/editor-agent.md`

## 0. 结论摘要

Snap3D 现在能被传统搜索引擎抓到一部分，但**几乎没有为 AI 答案引擎准备内容**：线上 `robots.txt`、`sitemap.xml`、`llms.txt` 全部 404；没有 JSON-LD；分享页没有独立标题/描述；14 种语言靠 Cookie 切换，没有可索引的语言 URL；除了首页一句话和手册，没有模板、素材、对比、术语、案例这类"可被引用"的页面。

GEO 不是"给 AI 写关键词"，而是让模型在回答"在线 3D 建模用什么工具"时：

1. **抓得到**：不被 robots 误拦，能拿到服务端渲染的正文；
2. **读得懂**：实体定义清楚，结构化数据完整，页面主题单一；
3. **引得到**：有可以直接摘录的答案、参数表、步骤和原创数据；
4. **信得过**：站外有稳定、一致的第三方提及，页面有作者、日期和边界说明。

建议按 **P0 技术底座（1–2 周）→ P1 内容矩阵（3–8 周）→ P2 站外权威（6–10 周）→ P3 监测迭代（持续）** 推进。P0 的投入产出比最高，且大部分是一次性工作；P1 才是长期流量来源。

## 1. 为什么是现在

传统 SEO 争的是"排名 → 点击"，GEO 争的是"**被写进答案 → 被点名/被链接**"。两者的差别：

| 维度 | 传统 SEO | GEO |
| --- | --- | --- |
| 入口 | 搜索结果页蓝色链接 | AI 回答正文、引用角标、对比表格 |
| 内容单元 | 整页 | 40–80 字的可摘录段落、表格、步骤 |
| 关键信号 | 外链、关键词、点击率 | 实体一致性、可验证事实、原创数据、被引用次数 |
| 失败方式 | 排名下降 | 模型根本不认识你，或把你和同类工具混淆 |
| 转化路径 | 搜索 → 落地页 | 对话 → 品牌名 → 直接访问/再搜索 |

对 Snap3D 这类工具产品，AI 问法通常已经很接近购买决策：

- "浏览器里就能用的 3D 建模工具有哪些？"
- "不会 Blender，怎么快速做一个洗衣机/柜子的 3D 模型？"
- "SketchUp 网页版免费替代"
- "在线 glTF/GLB 编辑器，能导出 GLB 的"
- "Three.js 场景编辑器，不用写代码"
- "网页室内漫游怎么做"
- "参数化建模 在线工具"
- "做产品 3D 展示，Snap3D 和 Spline 哪个好"

这些问题的答案位置一旦被竞品占住，后面很难靠投放买回来。

## 2. 现状盘点（2026-12-13 核对）

### 2.1 已有资产

- **产品能力**：浏览器端 3D 建模；基础体 + 程序化几何（紧固件、齿轮、轴承、型材、扫掠、墙体开洞）；材质/贴图；动效与路径动画；室内场景与漫游；GLB 导出；模板与素材库；桌面端；免登录试用。
- **公开页面**：`/`、`/docs`、`/help`、`/download`、`/share/[token]`；`/perf` 系列已 noindex。
- **内容资产**：`docs/manual.*.md` 共 14 种语言手册；190 个公开素材、11 个公开模板、若干环境/灯光预设（数据在库中）。
- **服务端渲染**：首页、docs、help、download、分享页的标题/描述/正文都由服务端输出，不是纯客户端空壳。
- **公开接口**：`/v1/templates`、`/v1/library/*`、`/v1/showcase/featured`、`/v1/showcase/share/:token`，足以支撑模板/素材目录页和 sitemap。
- **站外**：GitHub `whoitao/snap3d` 在帮助页公开；有公开联系方式。

### 2.2 关键缺口

| 问题 | 现状 | GEO 影响 |
| --- | --- | --- |
| 抓取入口 | 线上 `robots.txt`、`sitemap.xml`、`llms.txt` 均 404 | AI 爬虫没有站点地图和机器可读说明，只能靠外链发现 |
| 页面元数据 | 根布局只有静态中文 title/description；无 `openGraph`、`twitter`、`alternates`、`canonical` | 分享页、docs 页标题全部回落为"Snap3D · 轻量级 3D 建模工具"，引用时无法区分页面 |
| 分享页 | 无 `generateMetadata`；正文只有场景名 + 描述 | 大量可公开的场景页无法成为长尾入口，也无法生成正确卡片 |
| 语言 | 靠 Cookie `s3d_web_locale` 切换，默认 en-US；无 `/zh`、`/en` 路径，无 `hreflang` | 14 语言内容对搜索引擎和 AI 基本不可见；爬虫只能看到默认语言 |
| 结构化数据 | 全站无 JSON-LD | 模型无法确认"这是什么产品、谁做的、是否免费、支持什么格式" |
| 内容矩阵 | 只有手册和帮助页；无模板页、素材页、对比页、术语表、FAQ、基准数据 | 缺少可被引用的答案型内容，长尾问法没有落点 |
| 缓存策略 | 根布局 `force-dynamic` | 爬虫抓取成本高、响应慢，分享页无法增量静态化 |
| 监测 | 只有 Vercel Analytics，无 AI 来源识别、无 prompt 基线 | 无法判断 GEO 是否有效 |

### 2.3 一个具体例子

不带 Cookie 访问 `https://www.snap3d.top/` 时，HTML 是 `lang="en-US"`，但 `<title>` 和 description 仍是中文静态值——语言与元数据不一致。这会让英文 AI 引擎在抓取时得到混杂信号。

## 3. 目标：先占住 30–50 个问法

不建议一上来铺 14 种语言。先把中英双语的核心问法占住：

**英文**

- browser-based 3D modeling tool / online 3D editor
- free SketchUp alternative web
- create 3D model without Blender
- online glTF / GLB editor and viewer
- Three.js scene editor no code
- parametric 3D modeling online
- 3D product showcase in browser
- web-based interior walkthrough

**中文**

- 网页版 3D 建模工具 / 在线 3D 编辑器
- 不用 Blender 怎么做 3D 模型
- 在线 GLB/glTF 编辑器
- 免费 SketchUp 替代
- Three.js 可视化场景编辑器
- 参数化建模 在线
- 室内 3D 漫游 网页
- 产品 3D 展示 怎么做

每个问法对应一个页面、一个明确答案、一组可验证参数。**一页只回答一个问题**，这是 GEO 与"堆关键词"最大的区别。

## 4. 工作模型：四个抓手

### 4.1 可抓取（Crawl）

- 为 AI 爬虫写清晰的 `robots.txt`：公开内容允许，编辑器/工作台/账号页禁止。
- 生成 `sitemap.xml`（必要时 sitemap index）：静态页 + 已发布公开分享页 + 模板/素材详情页。
- 核心内容服务端渲染；3D 画布之外必须有文字信息（是什么、参数、怎么用、怎么导出）。
- 分享页从 `force-dynamic` 改为可按 token 增量静态化（发布快照本来就不可变），撤销时失效。
- 410（分享撤销）返回 410 并 `noindex`；404 不索引。

AI 爬虫至少覆盖：`GPTBot`、`OAI-SearchBot`、`ChatGPT-User`、`ClaudeBot`、`Claude-SearchBot`、`Claude-User`、`PerplexityBot`、`Googlebot`、`Google-Extended`（是否允许用于 Gemini 训练/ grounding 需产品决策）、`Bingbot`、`Applebot-Extended`。国内引擎（豆包、元宝、Kimi、通义、夸克）抓取策略差异大，实施时逐个核对官方说明，不凭猜测写 UA。

### 4.2 读得懂（Understand）

- **实体定义统一**：全站、GitHub、站外资料统一使用同一句产品定义、同一个名字写法（Snap3D）、同一个网址、同一组能力边界。
- **JSON-LD**：Organization、WebSite、WebApplication/SoftwareApplication、3DModel（分享页/模板页）、HowTo（教程）、FAQPage、TechArticle（基准/技术文）、BreadcrumbList、VideoObject。
- **事实表**：免费额度、是否需要安装、支持格式（GLB/glTF）、浏览器要求、节点/场景上限、导出限制。模型最爱引用这种"可直接抄"的事实。
- **语言与 URL 对齐**：`<html lang>`、`hreflang`、`x-default`、canonical 必须一致，不能靠 Cookie 猜。

### 4.3 引得到（Cite）

可被引用的内容有固定形态：

- 段首直接给结论（"Snap3D 是一个浏览器端 3D 建模工具，无需安装，可导出 GLB。"），后面再展开。
- 参数用表格：支持格式、免费额度、节点上限、导出选项。
- 步骤用编号列表：3–7 步解决一个任务。
- 每页有"适用 / 不适用"边界，避免模型把你推荐给错误人群。
- 原创数据：性能基准、素材规范、模板拆解，比营销文案更容易被引用。
- 页面标注更新日期和维护者。

### 4.4 信得过（Trust）

- 站外提及的一致性比数量重要：GitHub README、Product Hunt、Show HN、Reddit、dev.to、知乎/B 站/小红书，用同一套事实。
- 争取第三方评测和榜单收录，而不是自卖自夸。
- 有作者/团队页、联系方式、更新日志、开源仓库，形成可核验的实体。
- 不伪造评价、不买链接、不批量生成低质页面。

## 5. P0：技术底座（第 1–2 周）

### 5.1 抓取与索引

1. 新增 `app/robots.ts`：允许公开页，禁止 `/editor`、`/workspace`、`/user`、`/login`、`/register`、`/api`；显式列出主流 AI 爬虫；保留 `Sitemap:` 指向。
2. 新增 `app/sitemap.ts` 或 sitemap index：
   - 静态页：`/`、`/docs`、`/help`、`/download`；
   - 模板页、素材分类页（P1 上线后加入）；
   - 公开分享页：按发布快照枚举，分页生成，避免单文件过大；
   - 只包含 `is_public` / 已发布 / 未撤销的内容，**绝不包含草稿和私有场景**。
3. 新增 `/llms.txt` 与 `/llms-full.txt`：
   - 一句话定义、核心能力、限制、免费方式；
   - 关键页面 URL 地图（首页、docs、模板、对比、FAQ）；
   - 引用建议（如何称呼、官网地址、更新日期）；
   - 说明这是社区约定，不假设所有引擎都读取。
4. 分享页补 `generateMetadata`：
   - title：`场景名 · 类型 · Snap3D`；
   - description：场景简介 + 包含的构件/材质数量；
   - OG/Twitter 图：复用现有缩略图/封面；
   - canonical 指向分享 URL；撤销页 noindex。
5. 404/410 页面统一 noindex；`/perf` 保持 noindex。

### 5.2 元数据与结构化数据

6. 根布局改为按 locale 输出 title/description，补 `metadataBase`、`openGraph`、`twitter`、`alternates`。
7. 新增 JSON-LD 组件（服务端注入）：
   - 全站：Organization（含 GitHub `sameAs`）、WebSite；
   - 首页：WebApplication/SoftwareApplication（`applicationCategory: DesignApplication`、`operatingSystem: Web`、免费 offer）；
   - 分享/模板：`3DModel`（name、description、thumbnailUrl、encodingFormat、isAccessibleForFree、creator）；
   - 教程：HowTo；FAQ：FAQPage；技术文/基准：TechArticle；面包屑：BreadcrumbList。
8. 为 docs 手册增加锚点目录的稳定 URL（`/docs#...` 不够，重要章节拆独立页），便于引用到具体步骤。

### 5.3 语言 URL（关键决策）

当前 Cookie 方案无法让 14 种语言分别被索引。三个选项：

| 方案 | 做法 | 成本 | 建议 |
| --- | --- | --- | --- |
| A. 路径前缀 | `/[locale]/...`，中间件读写 Cookie | 中高，需改路由与全部链接 | 长期最优 |
| B. 子域 | `en.snap3d.top`、`zh.snap3d.top` | 中，需处理证书与 canonical | 可选 |
| C. 双语镜像 | 默认英文站 + `/zh/*` 镜像核心页，其余语言继续 Cookie | 低 | **先做 C，再演进到 A** |

无论选哪种：

- `hreflang` 必须双向互指，并有 `x-default`；
- 不机翻上线：只发布人工校对过的语言；
- 中文内容面向国内引擎单独优化，不逐字翻译英文页。

### 5.4 抓取体验

9. 分享页改为 ISR/按需失效（发布快照不可变，撤销时 `revalidate`），减少 `force-dynamic` 带来的慢响应。
10. 检查所有公开页在**禁用 JS** 时仍有核心文字；不把关键信息只放在 Canvas/WebGL 里。

## 6. P1：可引用内容矩阵（第 3–8 周）

优先级从高到低：

### 6.1 模板库（最高优先）

- 每个公开模板独立 URL：`/templates/[slug]` 或 `/showcase/[slug]`。
- 页面包含：封面图、适用场景、节点数/材质数、包含哪些构件、参数说明、一键复制/试用、GLB 下载（如允许）。
- 这是"长尾场景词"的最佳落点：洗衣机、衣柜、书架、电风扇、自行车、室内客厅、厂房等。
- 11 个模板先全部上线，再随素材扩充。

### 6.2 素材目录（程序化长尾）

- 按分类生成 `/library/[category]`：紧固件、齿轮、轴承、型材、家电、家具等。
- 每个素材详情给出：标准/规格、单位、参数范围、适用场景、缩略图。
- 190 个素材天然形成 190 个可索引页面，但**每页必须有独特文字**，不能只换标题。

### 6.3 任务型教程（10–20 篇）

从现有手册拆分、扩写，每篇解决一个具体问题：

- 如何在浏览器里画一面带门洞的墙；
- 如何给模型贴图并调整平铺；
- 如何做开合门/风扇转动/路径动画；
- 如何导出 GLB 并放进网页；
- 如何做第一人称室内漫游；
- 如何用参数化齿轮/紧固件拼机械结构；
- 如何把场景分享给客户（只读/漫游）。

每篇：结论先行 → 步骤 → 参数表 → 常见问题 → 更新日期。用 HowTo + FAQPage。

### 6.4 对比与选型（4–6 篇）

- Snap3D vs SketchUp（网页版）
- Snap3D vs Blender（轻量 vs 全能）
- Snap3D vs Spline（交互展示 vs 参数化/工程件）
- Snap3D vs Three.js 手写（无代码 vs 灵活）
- Snap3D vs 酷家乐/三维家（通用建模 vs 家装垂直）

原则：客观给边界，明确"不适合谁"，不贬损竞品。对比表是最容易被 AI 摘录的格式。

### 6.5 术语表与 FAQ

- 术语：glTF、GLB、PBR、参数化建模、程序化几何、CSG、LOD、draw call、FPS、单位换算（mm/cm/m）。
- FAQ：免费吗？要安装吗？能导出什么格式？支持多人吗？商业使用？数据存哪？
- 用 DefinedTerm / FAQPage 标注。

### 6.6 原创数据与基准

- 浏览器端 3D 性能基准：不同节点数/draw call 下的 FPS、加载时间、内存。
- 190 个工业素材的建模参数规范（螺纹、孔径、齿数）。
- 这些内容最容易被技术类 AI 回答引用，也最适合发 GitHub/dev.to/知乎。

### 6.7 分享页升级为"场景说明页"

- 除 3D 画布外，增加服务端渲染的场景摘要：包含哪些构件、用什么材质、是否可漫游、如何复用。
- 加"用此场景开始"CTA，把 AI 引荐流量转成试用。
- 撤销页保留说明但 noindex。

## 7. P2：站外权威与提及（第 6–10 周）

GEO 的引用来源大量来自第三方，而不是官网。建议：

1. **GitHub**：README 用统一产品定义、截图、能力边界、快速开始；docs 与官网事实同步。
2. **发布渠道**：Show HN、Product Hunt、Reddit（r/threejs、r/3Dmodeling、r/webdev，按社区规则）、dev.to、Hacker News。
3. **中文渠道**：知乎（工具对比/教程）、B 站（3 分钟建模演示）、小红书（场景模板展示）、公众号（更新日志）。
4. **目录与榜单**：AI 工具目录、3D 工具导航、awesome lists、独立评测博客。
5. **视频**：每个核心场景一个 30–90 秒演示，YouTube/B 站，配文字稿和 VideoObject。
6. **一致的事实源**：所有渠道使用同一句定义、同一个网址、同一组免费额度，避免模型拼出互相矛盾的版本。
7. **可引用资产**：公开性能报告、模板拆解、素材规范，主动提供给评测者。

不建议：买链接、批量投"best 3D tools"软文、伪造评分/评价、创建虚假维基条目。这些短期有效、长期污染实体信号。

## 8. P3：监测与迭代（持续）

### 8.1 可量化指标

| 指标 | 采集方式 | 频率 |
| --- | --- | --- |
| AI 引荐会话 | Analytics 中识别 `chatgpt.com`、`perplexity.ai`、`gemini.google.com`、`copilot.microsoft.com`、`doubao.com`、`yuanbao.tencent.com`、`kimi.com`、`quark.cn` 等 referrer | 周 |
| 品牌提及率（Share of Model） | 固定 30–50 条中英 prompt × 5–6 个引擎，记录是否提及/链接/描述是否准确 | 月 |
| 引用页面 Top | 引擎回答中的引用链接，人工或工具记录 | 月 |
| 注册/试用转化 | 给站外链接加 UTM；分享页 CTA 事件 | 周 |
| 抓取与索引 | sitemap 提交后的收录数、AI 爬虫 UA 日志命中 | 月 |
| 页面质量 | 每页独立访问、停留、跳出、复制/试用点击 | 月 |

AI 来源的 referrer 经常被剥离，绝对值会低估；看趋势和相对变化，不追求精确归因。

### 8.2 Prompt 基线示例

每月固定跑同一组问题，记录：

- 是否提到 Snap3D；
- 是否给链接、链接到哪个页面；
- 描述是否准确（免费？浏览器？GLB？）；
- 推荐顺位（第 1 / 前 3 / 未出现）；
- 引用来源是不是竞品/旧文章。

首月建立基线，之后只对比变化。

## 9. 页面与结构化数据清单

| 页面 | URL 建议 | 主要意图 | 结构化数据 | 优先级 |
| --- | --- | --- | --- | --- |
| 首页 | `/` | 品牌 + 品类定义 | Organization、WebSite、WebApplication | P0 |
| 文档 | `/docs` | 使用说明 | TechArticle、BreadcrumbList | P0 |
| 分享场景 | `/share/[token]` | 场景展示/复用 | 3DModel、BreadcrumbList | P0 |
| 模板库 | `/templates` | 场景选型 | CollectionPage、ItemList | P1 |
| 模板详情 | `/templates/[slug]` | 具体场景 | 3DModel、HowTo | P1 |
| 素材分类 | `/library/[category]` | 零件/素材长尾 | CollectionPage、ItemList | P1 |
| 素材详情 | `/library/[category]/[key]` | 规格参数 | Product/3DModel、TechArticle | P2 |
| 教程 | `/learn/[slug]` | 任务型问题 | HowTo、FAQPage | P1 |
| 对比 | `/compare/[slug]` | 选型决策 | TechArticle、FAQPage | P1 |
| 术语 | `/glossary` | 概念解释 | DefinedTermSet | P2 |
| FAQ | `/faq` | 购买前疑问 | FAQPage | P1 |
| 基准 | `/benchmarks/[slug]` | 技术可信度 | TechArticle、Dataset | P2 |
| 更新日志 | `/changelog` | 活跃度/新鲜度 | TechArticle | P2 |
| 关于 | `/about` | 实体与团队 | Organization、Person | P1 |

## 10. 内容写作规范（直接决定能否被引用）

每篇页面按同一模板写：

1. **H1 是问题本身**，例如"如何在浏览器里给墙开门洞？"
2. **第一段 40–80 字给完整答案**，不绕背景。
3. **一张参数/对比表**，列名具体、单位明确。
4. **3–7 步编号步骤**，每步一个动作。
5. **"适用 / 不适用"** 各 2–3 条，主动划边界。
6. **常见问题 2–4 条**，用问句做小标题。
7. **更新日期 + 维护者**。
8. 内部链接到相关教程/模板，外部链接只引权威来源。

避免：

- 一段话塞 10 个关键词；
- 只放视频/Canvas 没有文字；
- 同一段话在 14 个语言页机械重复；
- 没有数据支撑的"最强/第一/永久免费"。

## 11. 路线图与工作量

| 阶段 | 时间 | 内容 | 预估 |
| --- | --- | --- | --- |
| P0 底座 | 第 1–2 周 | robots、sitemap、llms.txt、元数据、JSON-LD、分享页 metadata、语言方案选型 | 6–9 人日 |
| P1 内容一期 | 第 3–6 周 | 11 个模板页、模板总览、10 篇教程、FAQ、术语表、2 篇对比 | 15–20 人日 |
| P1 内容二期 | 第 7–8 周 | 素材目录/详情、剩余对比、基准报告、分享页文字摘要 | 10–15 人日 |
| P2 站外 | 第 6–10 周 | GitHub/README、Show HN、Product Hunt、知乎/B 站、评测合作、视频 | 8–12 人日 + 持续运营 |
| P3 监测 | 持续 | prompt 基线、月度跑分、referrer 面板、季度复盘 | 2–4 人日/月 |

角色：1 名全栈（P0 + 页面模板）、1 名内容/运营（教程、对比、站外）、设计支持（封面/OG 图）。

## 12. KPI（方向性目标，非承诺）

- 3 个月：
  - `robots.txt`/`sitemap.xml`/`llms.txt` 可访问，sitemap 覆盖全部公开页；
  - 模板/教程/FAQ 等新增可索引页面 ≥ 40；
  - 30 条核心 prompt 中，品牌被提及 ≥ 30%；
  - AI 引荐会话从 0 到可稳定观测。
- 6 个月：
  - 核心 prompt 提及率 ≥ 50%，前 3 推荐 ≥ 20%；
  - 至少 10 个第三方页面/视频引用官网；
  - AI 引荐带来的注册/试用占总新增 5–10%（按实际基线调整）。

## 13. 风险与红线

- **隐私**：sitemap 和公开页只能包含已发布、公开、未撤销的场景；草稿、私有项目、用户数据绝不进入索引。
- **爬虫误封**：`robots.txt` 写错会同时挡住 Googlebot/Bingbot；上线前用不同 UA 实测公开页、`/_next` 静态资源和 API 是否可达。
- **内容质量**：批量 AI 生成的低质页面会稀释站点质量，宁可少而深；每页必须有独特信息。
- **机翻**：未校对的译文不上线，不生成空的 hreflang 版本。
- **Cloaking**：不要给 AI 爬虫和用户返回不同内容，短期收益、长期封禁风险。
- **事实漂移**：免费额度、格式支持、节点上限在官网、GitHub、站外必须同步更新；过期事实会被模型反复引用。
- **过度承诺**：GEO 结果不可控，不能保证某个引擎一定推荐；以基线和趋势管理预期。

## 14. 立即可做的 10 件事（P0 checklist）

1. 上线 `robots.txt`，允许公开页与主流 AI 爬虫，屏蔽编辑器/工作台/账号页。
2. 上线 `sitemap.xml`，先覆盖 5 个静态页 + 已发布分享页。
3. 上线 `/llms.txt`，写清一句话定义、能力、限制、URL 地图。
4. 给分享页加 `generateMetadata`（标题、描述、OG 图、canonical）。
5. 根布局按 locale 输出 title/description，补 `metadataBase`。
6. 首页注入 Organization + WebSite + WebApplication 三类 JSON-LD。
7. 分享页注入 `3DModel` JSON-LD（含缩略图、免费标记）。
8. 404/410 统一 noindex；确认 `/perf` 仍 noindex。
9. 用无 Cookie 请求检查首页/文档/分享页的 HTML：语言、标题、正文是否一致。
10. 建立第一版 30 条 prompt 基线（中英各 15 条，6 个引擎），记录当前提及情况。

完成这 10 项后再投入内容，否则新页面也没有可靠的抓取与引用基础。
