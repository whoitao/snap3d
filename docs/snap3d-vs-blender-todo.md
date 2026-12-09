# Snap3D × Blender 能力差距与改进 TODO

> 日期：2026-12-09
> 依据：仓库 `main` 现状（web/api/desktop/admin + `packages/scene`，场景 schema v3，桌面 0.1.2）。
> 用途：开发排期用清单，不是 PRD；所有条目都按现有架构（scene JSON + RenderProfile + 素材/材质/环境库）给出可落地的改造方向。
> 定位前提（见 `docs/Snap3D-PRD.html` 1.1）：Snap3D 是“3D 版拼装台”，**不替代 Blender/C4D**。所以本清单的取舍原则是：只补影响“分钟级搭场景 / 可交付展示”的能力，专业建模、影视级仿真与渲染明确不做。

---

## 1. 现状盘点（以代码为准）

| 能力域 | 当前 Snap3D 状态 | 证据（模块） |
| --- | --- | --- |
| 基础几何 | 9 种参数化图元：box / wedge / sphere / cylinder / cone / torus / plane / capsule / roundedBox；机械件（齿轮、链轮、紧固件等）走程序化几何 | `packages/scene/src/geometry.ts`、`procedural.ts`、`packages/shared/src/geometry-registry.ts`、`mechanical.ts` |
| 导入模型 | GLB / 内嵌 glTF / OBJ / STL 作为静态模型入场景（台账 `project_models`） | `packages/scene/src/importers.ts`、`apps/api/src/routes/uploads.ts`、`models.ts` |
| 自由网格编辑 | 无。没有顶点/边/面编辑、挤出、环切、布尔、细分 | 节点只有 group/mesh/light/camera（`schema-v3.ts`） |
| 变换与层级 | gizmo（W/E/R）、世界/局部空间（Q）、吸附、对齐/分布、多选、复制、父子层级、锁定/隐藏、双击聚焦、撤销/重做 | `apps/web/components/editor/editor-store.ts`、`align-distribute.ts`、`snapping.ts`、`hierarchy-panel.tsx` |
| 材质 | 单一 `MeshStandardMaterial` 系：baseColor、metalness、roughness、opacity、emissive(+intensity)、7 张贴图（map/normal/roughness/ao/metalness/emissive/alpha）、mapRepeat、normalScale、flatShading、side、alphaTest；材质库 + 每项目贴图上传 | `packages/shared/src/material-registry.ts`、`packages/scene/src/material.ts`、`apps/api/src/routes/uploads.ts` |
| 环境/灯光 | 环境预设（HDRI 库）、背景渐变/纯色、曝光、toneMapping；系统灯光库；阴影类型（含 PCFSoft）；RenderProfile 统一渲染来源；后处理 bloom/ssao/dof/vignette/smaa | `packages/scene/src/render-profile.ts`、`schema-v3.ts`、`environment`/`lights` 公开接口 |
| 动画 | 组级/节点级动效预设：spin / oscillate / float / pulse / path（样条路径、闭环、速度、相位、朝向）；无关键帧、无时间轴；动效是运行时计算，**不随 GLB 导出** | `packages/scene/src/motion.ts`、`motion-path.ts`、`apps/web/components/scene/path-motion-node.tsx` |
| 场景组装 | 项目类型、起始模板（代码内置 + 后台 `scene_templates`）、素材库（分类/标签/缩略图）、组合素材、`autoDoor` 自动开门 | `apps/web/lib/starter-scene.ts`、`apps/api/src/content/store.ts`、`schema-v3.ts` |
| 导出 | GLB、OBJ（ZIP+MTL）、STL；发布快照（version）可恢复；封面缩略图 | `export-dialog.tsx`、`packages/scene/src/three.ts`、`apps/api/src/routes/project-versions.ts` |
| 分享 | 发布（slug 公开页）、只读分享 token（可过期/撤销）、审计；无嵌入 SDK、无评论 | `apps/api/src/routes/projects.ts`、`public.ts`、`apps/web/app/share` |
| 性能 | InstancedMesh、LOD、静态批处理、几何缓存、场景预算（节点/三角面/字节）、RenderProfile 降级 | `packages/scene/src/instancing.ts`、`lod.ts`、`static-batch.ts`、`budget.ts`、`packages/shared/src/scene-budget.ts` |
| 平台 | 浏览器编辑器 + Tauri 2 桌面壳（远程 UI、文件关联、最近文件、更新器）；14 语言；访客免登录试用 | `apps/web`、`apps/desktop`、`packages/shared/src/web-messages.ts` |
| 后台 | 项目类型/素材/材质/环境/灯光/模板 CRUD、14 语言翻译、缩略图任务、用户素材审核、角色权限、审计 | `apps/admin`、`apps/api/src/routes/content.ts`、`admin.ts` |
| 脚本/插件 | 无对外脚本与插件机制 | — |
| 协作 | 无多人实时编辑；只有发布/分享的只读链路 | — |

