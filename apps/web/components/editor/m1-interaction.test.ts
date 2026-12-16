import {
  createDefaultScene,
  createIdentityTransform,
  createSceneId,
  getNode,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { useEditorStore } from './editor-store'
import { alignToActiveTransforms, distributeGapTransforms } from './align-distribute'
import { eligibleSelectionIds, isolationVisibleIds } from './selection-service'
import { boxSnapPoints, findSnap, type SnapCandidate } from './snap-targets'
import {
  captureTransformBasis,
  rotateTransforms,
  scaleTransforms,
  translateTransforms,
} from './transform-math'

function meshAt(
  id: string,
  materialId: string,
  x: number,
  options: { visible?: boolean } = {},
): SceneNode {
  return {
    id,
    type: 'mesh',
    name: id,
    parentId: null,
    transform: createIdentityTransform([x, 0, 0]),
    geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
    materialId,
    castShadow: false,
    receiveShadow: false,
    visible: options.visible ?? true,
    locked: false,
  }
}

function makeScene(): { scene: Scene; materialId: string; a: string; b: string; c: string } {
  const base = createDefaultScene({ projectType: 'interior' })
  const materialId = Object.keys(base.materials)[0]
  const a = createSceneId('n')
  const b = createSceneId('n')
  const c = createSceneId('n')
  return {
    scene: {
      ...base,
      nodes: [
        ...base.nodes,
        meshAt(a, materialId, 0),
        meshAt(b, materialId, 2),
        meshAt(c, materialId, 5),
      ],
    },
    materialId,
    a,
    b,
    c,
  }
}

describe('M1 模态变换事务', () => {
  it('一次交互只产生一条带标签的历史', () => {
    const { scene, a, b } = makeScene()
    useEditorStore.getState().init(scene)
    const before = useEditorStore.getState().past.length

    useEditorStore.getState().beginInteraction('editorToolTranslate')
    useEditorStore.getState().setTransform(a, createIdentityTransform([0.5, 0, 0]), {
      record: false,
    })
    useEditorStore.getState().setTransform(b, createIdentityTransform([2.5, 0, 0]), {
      record: false,
    })
    useEditorStore.getState().endInteraction()

    const state = useEditorStore.getState()
    expect(state.past.length).toBe(before + 1)
    expect(state.past[state.past.length - 1].label).toBe('editorToolTranslate')
  })

  it('取消交互恢复事务前场景且不写历史', () => {
    const { scene, a } = makeScene()
    useEditorStore.getState().init(scene)
    const before = useEditorStore.getState().past.length

    useEditorStore.getState().beginInteraction('editorToolTranslate')
    useEditorStore.getState().setTransform(a, createIdentityTransform([3, 0, 0]), {
      record: false,
    })
    useEditorStore.getState().cancelInteraction()

    expect(useEditorStore.getState().past.length).toBe(before)
    expect(getNode(useEditorStore.getState().scene!, a)?.transform.position).toEqual([0, 0, 0])
  })

  it('多选保持相对位置：共同平移同一世界位移', () => {
    const { scene, a, b } = makeScene()
    useEditorStore.getState().init(scene)
    const basis = captureTransformBasis(scene, [a, b])
    const items = translateTransforms(basis, 'x', 1.5)
    const byId = new Map(items.map((item) => [item.id, item.transform]))
    expect(byId.get(a)?.position[0]).toBeCloseTo(1.5)
    expect(byId.get(b)?.position[0]).toBeCloseTo(3.5)
    expect((byId.get(b)?.position[0] ?? 0) - (byId.get(a)?.position[0] ?? 0)).toBeCloseTo(2)
  })

  it('旋转/缩放以选择包围盒中心为枢轴', () => {
    const { scene, a, b } = makeScene()
    const basis = captureTransformBasis(scene, [a, b])
    const rotated = new Map(
      rotateTransforms(basis, new THREE.Vector3(0, 1, 0), Math.PI / 2).map((item) => [
        item.id,
        item.transform,
      ]),
    )
    // 两个盒子绕中心 (1,0,0) 旋转 90°：x=0 的盒子到 (1,0,1) 附近。
    expect(rotated.get(a)?.position[0]).toBeCloseTo(1)
    expect(rotated.get(a)?.position[2]).toBeCloseTo(1)

    const scaled = new Map(scaleTransforms(basis, 'x', 2).map((item) => [item.id, item.transform]))
    expect(scaled.get(a)?.position[0]).toBeCloseTo(-1)
    expect(scaled.get(b)?.position[0]).toBeCloseTo(3)
  })
})

describe('M3-7 枢轴/坐标系/比例编辑', () => {
  it('individual 模式多选各自中心缩放', () => {
    const { scene, a, b } = makeScene()
    const basis = captureTransformBasis(scene, [a, b], { pivotMode: 'individual' })
    const scaled = new Map(scaleTransforms(basis, 'x', 2).map((item) => [item.id, item.transform]))
    expect(scaled.get(a)?.position[0]).toBeCloseTo(0)
    expect(scaled.get(b)?.position[0]).toBeCloseTo(2)
    expect(scaled.get(a)?.scale[0]).toBeCloseTo(2)
    expect(scaled.get(b)?.scale[0]).toBeCloseTo(2)
  })

  it('cursor/active 模式使用 3D 光标或活动对象中心', () => {
    const { scene, a, b } = makeScene()
    const cursor = captureTransformBasis(scene, [a, b], {
      pivotMode: 'cursor',
      cursor: [1, 0, 0],
    })
    const rotated = new Map(
      rotateTransforms(cursor, new THREE.Vector3(0, 1, 0), Math.PI / 2).map((item) => [
        item.id,
        item.transform,
      ]),
    )
    expect(rotated.get(a)?.position[0]).toBeCloseTo(1)
    expect(rotated.get(a)?.position[2]).toBeCloseTo(1)

    const active = captureTransformBasis(scene, [a, b], {
      pivotMode: 'active',
      activeId: b,
    })
    expect(active.pivot.x).toBeCloseTo(2)
  })

  it('local 坐标系让轴随对象旋转', () => {
    const { scene, a } = makeScene()
    const rotatedScene = {
      ...scene,
      nodes: scene.nodes.map((node) =>
        node.id === a
          ? {
              ...node,
              transform: {
                ...node.transform,
                rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] as [number, number, number, number],
              },
            }
          : node,
      ),
    }
    const basis = captureTransformBasis(rotatedScene, [a], { orientation: 'local' })
    const moved = translateTransforms(basis, 'x', 1)[0]!.transform
    expect(moved.position[0]).toBeCloseTo(0)
    expect(moved.position[2]).toBeCloseTo(-1)
  })
})

