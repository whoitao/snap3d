import { describe, expect, it } from 'vitest'

import {
  DEFAULT_SCENE_LIMITS,
  DEFAULT_SCENE_V3_PRESENTATION,
  RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
  SCENE_SCHEMA_VERSION,
  SCENE_V3_SCHEMA_VERSION,
  composeSceneV3,
  downgradeSceneV3,
  normalizeSceneForRuntime,
  parseSceneV3,
  readSceneV3Presentation,
  sceneV3RenderOverrides,
  type SceneV3,
} from './index'
import { SCENE_V1_FULL } from './__fixtures__/scene-v1'

function customV3(): SceneV3 {
  const parsed = parseSceneV3(SCENE_V1_FULL)
  if (!parsed.success) throw new Error('fixture 无法升级到 v3')
  const scene = structuredClone(parsed.data)

  scene.rendering.postProcessing = {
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
  scene.rendering.shadows.type = 'vsm'
  scene.rendering.shadows.radius = 2
  scene.environment.environmentIntensity = 1.5

  for (const material of Object.values(scene.materials)) material.envMapIntensity = 1.2

  const hemisphere = scene.nodes.find(
    (node) => node.type === 'light' && node.light.kind === 'hemisphere',
  )
  if (!hemisphere || hemisphere.type !== 'light') throw new Error('fixture 缺少半球灯')
  hemisphere.light.groundColor = '#112233'

  scene.editor.bookmarks = [
    {
      id: 'bm_contract',
      name: '入口',
      position: [1, 2, 3],
      target: [0, 1, 0],
      kind: 'perspective',
      fov: 50,
    },
  ]

  return scene
}

function persist(scene: unknown): unknown {
  return JSON.parse(JSON.stringify(scene))
}

describe('V2.1.1 · v3 展示字段持久化契约', () => {
  it('v3 读取抽出展示字段，编辑底稿退回 v2 结构', () => {
    const source = customV3()
    const runtime = normalizeSceneForRuntime(source)

    expect(runtime.version).toBe(SCENE_V3_SCHEMA_VERSION)
    expect(runtime.v3).toBe(true)
    expect(runtime.scene.schemaVersion).toBe(SCENE_SCHEMA_VERSION)

    expect(runtime.presentation.shadowType).toBe('vsm')
    expect(runtime.presentation.shadowRadius).toBe(2)
    expect(runtime.presentation.environmentIntensity).toBe(1.5)
    expect(runtime.presentation.postProcessing).toEqual(source.rendering.postProcessing)
    expect(Object.values(runtime.presentation.materialEnvMapIntensity)).toEqual(
      expect.arrayContaining([1.2]),
    )
    expect(runtime.presentation.hemisphereGroundColors).toMatchObject({
      [source.nodes.find((node) => node.type === 'light' && node.light.kind === 'hemisphere')!.id]:
        '#112233',
    })
    expect(runtime.presentation.bookmarks).toEqual(source.editor.bookmarks)

    // 编辑底稿不能残留 v3 专有字段，否则 v2 组件会把它们当未知值。
    expect('postProcessing' in (runtime.scene.rendering as object)).toBe(false)
    expect('bookmarks' in (runtime.scene.editor as object)).toBe(false)
    for (const material of Object.values(runtime.scene.materials)) {
      expect('envMapIntensity' in material).toBe(false)
    }
  })

  it('合成回 v3 后保留全部展示字段并通过严格校验', () => {
    const source = customV3()
    const runtime = normalizeSceneForRuntime(source)
    const composed = composeSceneV3(runtime.scene, runtime.presentation)

    expect(composed.success).toBe(true)
    if (!composed.success) return

    expect(composed.data.schemaVersion).toBe(3)
    expect(composed.data.rendering.postProcessing).toEqual(source.rendering.postProcessing)
    expect(composed.data.rendering.shadows).toMatchObject({ type: 'vsm', radius: 2 })
    expect(composed.data.environment.environmentIntensity).toBe(1.5)
    expect(composed.data.editor.bookmarks).toEqual(source.editor.bookmarks)
    for (const material of Object.values(composed.data.materials)) {
      expect(material.envMapIntensity).toBe(1.2)
    }
  })

  it('保存→重新打开→再次保存逐项幂等', () => {
    const runtime = normalizeSceneForRuntime(customV3())
    const first = composeSceneV3(runtime.scene, runtime.presentation)
    expect(first.success).toBe(true)
    if (!first.success) return

    const reopened = normalizeSceneForRuntime(persist(first.data))
    const second = composeSceneV3(reopened.scene, reopened.presentation)
    expect(second.success).toBe(true)
    if (!second.success) return

    expect(persist(second.data)).toEqual(persist(first.data))
    expect(reopened.presentation).toEqual(runtime.presentation)
  })

  it('autoDoor 组件随保存/读取保留，并在兼容降级时显式丢弃', () => {
    const parsed = parseSceneV3(SCENE_V1_FULL)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    const scene = structuredClone(parsed.data)
    const target = scene.nodes.find((node) => node.type === 'mesh')
    expect(target).toBeDefined()
    if (!target || target.type !== 'mesh') return
    target.autoDoor = {
      hinge: 'max',
      openAngleDeg: 120,
      openDistance: 1.8,
      closeDistance: 2.6,
      autoClose: false,
    }

    const runtime = normalizeSceneForRuntime(scene)
    const editNode = runtime.scene.nodes.find((node) => node.id === target.id) as
      { autoDoor?: unknown } | undefined
    expect(editNode?.autoDoor).toEqual(target.autoDoor)

    const saved = composeSceneV3(runtime.scene, runtime.presentation)
    expect(saved.success).toBe(true)
    if (!saved.success) return
    const savedNode = saved.data.nodes.find((node) => node.id === target.id) as
      { autoDoor?: unknown } | undefined
    expect(savedNode?.autoDoor).toEqual(target.autoDoor)

    const downgraded = downgradeSceneV3(persist(saved.data))
    expect(downgraded.ok).toBe(true)
    if (!downgraded.ok) return
    expect(downgraded.warnings.some((warning) => warning.path === 'nodes[].autoDoor')).toBe(true)
    const downgradedNodes = Array.isArray(downgraded.scene.nodes)
      ? (downgraded.scene.nodes as Array<{ id?: string; autoDoor?: unknown }>)
      : []
    const downgradedNode = downgradedNodes.find((node) => node.id === target.id)
    expect(downgradedNode?.autoDoor).toBeUndefined()
  })

  it('保存→分享→发布→恢复读取同一份持久化场景，三端展示字段一致', () => {
    const runtime = normalizeSceneForRuntime(customV3())
    const saved = composeSceneV3(runtime.scene, runtime.presentation)
    expect(saved.success).toBe(true)
    if (!saved.success) return

    // 分享页与发布快照都直接读取保存后的 JSON；恢复也走同一读取入口。
    const share = normalizeSceneForRuntime(persist(saved.data))
    const publishSnapshot = normalizeSceneForRuntime(persist(saved.data))
    const restored = normalizeSceneForRuntime(persist(saved.data))

    expect(share.presentation).toEqual(runtime.presentation)
    expect(publishSnapshot.presentation).toEqual(runtime.presentation)
    expect(restored.presentation).toEqual(runtime.presentation)
    expect(share.scene).toEqual(runtime.scene)

    const overrides = sceneV3RenderOverrides(share.presentation)
    expect(overrides.shadows).toEqual({ type: 'vsm', radius: 2 })
    expect(overrides.environmentIntensity).toBe(1.5)
    expect(overrides.postProcessing).toEqual(runtime.presentation.postProcessing)
    expect(overrides.hemisphereGroundColors).toEqual(runtime.presentation.hemisphereGroundColors)
  })

  it('v1/v2 读取使用默认展示字段，首次保存升级为 v3 默认值', () => {
    const legacy = normalizeSceneForRuntime(SCENE_V1_FULL)
    expect(legacy.version).toBe(1)
    expect(legacy.v3).toBe(false)
    expect(legacy.presentation.postProcessing).toEqual(DEFAULT_SCENE_V3_PRESENTATION.postProcessing)
    expect(legacy.presentation.bookmarks).toEqual([])
    expect(legacy.presentation.environmentIntensity).toBeNull()

    const upgraded = composeSceneV3(legacy.scene, legacy.presentation)
    expect(upgraded.success).toBe(true)
    if (!upgraded.success) return
    expect(upgraded.data.schemaVersion).toBe(3)
    expect(upgraded.data.environment.environmentIntensity).toBe(1)
    expect(upgraded.data.rendering.postProcessing).toEqual(
      DEFAULT_SCENE_V3_PRESENTATION.postProcessing,
    )

    // 第二次读取会看到显式默认值；再合成一轮保持稳定。
    const reread = normalizeSceneForRuntime(persist(upgraded.data))
    const second = composeSceneV3(reread.scene, reread.presentation)
    expect(second.success).toBe(true)
    if (!second.success) return
    expect(persist(second.data)).toEqual(persist(upgraded.data))
  })

  it('保存手动漫游开关与起点，旧场景默认自动检测', () => {
    const legacy = normalizeSceneForRuntime(SCENE_V1_FULL)
    const upgraded = composeSceneV3(legacy.scene, legacy.presentation)
    expect(upgraded.success).toBe(true)
    if (!upgraded.success) return
    expect(upgraded.data.rendering.walk).toEqual({ mode: 'auto', start: null })

    const configured = composeSceneV3(
      {
        ...legacy.scene,
        rendering: {
          ...legacy.scene.rendering,
          walk: {
            mode: 'enabled',
            start: { position: [1, 1.6, 2], target: [0, 1.5, 0] },
          },
        },
      },
      legacy.presentation,
    )
    expect(configured.success).toBe(true)
    if (!configured.success) return
    expect(configured.data.rendering.walk).toEqual({
      mode: 'enabled',
      start: { position: [1, 1.6, 2], target: [0, 1.5, 0] },
    })
  })

  it('仅使用默认值时 v3 可兼容导出为 v2', () => {
    const legacy = normalizeSceneForRuntime(SCENE_V1_FULL)
    const upgraded = composeSceneV3(legacy.scene, legacy.presentation)
    expect(upgraded.success).toBe(true)
    if (!upgraded.success) return

    const downgraded = downgradeSceneV3(persist(upgraded.data))
    expect(downgraded.ok).toBe(true)
    if (!downgraded.ok) return
    expect(downgraded.scene.schemaVersion).toBe(SCENE_SCHEMA_VERSION)
    expect((downgraded.scene as { schemaVersion: number }).schemaVersion).toBe(2)
  })

  it('展示字段缺失或越界时回退默认值，不抛错', () => {
    const presentation = readSceneV3Presentation({
      rendering: {
        shadows: { type: 'unknown', radius: -3 },
        postProcessing: { version: 1, enabled: true, quality: 'ultra', effects: [] },
      },
      environment: { environmentIntensity: 99 },
      materials: { mat: { envMapIntensity: 99 } },
      nodes: [{ id: 'light_a', type: 'light', light: { kind: 'hemisphere', groundColor: 42 } }],
      editor: { bookmarks: [{ id: 'bad' }] },
    })

    expect(presentation.shadowType).toBe('pcfsoft')
    expect(presentation.shadowRadius).toBe(0)
    expect(presentation.environmentIntensity).toBe(4)
    expect(presentation.materialEnvMapIntensity).toEqual({ mat: 4 })
    expect(presentation.hemisphereGroundColors).toEqual({})
    expect(presentation.bookmarks).toEqual([])
    expect(presentation.postProcessing).toEqual(DEFAULT_SCENE_V3_PRESENTATION.postProcessing)
  })

  it('v3 数据在写入开关关闭时仍可完整读取', () => {
    const runtime = normalizeSceneForRuntime(customV3())
    expect(runtime.v3).toBe(true)
    expect(runtime.presentation.shadowType).toBe('vsm')
    expect(
      runtime.presentation.hemisphereGroundColors[
        Object.keys(runtime.presentation.hemisphereGroundColors)[0]!
      ],
    ).toBe('#112233')
    expect(RENDER_PROFILE_HEMISPHERE_GROUND_COLOR).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('读取侧不执行项目节点预算：超过默认 2000 的 v3 场景仍能打开', () => {
    const scene = customV3()
    const template = scene.nodes.find((node) => node.type === 'mesh')
    if (!template) throw new Error('fixture 缺少网格')

    for (let i = 0; i < 2000; i += 1) {
      scene.nodes.push({
        ...structuredClone(template),
        id: `n_bulk_${String(i).padStart(8, '0')}`,
        parentId: null,
      })
    }

    expect(scene.nodes.length).toBeGreaterThan(DEFAULT_SCENE_LIMITS.maxNodes)
    expect(parseSceneV3(scene).success).toBe(false)
    expect(normalizeSceneForRuntime(scene).scene.nodes.length).toBe(scene.nodes.length)
  })
})