---

## 2. 与 Blender 的差距总览

| Blender 能力域 | Snap3D 现状 | 结论 |
| --- | --- | --- |
| 网格编辑（挤出/内插/倒角/环切/细分/布尔） | 只有参数化图元与程序化零件 | 部分补：布尔+倒角（P0）、基础修补编辑（P2）；完整拓扑建模不做 |
| 修改器与非破坏流程 | 无修改器概念，几何在保存时即为最终形态 | 补：轻量修饰器栈（P0/P1），导出前烘焙 |
| UV 与贴图 | 有 7 通道贴图，但依赖图元自带 UV，无投影/UV 编辑 | 补（P0） |
| 材质节点 / PBR | 标准 PBR 参数 + 贴图；无节点、无 clearcoat/transmission 等 | 部分补（P1）；节点编辑器不做 |
| 雕刻 | 无 | 不做 |
| 绑定与骨骼 | 无 | 仅做简单关节动画（P2）；蒙皮/约束不做 |
| 动画编辑器（关键帧/曲线/NLA） | 只有预设动效 | 补关键帧时间轴与镜头序列（P0/P1）；NLA/驱动器不做 |
| 物理与仿真 | 无 | 仅做简单刚体（P2）；布料/流体/破碎不做 |
| 渲染质量（GI/软阴影/降噪） | PCFSoft 阴影 + SSAO/SSAA 等屏幕空间效果 | 补 GI-lite/软阴影/降噪级效果（P0）；路径追踪不做 |
| 合成 | 固定后处理链 | 做可配置效果链（P2）；节点合成器不做 |
| 资产库 | 有素材/材质/环境/灯光库与审核、缩略图 | 补参数化预设/收藏/团队共享（P1） |
| 脚本 / 插件 API | 无 | 补轻量 JS 宏与扩展点（P2）；不做完整 Python 级 API |
| 文件格式（glTF/FBX/OBJ/USD） | 导入 GLB/glTF/OBJ/STL，导出 GLB/OBJ/STL | 补 FBX 导入、glTF 动画、USDZ 导出（P1）、USD 导入（P2） |
| 性能（实例化/LOD/大场景） | 已有多项基础设施，但缺纹理压缩、遮挡剔除与自动基准 | 补（P0） |
| 协作 | 只有只读分享 | 补嵌入查看器/评论/协作验证（P0/P1） |
| 快捷键与交互效率 | W/E/R/Q/F、Delete、Esc、网格吸附 | 补自定义快捷键/历史面板/测量等（P1） |

---

## 3. TODO 清单

### 3.1 P0（直接影响“分钟级搭场景 → 可交付展示”，共 6 项 / 约 77 人日）

| 编号 | 能力点 | 人日 |
| --- | --- | --- |
| P0-1 | 关键帧动画与时间轴 | 18 |
| P0-2 | 布尔与倒角（非破坏修饰器） | 12 |
| P0-3 | 贴图投影与 UV 基础 | 10 |
| P0-4 | 大场景性能与纹理压缩 | 12 |
| P0-5 | 渲染质量补齐（GI-lite / 软阴影 / 降噪） | 15 |
| P0-6 | 嵌入查看器与评论闭环 | 10 |

#### P0-1 关键帧动画与时间轴（18 人日）

- **能力点**：节点级位置/旋转/缩放/材质颜色关键帧；线性/贝塞尔插值；播放、循环、时间轴面板；导出 GLB 动画。
- **当前状态**：只有组级预设动效（spin/oscillate/float/pulse/path），参数化、无时间轴；动效为运行时计算，GLB 导出不携带（`packages/scene/src/three.ts` 无 animation 输出）。
- **与 Blender 差距**：缺 Dope Sheet/Graph Editor/NLA 的核心编辑体验；缺动画数据在标准格式中的互操作。
- **建议做法**：scene schema 升 v3.x，节点增加 `tracks: { property, keyframes[] }`（带版本迁移与上限校验）；编辑器底部时间轴面板（复用现有面板 token）；运行时用 `AnimationMixer` 或自研采样器；导出时把关键帧烘焙成 `AnimationClip` 交给 `GLTFExporter`。
- **验收**：一个“柜门开合 + 转台”场景在编辑器中可预览、导出 GLB 后在 three.js 查看器可播放。