describe('M1 历史跳转', () => {
  it('jumpToHistory 恢复目标步骤并保留重做快照', () => {
    const { scene, a } = makeScene()
    useEditorStore.getState().init(scene)
    useEditorStore.getState().setTransform(a, createIdentityTransform([1, 0, 0]))
    useEditorStore.getState().setTransform(a, createIdentityTransform([2, 0, 0]))
    expect(useEditorStore.getState().past.length).toBe(2)

    useEditorStore.getState().jumpToHistory(0)
    expect(getNode(useEditorStore.getState().scene!, a)?.transform.position).toEqual([0, 0, 0])
    expect(useEditorStore.getState().future.length).toBeGreaterThan(0)

    useEditorStore.getState().redo()
    expect(getNode(useEditorStore.getState().scene!, a)?.transform.position).toEqual([1, 0, 0])
  })
})

describe('M1 编辑器状态持久化', () => {
  it('init 从 scene.editor 恢复工具、坐标系与网格开关', () => {
    const { scene } = makeScene()
    useEditorStore.getState().init({
      ...scene,
      editor: { ...scene.editor, activeTool: 'rotate', space: 'local', grid: false },
    })
    const state = useEditorStore.getState()
    expect(state.tool).toBe('rotate')
    expect(state.space).toBe('local')
    expect(state.gridVisible).toBe(false)
  })
})

describe('M1 编辑器状态不进入撤销', () => {
  it('撤销场景改动后仍保留最新工具/空间/网格偏好', () => {
    const { scene, a } = makeScene()
    useEditorStore.getState().init(scene)
    useEditorStore.getState().setTool('rotate')
    useEditorStore.getState().setSpace('local')
    useEditorStore.getState().toggleGrid()
    useEditorStore.getState().setTransform(a, createIdentityTransform([1, 0, 0]))

    useEditorStore.getState().undo()

    const state = useEditorStore.getState()
    expect(state.tool).toBe('rotate')
    expect(state.space).toBe('local')
    expect(state.scene?.editor.activeTool).toBe('rotate')
    expect(state.scene?.editor.space).toBe('local')
  })
})

