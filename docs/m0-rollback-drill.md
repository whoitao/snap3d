# M0 回滚路径演练记录

- **日期**：2026-12-15
- **范围**：能力开关、能力协商写入拦截、读取侧门槛
- **结论**：通过。M0 没有新增用户可见能力，因此回滚演练以“开关关闭 + 新字段移除 + 旧客户端拦截”三条路径为主。

## 1. 能力开关

**命令**

```bash
pnpm --filter @snap3d/shared exec vitest run -t "M0 新增能力开关" --reporter=dot
```

**结果**：2 passed。

| 场景 | 期望 | 实际 |
| --- | --- | --- |
| 默认值 | `modifiers/uvProjection/materialSlots/meshEdit/animation/collections` 全部 false | 通过 |
| `SNAP3D_FEATURE_MODIFIERS=1` | `modifiers=true`，其余仍为 false | 通过 |
| `SNAP3D_FEATURE_MESH_EDIT=true`、`SNAP3D_FEATURE_ANIMATION=on` | 对应开关为 true | 通过 |
| 移除环境变量/设为 `0` | 回到默认 false | 通过 |

**回滚操作**：删除对应 `SNAP3D_FEATURE_*` 环境变量或设为 `0/false/off/no`；无需改代码、无需迁移数据。

## 2. 写入侧：旧客户端拦截

**命令**

```bash
pnpm --filter @snap3d/api exec vitest run -t "未声明能力时拒绝保存" --reporter=dot
pnpm --filter @snap3d/api exec vitest run -t "普通场景不因缺少能力声明" --reporter=dot
```

**结果**：各 1 passed。

| 场景 | 期望 | 实际 |
| --- | --- | --- |
| 场景含 `node.modifiers`，不发送 `X-Snap3D-Capabilities` | `409`，`code=40906`，消息含“场景能力”，不写库 | 通过 |
| 普通 v3 场景，不发送能力头 | `201`，正常创建 | 通过 |

**回滚含义**：如果 M2 的能力出现严重问题，旧客户端仍会被 409 拦住，不会把新字段静默删除；服务端不会写入半成品数据。

## 3. 读取侧：分享页/编辑器门槛

**命令**

```bash
pnpm --filter @snap3d/scene exec vitest run -t "M0-3" --reporter=dot
```

**结果**：7 passed。

| 场景 | 期望 | 实际 |
| --- | --- | --- |
| 场景含 `materialSlots`，客户端声明为空 | `detectSceneCapabilityGate` 返回 `['materialSlots']` | 通过 |
| 同上，客户端声明 `materialSlots` | 返回 `[]` | 通过 |
| 空数组/空对象字段 | 不要求能力 | 通过 |
| 能力声明字符串去重/忽略未知值 | 只保留已知能力并固定顺序 | 通过 |

**回滚含义**：旧缓存 bundle 读到新场景时，会在 `normalizeSceneForRuntime` 之前显示能力门槛，不会渲染残缺场景或继续编辑后保存。

## 4. 未执行的部分

- **UI 级手工回滚**：M0 没有实现任何新能力的 UI/场景字段，因此没有可点击的“关闭修改器后刷新”路径；M2 落地 `modifiers` 面板后必须补一次真实 UI 演练。
- **数据库回滚**：M0 未改表结构，无需数据库回滚。