#### P0-2 布尔与倒角（非破坏修饰器）（12 人日）

- **能力点**：网格节点的布尔（差/并/交）与倒角修饰器；参数可回溯、可关闭；导出前烘焙。
- **当前状态**：几何只有图元参数；圆角仅限 `roundedBox`。
- **与 Blender 差距**：Blender 的 Boolean/Bevel 修改器是产品外壳、开孔、面板沟槽的日常操作。
- **建议做法**：mesh 节点增加 `modifiers[]`（`boolean`、`bevel`），渲染时用 `three-bvh-csg`（或自研 BVH 布尔）实时求值并缓存；导出/发布时烘焙为静态几何；对非流形结果、UV 丢失给出预检提示；限制修饰器层数与目标节点范围。
- **验收**：在面板上开一个圆孔 + 1–2mm 倒角，预览与导出结果一致。

#### P0-3 贴图投影与 UV 基础（10 人日）

- **能力点**：盒式/三平面投影、每张贴图的 off/rotation、按对象/世界空间的平铺；导入模型缺 UV 时的兜底。
- **当前状态**：材质有 7 通道贴图与 `mapRepeat`，但 UV 依赖图元生成；导入模型缺 UV 时贴图不可控。
- **与 Blender 差距**：缺 UV Editor/Projection 模块与每面微调能力。
- **建议做法**：材质层引入 `projection: uv | box | triplanar`，在 shader 里按法线混合三平面采样；补 per-map `offset/rotation`；编辑器提供纹理预览球与快速对齐工具；对导入模型自动生成三平面兜底。
- **验收**：导入一个无 UV 的 GLB，贴砖墙/木纹不拉伸；盒子不同面可独立调平铺。

#### P0-4 大场景性能与纹理压缩（12 人日）

- **能力点**：KTX2/Basis 纹理、渐进加载、重复素材实例化收敛、遮挡/视锥剔除优化、自动化性能基准。
- **当前状态**：已有 InstancedMesh、LOD、静态批处理、几何缓存、预算统计（`packages/scene/src/instancing.ts`、`lod.ts`、`static-batch.ts`、`budget.ts`）；缺纹理压缩与自动基准。
- **与 Blender 差距**：Blender 靠桌面 GPU 与本地资源，网站在带宽/显存上更敏感。
- **建议做法**：上传管线生成 KTX2 + fallback；按需加载素材与材质贴图；预算超限给出可操作建议（替换 LOD/合并材质）；把 `perf/` 脚本接进 CI 的阈值检查。
- **验收**：典型家装场景（300+ 节点）中端笔记本 60fps、首屏 < 3s；预算超限有明确提示。

#### P0-5 渲染质量补齐（GI-lite / 软阴影 / 降噪）（15 人日）

- **能力点**：环境光照更真实（探头/烘焙 AO）、可调软阴影、屏幕空间反射（可选）、轻量降噪/锐化。
- **当前状态**：环境 HDRI + SSAO + SMAA + DOF/Bloom/Vignette；阴影 PCFSoft；无 GI/探针/AO 烘焙。
- **与 Blender 差距**：Cycles/EEVEE 的 GI、面积光软阴影、降噪与反射质量。
- **建议做法**：不追路径追踪。加 `LightProbe`/PMREM 局部探针、离线烘焙 AO 贴图（服务端离屏渲染工具）、PCSS/面积光软阴影、SSR 开关、色调映射预设；RenderProfile 增加质量档位。
- **验收**：室内场景在无补光情况下暗部有层次、接触阴影自然；移动端可降档。

#### P0-6 嵌入查看器与评论闭环（10 人日）

- **能力点**：iframe/JS 嵌入 SDK、只读查看器路由、锚点评论与 @提及、基础访问统计。
- **当前状态**：有发布 slug、分享 token（过期/撤销/审计），无嵌入 SDK/评论。
- **与 Blender 差距**：Blender 无此域；这是 Snap3D 相对 Blender 的差异化优势，需做深。
- **建议做法**：提供 `viewer.js`（postMessage 协议、鉴权 token、自动尺寸）；评论锚定到节点 id 与视角；统计接入现有 analytics；权限沿用分享 token 语义。
- **验收**：第三方页面通过一段 script 嵌入场景，客户可就具体构件留言。

### 3.2 P1（补齐 Blender 常用能力的高频子集，共 12 项 / 约 114 人日）