describe('M1 锁定语义', () => {
  it('锁定对象可选中但不可变换/删除/改材质', () => {
    const { scene, a } = makeScene()
    useEditorStore.getState().init(scene)
    useEditorStore.getState().setLocked(a, true)
    useEditorStore.getState().select(a)

    useEditorStore.getState().setTransform(a, createIdentityTransform([4, 0, 0]))
    expect(getNode(useEditorStore.getState().scene!, a)?.transform.position).toEqual([0, 0, 0])

    useEditorStore.getState().removeNodes([a])
    expect(getNode(useEditorStore.getState().scene!, a)).not.toBeNull()

    const materialId = Object.keys(useEditorStore.getState().scene!.materials)[0]
    useEditorStore.getState().patchNodesMaterial([a], { roughness: 0.9 })
    const mesh = getNode(useEditorStore.getState().scene!, a)
    expect(mesh?.type).toBe('mesh')
    if (mesh?.type === 'mesh') {
      expect(
        useEditorStore.getState().scene!.materials[mesh.materialId ?? materialId].roughness,
      ).not.toBe(0.9)
    }
  })
})

describe('M1 选择过滤', () => {
  it('默认包含锁定、跳过隐藏，并按类型过滤', () => {
    const { scene, a, b } = makeScene()
    const sceneWithHidden: Scene = {
      ...scene,
      nodes: scene.nodes.map((node) => (node.id === b ? { ...node, visible: false } : node)),
    }
    const filter = {
      types: { mesh: true, group: true, light: true, camera: true },
      skipLocked: false,
      skipHidden: true,
    }
    const ids = eligibleSelectionIds(sceneWithHidden, filter, null)
    expect(ids).toContain(a)
    expect(ids).not.toContain(b)
  })
})

describe('M1 孤立', () => {
  it('孤立只保留选中节点及其祖先/后代', () => {
    const { scene, a, b } = makeScene()
    const visible = isolationVisibleIds(scene, new Set([a]))
    expect(visible?.has(a)).toBe(true)
    expect(visible?.has(b)).toBe(false)
    const filter = {
      types: { mesh: true, group: true, light: true, camera: true },
      skipLocked: false,
      skipHidden: true,
    }
    expect(eligibleSelectionIds(scene, filter, new Set([a]))).toEqual([a])
  })
})

describe('M1 对齐与间隙', () => {
  it('对齐到活动对象：其它对象移动到活动对象边缘', () => {
    const { scene, a, b, c } = makeScene()
    const result = new Map(
      alignToActiveTransforms(scene, [a, b, c], b, 'x', 'min').map((item) => [
        item.id,
        item.transform.position[0],
      ]),
    )
    // 活动对象 b 的最小 X = 1.5；a/c 都是 1m 宽，左边缘对齐后中心都在 2。
    expect(result.get(a)).toBeCloseTo(2)
    expect(result.get(c)).toBeCloseTo(2)
    expect(result.has(b)).toBe(false)
  })

  it('按间隙等距：固定首个对象，其余等间隙排开', () => {
    const { scene, a, b, c } = makeScene()
    const result = distributeGapTransforms(scene, [a, b, c], 'x')
    const positions = new Map(result.map((item) => [item.id, item.transform.position[0]]))
    // 宽度都是 1，首尾范围 -0.5..5.5：总空隙 3，两段各 1.5；末项本身不动。
    expect(positions.get(b)).toBeCloseTo(2.5)
    expect(positions.has(c)).toBe(false)
  })
})

describe('M1 吸附目标', () => {
  it('包围盒生成顶点/面/边中点候选，并能在阈值内配对', () => {
    const points = boxSnapPoints(
      new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1)),
    )
    expect(points.some((point) => point.kind === 'vertex')).toBe(true)
    expect(points.some((point) => point.kind === 'face')).toBe(true)
    expect(points.some((point) => point.kind === 'midpoint')).toBe(true)
  })

  it('findSnap 返回最近候选的位移，超出阈值返回空', () => {
    const candidates: SnapCandidate[] = [
      { point: [0, 0, 0], kind: 'vertex', nodeId: 'n1' },
      { point: [5, 0, 0], kind: 'center', nodeId: 'n2' },
    ]
    expect(findSnap(candidates, [[0.4, 0, 0]], 1)?.candidate.nodeId).toBe('n1')
    expect(findSnap(candidates, [[3, 0, 0]], 1)).toBeNull()
  })
})
