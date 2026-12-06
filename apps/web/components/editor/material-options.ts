import { formatWebMessage } from '@snap3d/shared'
import type { Scene, SceneMaterial } from '@snap3d/scene'

/** 与 SelectField 的选项结构一致；不直接依赖组件，方便纯函数测试。 */
export interface SceneMaterialSelectOption {
  value: string
  label: string
  /** 目录材质缩略图，供下拉选项展示材质球预览。 */
  preview?: string
}

export interface SceneMaterialOptionEntry {
  id: string
  fingerprint: string
  option: SceneMaterialSelectOption
}

export interface SceneMaterialOptionSet {
  entries: SceneMaterialOptionEntry[]
  /** 材质 ID → 该指纹在当前场景中的节点引用次数。 */
  usageById: Map<string, number>
}

/**
 * 与渲染无关的瞬时字段不参与指纹：
 * - name 仅在内嵌材质（没有 sourceMaterialId）时用于区分不同来源；
 * - sourceMaterialId 单独作为目录来源标识。
 */
function stableMaterialValue(value: unknown): string {
  if (value === undefined) return 'null'
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableMaterialValue(item)).join(',')}]`
  }

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
  return `{${entries
    .map(([key, item]) => `${JSON.stringify(key)}:${stableMaterialValue(item)}`)
    .join(',')}}`
}

export function sceneMaterialFingerprint(material: SceneMaterial): string {
  const params = Object.fromEntries(
    Object.entries(material).filter(([key]) => key !== 'name' && key !== 'sourceMaterialId'),
  )
  const paramsFingerprint = stableMaterialValue(params)
  return material.sourceMaterialId
    ? `source:${material.sourceMaterialId}|${paramsFingerprint}`
    : `inline:${material.name}|${paramsFingerprint}`
}

function materialLabel(name: string, count: number, countTemplate: string): string {
  if (count <= 1) return name
  return `${name} · ${formatWebMessage(countTemplate, { count })}`
}

/**
 * 只收集场景节点实际引用到的材质，并按“来源 + 参数”指纹合并。
 * 代表项使用场景材质表里第一次出现的 ID，保留原有相对顺序。
 */
export function buildSceneMaterialOptionSet(
  scene: Scene,
  countTemplate: string,
): SceneMaterialOptionSet {
  const referencedIds = new Set<string>()
  const nodeCounts = new Map<string, number>()

  for (const node of scene.nodes) {
    if (node.type !== 'mesh' || !node.materialId) continue
    const material = scene.materials[node.materialId]
    if (!material) continue
    referencedIds.add(node.materialId)
    const fingerprint = sceneMaterialFingerprint(material)
    nodeCounts.set(fingerprint, (nodeCounts.get(fingerprint) ?? 0) + 1)
  }

  const entries: SceneMaterialOptionEntry[] = []
  const usageById = new Map<string, number>()
  const seenFingerprints = new Set<string>()

  for (const [id, material] of Object.entries(scene.materials)) {
    if (!referencedIds.has(id)) continue

    const fingerprint = sceneMaterialFingerprint(material)
    const count = nodeCounts.get(fingerprint) ?? 1
    usageById.set(id, count)

    if (seenFingerprints.has(fingerprint)) continue
    seenFingerprints.add(fingerprint)
    entries.push({
      id,
      fingerprint,
      option: {
        value: id,
        label: materialLabel(material.name, count, countTemplate),
      },
    })
  }

  return { entries, usageById }
}

/**
 * 当前选中的材质始终钉在占位项之后：
 * - 若它已是某个指纹的代表项，则把代表项移到顶部；
 * - 若它被同指纹去重掉，则用它的真实 ID 顶替代表项，保证 SelectField 的 value 能匹配；
 * - 多选混用时，占位项仍是“多个值”，各选中材质按指纹各钉一条。
 */
export function pinSceneMaterialOptions(
  scene: Scene,
  set: SceneMaterialOptionSet,
  currentIds: readonly string[],
  placeholderLabel: string,
  countTemplate: string,
): SceneMaterialSelectOption[] {
  const pinned: SceneMaterialSelectOption[] = []
  const pinnedFingerprints = new Set<string>()
  const removedEntryIds = new Set<string>()

  for (const id of currentIds) {
    if (!id) continue
    const material = scene.materials[id]
    if (!material) continue

    const fingerprint = sceneMaterialFingerprint(material)
    if (pinnedFingerprints.has(fingerprint)) continue
    pinnedFingerprints.add(fingerprint)

    const entry = set.entries.find((item) => item.fingerprint === fingerprint)
    if (entry) removedEntryIds.add(entry.id)

    pinned.push({
      value: id,
      label: materialLabel(material.name, set.usageById.get(id) ?? 1, countTemplate),
    })
  }

  return [
    { value: '', label: placeholderLabel },
    ...pinned,
    ...set.entries.filter((entry) => !removedEntryIds.has(entry.id)).map((entry) => entry.option),
  ]
}

/**
 * 给下拉选项补目录材质缩略图：场景材质通过 sourceMaterialId 找到目录材质。
 * 没有缩略图或内嵌材质保持原样，不影响既有选项顺序与 value。
 */
export function withMaterialThumbnails(
  scene: Scene,
  thumbnails: ReadonlyMap<string, string>,
  options: readonly SceneMaterialSelectOption[],
): SceneMaterialSelectOption[] {
  return options.map((option) => {
    const material = option.value ? scene.materials[option.value] : null
    const sourceId = material?.sourceMaterialId
    const thumbnail = sourceId ? thumbnails.get(sourceId) : undefined
    return thumbnail
      ? { ...option, preview: `url("${thumbnail}") center / cover no-repeat` }
      : option
  })
}
