import { DEFAULT_PROCEDURAL_PARAMS, type ProceduralGeometry } from '@snap3d/shared'
import {
  createDefaultScene,
  createIdentityTransform,
  createSceneId,
  getNode,
  readExplodeConfig,
  readMotionConfig,
  type Scene,
  type SceneNode,
  type MeshSceneNodeV3,
} from '@snap3d/scene'
import { beforeEach, describe, expect, it } from 'vitest'

import { useEditorStore } from './editor-store'
import {
  createProceduralGeometry,
  createProceduralNode,
  resetGeometryToDefaults,
} from './scene-factory'

function meshAt(id: string, materialId: string, x: number): SceneNode {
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
    visible: true,
    locked: false,
  }
}

function makeScene(): { scene: Scene; a: string; b: string } {
  const base = createDefaultScene({ projectType: 'interior' })
  const materialId = Object.keys(base.materials)[0]
  const a = createSceneId('n')
  const b = createSceneId('n')
  return {
    scene: { ...base, nodes: [...base.nodes, meshAt(a, materialId, 0), meshAt(b, materialId, 2)] },
    a,
    b,
  }
}

describe('editor store 删除节点同步清理动画引用', () => {
  it('删除节点后移除对应动画轨道与相机切换', () => {
    const { scene, a } = makeScene()
    const cameraId = scene.editor.activeCameraId!
    scene.animation = {
      duration: 5,
      loop: true,
      tracks: [
        {
          nodeId: a,
          property: 'position',
          keyframes: [{ time: 0, value: [0, 0, 0] }],
        },
      ],
      cameraCuts: [{ time: 0, cameraId }],
    }
    useEditorStore.getState().init(scene)

    useEditorStore.getState().removeNodes([a])
    let current = useEditorStore.getState().scene!
    expect(current.animation?.tracks).toHaveLength(0)
    expect(current.animation?.cameraCuts).toHaveLength(1)

    useEditorStore.getState().removeNodes([cameraId])
    current = useEditorStore.getState().scene!
    expect(current.animation?.cameraCuts ?? []).toHaveLength(0)

    useEditorStore.getState().undo()
    current = useEditorStore.getState().scene!
    expect(current.animation?.cameraCuts).toHaveLength(1)
  })

  it('复制带裁剪修改器的组时，副本操作数改为指向副本内的裁剪盒', () => {
    const base = createDefaultScene({ projectType: 'interior' })
    const materialId = Object.keys(base.materials)[0]
    const groupId = 'n_roof'
    const coneId = 'n_cone'
    const boxId = 'n_clip'
    const group: SceneNode = {
      id: groupId,
      type: 'group',
      name: 'Roof',
      parentId: null,
      transform: createIdentityTransform([0, 0, 0]),
      visible: true,
      locked: false,
    }
    const cone = {
      ...meshAt(coneId, materialId, 0),
      name: 'Cone',
      parentId: groupId,
      modifiers: [
        { id: 'mod_clip', type: 'clip', enabled: true, keep: 'inside', operandNodeId: boxId },
      ],
    } as unknown as SceneNode
    const clipBox: SceneNode = {
      ...meshAt(boxId, materialId, 0),
      name: 'ClipBox',
      parentId: groupId,
    }
    useEditorStore.getState().init({ ...base, nodes: [...base.nodes, group, cone, clipBox] })

    const cloneId = useEditorStore.getState().duplicateNode(groupId)!
    const current = useEditorStore.getState().scene!
    const cloneCone = current.nodes.find(
      (node) => node.parentId === cloneId && node.name === 'Cone',
    ) as unknown as MeshSceneNodeV3
    const cloneBox = current.nodes.find(
      (node) => node.parentId === cloneId && node.name === 'ClipBox',
    )!
    const originalCone = current.nodes.find(
      (node) => node.id === coneId,
    ) as unknown as MeshSceneNodeV3
    const cloneClip = cloneCone.modifiers?.find((modifier) => modifier.type === 'clip')
    const originalClip = originalCone.modifiers?.find((modifier) => modifier.type === 'clip')
    expect(cloneBox.id).not.toBe(boxId)
    expect(cloneClip?.type === 'clip' ? cloneClip.operandNodeId : null).toBe(cloneBox.id)
    expect(originalClip?.type === 'clip' ? originalClip.operandNodeId : null).toBe(boxId)
  })

  it('删除操作数节点后移除对应裁剪修改器，撤销可恢复', () => {
    const { scene, a, b } = makeScene()
    useEditorStore.getState().init(scene)
    useEditorStore.getState().patchNode(a, {
      modifiers: [
        {
          id: 'mod_clip',
          type: 'clip',
          enabled: true,
          keep: 'inside',
          operandNodeId: b,
        },
      ],
    } as never)

    useEditorStore.getState().removeNodes([b])
    let current = useEditorStore.getState().scene!
    let target = getNode(current, a) as unknown as MeshSceneNodeV3
    expect(target.modifiers ?? []).toHaveLength(0)

    useEditorStore.getState().undo()
    current = useEditorStore.getState().scene!
    target = getNode(current, a) as unknown as MeshSceneNodeV3
    expect(target.modifiers).toHaveLength(1)
    expect(target.modifiers?.[0]?.type).toBe('clip')
  })
})

