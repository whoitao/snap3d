import {
  SCENE_SCHEMA_VERSION,
  collectNodeModifierOperandIds,
  createSceneId,
  isLinkedGroup,
  materializeLinkedInstance,
  parseSceneV3,
  remapModifierOperands,
  type Scene,
  type SceneMaterial,
  type SceneNode,
  type SceneTransform,
} from '@snap3d/scene'
import * as THREE from 'three'

import { buildWorldMatrices, topLevelSelectionIds } from './align-distribute'

export const CLIPBOARD_STORAGE_KEY = 'snap3d:editor-clipboard'
export const CLIPBOARD_VERSION = 1

interface ClipboardPayload {
  version: number
  scene: Scene
}

export interface PasteResult {
  nodes: SceneNode[]
  materials: Record<string, SceneMaterial>
  rootIds: string[]
}

function round(value: number, digits = 6): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function worldTransformOf(matrix: THREE.Matrix4): SceneTransform {
  const position = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  matrix.decompose(position, rotation, scale)
  return {
    position: [round(position.x), round(position.y), round(position.z)],
    rotation: [rotation.x, rotation.y, rotation.z, rotation.w],
    scale: [
      Math.max(0.001, round(scale.x)),
      Math.max(0.001, round(scale.y)),
      Math.max(0.001, round(scale.z)),
    ],
  }
}

/** 生成带版本号、可直接交给 parseScene 校验的剪贴板文本。 */
export function serializeSelection(scene: Scene, ids: Iterable<string>): string | null {
  const initialRootIds = topLevelSelectionIds(scene, ids)
  if (initialRootIds.length === 0) return null

  const initialSelected = new Set<string>(initialRootIds)
  let initialGrew = true
  while (initialGrew) {
    initialGrew = false
    for (const node of scene.nodes) {
      if (node.parentId && initialSelected.has(node.parentId) && !initialSelected.has(node.id)) {
        initialSelected.add(node.id)
        initialGrew = true
      }
    }
  }

  // 剪贴板必须跨场景/跨项目自包含：选中范围内的链接实例先独立化为普通子树。
  let clipScene = scene
  if (scene.nodes.some((node) => isLinkedGroup(node) && initialSelected.has(node.id))) {
    for (const node of scene.nodes) {
      if (isLinkedGroup(node)) clipScene = materializeLinkedInstance(clipScene, node.id)
    }
  }

  const selected = new Set<string>(initialRootIds)
  let grew = true
  while (grew) {
    grew = false
    for (const node of clipScene.nodes) {
      if (node.parentId && selected.has(node.parentId) && !selected.has(node.id)) {
        selected.add(node.id)
        grew = true
      }
    }
  }

  // 选区引用的布尔/裁剪操作数不在选区时一并带入，粘贴后才能保持修改器有效。
  let grewOperands = true
  while (grewOperands) {
    grewOperands = false
    for (const node of clipScene.nodes) {
      if (!selected.has(node.id)) continue
      for (const operandId of collectNodeModifierOperandIds(node)) {
        if (selected.has(operandId) || !clipScene.nodes.some((item) => item.id === operandId)) {
          continue
        }
        selected.add(operandId)
        grewOperands = true
      }
    }
  }

  const rootIds = topLevelSelectionIds(clipScene, selected)

  const worldMatrices = buildWorldMatrices(clipScene)
  const rootSet = new Set(rootIds)
  const nodes = clipScene.nodes
    .filter((node) => selected.has(node.id))
    .map((node) => {
      if (!rootSet.has(node.id)) return structuredClone(node) as SceneNode
      // 根节点脱离原父级：写入世界变换，粘贴后位置不依赖原层级。
      const world = worldMatrices.get(node.id)
      return {
        ...structuredClone(node),
        parentId: null,
        transform: world ? worldTransformOf(world) : node.transform,
      } as SceneNode
    })

  const materialIds = new Set<string>()
  for (const node of nodes) {
    if (node.type === 'mesh' && node.materialId) materialIds.add(node.materialId)
  }
  const materials: Record<string, SceneMaterial> = {}
  for (const id of materialIds) {
    const material = clipScene.materials[id]
    if (material) materials[id] = structuredClone(material)
  }

  const payload: ClipboardPayload = {
    version: CLIPBOARD_VERSION,
    scene: {
      ...structuredClone(clipScene),
      schemaVersion: SCENE_SCHEMA_VERSION,
      nodes,
      materials,
      editor: { ...clipScene.editor, activeCameraId: null },
      // 剪贴板只携带选中的节点子树，动画轨道可能引用未选中的节点，不随剪贴板复制。
      animation: undefined,
    },
  }
  return JSON.stringify(payload)
}

export function copySelectionToClipboard(scene: Scene, ids: Iterable<string>): boolean {
  if (typeof window === 'undefined') return false
  const text = serializeSelection(scene, ids)
  if (!text) return false
  try {
    window.localStorage.setItem(CLIPBOARD_STORAGE_KEY, text)
    return true
  } catch {
    return false
  }
}

/** 读取并校验剪贴板；版本号不匹配、JSON 损坏或 schema 不通过都返回 null。 */
export function readClipboardScene(): Scene | null {
  if (typeof window === 'undefined') return null
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(CLIPBOARD_STORAGE_KEY)
  } catch {
    return null
  }
  if (!raw) return null

  try {
    const parsed = JSON.parse(raw) as Partial<ClipboardPayload>
    if (!parsed || parsed.version !== CLIPBOARD_VERSION || !parsed.scene) return null
    const result = parseSceneV3(parsed.scene)
    return result.success ? (result.data as unknown as Scene) : null
  } catch {
    return null
  }
}

/** 为粘贴生成新 ID、映射材质与父级，并给根节点一个可见偏移。 */
export function buildPaste(clip: Scene, offset = 0.1): PasteResult {
  const idMap = new Map<string, string>()
  for (const node of clip.nodes) {
    idMap.set(node.id, createSceneId(node.type === 'camera' ? 'cam' : 'n'))
  }

  const materialMap = new Map<string, string>()
  const materials: Record<string, SceneMaterial> = {}
  for (const [id, material] of Object.entries(clip.materials)) {
    const nextId = createSceneId('mat')
    materialMap.set(id, nextId)
    materials[nextId] = structuredClone(material)
  }

  const rootIds: string[] = []
  const nodes = clip.nodes.map((node) => {
    const clone = structuredClone(node) as SceneNode
    clone.id = idMap.get(node.id)!
    clone.parentId = node.parentId ? (idMap.get(node.parentId) ?? null) : null
    if (clone.type === 'mesh' && clone.materialId) {
      clone.materialId = materialMap.get(clone.materialId) ?? null
    }
    if (node.parentId === null) {
      rootIds.push(clone.id)
      clone.transform = {
        ...clone.transform,
        position: [
          round(clone.transform.position[0] + offset),
          clone.transform.position[1],
          round(clone.transform.position[2] + offset),
        ],
      }
    }
    return remapModifierOperands(clone, idMap, { dropUnmapped: true })
  })

  return { nodes, materials, rootIds }
}

export function readClipboardPaste(): PasteResult | null {
  const clip = readClipboardScene()
  return clip ? buildPaste(clip) : null
}
