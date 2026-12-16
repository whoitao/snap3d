import * as THREE from 'three'
import { validateBytes } from 'gltf-validator'
import { describe, expect, it } from 'vitest'

import {
  ANIMATION_LIMITS,
  animatedMaterialIds,
  animationDuration,
  cameraCutAt,
  cameraCutAtExact,
  collectAnimatedMeshIds,
  collectAnimatedNodeIds,
  createAnimationClip,
  createCameraCutClip,
  createDefaultScene,
  createDefaultSceneAnimation,
  downgradeSceneV3,
  exportSceneFile,
  exportSceneToGlb,
  findAnimationMotionConflicts,
  formatAnimationTime,
  groupAnimationTracks,
  normalizeSceneForRuntime,
  parseSceneV3,
  sampleAnimationTrack,
  sampleSceneAnimation,
  sceneAnimationSchema,
  sceneExportWarnings,
  snapAnimationTime,
  summarizeAnimationExport,
  type SceneAnimation,
  type Scene,
  type SceneNode,
  type SceneV3,
} from './index'
import { SCENE_V1_FULL } from './__fixtures__/scene-v1'

const MESH_ID = 'n_box0000001'
const GROUP_ID = 'n_group0000001'
const CAMERA_ID = 'cam_main0000000'
const SECOND_CAMERA_ID = 'cam_ortho000000'

function baseScene(): SceneV3 {
  const parsed = parseSceneV3(SCENE_V1_FULL)
  if (!parsed.success) throw new Error('fixture 无法升级到 v3')
  return structuredClone(parsed.data)
}

function sceneWithAnimation(animation: SceneAnimation): SceneV3 {
  const scene = baseScene()
  scene.animation = animation
  return scene
}

function validAnimation(): SceneAnimation {
  return {
    duration: 4,
    loop: true,
    tracks: [
      {
        nodeId: GROUP_ID,
        property: 'rotation',
        keyframes: [
          { time: 0, value: [0, 0, 0, 1] },
          { time: 2, value: [0, Math.SQRT1_2, 0, Math.SQRT1_2] },
          { time: 4, value: [0, 1, 0, 0] },
        ],
      },
      {
        nodeId: MESH_ID,
        property: 'position',
        keyframes: [
          { time: 0, value: [0, 0, 0] },
          { time: 2, value: [0, 1, 0], easing: 'easeIn' },
        ],
      },
    ],
    cameraCuts: [
      { time: 0, cameraId: CAMERA_ID },
      { time: 2, cameraId: SECOND_CAMERA_ID },
    ],
  }
}

