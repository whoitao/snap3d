import {
  canReparent,
  createDefaultScene,
  createIdentityTransform,
  expandLinkedInstances,
  getNode,
  isLinkedGroup,
  linkedVirtualNodeId,
  parseSceneV3,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import { beforeEach, describe, expect, it } from 'vitest'

import { selectionBoxes } from './align-distribute'
import { serializeSelection } from './clipboard'
import { useEditorStore } from './editor-store'

function makeScene(): { scene: Scene; sourceId: string; meshId: string } {
  const base = createDefaultScene({ projectType: 'interior' })
  const materialId = Object.keys(base.materials)[0]!
  const sourceId = 'n_source'
  const meshId = 'n_wall'
  const source: SceneNode = {
    id: sourceId,
    type: 'group',
    name: 'Wall',
    parentId: null,
    transform: createIdentityTransform([5, 0, 0]),
    visible: true,
    locked: false,
  }
  const mesh: SceneNode = {
    id: meshId,
    type: 'mesh',
    name: 'Panel',
    parentId: sourceId,
    transform: createIdentityTransform([0, 1, 0]),
    geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
    materialId,
    castShadow: false,
    receiveShadow: false,
    visible: true,
    locked: false,
  }
  return { scene: { ...base, nodes: [...base.nodes, source, mesh] }, sourceId, meshId }
}

describe('linked instances (editor integration)', () => {
  beforeEach(() => {
    useEditorStore.getState().init(createDefaultScene({ projectType: 'interior' }))
  })

  it('创建链接实例只保存引用，独立化后保留实例根并克隆源子树', () => {
    const { scene, sourceId, meshId } = makeScene()
    useEditorStore.getState().init(scene)
    const instanceId = useEditorStore.getState().createLinkedInstance(sourceId)!
    expect(instanceId).toBeTruthy()
    let current = useEditorStore.getState().scene!
    const instance = getNode(current, instanceId)!
    expect(isLinkedGroup(instance)).toBe(true)
    expect(current.nodes.filter((node) => node.parentId === instanceId)).toHaveLength(0)
    expect(instance.transform.position).toEqual([5.1, 0, 0.1])

    const unlinked = useEditorStore.getState().unlinkInstance(instanceId)
    expect(unlinked).toBe(instanceId)
    current = useEditorStore.getState().scene!
    const root = getNode(current, instanceId)!
    expect(isLinkedGroup(root)).toBe(false)
    expect(root.transform.position).toEqual([5.1, 0, 0.1])
    expect(current.nodes.some((node) => node.id === meshId)).toBe(true)
    const clones = current.nodes.filter((node) => node.parentId === instanceId)
    expect(clones).toHaveLength(1)
    expect(clones[0]!.id).not.toBe(meshId)
  })

  it('回归：父组链接副本后可在其源子树内再建嵌套链接，并能对链接实例建链式副本，保存校验通过', () => {
    const base = createDefaultScene({ projectType: 'interior' })
    const materialId = Object.keys(base.materials)[0]!
    const parent: SceneNode = {
      id: 'n_group000001',
      type: 'group',
      name: 'Parent',
      parentId: null,
      transform: createIdentityTransform([0, 0, 0]),
      visible: true,
      locked: false,
    }
    const child: SceneNode = {
      id: 'n_group000002',
      type: 'group',
      name: 'Child',
      parentId: 'n_group000001',
      transform: createIdentityTransform([1, 0, 0]),
      visible: true,
      locked: false,
    }
    const wall: SceneNode = {
      id: 'n_wall0000001',
      type: 'mesh',
      name: 'Wall',
      parentId: 'n_group000002',
      transform: createIdentityTransform(),
      geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
      materialId,
      castShadow: false,
      receiveShadow: false,
      visible: true,
      locked: false,
    }
    useEditorStore.getState().init({ ...base, nodes: [...base.nodes, parent, child, wall] })

    // 1) 给父组 G 创建链接副本 G'（与线上「创建链接副本」同一 store 入口）。
    const outerId = useEditorStore.getState().createLinkedInstance('n_group000001')
    expect(outerId).toBeTruthy()

    // 2) 再给 G 源子树内的子组 C 创建链接副本；store 按源父级放置，
    //    新实例会位于 G 的规范子树内——旧规则下这是保存必失败的嵌套数据。
    const innerId = useEditorStore.getState().createLinkedInstance('n_group000002')
    expect(innerId).toBeTruthy()
    let current = useEditorStore.getState().scene!
    expect(getNode(current, innerId!)!.parentId).toBe('n_group000001')
    let parsed = parseSceneV3(current)
    expect(parsed.success).toBe(true)

    // 3) 对链接实例 G' 本身再创建链接副本（链式 I2 -> G' -> G）。
    const chainId = useEditorStore.getState().createLinkedInstance(outerId!)
    expect(chainId).toBeTruthy()
    current = useEditorStore.getState().scene!
    parsed = parseSceneV3(current)
    expect(parsed.success).toBe(true)

    // 展开有效场景：G' 的虚拟子树包含子组 C 的克隆，且归属 G'（点选语义）。
    const expanded = expandLinkedInstances(current)
    const virtualChildId = linkedVirtualNodeId(outerId!, 'n_group000002')
    expect(expanded.scene.nodes.some((node) => node.id === virtualChildId)).toBe(true)
    expect(expanded.owners.get(virtualChildId)).toBe(outerId)
    expect(expanded.scene.nodes.length).toBeGreaterThan(current.nodes.length)
  })

  it('删除源组件级联删除链接实例；源被引用时禁止解组', () => {
    const { scene, sourceId } = makeScene()
    useEditorStore.getState().init(scene)
    const instanceId = useEditorStore.getState().createLinkedInstance(sourceId)!
    expect(useEditorStore.getState().ungroupNode(sourceId)).toBeNull()

    useEditorStore.getState().removeNodes([sourceId])
    const current = useEditorStore.getState().scene!
    expect(getNode(current, sourceId)).toBeNull()
    expect(getNode(current, instanceId)).toBeNull()
    expect(current.nodes.some((node) => node.parentId === sourceId)).toBe(false)
  })

  it('禁止把节点挂到链接实例下，也禁止把源组件移入实例', () => {
    const { scene, sourceId, meshId } = makeScene()
    useEditorStore.getState().init(scene)
    const instanceId = useEditorStore.getState().createLinkedInstance(sourceId)!
    const current = useEditorStore.getState().scene!
    expect(canReparent(current, meshId, instanceId)).toBe(false)
    expect(canReparent(current, sourceId, instanceId)).toBe(false)

    useEditorStore.getState().setParent(meshId, instanceId)
    expect(getNode(useEditorStore.getState().scene!, meshId)!.parentId).toBe(sourceId)
  })

  it('选中链接实例的包围盒使用源子树本地盒与实例自身变换', () => {
    const { scene, sourceId } = makeScene()
    useEditorStore.getState().init(scene)
    const instanceId = useEditorStore.getState().createLinkedInstance(sourceId)!
    const current = useEditorStore.getState().scene!
    const boxes = selectionBoxes(current, [instanceId])
    expect(boxes).toHaveLength(1)
    const box = boxes[0]!
    expect(box.min[0]).toBeCloseTo(4.6, 5)
    expect(box.max[0]).toBeCloseTo(5.6, 5)
    expect(box.min[1]).toBeCloseTo(0.5, 5)
    expect(box.max[1]).toBeCloseTo(1.5, 5)
  })

  it('剪贴板序列化选中链接实例时先独立化，避免跨场景悬空引用', () => {
    const { scene, sourceId } = makeScene()
    useEditorStore.getState().init(scene)
    const instanceId = useEditorStore.getState().createLinkedInstance(sourceId)!
    const current = useEditorStore.getState().scene!
    const text = serializeSelection(current, [instanceId])
    expect(text).not.toBeNull()
    const payload = JSON.parse(text!) as { scene: unknown }
    const parsed = parseSceneV3(payload.scene)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    expect(
      parsed.data.nodes.some((node) => (node as { linkedSourceId?: string }).linkedSourceId),
    ).toBe(false)
    expect(parsed.data.nodes.some((node) => node.parentId === instanceId)).toBe(true)
  })
})
