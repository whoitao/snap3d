# 多人漫游方案（分享页 /share/:token）

> 目标：在已发布的分享场景里支持多人同时漫游，彼此能看到对方的形象、位置与朝向；
> 登录用户可选择个人形象，游客也能围观或参与。
> 状态：方案已定稿（2026-12-27 确认），未开始实现。
> 决策：Supabase Realtime / 未登录用户仅围观不可漫游 / 房间上限 20 名漫游者 / 形象用 L1 公告牌。

## 1. 目标与非目标

**目标**

- 同一分享场景内，最多 N（建议 20）人同时漫游，能看见彼此形象、名字与朝向。
- 登录用户可选择形象并进入漫游；**未登录用户只能围观**（看见房间内玩家），不能漫游。
- 移动手感与单人漫游一致：本地移动零延迟，远端平滑无抖动。
- 默认关闭，由分享设置或 URL 参数开启，可随时回滚。

**非目标（本期不做）**

- 服务端权威物理、玩家间硬碰撞推挤、抢夺式玩法（无计分，作弊动机低）。
- 语音通话、空间音频、文字聊天的完整合规体系（列入 M3 评估）。
- 骨骼动画级虚拟形象（现有渲染链路不支持播放骨骼动画，见 §3）。
- 跨场景/多房间切换、好友系统、观战导演模式。

## 2. 现状约束（已核对）

