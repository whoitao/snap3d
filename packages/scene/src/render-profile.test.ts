import { DEFAULT_ENVIRONMENT_CONFIG, type EnvironmentConfig } from '@snap3d/shared'
import { describe, expect, it } from 'vitest'

import {
  DEFAULT_RENDER_PROFILE,
  RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
  RENDER_PROFILE_MAX_LIGHTS,
  RENDER_PROFILE_SHADOW_BIAS,
  RENDER_PROFILE_SHADOW_NORMAL_BIAS,
  applyBackgroundIntensity,
  createDefaultScene,
  createDefaultSceneRendering,
  mapRenderProfileToGltf,
  normalizePostProcessing,
  resolveRenderProfile,
  sceneRenderingFromProfile,
  type LightSceneNode,
  type Scene,
} from './index'

function environmentPreset(
  overrides: Partial<EnvironmentConfig> = {},
  key = 'studio.soft',
): { key: string; config: EnvironmentConfig } {
  return {
    key,
    config: { ...DEFAULT_ENVIRONMENT_CONFIG, ...overrides },
  }
}

function lightNode(
  id: string,
  kind: LightSceneNode['light']['kind'],
  intensity: number,
): LightSceneNode {
  return {
    id,
    type: 'light',
    name: id,
    parentId: null,
    transform: { position: [0, 1, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    visible: true,
    locked: false,
    light: { kind, color: '#ffffff', intensity, target: [0, 0, 0], castShadow: false },
  }
}

function sceneWithRendering(scene: Scene, rendering: unknown): Scene {
  return { ...scene, rendering: rendering as Scene['rendering'] }
}

function baseScene(): Scene {
  return createDefaultScene({ projectType: 'generic', now: new Date('2026-01-01T00:00:00Z') })
}

describe('RenderProfile 默认值', () => {
  it('默认场景解析出与 A1 rendering 一致的默认 profile', () => {
    const scene = baseScene()
    const profile = resolveRenderProfile(scene)

    expect(profile.version).toBe(1)
    expect(profile.warnings).toEqual([])

    expect(profile.camera).toEqual({
      projection: 'perspective',
      fov: 35,
      near: 0.1,
      far: 200,
      zoom: 1,
      position: [2.4, 1.6, 3.2],
      target: [0, 0.9, 0],
    })
    expect(profile.background).toEqual({
      type: 'color',
      color: '#0d1420',
      from: '#0d1420',
      to: '#1c2a3a',
      intensity: 1,
    })
    expect(profile.environment).toEqual({
      presetKey: 'studio.soft',
      presetFound: false,
      environmentMap: null,
      environmentMapUrl: null,
      environmentIntensity: 1,
      exposure: 1,
      toneMapping: 'ACESFilmic',
    })
    expect(profile.shadows).toEqual({
      enabled: true,
      mapSize: 1024,
      type: 'pcfsoft',
      radius: 1,
      bias: RENDER_PROFILE_SHADOW_BIAS,
      normalBias: RENDER_PROFILE_SHADOW_NORMAL_BIAS,
    })
    expect(profile.ground).toEqual({
      enabled: true,
      color: '#111a23',
      size: 200,
      roughness: 1,
      metalness: 0,
    })
    expect(profile.fog.enabled).toBe(false)
    expect(profile.postProcessing).toEqual({
      version: 1,
      enabled: false,
      quality: 'medium',
      effects: [],
    })
    expect(profile.lights).toHaveLength(2)
    expect(profile.lights.map((light) => light.id)).toEqual(['env:0', 'env:1'])
  })

  it('同一输入两次序列化逐字节一致，且不修改入参', () => {
    const scene = baseScene()
    const before = JSON.stringify(scene)

    const first = resolveRenderProfile(scene)
    const second = resolveRenderProfile(scene)

    expect(JSON.stringify(first)).toBe(JSON.stringify(second))
    expect(JSON.stringify(scene)).toBe(before)
  })

  it('DEFAULT_RENDER_PROFILE 自身可序列化且版本一致', () => {
    const clone = JSON.parse(
      JSON.stringify(DEFAULT_RENDER_PROFILE),
    ) as typeof DEFAULT_RENDER_PROFILE
    expect(clone.version).toBe(1)
    expect(clone.background.intensity).toBe(1)
    expect(clone.lights).toHaveLength(2)
  })
})

describe('background.intensity 调色实现', () => {
  it('intensity=1 原样返回，不改默认观感', () => {
    const background = {
      type: 'gradient' as const,
      color: '#0d1420',
      from: '#0d1420',
      to: '#1c2a3a',
    }
    expect(applyBackgroundIntensity(background, 1)).toEqual(background)
  })

  it('单色与渐变都按通道缩放并夹到 0–255', () => {
    expect(
      applyBackgroundIntensity(
        { type: 'color', color: '#0d1420', from: '#0d1420', to: '#1c2a3a' },
        0.5,
      ),
    ).toEqual({ type: 'color', color: '#070a10', from: '#070a10', to: '#0e151d' })

    expect(
      applyBackgroundIntensity(
        { type: 'gradient', color: '#808080', from: '#808080', to: '#808080' },
        4,
      ),
    ).toEqual({ type: 'gradient', color: '#ffffff', from: '#ffffff', to: '#ffffff' })
  })

  it('非法 intensity 回退 1', () => {
    const background = {
      type: 'color' as const,
      color: '#0d1420',
      from: '#0d1420',
      to: '#1c2a3a',
    }
    expect(applyBackgroundIntensity(background, Number.NaN).color).toBe('#0d1420')
  })
})

describe('预设合并与旧数据补齐', () => {
  it('场景 rendering 缺失时由预设补齐 shadows/groundSize/fog/环境贴图', () => {
    const scene = { ...baseScene(), rendering: undefined } as unknown as Scene
    const preset = environmentPreset({
      ground: false,
      groundSize: 80,
      environmentMap: 'environments/studio.hdr',
      background: { ...DEFAULT_ENVIRONMENT_CONFIG.background, intensity: 1.5 },
      shadows: { enabled: false, mapSize: 2048 },
      fog: {
        enabled: true,
        type: 'exponential',
        color: '#101820',
        near: 1,
        far: 50,
        density: 0.1,
      },
      lights: [
        { kind: 'point', color: '#ffddaa', intensity: 3, position: [1, 2, 3], castShadow: true },
      ],
    })

    const profile = resolveRenderProfile(scene, { environments: [preset] })

    expect(profile.warnings.map((warning) => warning.code)).toContain('rendering_defaulted')
    expect(profile.shadows).toMatchObject({ enabled: false, mapSize: 2048 })
    expect(profile.ground).toMatchObject({ enabled: false, size: 80, color: '#111a23' })
    expect(profile.background.intensity).toBe(1.5)
    expect(profile.fog).toEqual({
      enabled: true,
      type: 'exponential',
      color: '#101820',
      near: 1,
      far: 50,
      density: 0.1,
    })
    expect(profile.environment.environmentMap).toBe('environments/studio.hdr')
    expect(profile.environment.presetFound).toBe(true)
    expect(profile.lights.map((light) => light.id)).toEqual(['env:0'])
    expect(profile.lights[0]?.kind).toBe('point')
  })

  it('场景 rendering 显式值优先于预设', () => {
    const scene = sceneWithRendering(baseScene(), {
      version: 1,
      shadows: { enabled: true, mapSize: 4096 },
      ground: { enabled: true, color: '#223344', size: 50 },
    })
    const preset = environmentPreset({
      ground: false,
      groundSize: 80,
      shadows: { enabled: false, mapSize: 512 },
    })

    const profile = resolveRenderProfile(scene, { environments: [preset] })

    expect(profile.shadows.mapSize).toBe(4096)
    expect(profile.ground).toMatchObject({ enabled: true, color: '#223344', size: 50 })
  })

  it('预设缺失时回退默认灯光并告警', () => {
    const profile = resolveRenderProfile(baseScene(), { environments: [] })

    expect(profile.warnings.map((warning) => warning.code)).toEqual(['preset_missing'])
    expect(profile.environment.presetFound).toBe(false)
    expect(profile.lights).toHaveLength(2)
  })
})

describe('非法值与边界样本', () => {
  it('0 盏灯不伪造灯光，产出 lights_empty', () => {
    const preset = environmentPreset({ lights: [] as unknown as EnvironmentConfig['lights'] })
    const profile = resolveRenderProfile(baseScene(), { environments: [preset] })

    expect(profile.lights).toEqual([])
    expect(profile.warnings.map((warning) => warning.code)).toContain('lights_empty')
  })

  it(`超过 ${RENDER_PROFILE_MAX_LIGHTS} 盏灯按 id 稳定截断并告警`, () => {
    const lights = Array.from({ length: 13 }, (_, index) => ({
      kind: 'ambient' as const,
      color: '#ffffff',
      intensity: 1,
      position: [0, index, 0] as [number, number, number],
      castShadow: false,
    }))
    const preset = environmentPreset({ lights: lights as EnvironmentConfig['lights'] })
    const profile = resolveRenderProfile(baseScene(), { environments: [preset] })

    expect(profile.lights).toHaveLength(RENDER_PROFILE_MAX_LIGHTS)
    expect(profile.warnings.map((warning) => warning.code)).toContain('lights_truncated')
  })

  it('地面尺寸 0 回退 200 m 并告警', () => {
    const scene = sceneWithRendering(baseScene(), {
      version: 1,
      shadows: { enabled: true, mapSize: 1024 },
      ground: { enabled: true, color: '#111a23', size: 0 },
    })
    const profile = resolveRenderProfile(scene)

    expect(profile.ground.size).toBe(200)
    expect(profile.warnings.map((warning) => warning.code)).toContain('ground_size_invalid')
  })

  it('曝光越界收敛到 0.1–5 并告警', () => {
    const high = { ...baseScene(), environment: { ...baseScene().environment, exposure: 9 } }
    const highProfile = resolveRenderProfile(high)
    expect(highProfile.environment.exposure).toBe(5)
    expect(highProfile.warnings.map((warning) => warning.code)).toContain('exposure_clamped')

    const low = { ...baseScene(), environment: { ...baseScene().environment, exposure: 0.01 } }
    expect(resolveRenderProfile(low).environment.exposure).toBe(0.1)
  })

  it('色调映射非法回退 ACESFilmic 并告警', () => {
    const scene = {
      ...baseScene(),
      environment: { ...baseScene().environment, toneMapping: 'Foo' as never },
    }
    const profile = resolveRenderProfile(scene)

    expect(profile.environment.toneMapping).toBe('ACESFilmic')
    expect(profile.warnings.map((warning) => warning.code)).toContain('tone_mapping_invalid')
  })

  it('缺少相机时回退默认相机并告警', () => {
    const base = baseScene()
    const scene: Scene = {
      ...base,
      nodes: base.nodes.filter((node) => node.type !== 'camera'),
      editor: { ...base.editor, activeCameraId: null },
    }
    const profile = resolveRenderProfile(scene)

    expect(profile.camera).toEqual(DEFAULT_RENDER_PROFILE.camera)
    expect(profile.warnings.map((warning) => warning.code)).toContain('camera_invalid')
  })
})

describe('与 A1 rendering 的双向一致性', () => {
  it('默认 profile 写回 SceneRendering 等于 A1 默认值', () => {
    const profile = resolveRenderProfile(baseScene())
    expect(sceneRenderingFromProfile(profile)).toEqual(createDefaultSceneRendering())
  })

  it('自定义 rendering 经 profile 往返不丢字段', () => {
    const rendering = {
      version: 1 as const,
      shadows: { enabled: false, mapSize: 2048 as const },
      ground: { enabled: false, color: '#223344', size: 50 },
    }
    const scene = sceneWithRendering(baseScene(), rendering)
    const profile = resolveRenderProfile(scene)

    expect(sceneRenderingFromProfile(profile)).toEqual(rendering)
  })
})

describe('GLB 降级映射', () => {
  it('半球光降级为天空/地面两盏方向光，各 50% 强度', () => {
    const profile = resolveRenderProfile(baseScene())
    const mapping = mapRenderProfileToGltf(profile)
    const hemisphere = mapping.lights.find((item) => item.sourceKind === 'hemisphere')

    expect(hemisphere?.strategy).toBe('split-directional')
    expect(hemisphere?.lights).toHaveLength(2)
    expect(hemisphere?.lights[0]).toMatchObject({
      kind: 'directional',
      color: '#ffffff',
      intensity: 0.4,
      position: [0, 1, 0],
    })
    expect(hemisphere?.lights[1]).toMatchObject({
      kind: 'directional',
      color: RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
      intensity: 0.4,
      position: [0, -1, 0],
    })
    expect(hemisphere?.note).toContain('半球光')
  })

  it('环境光降级为 ±X/±Y/±Z 六盏方向光，强度之和不变', () => {
    const scene = baseScene()
    const ambient = lightNode('n_ambient00001', 'ambient', 0.6)
    const withAmbient: Scene = { ...scene, nodes: [...scene.nodes, ambient] }

    const profile = resolveRenderProfile(withAmbient)
    const mapping = mapRenderProfileToGltf(profile)
    const split = mapping.lights.find((item) => item.sourceId === ambient.id)

    expect(split?.strategy).toBe('split-directional')
    expect(split?.lights).toHaveLength(6)
    const total = split!.lights.reduce((sum, light) => sum + light.intensity, 0)
    expect(total).toBeCloseTo(0.6, 6)
  })

  it('方向光/点光/聚光原样映射', () => {
    const scene = baseScene()
    const nodes: Scene['nodes'] = [
      ...scene.nodes,
      lightNode('n_direct000001', 'directional', 2),
      lightNode('n_point0000001', 'point', 1.5),
      lightNode('n_spot00000001', 'spot', 1.2),
    ]
    const profile = resolveRenderProfile({ ...scene, nodes })
    const mapping = mapRenderProfileToGltf(profile)

    const direct = mapping.lights.find((item) => item.sourceId === 'n_direct000001')
    const point = mapping.lights.find((item) => item.sourceId === 'n_point0000001')
    const spot = mapping.lights.find((item) => item.sourceId === 'n_spot00000001')

    expect(direct?.strategy).toBe('direct')
    expect(direct?.lights[0]?.kind).toBe('directional')
    expect(point?.lights[0]?.kind).toBe('point')
    expect(spot?.lights[0]?.kind).toBe('spot')
  })

  it('正交相机按 target 处垂直视野换算透视 FOV', () => {
    const base = baseScene()
    const nodes = base.nodes.map((node) =>
      node.type === 'camera'
        ? {
            ...node,
            transform: {
              ...node.transform,
              position: [0, 0, 10] as [number, number, number],
            },
            camera: {
              ...node.camera,
              kind: 'orthographic' as const,
              zoom: 4,
              target: [0, 0, 0] as [number, number, number],
            },
          }
        : node,
    )
    const profile = resolveRenderProfile({ ...base, nodes })
    const mapping = mapRenderProfileToGltf(profile)

    expect(profile.camera.projection).toBe('orthographic')
    expect(profile.camera.zoom).toBe(4)
    expect(mapping.camera.projection).toBe('perspective')
    expect(mapping.camera.sourceProjection).toBe('orthographic')
    expect(mapping.camera.fov).toBeCloseTo(2.8642, 3)
    expect(mapping.camera.note).toContain('正交')
  })

  it('背景/雾/色调映射/曝光/阴影/地面/后处理明确标记为不导出', () => {
    const mapping = mapRenderProfileToGltf(resolveRenderProfile(baseScene()))
    expect(mapping.omitted).toEqual([
      'background',
      'fog',
      'toneMapping',
      'exposure',
      'shadows',
      'ground',
      'postProcessing',
      'environmentMap',
      'environmentIntensity',
      'lightLinks',
    ])
    expect(mapping.notes.length).toBeGreaterThan(0)
  })
})

describe('灯光排序稳定性', () => {
  it('场景灯节点输入顺序不同，profile 输出逐字节一致', () => {
    const scene = baseScene()
    const a = lightNode('n_aaa0000001', 'directional', 1)
    const z = lightNode('n_zzz0000001', 'directional', 1)

    const first = resolveRenderProfile({ ...scene, nodes: [...scene.nodes, a, z] })
    const second = resolveRenderProfile({ ...scene, nodes: [...scene.nodes, z, a] })

    expect(JSON.stringify(first)).toBe(JSON.stringify(second))
    const sceneLightIds = first.lights
      .filter((light) => light.source === 'scene')
      .map((light) => light.id)
    expect(sceneLightIds).toEqual(['n_aaa0000001', 'n_zzz0000001'])
  })
})

describe('D10/D11 渲染覆盖项', () => {
  it('白名单 HDRI 键解析为 /hdri URL，环境强度与阴影覆盖生效', () => {
    const preset = environmentPreset({ environmentMap: 'studio', environmentIntensity: 1.5 })
    const profile = resolveRenderProfile(
      baseScene(),
      { environments: [preset] },
      {
        environmentIntensity: 2,
        shadows: { type: 'vsm', radius: 3 },
      },
    )

    expect(profile.environment.environmentMap).toBe('studio')
    expect(profile.environment.environmentMapUrl).toBe('/hdri/studio.hdr')
    expect(profile.environment.environmentIntensity).toBe(2)
    expect(profile.shadows.type).toBe('vsm')
    expect(profile.shadows.radius).toBe(3)
    expect(profile.warnings.map((warning) => warning.code)).not.toContain('environment_map_invalid')
  })

  it('非法 HDRI 与越界强度回退并告警', () => {
    const preset = environmentPreset({ environmentMap: 'https://evil.example/x.hdr' })
    const profile = resolveRenderProfile(
      baseScene(),
      { environments: [preset] },
      { environmentIntensity: 9 },
    )

    expect(profile.environment.environmentMapUrl).toBeNull()
    expect(profile.environment.environmentIntensity).toBe(4)
    expect(profile.warnings.map((warning) => warning.code)).toEqual(
      expect.arrayContaining(['environment_map_invalid', 'environment_intensity_clamped']),
    )
  })

  it('后处理覆盖项归一化：固定顺序、丢弃未知类型、夹紧参数', () => {
    const profile = resolveRenderProfile(
      baseScene(),
      {},
      {
        postProcessing: {
          enabled: true,
          quality: 'high',
          effects: [
            { type: 'smaa', enabled: true },
            { type: 'unknown', enabled: true },
            { type: 'bloom', enabled: true, intensity: 99, luminanceThreshold: -1 },
            { type: 'bloom', enabled: false },
          ],
        },
      },
    )

    expect(profile.postProcessing.enabled).toBe(true)
    expect(profile.postProcessing.quality).toBe('high')
    expect(profile.postProcessing.effects.map((effect) => effect.type)).toEqual(['bloom', 'smaa'])
    expect(profile.postProcessing.effects[0]).toEqual({
      type: 'bloom',
      enabled: true,
      intensity: 10,
      luminanceThreshold: 0,
      luminanceSmoothing: 0.1,
    })
  })

  it('非法后处理配置回退为关闭并告警', () => {
    const profile = resolveRenderProfile(baseScene(), {}, { postProcessing: 'on' })
    expect(profile.postProcessing.enabled).toBe(false)
    expect(profile.warnings.map((warning) => warning.code)).toContain('post_processing_invalid')
  })

  it('normalizePostProcessing 对空值稳定返回默认配置', () => {
    expect(normalizePostProcessing(undefined)).toEqual({
      version: 1,
      enabled: false,
      quality: 'medium',
      effects: [],
    })
  })
})