describe('M5-1 · animation schema', () => {
  it('旧场景没有 animation 字段时保持逐字节稳定', () => {
    const scene = baseScene()
    expect(scene.animation).toBeUndefined()
    expect(JSON.stringify(normalizeSceneForRuntime(scene))).toBe(
      JSON.stringify(normalizeSceneForRuntime(baseScene())),
    )
    const roundTrip = parseSceneV3(scene)
    expect(roundTrip.success).toBe(true)
    if (roundTrip.success) expect(roundTrip.data.animation).toBeUndefined()
  })

  it('接受合法动画：旋转/位置/材质颜色/不透明度 + 相机切换', () => {
    const animation = validAnimation()
    animation.tracks.push(
      {
        nodeId: MESH_ID,
        property: 'material.color',
        keyframes: [
          { time: 0, value: [1, 1, 1] },
          { time: 1, value: [1, 0, 0] },
        ],
      },
      {
        nodeId: MESH_ID,
        property: 'material.opacity',
        keyframes: [{ time: 0, value: [1] }],
      },
    )
    const result = parseSceneV3(sceneWithAnimation(animation))
    expect(result.success).toBe(true)
  })

  it('拒绝空轨道、非递增时间、错误分量数', () => {
    const empty = validAnimation()
    empty.tracks[0]!.keyframes = []
    expect(sceneAnimationSchema.safeParse(empty).success).toBe(false)

    const unordered = validAnimation()
    unordered.tracks[1]!.keyframes = [
      { time: 2, value: [0, 0, 0] },
      { time: 1, value: [1, 1, 1] },
    ]
    expect(sceneAnimationSchema.safeParse(unordered).success).toBe(false)

    const duplicateTime = validAnimation()
    duplicateTime.tracks[1]!.keyframes = [
      { time: 1, value: [0, 0, 0] },
      { time: 1, value: [1, 1, 1] },
    ]
    expect(sceneAnimationSchema.safeParse(duplicateTime).success).toBe(false)

    const badComponents = validAnimation()
    badComponents.tracks[1]!.keyframes = [{ time: 0, value: [0, 1] }]
    expect(sceneAnimationSchema.safeParse(badComponents).success).toBe(false)

    const badEasing = validAnimation()
    badEasing.tracks[1]!.keyframes = [{ time: 0, value: [0, 0, 0], easing: 'bounce' as never }]
    expect(sceneAnimationSchema.safeParse(badEasing).success).toBe(false)
  })

  it('拒绝非法时长与超出时长的关键帧', () => {
    expect(sceneAnimationSchema.safeParse({ duration: 0.05, loop: true, tracks: [] }).success).toBe(
      false,
    )
    expect(
      sceneAnimationSchema.safeParse({
        duration: ANIMATION_LIMITS.maxDuration + 1,
        loop: true,
        tracks: [],
      }).success,
    ).toBe(false)

    const overtime = validAnimation()
    overtime.tracks[1]!.keyframes = [{ time: 10, value: [0, 0, 0] }]
    expect(sceneAnimationSchema.safeParse(overtime).success).toBe(false)
  })

  it('拒绝同一节点同一属性重复轨道', () => {
    const animation = validAnimation()
    animation.tracks.push({ ...animation.tracks[1]! })
    expect(sceneAnimationSchema.safeParse(animation).success).toBe(false)
  })

  it('拒绝引用不存在的节点/相机，以及材质轨道挂在非网格上', () => {
    const unknownNode = validAnimation()
    unknownNode.tracks[1]!.nodeId = 'n_missing00001'
    expect(parseSceneV3(sceneWithAnimation(unknownNode)).success).toBe(false)

    const unknownCamera = validAnimation()
    unknownCamera.cameraCuts = [{ time: 0, cameraId: 'cam_missing0000' }]
    expect(parseSceneV3(sceneWithAnimation(unknownCamera)).success).toBe(false)

    const materialOnGroup = validAnimation()
    materialOnGroup.tracks.push({
      nodeId: GROUP_ID,
      property: 'material.color',
      keyframes: [{ time: 0, value: [1, 1, 1] }],
    })
    expect(parseSceneV3(sceneWithAnimation(materialOnGroup)).success).toBe(false)
  })

  it('相机切换时间必须严格递增', () => {
    const duplicated = validAnimation()
    duplicated.cameraCuts = [
      { time: 1, cameraId: CAMERA_ID },
      { time: 1, cameraId: SECOND_CAMERA_ID },
    ]
    expect(sceneAnimationSchema.safeParse(duplicated).success).toBe(false)
  })

  it('带动画的 v3 场景降级到 v2 会返回 blocker', () => {
    const downgraded = downgradeSceneV3(sceneWithAnimation(validAnimation()))
    expect(downgraded.ok).toBe(false)
    if (!downgraded.ok) {
      expect(downgraded.blockers.some((blocker) => blocker.feature === 'animation')).toBe(true)
    }
  })

  it('默认动画为空轨道、循环、5 秒', () => {
    expect(createDefaultSceneAnimation()).toEqual({ duration: 5, loop: true, tracks: [] })
    expect(animationDuration({ duration: 0.01, loop: true, tracks: [] })).toBe(
      ANIMATION_LIMITS.minDuration,
    )
  })
})

