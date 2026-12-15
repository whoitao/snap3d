import { createDefaultScene } from '../defaults'
import { migrateSceneV3 } from '../migrate-v3'
import { sceneV3Schema } from '../schema-v3'
import { SCENE_V1_FULL } from './scene-v1'

/**
 * M0-6：可复现的测试夹具。
 *
 * 这些场景不依赖随机 ID / 当前时间，测试与性能基线共用；
 * 后续布尔/材质槽/动画夹具在 M2/M3/M5 追加，M0 不伪造尚未存在的 Schema。
 */

export const FIXTURE_NOW = new Date('2026-03-01T00:00:00.000Z')
export const FIXTURE_MATERIAL_ID = 'mat_fixture00001'
export const FIXTURE_CAMERA_ID = 'cam_fixture00001'

export function createSceneV1Fixture(): Record<string, unknown> {
  return structuredClone(SCENE_V1_FULL)
}

export function createSceneV2Fixture(): Record<string, unknown> {
  return createDefaultScene({
    projectType: 'generic',
    appVersion: '0.1.0-m0',
    now: FIXTURE_NOW,
    materialId: FIXTURE_MATERIAL_ID,
    cameraId: FIXTURE_CAMERA_ID,
    cameraNodeId: FIXTURE_CAMERA_ID,
  }) as unknown as Record<string, unknown>
}

export function createSceneV3Fixture(): Record<string, unknown> {
  const migrated = migrateSceneV3(createSceneV2Fixture())
  if (!migrated.ok) throw new Error(`v3 夹具迁移失败：${migrated.reason}`)
  return migrated.scene as unknown as Record<string, unknown>
}

/**
 * 500 节点场景（含 1 台相机 + 499 个盒子）。
 * 用于选择/历史/性能基线，节点数贴近项目默认上限 500。
 */
export function createLargeSceneFixture(meshCount = 499): Record<string, unknown> {
  const base = createSceneV3Fixture()
  const nodes = Array.isArray(base.nodes) ? [...(base.nodes as Record<string, unknown>[])] : []
  const columns = 25

  for (let index = 0; index < meshCount; index += 1) {
    const x = (index % columns) * 1.4
    const z = Math.floor(index / columns) * 1.4
    nodes.push({
      id: `n_fx${String(index).padStart(6, '0')}`,
      type: 'mesh',
      name: `夹具盒子 ${index + 1}`,
      parentId: null,
      transform: {
        position: [x, 0.5, z],
        rotation: [0, 0, 0, 1],
        scale: [1, 1, 1],
      },
      visible: true,
      locked: false,
      geometry: {
        kind: 'primitive',
        shape: 'box',
        params: { width: 1, height: 1, depth: 1 },
      },
      materialId: FIXTURE_MATERIAL_ID,
      castShadow: true,
      receiveShadow: true,
    })
  }

  const scene = { ...base, nodes }
  return sceneV3Schema.parse(scene) as unknown as Record<string, unknown>
}

/** 断言夹具本身合法，避免测试用了坏数据却误判实现。 */
export function validateSceneV3Fixture(scene: unknown) {
  return sceneV3Schema.parse(scene)
}
