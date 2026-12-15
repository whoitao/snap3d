# 场景/模型测试夹具约定（M0-6）

本目录的夹具用于迁移、能力协商、导入与后续 M2/M3/M5 回归。

## 文件与工厂

| 夹具                        | 形式                           | 用途                            | 生成方式                        |
| --------------------------- | ------------------------------ | ------------------------------- | ------------------------------- |
| `scene-v1.json` 语义        | `createSceneV1Fixture()`       | v1 legacy schema 与迁移入口     | `scenes.ts` 确定性工厂          |
| `scene-v2.json` 语义        | `createSceneV2Fixture()`       | v2 schema 与 v2→v3 迁移         | 同上                            |
| `scene-v3.json` 语义        | `createSceneV3Fixture()`       | v3 schema、能力探测             | 同上                            |
| `scene-500-nodes.json` 语义 | `createLargeSceneFixture(499)` | 500 节点、选择/历史/性能        | 同上，ID 固定为 `n_fx000000` 等 |
| `no-uv.glb`                 | 二进制                         | 无 UV 导入、UV 投影兜底         | `scripts/generate-fixtures.mjs` |
| `imported-mesh.glb`         | 二进制                         | 多 mesh 导入、EditableMesh 转换 | 同上                            |

使用工厂而不是直接读 JSON 的原因：固定 ID/时间/顺序，避免浮点与随机 ID 造成 CI 抖动；需要文件时用 `JSON.stringify(createSceneV3Fixture(), null, 2)` 落盘。

## 命名规范

- 场景：`scene-<用途>.json`，例如 `scene-boolean-box-cylinder.json`（M2）、`scene-material-slots.json`（M2）、`scene-animation-turntable.json`（M5）。
- 模型：`scene-<用途>.glb`，例如 `scene-no-uv.glb`、`scene-imported-mesh.glb`。
- 工厂：`create<用途>Fixture()`，放在 `scenes.ts` 或对应阶段的 `__fixtures__` 子目录。
- 未来能力夹具只在对应 Schema 落地后生成；M0 不造不存在的字段。

## 校验要求

1. 场景夹具必须通过对应版本的 Zod schema：v1 `sceneLegacySchema`、v2 `sceneSchema`、v3 `sceneV3Schema`。
2. GLB 必须通过 `gltf-validator` 且 `numErrors === 0`。
3. 迁移/导入/导出必须可重复：同一输入两次解析的三角面数与 mesh 数一致。
4. 新的能力夹具必须同时补充能力协商测试：含新字段且未声明能力 → 要求对应 capability；空数组/空对象不要求能力。

## 命令

```bash
# 重新生成 GLB（需要 three 依赖已安装）
node packages/scene/scripts/generate-fixtures.mjs

# 运行夹具与迁移测试
pnpm --filter @snap3d/scene test
```