| 编号 | 能力点 | 人日 |
| --- | --- | --- |
| P1-1 | 动画片段与播放控制 | 10 |
| P1-2 | 相机动画与镜头序列 | 8 |
| P1-3 | 修饰器栈扩展（阵列/镜像/裁切/扭曲） | 12 |
| P1-4 | MeshPhysicalMaterial 扩展 | 8 |
| P1-5 | 程序化纹理 | 8 |
| P1-6 | 灯光进阶（面光/光温/IES/阴影层） | 10 |
| P1-7 | 贴花与 3D 文字 | 8 |
| P1-8 | 导入导出扩展（FBX/glTF 动画/USDZ） | 12 |
| P1-9 | 资产库增强（参数化预设/收藏/团队共享） | 10 |
| P1-10 | 交互效率（快捷键自定义/历史/测量/视图） | 8 |
| P1-11 | 协作（评论批注 → 实时编辑可行性） | 12 |
| P1-12 | 质量保障（场景检查器/导出预检/回归基准） | 8 |

- **P1-1 动画片段与播放控制**：在 P0-1 之上支持多片段、自动播放/触发（点击热点、进入页面）、“NLA-lite”时间线编排；用于商品演示与展厅导览。
- **P1-2 相机动画与镜头序列**：相机关键帧、镜头切换与简单转场；发布页支持“导览模式”。依赖 P0-1。
- **P1-3 修饰器栈扩展**：阵列、镜像、裁切（Clipping）、简单扭曲（Twist/Bend）；与 P0-2 共用修饰器框架，导出前烘焙。
- **P1-4 材质扩展**：切换到 `MeshPhysicalMaterial`，开放 clearcoat、transmission、IOR、sheen、iridescence；GLB 导出映射（KHR_materials_*）；材质预设版本化。
- **P1-5 程序化纹理**：内置噪波/砖墙/木纹/划痕/拉丝金属生成器（Canvas 或 GLSL），减少对外部贴图依赖；参数随材质保存。
- **P1-6 灯光进阶**：面光（RectAreaLight）、色温、IES 轮廓（可选）、阴影层/排除、按灯光分组调亮度；与 P0-5 联动。
- **P1-7 贴花与 3D 文字**：贴花（decal）投影到网格表面；`TextGeometry` + 字体库（中文字体子集化），用于包装、铭牌与展台文字。
- **P1-8 导入导出扩展**：FBX 导入（three FBXLoader，注意骨骼/动画裁剪）、glTF 动画导入、USDZ 导出（iOS AR 快速预览）；导出预设（GLB 压缩/Draco）。
- **P1-9 资产库增强**：素材参数化预设（尺寸/材质变体）、收藏与“最近使用”、团队/组织共享（需权限模型扩展）、审核流完善（已有 `reviewStatus`）。
- **P1-10 交互效率**：快捷键自定义（对齐 Blender 习惯但保留 Web 惯例）、操作历史面板、测量/标注工具、视图立方与正交视图切换、F 聚焦已有。
- **P1-11 协作**：先做只读链接评论 + @提及 + 通知（依托分享 token 与审计）；再评估 Yjs/CRDT 实时多人编辑的可行性（成本高，先验证而非承诺）。
- **P1-12 质量保障**：场景检查器（悬挂节点、循环父子、超预算、缺贴图）、导出前预检（已在发布校验，扩展为导出）、性能与视觉回归基准进 CI。

### 3.3 P2（长尾与差异化探索，共 10 项 / 约 135 人日）

| 编号 | 能力点 | 人日 |
| --- | --- | --- |
| P2-1 | 基础网格编辑（挤出/内插/环切/细分/焊接） | 20 |
| P2-2 | 细分曲面预览（Catmull-Clark） | 8 |
| P2-3 | 简单关节/骨骼动画（非蒙皮） | 12 |
| P2-4 | 简单刚体物理（重力/碰撞/堆叠） | 10 |
| P2-5 | 后处理链与自定义 shader 效果 | 10 |
| P2-6 | 脚本/插件 API（项目内 JS 宏 + 扩展点） | 20 |
| P2-7 | USD/USDZ 导入 | 10 |
| P2-8 | 视频序列导出（WebCodecs） | 10 |
| P2-9 | 模板/场景市场 | 15 |
| P2-10 | 云渲染/离线队列 | 20 |