describe('editor store 相机活动态', () => {
  it('新增并设为活动相机、删除后回落默认，均可撤销', () => {
    const { scene } = makeScene()
    useEditorStore.getState().init(scene)
    const originalActive = scene.editor.activeCameraId

    const camera: SceneNode = {
      id: createSceneId('cam'),
      type: 'camera',
      name: '测试相机',
      parentId: null,
      transform: createIdentityTransform([3, 2, 4]),
      camera: { kind: 'perspective', fov: 35, near: 0.1, far: 200, target: [0, 0.9, 0] },
      visible: true,
      locked: false,
    }

    useEditorStore.getState().addNodes([camera], { select: camera.id })
    useEditorStore.getState().setActiveCamera(camera.id, { record: false })
    let current = useEditorStore.getState().scene!
    expect(current.editor.activeCameraId).toBe(camera.id)
    expect(getNode(current, camera.id)?.type).toBe('camera')

    useEditorStore.getState().removeNodes([camera.id])
    current = useEditorStore.getState().scene!
    expect(getNode(current, camera.id)).toBeNull()
    expect(current.editor.activeCameraId).toBe(originalActive)

    useEditorStore.getState().undo()
    current = useEditorStore.getState().scene!
    expect(getNode(current, camera.id)?.type).toBe('camera')
    expect(current.editor.activeCameraId).toBe(camera.id)
  })
})

