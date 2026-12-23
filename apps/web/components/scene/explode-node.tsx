'use client'

import {
  collectBooleanOperandIds,
  evaluateExplodeOffsets,
  explodeOffsetToChildLocal,
  visibleNodeIds,
  type ExplodeChildBox,
  type ExplodeConfig,
  type ExplodeOffset,
  type Scene,
  type SceneNode,
  type SceneV3,
} from '@snap3d/scene'
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import * as THREE from 'three'

/**
 * 拆解运行时：只根据场景的基础 transform 与已渲染几何测量直接子件包围盒，
 * 再把容器局部空间的偏移通过 context 交给直接子节点转换成自身局部平移。
 * 不读取 motion / 关键帧 / 其它 explode 的运行中变换，避免包围盒漂移。
 */

const ExplodeOffsetContext = createContext<ReadonlyMap<string, ExplodeOffset> | null>(null)

const EPSILON = 1e-6
const MAX_MEASURE_RETRIES = 40
const MEASURE_RETRY_MS = 180

function composeNodeMatrix(node: SceneNode): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3().fromArray(node.transform.position),
    new THREE.Quaternion().fromArray(node.transform.rotation),
    new THREE.Vector3().fromArray(node.transform.scale),
  )
}

function transformBox(box: THREE.Box3, matrix: THREE.Matrix4): THREE.Box3 {
  return box.clone().applyMatrix4(matrix)
}

function collectRenderedGeometryBoxes(root: THREE.Object3D): Map<string, THREE.Box3> {
  const boxes = new Map<string, THREE.Box3>()
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    const nodeId = (mesh.userData as { nodeId?: unknown }).nodeId
    if (typeof nodeId !== 'string') return
    const geometry = mesh.geometry
    if (!geometry) return
    geometry.computeBoundingBox()
    const box = geometry.boundingBox
    if (!box || box.isEmpty()) return
    const existing = boxes.get(nodeId)
    if (existing) existing.union(box)
    else boxes.set(nodeId, box.clone())
  })
  return boxes
}

interface ChildMeasurement {
  boxes: ExplodeChildBox[]
  pending: boolean
}

function measureExplodeChildren(
  scene: Scene,
  containerId: string,
  root: THREE.Object3D,
): ChildMeasurement {
  const geometryBoxes = collectRenderedGeometryBoxes(root)
  const visible = visibleNodeIds(scene)
  const booleanOperands = collectBooleanOperandIds(scene as unknown as SceneV3)
  const childrenByParent = new Map<string, SceneNode[]>()
  for (const node of scene.nodes) {
    if (node.parentId === null) continue
    const list = childrenByParent.get(node.parentId)
    if (list) list.push(node)
    else childrenByParent.set(node.parentId, [node])
  }

  const boxes: ExplodeChildBox[] = []
  let pending = false

  const measureSubtree = (
    node: SceneNode,
    relative: THREE.Matrix4,
    target: { box: THREE.Box3 | null; missing: boolean },
  ) => {
    if (!visible.has(node.id) || booleanOperands.has(node.id)) return
    if (node.type === 'mesh') {
      const localBox = geometryBoxes.get(node.id)
      if (!localBox) {
        target.missing = true
        return
      }
      const transformed = transformBox(localBox, relative)
      if (target.box) target.box.union(transformed)
      else target.box = transformed
    }
    for (const child of childrenByParent.get(node.id) ?? []) {
      if (child.type !== 'group' && child.type !== 'mesh') continue
      measureSubtree(child, relative.clone().multiply(composeNodeMatrix(child)), target)
    }
  }

  for (const child of scene.nodes) {
    if (child.parentId !== containerId) continue
    if (child.type !== 'group' && child.type !== 'mesh') continue
    if (!visible.has(child.id) || booleanOperands.has(child.id)) continue

    const target: { box: THREE.Box3 | null; missing: boolean } = { box: null, missing: false }
    measureSubtree(child, composeNodeMatrix(child), target)
    if (target.missing) pending = true
    if (!target.box) continue
    boxes.push({
      id: child.id,
      min: [target.box.min.x, target.box.min.y, target.box.min.z],
      max: [target.box.max.x, target.box.max.y, target.box.max.z],
    })
  }

  return { boxes, pending }
}

function sameExplodeBoxes(a: readonly ExplodeChildBox[], b: readonly ExplodeChildBox[]): boolean {
  if (a.length !== b.length) return false
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index]!
    const right = b[index]!
    if (left.id !== right.id) return false
    for (let axis = 0; axis < 3; axis += 1) {
      if (Math.abs(left.min[axis]! - right.min[axis]!) > EPSILON) return false
      if (Math.abs(left.max[axis]! - right.max[axis]!) > EPSILON) return false
    }
  }
  return true
}

export function ExplodeScope({
  containerId,
  config,
  scene,
  progress,
  children,
}: {
  containerId: string
  config: ExplodeConfig
  scene: Scene
  progress: number
  children: ReactNode
}) {
  const rootRef = useRef<THREE.Group>(null)
  const [boxes, setBoxes] = useState<readonly ExplodeChildBox[]>([])
  const [pending, setPending] = useState(false)
  const [tick, setTick] = useState(0)
  const retries = useRef(0)

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const result = measureExplodeChildren(scene, containerId, root)
    setBoxes((previous) => (sameExplodeBoxes(previous, result.boxes) ? previous : result.boxes))
    setPending(result.pending)
  }, [scene, containerId, tick])

  useEffect(() => {
    retries.current = 0
  }, [scene, containerId])

  useEffect(() => {
    if (!pending) return
    if (retries.current >= MAX_MEASURE_RETRIES) return
    const timer = window.setTimeout(() => {
      retries.current += 1
      setTick((value) => value + 1)
    }, MEASURE_RETRY_MS)
    return () => window.clearTimeout(timer)
  }, [pending, tick, scene, containerId])

  const offsets = useMemo(
    () => evaluateExplodeOffsets(config, boxes, progress),
    [boxes, config, progress],
  )

  return (
    <ExplodeOffsetContext.Provider value={offsets}>
      <group ref={rootRef}>{children}</group>
    </ExplodeOffsetContext.Provider>
  )
}

/**
 * 把容器局部空间的拆解偏移换算到子节点局部空间：
 * deltaLocal = inverse(rotation) * offset / scale。
 */
export function parentOffsetToChildLocal(node: SceneNode, offset: ExplodeOffset): ExplodeOffset {
  return explodeOffsetToChildLocal(node, offset)
}

/** 读取父容器通过 context 下发的偏移，并换算成当前节点局部平移。 */
export function useExplodeOffsetLocal(node: SceneNode): ExplodeOffset | null {
  const offsets = useContext(ExplodeOffsetContext)
  const offset = offsets?.get(node.id) ?? null
  return useMemo(() => (offset ? parentOffsetToChildLocal(node, offset) : null), [node, offset])
}
