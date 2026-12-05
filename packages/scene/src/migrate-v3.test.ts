import { describe, expect, it } from 'vitest'

import {
  SCENE_SCHEMA_VERSION,
  SCENE_V3_SCHEMA_VERSION,
  createDefaultPostProcessing,
  downgradeSceneV3,
  migrateScene,
  migrateSceneV3,
  parseScene,
  parseSceneV3,
  sceneSchema,
  type SceneV3,
} from './index'
import { SCENE_V1_FULL } from './__fixtures__/scene-v1'

const MODEL_ID = '00000000-0000-4000-8000-000000000001'

function clone<T>(value: T): T {
  return structuredClone(value)
}

function parsedV3(): SceneV3 {
  const parsed = parseSceneV3(SCENE_V1_FULL)
  if (!parsed.success) {
    throw new Error(`fixture 无法升级到 v3：${JSON.stringify(parsed.issues.slice(0, 3))}`)
  }
  return parsed.data
}

function v3SceneWith(mutate: (scene: Record<string, unknown>) => void): Record<string, unknown> {
  const scene = clone(parsedV3()) as unknown as Record<string, unknown>
  mutate(scene)
  return scene
}

function hemisphereLight(scene: Record<string, unknown>) {
  const nodes = scene.nodes as Array<Record<string, unknown>>
  const light = nodes.find(
    (node) =>
      node.type === 'light' &&
      (node.light as Record<string, unknown> | undefined)?.kind === 'hemisphere',
  )
  if (!light) throw new Error('fixture 缺少半球灯')
  return light.light as Record<string, unknown>
}

function firstMesh(scene: Record<string, unknown>) {
  const nodes = scene.nodes as Array<Record<string, unknown>>
  const mesh = nodes.find((node) => node.type === 'mesh')
  if (!mesh) throw new Error('fixture 缺少 mesh')
  return mesh
}

describe('V2.1.0 · v2 → v3 纯增量迁移', () => {
  it('v1 直接升级到 v3，补齐全部 v3 默认字段', () => {
    const result = migrateSceneV3(SCENE_V1_FULL)
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.migrated).toBe(true)
    expect(result.fromVersion).toBe(1)
    expect(result.toVersion).toBe(SCENE_V3_SCHEMA_VERSION)
    expect(result.scene.schemaVersion).toBe(3)

    const rendering = result.scene.rendering as Record<string, unknown>
    expect(rendering.postProcessing).toEqual(createDefaultPostProcessing())
    expect(rendering.shadows).toMatchObject({ type: 'pcfsoft', radius: 1 })

    const environment = result.scene.environment as Record<string, unknown>
    expect(environment.environmentIntensity).toBe(1)

    const materials = result.scene.materials as Record<string, Record<string, unknown>>
    for (const material of Object.values(materials)) {
      expect(material.envMapIntensity).toBe(1)
    }

    expect(hemisphereLight(result.scene).groundColor).toBe('#2b333d')
    expect((result.scene.editor as Record<string, unknown>).bookmarks).toEqual([])
  })

  it('既有字段逐一保留，输入对象不被修改', () => {
    const before = clone(SCENE_V1_FULL)
    const result = migrateSceneV3(SCENE_V1_FULL)
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(SCENE_V1_FULL).toEqual(before)
    expect(SCENE_V1_FULL.schemaVersion).toBe(1)

    for (const key of ['meta', 'projectType', 'units']) {
      expect(result.scene[key]).toEqual(SCENE_V1_FULL[key])
    }

    // 节点只允许半球灯补 groundColor，其余值逐一保留
    const resultNodes = clone(result.scene.nodes) as Array<Record<string, unknown>>
    for (const node of resultNodes) {
      const light = node.light as Record<string, unknown> | undefined
      if (node.type === 'light' && light?.kind === 'hemisphere') delete light.groundColor
    }
    expect(resultNodes).toEqual(SCENE_V1_FULL.nodes)

    const environment = result.scene.environment as Record<string, unknown>
    const originalEnvironment = SCENE_V1_FULL.environment as Record<string, unknown>
    expect(environment.exposure).toBe(originalEnvironment.exposure)
    expect(environment.toneMapping).toBe(originalEnvironment.toneMapping)
    expect(environment.background).toEqual(originalEnvironment.background)
  })

  it('v1→v3 与 v1→v2→v3 结果逐字节一致', () => {
    const direct = migrateSceneV3(SCENE_V1_FULL)
    const v2 = migrateScene(SCENE_V1_FULL)
    expect(direct.ok).toBe(true)
    expect(v2.ok).toBe(true)
    if (!direct.ok || !v2.ok) return

    const twoStep = migrateSceneV3(v2.scene)
    expect(twoStep.ok).toBe(true)
    if (!twoStep.ok) return

    expect(JSON.stringify(twoStep.scene)).toBe(JSON.stringify(direct.scene))
  })

  it('迁移幂等：v3 再迁移逐字节一致且 migrated=false', () => {
    const first = migrateSceneV3(SCENE_V1_FULL)
    expect(first.ok).toBe(true)
    if (!first.ok) return

    const second = migrateSceneV3(first.scene)
    expect(second.ok).toBe(true)
    if (!second.ok) return

    expect(second.migrated).toBe(false)
    expect(second.warnings).toEqual([])
    expect(JSON.stringify(second.scene)).toBe(JSON.stringify(first.scene))
  })

  it('升级后的场景能通过 v3 schema 校验', () => {
    const parsed = parseSceneV3(SCENE_V1_FULL)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    expect(parsed.migrated).toBe(true)
    expect(parsed.data.schemaVersion).toBe(3)
    expect(parsed.data.rendering.postProcessing).toEqual(createDefaultPostProcessing())
  })

  it('v3 仍不进入线上 v2 解析入口（Q1 闸门）', () => {
    const v3 = v3SceneWith(() => {})
    expect(SCENE_SCHEMA_VERSION).toBe(2)

    const migrated = migrateScene(v3)
    expect(migrated.ok).toBe(false)
    if (!migrated.ok) expect(migrated.reason).toBe('unsupported_version')

    const parsed = parseScene(v3)
    expect(parsed.success).toBe(false)
  })
})