describe('M5-3 · 采样器', () => {
  it('线性插值与末帧保持', () => {
    const track = {
      nodeId: MESH_ID,
      property: 'position' as const,
      keyframes: [
        { time: 0, value: [0, 0, 0] },
        { time: 2, value: [2, 2, 2] },
      ],
    }
    expect(sampleAnimationTrack(track, 1, 4, true)).toEqual([1, 1, 1])
    expect(sampleAnimationTrack(track, 3, 4, true)).toEqual([2, 2, 2])
    expect(sampleAnimationTrack(track, -1, 4, false)).toEqual([0, 0, 0])
  })

  it('easeIn 曲线在中间点低于线性', () => {
    const track = {
      nodeId: MESH_ID,
      property: 'position' as const,
      keyframes: [
        { time: 0, value: [0, 0, 0] },
        { time: 2, value: [2, 0, 0], easing: 'easeIn' as const },
      ],
    }
    const [value] = sampleAnimationTrack(track, 1, 4, true)
    expect(value).toBeCloseTo(0.5, 6)
    expect(value).toBeLessThan(1)
  })

  it('旋转使用四元数 slerp，保持单位长度', () => {
    const track = validAnimation().tracks[0]!
    const value = sampleAnimationTrack(track, 1, 4, true)
    expect(value).toHaveLength(4)
    const length = Math.hypot(...value)
    expect(length).toBeCloseTo(1, 6)
    const expected = new THREE.Quaternion(0, Math.SQRT1_2, 0, Math.SQRT1_2)
    // 90° 旋转的半程为 45°，即 y = sin(22.5°)。
    expect(value[1]).toBeCloseTo(Math.sin(Math.PI / 8), 5)
    expect(value[1]).toBeLessThan(expected.y)
  })

  it('loop 回绕与 loop=false 夹取', () => {
    const animation: SceneAnimation = {
      duration: 2,
      loop: true,
      tracks: [
        {
          nodeId: MESH_ID,
          property: 'scale',
          keyframes: [
            { time: 0, value: [1, 1, 1] },
            { time: 2, value: [3, 3, 3] },
          ],
        },
      ],
    }
    const wrapped = sampleSceneAnimation(animation, 2.5, true)
    expect(wrapped.get(MESH_ID)?.scale?.[0]).toBeCloseTo(1.5, 5)

    const clamped = sampleSceneAnimation(animation, 2.5, false)
    expect(clamped.get(MESH_ID)?.scale).toEqual([3, 3, 3])
  })

  it('只返回有轨道的节点，材质不透明度夹取到 0–1', () => {
    const samples = sampleSceneAnimation(
      {
        duration: 2,
        loop: false,
        tracks: [
          {
            nodeId: MESH_ID,
            property: 'material.opacity',
            keyframes: [
              { time: 0, value: [0] },
              { time: 2, value: [1.4] },
            ],
          },
        ],
      },
      2,
      false,
    )
    expect(samples.size).toBe(1)
    expect(samples.get(MESH_ID)?.opacity).toBe(1)
    expect(samples.get(GROUP_ID)).toBeUndefined()
  })

  it('相机切换：切换点前沿用活动相机，切换后使用新相机', () => {
    const animation = validAnimation()
    expect(cameraCutAt(animation, 1)).toBe(CAMERA_ID)
    expect(cameraCutAt(animation, 2.5)).toBe(SECOND_CAMERA_ID)
    expect(cameraCutAt({ ...animation, cameraCuts: [{ time: 1, cameraId: CAMERA_ID }] }, 0)).toBe(
      null,
    )
    expect(cameraCutAtExact(animation, 2)?.cameraId).toBe(SECOND_CAMERA_ID)
    expect(cameraCutAtExact(animation, 2.4)).toBeNull()
  })
})

