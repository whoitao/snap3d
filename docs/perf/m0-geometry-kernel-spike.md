# M0-4 几何内核 Spike 复现说明

- **完整数据**：`docs/perf/m0-geometry-kernel-spike.json`
- **结论**：`docs/adr/0003-geometry-kernel.md`
- **原则**：Spike 依赖不进入生产 `package.json`；在仓库外临时目录复现，M2 再按需引入。

## 1. 环境

- Node 22.23.4
- three 0.182.0
- three-bvh-csg 0.0.19（MIT，npm 解压约 1.42 MB）
- manifold-3d 4.0.0（Apache-2.0，npm 解压约 841 KB，WASM 约 602 KB）

## 2. 复现步骤

```bash
mkdir -p /tmp/snap3d-geo-spike && cd /tmp/snap3d-geo-spike
npm init -y
npm i three@0.182.0 three-bvh-csg@0.0.19 manifold-3d@4.0.0
```

创建 `bench.mjs`，覆盖以下算子：

1. 立方体 − 圆柱（差集，开孔）；
2. 立方体 ∪ 立方体（并集，内部面移除）；
3. 立方体 ∩ 球（交集，退化/非流形检查）；
4. 立方体 − 高分段圆柱（5k–10k 面输入）；
5. 导入球/盒子 − 盒子（非流形兜底）；
6. 10,800 面分段 BoxGeometry 与非流形三角面输入；
7. 枚举两个库的 API，确认是否提供倒角。

运行：

```bash
node bench.mjs > bench.json
```

## 3. 内存采集

```bash
node memory.mjs
```

本次记录（Node 单进程，含模块加载）：

| 阶段 | RSS | Heap used |
| --- | ---: | ---: |
| 加载 three/CSG 后 | 54.4 MB | 15.4 MB |
| Manifold `setup()` 后 | 57.7 MB | 16.7 MB |
| 一次 CSG 后 | 76.5 MB | 17.4 MB |
| 一次 Manifold difference 后 | 77.5 MB | 17.5 MB |

> 这是 Node 侧近似值，不是浏览器 Worker 峰值；M2 需在 Worker 内复测。

## 4. 结论摘要

- Manifold 明显更快、输出面数更少，适合图元与已清理流形网格；
- Manifold 对拓扑严格，10,800 面 BoxGeometry / SphereGeometry 焊接后仍报 `Not manifold`；
- three-bvh-csg 能处理部分非流形，但要求两个 Brush 属性一致（缺 UV 会报错）；
- 两者都没有倒角 API，M2 只能做受控凸边倒角；
- 5k–10k 面 CSG 单次约 32 ms，必须 Worker 化。