describe('editor store 组/解组', () => {
  beforeEach(() => {
    const { scene } = makeScene()
    useEditorStore.getState().init(scene)
  })

  it('成组保留世界位置，解组后回到原父级', () => {
    const { scene, a, b } = makeScene()
    useEditorStore.getState().init(scene)
    const groupId = useEditorStore.getState().groupNodes([a, b], 'G')
    expect(groupId).toBeTruthy()

    let current = useEditorStore.getState().scene!
    const group = getNode(current, groupId!)
    expect(group?.type).toBe('group')
    expect(getNode(current, a)?.parentId).toBe(groupId)
    expect(getNode(current, b)?.parentId).toBe(groupId)
    expect(getNode(current, a)?.transform.position).toEqual([0, 0, 0])
    expect(getNode(current, b)?.transform.position).toEqual([2, 0, 0])
    expect(useEditorStore.getState().selectedId).toBe(groupId)

    const childIds = useEditorStore.getState().ungroupNode(groupId!)
    expect(childIds).toEqual([a, b])
    current = useEditorStore.getState().scene!
    expect(getNode(current, groupId!)).toBeNull()
    expect(getNode(current, a)?.parentId).toBeNull()
    expect(getNode(current, a)?.transform.position).toEqual([0, 0, 0])
    expect(getNode(current, b)?.transform.position).toEqual([2, 0, 0])
  })

  it('成组只压一条历史，单次 undo 可撤销', () => {
    const { scene, a, b } = makeScene()
    useEditorStore.getState().init(scene)
    const before = useEditorStore.getState().past.length
    useEditorStore.getState().groupNodes([a, b], 'G')
    expect(useEditorStore.getState().past.length).toBe(before + 1)

    useEditorStore.getState().undo()
    const current = useEditorStore.getState().scene!
    expect(getNode(current, a)?.parentId).toBeNull()
    expect(getNode(current, b)?.parentId).toBeNull()
    expect(current.nodes).toHaveLength(scene.nodes.length)
  })

  it('作为整体拆解：原点取选区中心、启用拆解，嵌套选区只改顶层且一条历史', () => {
    const { scene, a, b } = makeScene()
    const child = createSceneId('n')
    const nested: SceneNode = {
      ...meshAt(child, Object.keys(scene.materials)[0]!, 0),
      parentId: a,
      transform: createIdentityTransform(),
    }
    useEditorStore.getState().init({ ...scene, nodes: [...scene.nodes, nested] })

    const before = useEditorStore.getState().past.length
    const groupId = useEditorStore.getState().groupNodes([a, child, b], 'G', {
      origin: 'center',
      explode: true,
    })
    expect(groupId).toBeTruthy()
    expect(useEditorStore.getState().past.length).toBe(before + 1)

    const current = useEditorStore.getState().scene!
    const group = getNode(current, groupId!)!
    expect(group.transform.position).toEqual([1, 0, 0])
    expect(readExplodeConfig(group)).toMatchObject({ mode: 'radial', playback: 'once' })
    expect(getNode(current, a)?.parentId).toBe(groupId)
    expect(getNode(current, b)?.parentId).toBe(groupId)
    expect(getNode(current, child)?.parentId).toBe(a)
    expect(getNode(current, a)?.transform.position).toEqual([-1, 0, 0])
    expect(getNode(current, b)?.transform.position).toEqual([1, 0, 0])
    expect(useEditorStore.getState().selectedId).toBe(groupId)

    useEditorStore.getState().undo()
    const undone = useEditorStore.getState().scene!
    expect(getNode(undone, groupId!)).toBeNull()
    expect(getNode(undone, a)?.parentId).toBeNull()
    expect(getNode(undone, b)?.parentId).toBeNull()
    expect(getNode(undone, child)?.parentId).toBe(a)
  })
})

describe('V2.1.2 程序化曲面编辑', () => {
  function turnsOf(node: SceneNode | null): number | undefined {
    if (
      !node ||
      node.type !== 'mesh' ||
      node.geometry.kind !== 'procedural' ||
      node.geometry.shape !== 'helicoid'
    ) {
      return undefined
    }
    return node.geometry.params.turns
  }

  it('新增曲面节点默认落地，参数修改可撤销/重做', () => {
    const { scene } = makeScene()
    useEditorStore.getState().init(scene)

    const node = createProceduralNode({
      shape: 'helicoid',
      name: '螺旋面',
      position: [1, 0, 0],
      materialId: null,
    })
    expect(node.type).toBe('mesh')
    if (node.type !== 'mesh') return
    expect(node.geometry.kind).toBe('procedural')
    // 默认高度 1，包围盒中心在原点，落地后抬升半个高度。
    expect(node.transform.position).toEqual([1, 0.5, 0])

    useEditorStore.getState().addNodes([node], { select: node.id })
    expect(useEditorStore.getState().selectedId).toBe(node.id)

    const geometry = node.geometry as ProceduralGeometry
    useEditorStore.getState().setGeometry(node.id, {
      ...geometry,
      params: { ...geometry.params, turns: 4 },
    } as ProceduralGeometry)

    let stored = getNode(useEditorStore.getState().scene!, node.id)
    expect(turnsOf(stored)).toBe(4)

    useEditorStore.getState().undo()
    stored = getNode(useEditorStore.getState().scene!, node.id)
    expect(turnsOf(stored)).toBe(DEFAULT_PROCEDURAL_PARAMS.helicoid.turns)

    useEditorStore.getState().redo()
    stored = getNode(useEditorStore.getState().scene!, node.id)
    expect(turnsOf(stored)).toBe(4)
  })

  it('恢复默认保留曲面形状与旋转体母线', () => {
    const geometry = createProceduralGeometry('surfaceOfRevolution')
    expect(geometry.shape).toBe('surfaceOfRevolution')
    if (geometry.shape !== 'surfaceOfRevolution') return
    expect(geometry.profile).toBe('vase')

    const changed = {
      ...geometry,
      profile: 'bowl' as const,
      params: { ...geometry.params, radius: 2, height: 3 },
    }
    const restored = resetGeometryToDefaults(changed)
    expect(restored.kind).toBe('procedural')
    expect(restored.shape).toBe('surfaceOfRevolution')
    if (restored.shape !== 'surfaceOfRevolution') return
    // Q8-A：只换母线、不改形状；参数回到默认值。
    expect(restored.profile).toBe('vase')
    expect(restored.params).toEqual(DEFAULT_PROCEDURAL_PARAMS.surfaceOfRevolution)
  })
})