| 约束 | 证据 |
| --- | --- |
| 分享页是匿名只读入口，服务端不读取登录态 | [page.tsx](file:///Users/whoitao/cyber/github/snap3d/apps/web/app/share/%5Btoken%5D/page.tsx#L20-L23)、L94-L152 只拉 `/v1/showcase/share/:token` |
| 漫游逻辑集中在 `WalkRig`，每帧算移动+碰撞+相机 | [share-viewer.tsx](file:///Users/whoitao/cyber/github/snap3d/apps/web/components/share/share-viewer.tsx#L944-L1069)，速度 2.4 m/s |
| 碰撞是本地计算，常量已固定 | [walk-collision.ts](file:///Users/whoitao/cyber/github/snap3d/apps/web/components/share/walk-collision.ts#L25-L54)：眼高 1.6、半径 0.24、台阶 0.3 |
| goapi 无 WebSocket / SSE，无任何实时依赖 | 全仓搜 `websocket`、`text/event-stream`、`http.Flusher`、`@supabase/supabase-js`、`ably`、`socket.io`、`ws` 均无命中 |
| goapi 部署在 Vercel（Go 函数），不适合常驻长连接 | [vercel.json](file:///Users/whoitao/cyber/github/snap3d/apps/goapi/vercel.json) |
| 用户已有图片头像能力（`users.avatar_url`，`avatars` 存储分类，64KB 上限） | [schema.ts](file:///Users/whoitao/cyber/github/snap3d/packages/db/src/schema.ts#L59)、[handler_uploads.go](file:///Users/whoitao/cyber/github/snap3d/apps/goapi/internal/projects/handler_uploads.go#L149) |
| 分享页渲染与编辑器共用 `share-mesh.tsx`，无骨骼动画播放 | `packages/scene` 仅有关键帧变换动画（animation.ts），分享组件无 `AnimationMixer` |

**结论**：多人能力必须新增一条实时链路；goapi 保持"签发房间凭证 + 房间元数据"的轻角色，不承担长连接。

## 3. 个人形象设计

分三级，按成本递增，前两级即可满足"别人能看见你"。

| 级别 | 表现 | 实现成本 | 结论 |
| --- | --- | --- | --- |
| L1 公告牌 | 头像图片 + 昵称 + 朝向小箭头，始终面向相机 | 低（一个 Sprite/Plane + CanvasTexture） | **M1 默认** |
| L2 低模人偶 | 胶囊/圆柱体 + 主色 + 头部件，可按朝向旋转 | 中（纯 three 基础几何，无需资源） | M2 可选 |
| L3 glTF 骨骼 | 带走路动画的虚拟人 | 高：需引入 `AnimationMixer` 与资源规范，现有链路不支持 | 后续独立立项 |

**身份来源**

- 登录用户：昵称取 `username`，形象取 `avatar_url`；在 `/user` 增加"漫游形象"卡片（L1/L2 切换 + 颜色），偏好先存 `localStorage`，稳定后再落库。
- 游客：**只围观，不漫游**（§1）。presence 里标记为 `spectator`，不发送位置、不占 20 人名额、不参与碰撞；对他人只显示"游客"。
- 隐私开关：登录用户可勾选"匿名漫游"，此时不广播昵称与头像，只显示"游客"。

**可见性**：形象只在房间内广播；房间外不产生任何持久化记录。

## 4. 房间与鉴权模型

- `roomId = projectId`（不是分享 token）：同一场景的多个分享链接进入同一房间，token 只做准入与审计，避免"换个链接就分裂成两个世界"。
- 分享撤销 / 场景 revision 变化 → 房间失效，在线用户收到 `room-closed` 并被请出。
- 服务端新增**短期房间凭证**（建议 15 分钟、可续期）：

```http
POST /v1/showcase/share/:token/room-token
→ { roomId, token, expiresAt, identity: { id, kind: 'user'|'guest', nickname, avatarUrl, color }, limits: { maxPlayers } }
```

- 该接口 `Cache-Control: no-store`；token 用 HMAC 签名，载荷含 `roomId / identity / exp / maxPlayers`，防止匿名直连任意房间。
- 房间人数上限固定 **20 名漫游者**（`max_players` 默认 20，允许 1..20）；围观者不占名额。满员时新登录用户降级为围观并提示"房间已满，可围观"，不阻断页面。

## 5. 实时链路选型

| 方案 | 说明 | 优点 | 风险 | 建议 |
| --- | --- | --- | --- | --- |
| A. Supabase Realtime | 复用现有 Supabase（仅存储，未接 JS SDK）；`broadcast + presence`，频道名 `room:<roomId>` | 无需自建长连接、presence 内置、计费清晰 | 需引入 `@supabase/supabase-js`；anon key 暴露，必须靠房间凭证 + 频道私有化收敛权限 | **已选定（M1）** |
| B. 托管实时服务（Liveblocks / Ably / PartyKit） | 专为协作设计，自带房间、断线重连、限流 | DX 最好，稳定性高 | 新供应商、成本与合规评估 | 若 A 的配额/私有频道不满足则切换 |
| C. 自建权威服务（Go + WebSocket + Redis） | 部署在 Fly/Render/Railway，房间状态在内存/Redis | 完全可控，可做服务端校验与房间治理 | 运维成本、需要新的部署面 | 只在出现强一致/反作弊需求时再上 |

**抽象层**：前端定义 `RoomTransport`（`connect/onState/send/close`），实现可替换为 A/B/C；业务代码不直接依赖厂商 SDK。

## 6. 同步协议

```ts
type ClientMsg =
  | { t: 'join'; token: string }
  | { t: 'state'; seq: number; p: [number, number, number]; yaw: number; move: 0 | 1; t: number }
  | { t: 'emote'; id: string }
  | { t: 'chat'; text: string }          // M3
  | { t: 'ping'; t: number }

type ServerMsg =
  | { t: 'welcome'; selfId: string; serverTime: number; peers: PeerState[] }
  | { t: 'peer-join'; peer: PeerState }
  | { t: 'peer-state'; id: string; p: [number, number, number]; yaw: number; move: 0 | 1; t: number }
  | { t: 'peer-leave'; id: string }
  | { t: 'room-closed'; reason: string }
  | { t: 'pong'; t: number }
```

- **角色**：`PeerState.role = 'walker' | 'spectator'`；spectator 只接收、不广播 `state`、不占名额、不进碰撞。
- **频率**：发送 15Hz（移动中）／2Hz（静止心跳），仅位置、yaw、是否在走动、时间戳。
- **量化**：坐标以厘米取整（int16 够 ±327m），yaw 用 1/100 度（uint16）。单条约 30–45 字节。
- **接收插值**：远端保留 120ms 缓冲，双点线性插值；超过 250ms 无包则停止外推并渐隐；超过 3s 判定离线。
- **带宽估算**：20 人 × 15Hz × 40B ≈ 12KB/s 下行、<1KB/s 上行，单房间约 240KB/s 总量，压测时按此核算配额。
- **时间同步**：用 `welcome/pong` 估算 serverTime 偏移，插值用本地单调时钟，避免各端时钟漂移。
- **可靠性**：UDP 语义（可丢），不重传；`join/welcome` 走请求-响应保证一次成功；断线重连后重新 `join` 全量对齐。

## 7. 移动与碰撞

**原则：本地权威 + 远端幽灵化。**

围观（游客）使用现有轨道视角，同样渲染远端玩家；漫游按钮对游客禁用并提示"登录后可参与漫游"。

1. 自己的移动仍由现有 `WalkRig` 计算并做本地碰撞（`buildWalkWorld` / `walkBlockedAt`），手感与单人一致，不做客户端预测回滚。
2. 远端玩家**不参与硬碰撞**，原因：
   - 门口、楼梯、窄道会被"人墙"堵死；
   - 硬碰撞需要服务端权威或双向同步，否则互相推挤抖动；
   - 无竞技目标，阻塞带来的体验损失远大于收益。
3. 提供轻量"软避让"（可开关）：本地角色与远端玩家水平距离 < 0.45m 时，只对**本地**位置施加一个很小的分离位移（≤0.3m/s），并在 0.45–1.2m 内让远端形象半透明，避免"贴脸挡视线"。
4. 与门洞的交互不同步：门开合、可穿行判定各端本地计算；只同步人的位置。否则会出现"我看门开了你还没开"的一致性问题（本期明确不同步）。
5. 掉落/重生：沿用现有地面高度采样；新增"回到起点"按钮，房间内广播瞬移（服务端只转发）。
6. 反作弊底线：服务端对单条消息速度做上限校验（>8m/s 直接丢弃），不做位置纠正；出现异常高频消息按 IP/房间限流。

## 8. 需要改动的代码位置

| 位置 | 改动 |
| --- | --- |
| `apps/web/app/share/[token]/page.tsx` | 客户端补读 `/v1/auth/me`（已有 `cachedFetch`），把当前用户传给 `ShareViewer` |
| `components/share/share-viewer.tsx` | `WalkRig` 拆成 `useLocalWalker` + `useRemotePeers`；新增远端玩家渲染层（与场景根同级，不参与 LOD/实例化） |
| `components/share/multiplayer/`（新增） | `transport.ts`（RoomTransport + Supabase 实现）、`peer-interpolation.ts`、`avatar-billboard.tsx`、`peers-layer.tsx`、`room-hud.tsx`（在线人数/静音/离开） |
| `components/share/walk-collision.ts` | 新增 `resolvePeerSeparation(player, peers, radius)` 纯函数，便于单测 |
| `packages/shared` | 新增消息 zod schema 与 `PeerState` 类型，前端/服务端共用 |
| `apps/goapi/internal/public/handler.go` | 新增 `POST /v1/showcase/share/:token/room-token`；`Cache-Control: no-store` |
| `apps/goapi/internal/showcase`（新增） | 房间凭证签发/校验、分享设置读取、`allowMultiplayer` 与 `maxPlayers` |
| `packages/db/src/schema.ts` | `project_shares` 增加 `allow_multiplayer boolean default false`、`max_players int default 20`（check 1..20），并出迁移；`users.avatar_url` 无需改 |
| `components/editor/publish-dialog.tsx` | 分享设置增加"允许多人漫游"开关（默认关）与人数上限展示 |
| `components/user-panel.tsx` 或 `/user` | 新增"漫游形象"选择（L1 头像 / L2 配色），先本地保存 |

## 9. 其他容易漏掉的问题

1. **分享页没有登录态**：目前服务端只取公开快照。要么客户端读 `/v1/auth/me`（需处理 401 静默降级为游客），要么新增一个"仅返回昵称/头像"的轻量公开接口，避免把完整会话带进公开页。
2. **登录门槛（已定）**：游客只能围观；登录才能漫游并被他人看见为真实身份。游客漫游会带来刷屏、冒充与内容风险，已排除。
3. **房间与分享设置的耦合**：`allowMultiplayer` 默认 false；开启后旧链接立即生效还是需要重新生成？建议立即生效，但已在线的单人会话不受影响。
4. **撤销/关闭**：分享撤销、项目删除、场景 revision 变更时必须广播 `room-closed` 并踢出，前端回落到只读模式。
5. **隐私与合规**：昵称需要敏感词过滤与长度限制；提供"隐藏自己"（隐身进入）；举报入口；公开页可能被爬虫抓取昵称，需在 UI 明示"房间内公开可见"。
6. **性能**：远端形象用共享几何/材质 + Sprite，避免每人一套贴图；距离 >30m 只保留名字点；移动端限制同屏 12 人并降低更新频率；`visibilitychange` 隐藏时停发。
7. **弱网**：公司网络可能屏蔽 WebSocket，需要提供降级（轮询 2Hz）或明确提示"多人不可用，已切换单人"。
8. **状态一致性**：房间绑定 `sceneRevision`；在线期间作者发布新版本不热更，新房间使用新 revision，避免不同端看到不同碰撞体。
9. **门/动画/粒子等场景动态**：本期只同步人；如后续要同步门开合，需要把这些交互纳入消息协议（优先级低）。
10. **成本**：按 20 人/房间估算消息量，Supabase Realtime 按消息数与连接数计费；空房 5 分钟无心跳即回收，避免长尾连接。
11. **治理**：人数上限、单 IP 连接数、消息速率、禁言/踢人（M3）；房间无"房主"概念，避免离开即解散。
12. **可观测性**：房间数、在线人数、消息延迟 P50/P95、掉线率、`room-full` 次数；这些指标决定是否需要迁到方案 C。
13. **测试**：协议编解码与插值为纯函数单测；用脚本模拟 20 个客户端做压力与抖动测试；真机验证移动端发热与触屏摇杆。
14. **移动端输入**：漫游当前是键鼠（WASD + 指针锁定），移动端需要虚拟摇杆 + 拖动转向，否则"多人"在手机上不可用。

## 10. 里程碑

| 阶段 | 内容 | 验收 |
| --- | --- | --- |
| M1 最小闭环 | 房间凭证接口、Supabase presence+broadcast、L1 头像公告牌、远端插值、在线人数 HUD、游客围观与漫游入口 gating | 同房 3 人可互相看见并平滑移动；游客可围观但无法进入漫游；断线 5s 内恢复 |
| M2 体验完善 | 形象选择（头像/配色）、软避让、匿名漫游开关、房间上限与满载降级围观 | 20 人压测：本机 CPU 增幅 <25%，远端无抖动；满载提示并降级围观 |
| M3 运营能力 | 昵称过滤、举报/禁言、文字聊天（可选）、指标看板、灰度开关 | 指标可查；开关可 1 分钟内全量关闭 |
| 后续 | glTF 骨骼形象、语音、门状态同步 | 独立立项 |

## 11. 已确认决策

1. 实时链路：先用 **Supabase Realtime**，通过 `RoomTransport` 抽象保留替换为 Liveblocks / 自建 Go+WS 的能力。
2. 未登录用户：**可围观，不能漫游**；漫游与"被看见为真实身份"都需要登录。
3. 房间上限：**20 名漫游者**，围观不占名额；满员降级围观，不做排队。
4. 形象：本期只用 **L1 公告牌**（头像 + 昵称 + 朝向箭头），L2/L3 后续再说。

开发拆解见 [multiplayer-walk-dev-plan.md](file:///Users/whoitao/cyber/github/snap3d/docs/multiplayer-walk-dev-plan.md)。

## 12. 风险与回滚

- 所有多人能力由 `allowMultiplayer` 与前端 URL 参数双重开关控制，默认关闭。
- `RoomTransport` 抽象保证可在 A/B/C 之间替换，业务层不感知厂商。
- 出现问题时：关闭开关 → 前端不再建立连接，自动退回现有单人漫游，无数据迁移、无 Schema 回滚需求（新增列默认 false 即可）。