- **P2-1 基础网格编辑**：只做“轻量修补”子集（面挤出、内插、环切、焊接、局部细分），不做完整拓扑建模；需先有可编辑网格数据结构与撤销粒度设计。
- **P2-2 细分曲面预览**：Catmull-Clark 预览与导出烘焙，用于圆润产品外形。
- **P2-3 简单关节动画**：父子关节 + 角度驱动（非蒙皮权重），用于柜门、机械臂、铰链；复杂蒙皮/约束不做。
- **P2-4 简单刚体物理**：重力、碰撞、堆叠（cannon-es/rapier 轻量集成），用于商品散落/摆放示意；布料/流体不做。
- **P2-5 后处理链**：把固定效果改为可排序、可调的链式配置，开放少量自定义 GLSL 效果（仅在 Web 端）。
- **P2-6 脚本/插件 API**：项目内 JS 宏（批量改名/替换材质/参数化生成）、编辑器扩展点与沙箱；不做完整 Python 级生态。
- **P2-7 USD/USDZ 导入**：静态 USDZ 优先（与 AR 场景互补），USD 全流程不承诺。
- **P2-8 视频序列导出**：基于 WebCodecs 把镜头动画导出 MP4/WebM；与 P1-2 配套。
- **P2-9 模板/场景市场**：模板上架、审核、分成/许可（与现有审核、翻译、缩略图体系衔接）。
- **P2-10 云渲染/离线队列**：服务端离屏渲染高分辨率图/视频，复用现有导出任务表（`export_jobs`）。

### 3.4 工时汇总

| 优先级 | 项数 | 人日 |
| --- | --- | --- |
| P0 | 6 | 77 |
| P1 | 12 | 114 |
| P2 | 10 | 135 |
| 合计 | 28 | 326 |

> 估算为单人熟练工程师的粗估，不含设计、测试与本地化（新增 UI 文案需覆盖 14 种语言）。

---

## 4. 明确不建议追的 Blender 能力

| 能力 | 不追理由 |
| --- | --- |
| 雕刻（Sculpt） | 需要高密度网格、笔刷系统与高性能 GPU 管线，与“拖拽拼装”定位冲突；目标用户不靠雕刻出图。 |
| 完整网格建模（顶点/边/面全量编辑） | 学习成本与交互复杂度高，浏览器端收益低；以参数化图元 + 布尔/倒角 + 基础修补覆盖 80% 需求即可。 |
| 蒙皮/骨骼绑定与约束系统 | 商品/空间场景很少需要角色动画；关节动画（P2-3）足够覆盖柜门、机械结构。 |
| 物理仿真（布料/流体/破碎/毛发） | 计算与调参成本高，浏览器端体验不可控；用预设动画与简单刚体替代。 |
| 节点式材质/几何/合成器 | 专业用户才需要，维护成本极高；以参数化材质 + 程序化纹理 + 固定效果链替代。 |
| 路径追踪 / 影视级 GI | 浏览器端无法稳定实时；用 HDRI + 探针 + 烘焙 AO 的 GI-lite 方案（P0-5）。 |
| 驱动器/表达式/NLA 高级功能 | 使用面窄，容易让界面变复杂；动画片段（P1-1）覆盖演示需求。 |
| 视频剪辑与调色 | 不属于本产品交付物；只做“场景视频导出”（P2-8）。 |
| Python 级脚本生态 | 维护与安全成本高；提供受限 JS 宏（P2-6）即可。 |
| 多窗口/多场景工程管理 | Web 端单项目编辑更符合“一个链接交付一个场景”的模式。 |

---

## 5. 建议先做的 3 件事

1. **P0-1 关键帧动画与时间轴**：当前只有预设动效，且不随 GLB 导出；补上后“商品转台/柜门开合/镜头导览”这类高价值演示才成立，也是后续镜头序列、视频导出的地基。
2. **P0-2 布尔与倒角修饰器**：开孔、凹槽、圆角是产品外壳与展台建模的刚需，没有它用户只能靠拼盒子，直接卡住“像样”的交付物。
3. **P0-3 贴图投影与 UV 基础**：导入模型无 UV 时贴图不可控，是素材库与外部模型进入 Snap3D 的第一道门槛；三平面/盒式投影投入小、收益立竿见影。

---

## 6. 风险与前置依赖

- **Schema 版本**：P0-1/P0-2 需要 scene v3.x 增量字段与迁移（参考 `packages/scene/src/migrate-v3.ts` 与 `version-gate.ts`），并保持旧客户端兼容策略。
- **导出契约**：GLB 动画/修饰器烘焙必须与“编辑器预览 = 导出结果”一致（RenderProfile 是唯一渲染来源，需扩展到离屏封面与导出）。
- **性能门槛**：P0-4 需要把 `apps/web/scripts/perf/` 的基准接入 CI，否则大场景回退不可见。
- **本地化**：所有新增面板/文案需同步 14 种语言（`packages/shared/src/locales/web` 与 `packages/shared/src/web-messages.ts`）。
- **桌面端一致性**：Tauri 壳加载远程 UI，新能力需在 WebView2 与 macOS WKWebView 双端验证；Windows 侧注意平台差异化（如快捷键、WebView2 运行时）。
