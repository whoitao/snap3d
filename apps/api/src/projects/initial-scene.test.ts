import type { ProjectTypeView } from '@snap3d/shared'
import { describe, expect, it } from 'vitest'

import { createInitialProjectScene } from './initial-scene'
import { validateSceneForType } from './scene-guard'

/** 教育教学类型的最小 ProjectTypeView 夹具（与 seed 配置保持一致）。 */
const EDUCATION_TYPE = {
  id: '00000000-0000-0000-0000-0000000000e1',
  code: 'education',
  unit: 'cm',
  displayUnit: 'cm',
  gridSize: 0.1,
  config: {
    assetCategories: [],
    materialKeys: [],
    environmentKeys: [],
    defaultCamera: { position: [1.5, 1.35, 1.9], target: [0, 0.62, 0], fov: 38 },
    exportDefaults: { format: 'glb', includeLights: true, includeCameras: true, unitScale: 0.01 },
    sceneLimits: { maxNodes: 400, maxTriangles: 200000, maxShadowLights: 6 },
  },
} as unknown as ProjectTypeView

function typeView(code: string): ProjectTypeView {
  return {
    ...EDUCATION_TYPE,
    code,
    config: {
      ...EDUCATION_TYPE.config,
      sceneLimits: { maxNodes: 500, maxTriangles: 300000, maxShadowLights: 8 },
    },
  } as unknown as ProjectTypeView
}

const meshNames = (scene: { nodes: Array<{ type: string; name?: string }> }) =>
  scene.nodes.filter((node) => node.type === 'mesh').map((node) => node.name)

describe('新建项目初始场景', () => {
  it('education 无数据库模板时回退到代码内置「地球自转」', () => {
    const scene = createInitialProjectScene(EDUCATION_TYPE)
    expect(scene.projectType).toBe('education')
    expect(meshNames(scene)).toContain('地球球体')
    expect(scene.animation?.tracks[0]?.nodeId).toBe('n_earthglobe1')

    const validated = validateSceneForType(
      scene as unknown as Record<string, unknown>,
      EDUCATION_TYPE,
      3,
    )
    expect(validated.ok).toBe(true)
  })

  it('education 优先使用后台默认模板场景', () => {
    const templateScene = {
      schemaVersion: 3,
      meta: {
        appVersion: 'test',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      projectType: 'education',
      units: 'm',
      environment: {
        environmentId: 'studio.soft',
        background: { type: 'color', color: '#0d1420', from: '#0d1420', to: '#1c2a3a' },
        exposure: 1,
        toneMapping: 'ACESFilmic',
        environmentIntensity: 1,
      },
      materials: {
        mat_default0000: {
          name: '默认灰',
          sourceMaterialId: null,
          baseColor: '#c9ced6',
          metalness: 0.1,
          roughness: 0.6,
          opacity: 1,
          emissive: '#000000',
          emissiveIntensity: 0,
          map: null,
          normalMap: null,
          roughnessMap: null,
          aoMap: null,
          metalnessMap: null,
          emissiveMap: null,
          alphaMap: null,
          mapRepeat: [1, 1],
          normalScale: [1, 1],
          flatShading: false,
          side: 'double',
          alphaTest: 0,
          envMapIntensity: 1,
        },
      },
      nodes: [
        {
          id: 'cam_main0000000',
          type: 'camera',
          name: '主相机',
          parentId: null,
          transform: { position: [1.5, 1.35, 1.9], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
          camera: { kind: 'perspective', fov: 38, near: 0.1, far: 200, target: [0, 0.62, 0] },
          visible: true,
          locked: false,
        },
        {
          id: 'n_marker000001',
          type: 'mesh',
          name: '后台模板标记',
          parentId: null,
          transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
          geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
          materialId: 'mat_default0000',
          visible: true,
          locked: false,
          castShadow: true,
          receiveShadow: true,
        },
      ],
      rendering: {
        version: 1,
        shadows: { enabled: true, mapSize: 1024, type: 'pcfsoft', radius: 1 },
        ground: { enabled: true, height: 0, color: '#1f2937', opacity: 0.35 },
        postProcessing: { version: 1, enabled: false, quality: 'medium', effects: [] },
      },
      editor: {
        activeCameraId: 'cam_main0000000',
        activeTool: 'translate',
        space: 'world',
        grid: true,
        snap: { translate: 0.01, rotate: 15, scale: 0.1 },
        bookmarks: [],
      },
    }

    const scene = createInitialProjectScene(EDUCATION_TYPE, { templateScene })
    expect(meshNames(scene)).toContain('后台模板标记')
    expect(meshNames(scene)).not.toContain('地球球体')
  })

  it.each(['generic', 'appliance', 'interior', 'industrial'])(
    '%s 仍保持空场景，不受教育模板影响',
    (code) => {
      const projectType = typeView(code)
      const scene = createInitialProjectScene(projectType)

      expect(scene.projectType).toBe(code)
      expect(scene.nodes.filter((node) => node.type === 'mesh')).toHaveLength(0)
      expect(scene.animation).toBeUndefined()

      const validated = validateSceneForType(
        scene as unknown as Record<string, unknown>,
        projectType,
        3,
      )
      expect(validated.ok).toBe(true)
    },
  )
})