describe('V2.1.0 · v3 契约校验', () => {
  it('接受后处理、非默认强度、软阴影、地色、书签与曲面/model 几何', () => {
    const scene = v3SceneWith((value) => {
      const rendering = value.rendering as Record<string, unknown>
      rendering.postProcessing = {
        version: 1,
        enabled: true,
        quality: 'high',
        effects: [
          {
            type: 'bloom',
            enabled: true,
            intensity: 2,
            luminanceThreshold: 0.8,
            luminanceSmoothing: 0.2,
          },
          { type: 'smaa', enabled: true },
        ],
      }
      ;(rendering.shadows as Record<string, unknown>).type = 'vsm'
      ;(rendering.shadows as Record<string, unknown>).radius = 2
      ;(value.environment as Record<string, unknown>).environmentIntensity = 1.5

      const materials = value.materials as Record<string, Record<string, unknown>>
      for (const material of Object.values(materials)) material.envMapIntensity = 1.2

      hemisphereLight(value).groundColor = '#112233'

      const editor = value.editor as Record<string, unknown>
      editor.bookmarks = [
        {
          id: 'bm_1',
          name: '入口',
          position: [1, 2, 3],
          target: [0, 1, 0],
          kind: 'perspective',
          fov: 50,
        },
      ]

      const nodes = value.nodes as Array<Record<string, unknown>>
      nodes.push({
        id: 'n_proc0000001',
        type: 'mesh',
        name: '曲面',
        parentId: null,
        transform: { position: [0, 1, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        visible: true,
        locked: false,
        geometry: {
          kind: 'procedural',
          shape: 'helicoid',
          params: { radius: 1, height: 1, turns: 3, radialSegments: 32, heightSegments: 8 },
        },
        materialId: 'mat_default0000',
        castShadow: true,
        receiveShadow: true,
      })

      nodes.push({
        id: 'n_model000001',
        type: 'mesh',
        name: '模型',
        parentId: null,
        transform: { position: [2, 1, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        visible: true,
        locked: false,
        geometry: { kind: 'model', modelId: MODEL_ID, meshKey: 'mesh_0' },
        materialId: 'mat_default0000',
        castShadow: true,
        receiveShadow: true,
      })
    })

    const parsed = parseSceneV3(scene)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    expect(parsed.data.editor.bookmarks).toHaveLength(1)
    expect(parsed.data.rendering.postProcessing.enabled).toBe(true)
  })

  it('拒绝超过 20 条书签、重复效果、未知曲面与非法阴影半径', () => {
    const tooManyBookmarks = v3SceneWith((value) => {
      ;(value.editor as Record<string, unknown>).bookmarks = Array.from(
        { length: 21 },
        (_, index) => ({
          id: `bm_${index}`,
          name: `视角 ${index}`,
          position: [0, 1, 2],
          target: [0, 0, 0],
          kind: 'perspective',
        }),
      )
    })
    expect(parseSceneV3(tooManyBookmarks).success).toBe(false)

    const duplicateEffects = v3SceneWith((value) => {
      ;(value.rendering as Record<string, unknown>).postProcessing = {
        version: 1,
        enabled: true,
        quality: 'medium',
        effects: [
          {
            type: 'bloom',
            enabled: true,
            intensity: 1,
            luminanceThreshold: 0.9,
            luminanceSmoothing: 0.1,
          },
          {
            type: 'bloom',
            enabled: false,
            intensity: 1,
            luminanceThreshold: 0.9,
            luminanceSmoothing: 0.1,
          },
        ],
      }
    })
    expect(parseSceneV3(duplicateEffects).success).toBe(false)

    const unknownShape = v3SceneWith((value) => {
      firstMesh(value).geometry = { kind: 'procedural', shape: 'torusKnot', params: {} }
    })
    expect(parseSceneV3(unknownShape).success).toBe(false)

    const badRadius = v3SceneWith((value) => {
      ;((value.rendering as Record<string, unknown>).shadows as Record<string, unknown>).radius = -1
    })
    expect(parseSceneV3(badRadius).success).toBe(false)
  })
})

describe('V2.1.0 · v3 → v2 兼容导出', () => {
  it('未使用 v3 能力时可降级，输出通过 v2 校验并逐项告警', () => {
    const scene = v3SceneWith(() => {})
    const downgraded = downgradeSceneV3(scene)
    expect(downgraded.ok).toBe(true)
    if (!downgraded.ok) return

    expect(downgraded.downgraded).toBe(true)
    expect(downgraded.toVersion).toBe(SCENE_SCHEMA_VERSION)
    expect(sceneSchema.safeParse(downgraded.scene).success).toBe(true)

    const rendering = downgraded.scene.rendering as Record<string, unknown>
    expect('postProcessing' in rendering).toBe(false)
    const shadows = rendering.shadows as Record<string, unknown>
    expect('type' in shadows).toBe(false)
    expect('radius' in shadows).toBe(false)
    expect('environmentIntensity' in (downgraded.scene.environment as object)).toBe(false)
    expect('bookmarks' in (downgraded.scene.editor as object)).toBe(false)
    for (const material of Object.values(
      downgraded.scene.materials as Record<string, Record<string, unknown>>,
    )) {
      expect('envMapIntensity' in material).toBe(false)
    }

    const codes = new Set(downgraded.warnings.map((warning) => warning.code))
    expect(codes).toEqual(new Set(['V3_FIELDS_DROPPED']))
    expect(downgraded.warnings.length).toBeGreaterThan(0)
  })

  const cases: Array<[string, (scene: Record<string, unknown>) => void, string]> = [
    [
      '启用的后处理',
      (scene) => {
        ;(scene.rendering as Record<string, unknown>).postProcessing = {
          version: 1,
          enabled: true,
          quality: 'medium',
          effects: [],
        }
      },
      'rendering.postProcessing',
    ],
    [
      '视角书签',
      (scene) => {
        ;(scene.editor as Record<string, unknown>).bookmarks = [
          { id: 'bm_1', name: '入口', position: [0, 1, 2], target: [0, 0, 0], kind: 'perspective' },
        ]
      },
      'editor.bookmarks',
    ],
    [
      '非默认环境强度',
      (scene) => {
        ;(scene.environment as Record<string, unknown>).environmentIntensity = 2
      },
      'environment.environmentIntensity',
    ],
    [
      '非默认材质反射强度',
      (scene) => {
        ;(
          scene.materials as Record<string, Record<string, unknown>>
        ).mat_default0000!.envMapIntensity = 2
      },
      'materials.mat_default0000.envMapIntensity',
    ],
    [
      'VSM 软阴影',
      (scene) => {
        ;((scene.rendering as Record<string, unknown>).shadows as Record<string, unknown>).type =
          'vsm'
      },
      'rendering.shadows.type',
    ],
    [
      '非默认半球地色',
      (scene) => {
        hemisphereLight(scene).groundColor = '#112233'
      },
      'nodes[',
    ],
    [
      '程序化曲面',
      (scene) => {
        firstMesh(scene).geometry = { kind: 'procedural', shape: 'helicoid', params: {} }
      },
      'geometry',
    ],
    [
      '外部模型引用',
      (scene) => {
        firstMesh(scene).geometry = { kind: 'model', modelId: MODEL_ID, meshKey: 'mesh_0' }
      },
      'geometry',
    ],
  ]

  it.each(cases)('使用 %s 时拒绝降级并给出字段', (_name, mutate, pathFragment) => {
    const scene = v3SceneWith(mutate)
    const downgraded = downgradeSceneV3(scene)
    expect(downgraded.ok).toBe(false)
    if (downgraded.ok) return

    expect(downgraded.reason).toBe('v3_features_in_use')
    expect(downgraded.blockers.some((blocker) => blocker.path.includes(pathFragment))).toBe(true)
  })

  it('对 v2 场景调用降级是原样返回，不产生告警', () => {
    const v2 = migrateScene(SCENE_V1_FULL)
    expect(v2.ok).toBe(true)
    if (!v2.ok) return

    const downgraded = downgradeSceneV3(v2.scene)
    expect(downgraded.ok).toBe(true)
    if (!downgraded.ok) return
    expect(downgraded.downgraded).toBe(false)
    expect(downgraded.warnings).toEqual([])
    expect(downgraded.scene).toEqual(v2.scene)
  })
})