describe('editor store 动效', () => {
  it('复制节点保留 motion，撤销可依次恢复', () => {
    const { scene, a } = makeScene()
    useEditorStore.getState().init(scene)
    const motion = { type: 'spin', axis: 'y', rpm: 60, phaseDeg: 0, pivot: 'origin' }
    useEditorStore.getState().patchNode(a, { motion })

    let current = useEditorStore.getState().scene!
    expect(readMotionConfig(getNode(current, a))).toEqual(motion)

    const cloneId = useEditorStore.getState().duplicateNode(a)
    expect(cloneId).toBeTruthy()
    current = useEditorStore.getState().scene!
    expect(readMotionConfig(getNode(current, cloneId!))).toEqual(motion)

    useEditorStore.getState().undo()
    current = useEditorStore.getState().scene!
    expect(getNode(current, cloneId!)).toBeNull()

    useEditorStore.getState().undo()
    current = useEditorStore.getState().scene!
    expect(readMotionConfig(getNode(current, a))).toBeNull()
  })
})

describe('editor store 复制命名', () => {
  it('复制对象按数字递增命名，复制副本时继续递增', () => {
    const { scene, a } = makeScene()
    useEditorStore.getState().init({
      ...scene,
      nodes: scene.nodes.map((node) => (node.id === a ? { ...node, name: '桌子' } : node)),
    })

    const first = useEditorStore.getState().duplicateNode(a)!
    const second = useEditorStore.getState().duplicateNode(a)!
    const third = useEditorStore.getState().duplicateNode(first)!

    const nameOf = (id: string) => getNode(useEditorStore.getState().scene!, id)!.name
    expect([nameOf(first), nameOf(second), nameOf(third)]).toEqual(['桌子1', '桌子2', '桌子3'])
  })

  it('复制件的序号只在同一父级分组内递增', () => {
    const { scene, a, b } = makeScene()
    const groupA = createSceneId('n')
    const groupB = createSceneId('n')
    const group = (id: string, name: string): SceneNode => ({
      id,
      type: 'group',
      name,
      parentId: null,
      transform: createIdentityTransform([0, 0, 0]),
      visible: true,
      locked: false,
    })
    const source = getNode(scene, a)!
    const peer = getNode(scene, b)!
    const siblings = [1, 2].map((index) => ({
      ...source,
      id: createSceneId('n'),
      name: `装饰竖砖${index}`,
      parentId: groupA,
    }))
    // 另一个分组同名节点排到 5，按整场景计数会把复制件顶成「装饰竖砖6」。
    const others = [1, 2, 3, 4, 5].map((index) => ({
      ...peer,
      id: createSceneId('n'),
      name: `装饰竖砖${index}`,
      parentId: groupB,
    }))
    useEditorStore.getState().init({
      ...scene,
      nodes: [
        ...scene.nodes.filter((node) => node.id !== a && node.id !== b),
        group(groupA, '南墙'),
        group(groupB, '北墙'),
        ...siblings,
        ...others,
      ],
    })

    const copy = useEditorStore.getState().duplicateNode(siblings[1]!.id)!
    expect(getNode(useEditorStore.getState().scene!, copy)!.name).toBe('装饰竖砖3')
  })
})
