# 多人漫游开发计划（M1 先行）

> 依据：[multiplayer-walk.md](file:///Users/whoitao/cyber/github/snap3d/docs/proposals/multiplayer-walk.md)（方案已定稿）。
> 决策基线：Supabase Realtime；未登录用户仅围观；每房间最多 20 名漫游者；形象用 L1 公告牌。
> 本计划只列任务、依赖与完成定义，不做工期估算。

## 0. 完成定义（DoD）

- `pnpm typecheck`、`pnpm lint`、`pnpm test` 全绿；`go build ./...`、`go vet ./...`、`go test ./...` 全绿。
- 新增公开路由必须登记进 `apps/goapi/internal/server/contract_test.go` 的路由白名单，并附契约用例。
- 前端新逻辑（量化、插值、角色判定、碰撞避让）为纯函数 + 单测；React 组件只负责装配。
- 所有新增多语言文案走 `packages/shared/src/web-messages.ts` + 14 个语言文件。
- 多人开关默认关闭，关闭时不建立任何实时连接，页面行为与现状完全一致。

## 1. 里程碑与依赖

```text
M1 最小闭环：T1 环境 → T2 协议 → T3 数据/服务端 → T4 角色判定
                              ↓
                    T5 Transport → T6 本地发送 → T7 远端插值/渲染
                              ↓
                    T8 漫游入口 gating → T9 房间生命周期 → M1 验收
M2 体验完善：形象选择 / 软避让 / 匿名漫游 / 压测与指标
M3 运营能力：昵称过滤 / 举报禁言 / 聊天（可选）/ 灰度看板
```

## 2. M1 任务拆解

### T1 环境与依赖

| 项 | 内容 |
| --- | --- |
| 改动 | `.env.example`、`apps/web/package.json`、Supabase 项目配置 |
| 要点 | 新增 `NEXT_PUBLIC_SUPABASE_ANON_KEY`（浏览器可用的 anon/publishable key，现有 `SUPABASE_SERVICE_ROLE_KEY` 绝不下发）；`apps/web` 引入 `@supabase/supabase-js`；Supabase 控制台启用 Realtime，开启频道私有授权（realtime authorization），公开读/写一律拒绝 |
| 验收 | 本地能用 anon key 连上 Realtime 并被私有策略拦截未授权频道 |
| 测试 | 手工验证 + 连接失败路径的单测 mock |

### T2 协议与共享类型

| 项 | 内容 |
| --- | --- |
| 改动 | 新增 `packages/shared/src/multiplayer.ts` + 测试 |
| 要点 | 定义 `PeerState`（`id/role/nickname/avatarUrl/color/p/yaw/move/serverTime`）、`ClientMsg/ServerMsg` zod schema；常量 `MAX_WALKERS=20`、`SEND_HZ=15`、`IDLE_HZ=2`、`INTERP_DELAY_MS=120`、`EXTRAPOLATE_MAX_MS=250`、`PEER_CULL_DISTANCE=30`；坐标厘米量化（int16）与 yaw 量化（uint16）函数 |
| 验收 | schema 拒绝非法包；量化往返误差 ≤1cm / ≤0.01° |
| 测试 | 编解码往返、越界拒绝、角色字段缺省值 |

### T3 数据与服务端房间凭证

| 项 | 内容 |
| --- | --- |
| 改动 | `packages/db/src/schema.ts`（`project_shares` 增列）+ 迁移；新增 `apps/goapi/internal/showcase/`；`internal/public/handler.go` 注册 `POST /v1/showcase/share/:token/room-token`；`internal/server/contract_test.go` 白名单；`components/editor/publish-dialog.tsx` 开关 |
| 要点 | `allow_multiplayer boolean default false`、`max_players int default 20`（check 1..20）；接口校验 token 有效、未撤销、未过期、`allow_multiplayer=true`；用 HMAC-SHA256（复用 `SESSION_SECRET`）签发 15 分钟短期凭证，载荷含 `roomId=projectId`、`identity`、`role`、`exp`、`maxPlayers`；**登录用户给 `walker`，未登录只给 `spectator`**；响应 `Cache-Control: no-store`；发布弹窗增加"允许多人漫游"开关（默认关） |
| 验收 | 关闭多人时接口 403/409；撤销分享后接口不再签发；未登录只能拿到 spectator |
| 测试 | Go 表驱动：有效/撤销/过期/关闭多人/未登录/满员；契约快照更新 |

### T4 前端角色判定

| 项 | 内容 |
| --- | --- |
| 改动 | `app/share/[token]/page.tsx` 保持服务端取公开快照；客户端新增 `useShareIdentity()`；`ShareViewer` 增加 `identity/role` |
| 要点 | 客户端调 `GET /v1/auth/session`（已有 `apiFetch`），401 静默降级为 spectator；不阻塞首屏，失败按游客处理 |
| 验收 | 未登录打开分享页不报错、不跳转登录；登录后角色为 walker |
| 测试 | 角色判定纯函数单测（session 成功/401/网络异常） |

### T5 Transport 抽象与 Supabase 实现

| 项 | 内容 |
| --- | --- |
| 改动 | 新增 `components/share/multiplayer/transport.ts`、`supabase-transport.ts` |
| 要点 | 接口 `connect/send/onPeerState/onPresence/close`；频道 `room:<roomId>`；walker 才 `presence.track`，spectator 只订阅；`broadcast` 只发 `state`；`room-token` 校验失败、频道拒绝、断线都走统一 `onError`；页面 `pagehide/visibilitychange` 停发并 `untrack` |
| 验收 | 关闭多人开关时完全不创建连接；断网恢复后自动重连并重新 `join` |
| 测试 | 用内存假 transport 做单测；Supabase 实现做手工联调 |

### T6 本地状态发送

| 项 | 内容 |
| --- | --- |
| 改动 | `share-viewer.tsx`：从 `WalkRig` 提取 `position/yaw/isMoving`；新增 `usePeerBroadcaster()` |
| 要点 | 移动中 15Hz、静止 2Hz；位置/朝向量化后再发；只有 walker 且处于漫游态才发；`spectator` 永不发送位置 |
| 验收 | 固定间隔发送，帧率波动不影响发送频率；切出漫游立刻停发 |
| 测试 | 节流器单测（假时钟）：移动/静止/暂停三种频率 |

### T7 远端插值与 L1 渲染

| 项 | 内容 |
| --- | --- |
| 改动 | 新增 `peer-buffer.ts`、`peers-layer.tsx`、`avatar-billboard.tsx`；`share-viewer.tsx` 挂载远端层 |
| 要点 | 每端维护 120ms 缓冲双点插值，超 250ms 不外推，3s 无包判定离线；头像用 Sprite（图片 Texture 缓存复用），昵称为 CanvasTexture；朝向用小箭头；远端层与场景根同级，不参与 LOD/实例化；距离 >30m 只显示名字点；只渲染 `role='walker'` 的形象 |
| 验收 | 远端移动无瞬移/抖动；名字清晰可读；30m 外不渲染头像贴图 |
| 测试 | 插值器单测（正常包/乱序/丢包/超时）；离线判定单测 |

### T8 漫游入口 gating 与文案

| 项 | 内容 |
| --- | --- |
| 改动 | `share-viewer.tsx` 漫游按钮、`packages/shared/src/web-messages.ts` + 14 语言文件 |
| 要点 | 游客：漫游按钮禁用并提示"登录后可参与漫游"，提供登录链接（带 `next` 回跳）；围观态仍可看到远端玩家；登录用户房间满员时显示"房间已满，可围观"并降级 |
| 验收 | 游客无法进入漫游（含快捷键/直接调用）；登录回跳后身份正确 |
| 测试 | 按钮可用性单测；`formatWebMessage` 文案测试 |

### T9 房间生命周期

| 项 | 内容 |
| --- | --- |
| 改动 | transport + `share-viewer.tsx` 状态处理 |
| 要点 | `welcome/peer-join/peer-state/peer-leave/room-closed` 全处理；分享撤销、revision 变更时 `room-closed` → 清远端玩家、回退只读并提示；满员降级围观而非报错页 |
| 验收 | 撤销分享后在线用户被请出；对端关闭标签页 3s 内形象消失 |
| 测试 | 生命周期状态机单测；手工双浏览器联调 |

### M1 验收清单

- 同房 3 个登录用户互相可见，移动平滑；游客围观可见但无法漫游。
- 满 20 人后第 21 个登录用户自动降级围观。
- 断网 5s 内恢复并重新对齐；撤销分享后被踢出。
- 多人开关关闭时无任何 Realtime 连接，页面与线上一致。
- 全部测试通过，新增路由白名单与契约用例齐全。

## 3. M2 任务拆解

| 任务 | 内容 | 验收 |
| --- | --- | --- |
| 形象选择 | `/user` 增加"漫游形象"：头像（复用 `avatars` 上传，64KB）+ 主色；偏好先存 `localStorage`，稳定后再评估落库 | 改形象后同房他人即时可见 |
| 软避让 | `walk-collision.ts` 新增 `resolvePeerSeparation()`：水平距离 <0.45m 时对本地位置施加 ≤0.3m/s 分离位移；0.45–1.2m 远端半透明 | 纯函数单测覆盖边界；窄道不会被卡死 |
| 匿名漫游 | 登录用户可勾选"匿名漫游"，广播时隐去昵称/头像 | 他人只看到"游客" |
| 压测脚本 | 新增 `scripts/multiplayer-stress.mjs`：模拟 20 个 walker + 10 个 spectator，统计消息量与延迟 | 输出收/发带宽、P95 延迟；20 人下本机 CPU 增幅 <25% |
| 指标 | 上报房间数、在线数、延迟、掉线率、`room-full` 次数 | 指标可在日志/看板查询 |

## 4. M3 任务拆解

- 昵称敏感词过滤与长度限制、举报入口、禁言/踢人。
- 文字聊天（可选，需单独合规评审）。
- 灰度开关与回滚演练；视指标决定是否从 Supabase 迁到自建权威服务（`RoomTransport` 已抽象）。

## 5. 测试策略

| 层 | 内容 |
| --- | --- |
| 单元 | 协议编解码、量化、节流、插值、离线判定、角色判定、软避让 |
| 契约 | `room-token` 全分支 + 路由白名单；发布设置读写 |
| 集成 | 内存假 transport 驱动 `ShareViewer` 状态机（join/state/leave/closed） |
| 手工 E2E | 双浏览器 + 游客窗口；撤销分享、满员、断网、后台标签页 |
| 压测 | 20 walker + 10 spectator 脚本，记录带宽与 P95 延迟 |

## 6. 风险与灰度

- **Realtime 私有授权配置错误**是最可能翻车的点：T1 先验证未授权拒绝，再开发业务。
- **Vercel 不承担长连接**：房间凭证接口保持短请求、no-store，不做 SSE。
- 默认 `allow_multiplayer=false`，按项目灰度；出问题关开关即回到单人，无 Schema 回滚需求。
- 移动端漫游缺少虚拟摇杆，本期只保证移动端**围观**可用；漫游输入在 M2 评估。
