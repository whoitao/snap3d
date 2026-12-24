import { createDefaultMaterial, createDefaultScene } from '../defaults'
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

function fixtureMesh(
  id: string,
  name: string,
  geometry: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    type: 'mesh',
    name,
    parentId: null,
    transform: {
      position: [0, 1, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    },
    visible: true,
    locked: false,
    geometry,
    materialId: FIXTURE_MATERIAL_ID,
    castShadow: true,
    receiveShadow: true,
    ...extra,
  }
}

/**
 * M2 布尔夹具：2 m 立方体 − 直径 1 m 圆柱。
 * 操作数保留在层级中（渲染时隐藏），倒角排在布尔之后。
 */
export function createBooleanSceneFixture(): Record<string, unknown> {
  const base = createSceneV3Fixture()
  const nodes = Array.isArray(base.nodes) ? [...(base.nodes as Record<string, unknown>[])] : []
  const targetId = 'n_boolean_target'
  const operandId = 'n_boolean_operand'
  nodes.push(
    fixtureMesh(
      targetId,
      '布尔目标',
      { kind: 'primitive', shape: 'box', params: { width: 2, height: 2, depth: 2 } },
      {
        modifiers: [
          {
            id: 'mod_bevel',
            type: 'bevel',
            enabled: true,
            amount: 0.002,
            segments: 2,
            angleLimit: 30,
            clampOverlap: true,
          },
          {
            id: 'mod_cut',
            type: 'boolean',
            enabled: true,
            operation: 'difference',
            operandNodeId: operandId,
          },
        ],
      },
    ),
    fixtureMesh(operandId, '圆柱操作数', {
      kind: 'primitive',
      shape: 'cylinder',
      params: { radiusTop: 0.5, radiusBottom: 0.5, height: 3, radialSegments: 24 },
    }),
  )
  return sceneV3Schema.parse({ ...base, nodes }) as unknown as Record<string, unknown>
}

/**
 * 裁剪夹具：4 m 立方体按 2×6×2 操作数盒保留盒内部分。
 * 操作数只参与求值、渲染时隐藏；结果盒应裁成 2×4×2。
 */
export function createClipSceneFixture(): Record<string, unknown> {
  const base = createSceneV3Fixture()
  const nodes = Array.isArray(base.nodes) ? [...(base.nodes as Record<string, unknown>[])] : []
  const targetId = 'n_clip_target'
  const operandId = 'n_clip_operand'
  nodes.push(
    fixtureMesh(
      targetId,
      '裁剪目标',
      { kind: 'primitive', shape: 'box', params: { width: 4, height: 4, depth: 4 } },
      {
        transform: {
          position: [0, 2, 0],
          rotation: [0, 0, 0, 1],
          scale: [1, 1, 1],
        },
        modifiers: [
          {
            id: 'mod_clip',
            type: 'clip',
            enabled: true,
            keep: 'inside',
            operandNodeId: operandId,
          },
        ],
      },
    ),
    fixtureMesh(
      operandId,
      '裁剪操作数',
      { kind: 'primitive', shape: 'box', params: { width: 2, height: 6, depth: 2 } },
      {
        transform: {
          position: [0, 2, 0],
          rotation: [0, 0, 0, 1],
          scale: [1, 1, 1],
        },
      },
    ),
  )
  return sceneV3Schema.parse({ ...base, nodes }) as unknown as Record<string, unknown>
}

/**
 * M2 材质槽夹具：盒子顶面木纹、其余面金属。
 * BoxGeometry 的 group 顺序为 +X、−X、+Y、−Y、+Z、−Z。
 */
export function createMaterialSlotsSceneFixture(): Record<string, unknown> {
  const base = createSceneV3Fixture()
  const materials = {
    ...(base.materials as Record<string, unknown>),
    mat_wood00000001: {
      ...createDefaultMaterial(),
      name: '木纹',
      projection: 'box',
      projectionScale: 1,
    },
    mat_metal0000001: { ...createDefaultMaterial(), name: '金属', projection: 'triplanar' },
  }
  const nodes = Array.isArray(base.nodes) ? [...(base.nodes as Record<string, unknown>[])] : []
  nodes.push(
    fixtureMesh(
      'n_slots_box',
      '双材质盒子',
      {
        kind: 'primitive',
        shape: 'box',
        params: { width: 1.2, height: 0.4, depth: 0.8 },
      },
      {
        materialSlots: ['mat_wood00000001', 'mat_metal0000001'],
        groupSlots: [1, 1, 0, 0, 1, 1],
      },
    ),
  )
  return sceneV3Schema.parse({ ...base, materials, nodes }) as unknown as Record<string, unknown>
}
