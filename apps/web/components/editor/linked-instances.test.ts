import {
  canReparent,
  createDefaultScene,
  createIdentityTransform,
  getNode,
  isLinkedGroup,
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