describe('M5-3/M5-4 · 动画影响范围与导出', () => {
  it('动画网格包含节点自身与后代，材质动画单独统计', () => {
    const scene = sceneWithAnimation(validAnimation())
    const meshes = collectAnimatedMeshIds(scene.nodes as unknown as SceneNode[], scene.animation)
    expect(meshes.has(MESH_ID)).toBe(true)
    expect(collectAnimatedNodeIds(scene.animation)).toEqual(new Set([GROUP_ID, MESH_ID]))

    const withMaterial = validAnimation()
    withMaterial.tracks.push({
      nodeId: MESH_ID,
      property: 'material.opacity',
      keyframes: [{ time: 0, value: [1] }],
    })
    scene.animation = withMaterial
    expect(animatedMaterialIds(scene as unknown as Scene, scene.animation).size).toBe(1)
  })

  it('motion 与关键帧同节点时以关键帧为准并可检测', () => {
    const scene = sceneWithAnimation(validAnimation())
    const target = scene.nodes.find((node) => node.id === GROUP_ID)
    if (!target || target.type !== 'group') throw new Error('fixture 缺少 group')
    ;(target as { motion?: unknown }).motion = {
      type: 'spin',
      axis: 'y',
      rpm: 30,
      phaseDeg: 0,
      pivot: 'origin',
    }
    expect(
      findAnimationMotionConflicts(scene.nodes as unknown as SceneNode[], scene.animation),
    ).toEqual([GROUP_ID])
  })

  it('createAnimationClip：变换通道进 clip，材质通道计数提示', () => {
    const animation = validAnimation()
    animation.tracks.push({
      nodeId: MESH_ID,
      property: 'material.color',
      keyframes: [{ time: 0, value: [1, 1, 1] }],
    })
    const rotationObject = new THREE.Object3D()
    const positionObject = new THREE.Object3D()
    const objects = new Map<string, THREE.Object3D>([
      [GROUP_ID, rotationObject],
      [MESH_ID, positionObject],
    ])
    const result = createAnimationClip(animation, objects)
    expect(result.materialTrackCount).toBe(1)
    expect(result.missingObjectIds).toEqual([])
    expect(result.clip?.duration).toBe(4)
    expect(result.clip?.tracks.map((track) => track.name)).toEqual([
      `${rotationObject.uuid}.quaternion`,
      `${positionObject.uuid}.position`,
    ])
  })

  it('createAnimationClip：缺失对象被记录，不生成空 clip', () => {
    const animation: SceneAnimation = {
      duration: 2,
      loop: true,
      tracks: [
        {
          nodeId: 'n_missing00001',
          property: 'position',
          keyframes: [{ time: 0, value: [0, 0, 0] }],
        },
      ],
    }
    const result = createAnimationClip(animation, new Map())
    expect(result.clip).toBeNull()
    expect(result.missingObjectIds).toEqual(['n_missing00001'])
  })

  it('createCameraCutClip：烘焙离散相机位姿并补首尾保持帧', () => {
    const animation = validAnimation()
    const cameraA = new THREE.PerspectiveCamera(50, 1, 0.1, 200)
    cameraA.position.set(0, 1, 5)
    const cameraB = new THREE.PerspectiveCamera(60, 1, 0.1, 200)
    cameraB.position.set(5, 2, 0)
    const scene = sceneWithAnimation(animation)
    const cameraNodes = new Map(
      scene.nodes
        .filter((node): node is Extract<typeof node, { type: 'camera' }> => node.type === 'camera')
        .map((node) => [node.id, node]),
    )
    const result = createCameraCutClip(
      animation,
      new Map<string, THREE.Object3D>([
        [CAMERA_ID, cameraA],
        [SECOND_CAMERA_ID, cameraB],
      ]),
      cameraNodes,
    )
    expect(result.missingCameraIds).toEqual([])
    expect(result.camera).not.toBeNull()
    expect(result.clip?.tracks).toHaveLength(2)
    const positionTrack = result.clip?.tracks[0] as THREE.VectorKeyframeTrack
    expect(Array.from(positionTrack.times)).toEqual([0, 2, 4])
    expect(positionTrack.getInterpolation()).toBe(THREE.InterpolateDiscrete)
  })

  it('导出统计与轨道分组', () => {
    const animation = validAnimation()
    animation.tracks.push({
      nodeId: MESH_ID,
      property: 'material.opacity',
      keyframes: [{ time: 0, value: [1] }],
    })
    expect(summarizeAnimationExport(animation)).toEqual({
      transformTracks: 2,
      materialTracks: 1,
      cameraCuts: 2,
    })
    expect(summarizeAnimationExport(undefined)).toEqual({
      transformTracks: 0,
      materialTracks: 0,
      cameraCuts: 0,
    })
    expect(groupAnimationTracks(animation).get(MESH_ID)).toHaveLength(2)
  })

  it('时间格式化与 1/30 吸附', () => {
    expect(snapAnimationTime(0.041, true)).toBeCloseTo(1 / 30, 6)
    expect(snapAnimationTime(0.041, false)).toBeCloseTo(0.041, 6)
    expect(snapAnimationTime(-1, true)).toBe(0)
    expect(formatAnimationTime(65.5)).toBe('1:05.50')
    expect(formatAnimationTime(Number.NaN)).toBe('0:00.00')
  })
})

