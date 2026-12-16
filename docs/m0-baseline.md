# M0-1 基线、分支命名与任务映射

- **基线 commit**：`562accd`（`feat(web): add localized GEO metadata and real share status codes`）
- **计划版本**：`snap3d-development-plan.md`（2026-12-15）
- **差距清单**：`snap3d-blender-gap-todo.md`
- **PR 模板**：`.github/PULL_REQUEST_TEMPLATE.md`
- **ADR 索引**：`docs/adr/README.md`

## 1. 基线冻结规则

1. 本阶段所有工作以 `562accd` 为行为基线；M0 只做防护与基线建设，不改变用户可见功能。
2. 后续每个 PR 必须在描述里写明“计划项 Mx-y + 差距项 P0/P1-z”，一个 PR 只对应一个主计划项。
3. 任何场景字段变化必须先过 ADR-0002 的能力协商与 v1/v2/v3 迁移测试。
4. 高风险能力必须由 `SNAP3D_FEATURE_*` 开关保护，默认关闭；关闭开关即回滚路径。
5. M0/M1 的交互层 PR 不新增场景 Schema；需要新增 Schema 的需求推迟到 M2 及以后。

## 2. 分支命名

| 前缀 | 用途 | 示例 |
| --- | --- | --- |
| `m0/<slug>` | M0 基线、ADR、夹具、性能、文档 | `m0/capability-gate` |
| `feat/m<里程碑>-<slug>` | 新功能（M1 起） | `feat/m1-command-registry` |
| `fix/<slug>` | 缺陷修复 | `fix/focus-undo-in-input` |
| `docs/<slug>` | 仅文档/ADR | `docs/adr-0005` |
| `chore/<slug>` | 构建、依赖、CI | `chore/perf-harness` |

合并前必须：`pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`；涉及构建产物时再加 `pnpm build`。

## 3. 差距项 → 里程碑映射

> 每个 P0/P1 只能映射到一个主里程碑；跨阶段依赖写在“前置”列，不改变主归属。

| 差距项 | 内容 | 主里程碑 | 计划项 | 前置 |
| --- | --- | --- | --- | --- |
| P0-1 | 变换轴约束 + 画布数值输入 + 数值字段增强 | M1 | M1-2、M1-3 | M0-2 |
| P0-2 | 吸附体系：对象/顶点/边/面/中点 + 指示器 | M1 | M1-4 | M1-2 |
| P0-3 | 框选/套索 + 全选/反选/孤立/X-Ray | M1 | M1-5 | M1-1 |
| P0-4 | 快捷键补齐 + 命令搜索 + 重复/调整上次 | M1 | M1-1、M1-7 | M0-2 |
| P0-5 | 撤销历史面板 + 步骤命名 + `Ctrl+Y` + 焦点一致性 | M1 | M1-6 | M0-2 |
| P0-6 | 布尔 + 倒角（最小修改器栈） | M2 | M2-1～M2-4、M2-7 | M0-3、M0-4 |
| P0-7 | UV 投影/三平面 + 导入模型贴图兜底 | M2 | M2-1、M2-5、M2-7 | M0-3 |
| P0-8 | 多材质槽 + 面级材质 | M2（面级在 M3 补齐） | M2-1、M2-6、M2-7；M3-5 | M0-3 |
| P1-1 | 轻量网格编辑 | M3 | M3-1～M3-4、M3-8 | M0-5 |
| P1-2 | 修改器扩展（Mirror/Array/Solidify/Subdivision） | M3 | M3-6 | M2-2 |
| P1-3 | 对齐/分布增强 + 测量/标注 | M1 | M1-9 | M1-5 |
| P1-4 | 枢轴/坐标系/比例编辑 | M3 | M3-7 | M1-2 |
| P1-5 | MeshPhysicalMaterial + 纹理管理 | M4 | M4-1 | M2-6 |
| P1-6 | 灯光进阶（面光/色温/IES/灯光链接） | M4 | M4-2 | M4-1（软） |
| P1-7 | 渲染质量（GI-lite/AO/软阴影/SSR/降噪） | M4 | M4-3 | M4-1/M4-2（软） |
| P1-8 | 关键帧时间轴 + 相机序列 + 视频导出 | M5 | M5-1～M5-4 | M0-3 |
| P1-9 | 导入导出扩展（FBX/USDZ/Draco/KTX2） | M5 | M5-5 | M5-4（软） |
| P1-10 | 集合/过滤/批量改名/项目复制/模板 | M4 | M4-4 | M0-3 |
| P1-11 | 视口增强（四视图/导航轴/正交/裁切/漫游/X-Ray/线框） | M4 | M4-5 | M1-5（软） |
| P1-12 | 性能（遮挡剔除/自动实例化/LOD/渐进加载） | M4（M5 收尾） | M4-6、M5-6 | M2/M3/M4 |
| P1-13 | 编辑器状态持久化与偏好 | M1 | M1-8 | M1-5 |
| P1-14 | 锁定/可见性语义一致性 | M1 | M1-8 | M1-5 |

## 4. 检查清单

- [x] 基线 commit 记录在案
- [x] 分支命名规则确定
- [x] PR 模板包含测试/文档/开关/Schema 检查
- [x] P0-1～P0-8、P1-1～P1-14 均有唯一主里程碑
- [x] M0 与 M1 的边界写明（M0 不改用户可见功能，M1 不改 Schema）