interface GlbJson {
  animations?: Array<{ name?: string; channels?: unknown[] }>
  nodes?: Array<{ name?: string }>
}

function readGlbJson(glb: Uint8Array): GlbJson {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
  const chunkLength = view.getUint32(12, true)
  const chunk = glb.slice(20, 20 + chunkLength)
  return JSON.parse(new TextDecoder().decode(chunk)) as GlbJson
}

describe('M5-4 · 导出集成', () => {
  function animatedExportScene(): { scene: Scene; cameraId: string } {
    const scene = createDefaultScene({ projectType: 'generic' })
    const cameraNode = scene.nodes.find((node) => node.type === 'camera')
    if (!cameraNode || cameraNode.type !== 'camera') throw new Error('默认场景缺少相机')
    scene.animation = {
      duration: 4,
      loop: true,
      tracks: [
        {
          nodeId: cameraNode.id,
          property: 'position',
          keyframes: [
            { time: 0, value: [0, 1, 5] },
            { time: 4, value: [4, 2, 5] },
          ],
        },
      ],
      cameraCuts: [{ time: 0, cameraId: cameraNode.id }],
    }
    return { scene, cameraId: cameraNode.id }
  }

  it('GLB 写入动画与相机序列，并通过 gltf-validator', async () => {
    const { scene } = animatedExportScene()
    const glb = await exportSceneToGlb(scene)
    const json = readGlbJson(glb)

    expect(json.animations).toHaveLength(2)
    expect(json.animations?.map((animation) => animation.name)).toEqual([
      'Snap3D',
      'Snap3D Camera Cuts',
    ])
    expect(json.nodes?.some((node) => node.name === 'Snap3D Camera Sequence')).toBe(true)

    const report = await validateBytes(glb, { maxIssues: 100, ignoredIssues: [] })
    expect(report.issues.numErrors).toBe(0)
  })

  it('includeAnimation=false 时不写动画', async () => {
    const { scene } = animatedExportScene()
    const glb = await exportSceneToGlb(scene, { includeAnimation: false })
    expect(readGlbJson(glb).animations).toBeUndefined()
  })

  it('USDZ 导出为 zip 容器，并在预检中标注动画不支持', async () => {
    const { scene } = animatedExportScene()
    const result = await exportSceneFile(scene, { format: 'usdz' })
    expect(result.mimeType).toBe('model/vnd.usdz+zip')
    expect(result.extension).toBe('usdz')
    // zip 本地文件头：PK\x03\x04
    expect(Array.from(result.data.slice(0, 2))).toEqual([0x50, 0x4b])
    expect(result.warnings).toContain('usdz_animation_not_supported')
    expect(result.warnings).toContain('camera_cuts_baked')
  })

  it('GLB 预检列出材质动画与动效预设丢失', () => {
    const { scene, cameraId } = animatedExportScene()
    scene.animation?.tracks.push({
      nodeId: cameraId,
      property: 'material.color',
      keyframes: [{ time: 0, value: [1, 1, 1] }],
    })
    const warnings = sceneExportWarnings(scene, 'glb')
    expect(warnings).toContain('camera_cuts_baked')
    expect(warnings).toContain('material_animation_not_exported')
  })
})
