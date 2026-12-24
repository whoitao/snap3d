/**
 * 场景能力声明（M0 基线）
 * =====================
 *
 * 背景：场景 Schema 仍为 v3，但后续批次会在同一版本内增加可选字段
 * （modifiers / materialSlots / projection / animation ...）。旧客户端
 * 的 Zod strictObject 会静默丢弃这些字段，因此写入前必须做“能力协商”：
 *
 * - 场景侧：`requiredCapabilities(scene)` 扫描原始 JSON，判断它实际使用了
 *   哪些新能力；
 * - 客户端侧：保存/发布时声明自己理解哪些能力；
 * - 服务端：required - declared 非空时返回 409 UPGRADE_REQUIRED，不写库。
 *
 * 注意：每落地一项能力（M2 的 modifiers / uvProjection / materialSlots，
 * 后续 M3/M5 的 meshEdit / animation / collections），必须同步把能力名加入
 * `CURRENT_CLIENT_SCENE_CAPABILITIES`，否则新场景无法被保存/发布。
 */

export const SCENE_CAPABILITIES = [
  'modifiers',
  'uvProjection',
  'materialSlots',
  'meshEdit',
  'physicalMaterial',
  'lighting',
  'animation',
  'collections',
  'linkedInstances',
] as const

export type SceneCapability = (typeof SCENE_CAPABILITIES)[number]

/** 保存/发布请求携带能力声明的请求头名。 */
export const CLIENT_CAPABILITIES_HEADER = 'x-snap3d-capabilities'

/**
 * 当前 Web/桌面客户端真正能读写的场景能力。
 *
 * M2 落地修改器、UV 投影与材质槽；M3 落地自定义网格；M4 落地 physical 材质、
 * 进阶灯光与集合；M5 落地关键帧动画。旧客户端保存含 animation 字段的场景时
 * 服务端继续返回 409。
 */
export const CURRENT_CLIENT_SCENE_CAPABILITIES: readonly SceneCapability[] = [
  'modifiers',
  'uvProjection',
  'materialSlots',
  'meshEdit',
  'physicalMaterial',
  'lighting',
  'collections',
  'animation',
  'linkedInstances',
]

const CAPABILITY_SET = new Set<string>(SCENE_CAPABILITIES)

/** M4：physical 材质物性键；只认实际写了非零值的字段。 */
const PHYSICAL_KEYS = [
  'clearcoat',
  'clearcoatRoughness',
  'transmission',
  'thickness',
  'ior',
  'sheen',
  'sheenRoughness',
  'sheenColor',
  'iridescence',
  'iridescenceIOR',
  'anisotropy',
  'anisotropyRotation',
] as const

function usesPhysicalMaterial(material: Record<string, unknown>): boolean {
  return PHYSICAL_KEYS.some((key) => {
    const value = material[key]
    if (typeof value === 'number') return Number.isFinite(value) && value !== 0
    return value !== undefined && value !== null
  })
}

function usesAdvancedLighting(light: Record<string, unknown>): boolean {
  if (light.kind === 'rectArea') return true
  if (typeof light.colorTemperature === 'number') return true
  if (typeof light.ies === 'string' && light.ies !== 'off') return true
  if (hasEntries(light.linkNodeIds) || hasEntries(light.linkCollectionIds)) return true
  return false
}

export function isSceneCapability(value: unknown): value is SceneCapability {
  return typeof value === 'string' && CAPABILITY_SET.has(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasEntries(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0
}

/**
 * 扫描原始场景 JSON，返回其依赖的能力（按 SCENE_CAPABILITIES 固定顺序）。
 * 只认“实际使用了新字段”，不因为字段存在但为空数组就要求能力。
 */
export function requiredCapabilities(scene: unknown): SceneCapability[] {
  if (!isRecord(scene)) return []

  const required = new Set<SceneCapability>()

  if (isRecord(scene.animation)) required.add('animation')
  if (hasEntries(scene.collections)) required.add('collections')

  const nodes = Array.isArray(scene.nodes) ? scene.nodes : []
  for (const node of nodes) {
    if (!isRecord(node)) continue

    if (node.type === 'group' && typeof node.linkedSourceId === 'string') {
      required.add('linkedInstances')
    }

    if (hasEntries(node.modifiers)) required.add('modifiers')
    if (
      hasEntries(node.materialSlots) ||
      hasEntries(node.groupSlots) ||
      hasEntries(node.faceSlots)
    ) {
      required.add('materialSlots')
    }

    if (isRecord(node.light) && usesAdvancedLighting(node.light)) required.add('lighting')

    const geometry = isRecord(node.geometry) ? node.geometry : null
    if (geometry?.kind === 'custom') required.add('meshEdit')
  }

  const materials = isRecord(scene.materials) ? Object.values(scene.materials) : []
  for (const material of materials) {
    if (!isRecord(material)) continue
    if (typeof material.projection === 'string') required.add('uvProjection')
    if (usesPhysicalMaterial(material)) required.add('physicalMaterial')
  }

  return SCENE_CAPABILITIES.filter((capability) => required.has(capability))
}

/** 解析请求头/能力列表；未知值忽略，返回固定顺序、去重后的结果。 */
export function readClientCapabilities(value: string | null | undefined): SceneCapability[] {
  if (!value) return []

  const tokens = value
    .split(/[,\s]+/)
    .map((token) => token.trim())
    .filter(Boolean)

  const declared = new Set(tokens.filter(isSceneCapability))
  return SCENE_CAPABILITIES.filter((capability) => declared.has(capability))
}

export function formatClientCapabilities(capabilities: readonly SceneCapability[]): string {
  const declared = new Set(capabilities)
  return SCENE_CAPABILITIES.filter((capability) => declared.has(capability)).join(',')
}

/** required 中未被 declared 覆盖的能力；用于生成 409 的字段说明。 */
export function missingCapabilities(
  required: readonly SceneCapability[],
  declared: readonly SceneCapability[],
): SceneCapability[] {
  const declaredSet = new Set(declared)
  return required.filter((capability) => !declaredSet.has(capability))
}

/**
 * 分享页/只读端使用：返回当前运行时缺少的能力；为空表示可以渲染。
 * 发布场景不能绕过保存侧能力协商，但旧缓存 bundle 仍需这道只读门槛。
 */
export function detectSceneCapabilityGate(
  scene: unknown,
  supported: readonly SceneCapability[] = CURRENT_CLIENT_SCENE_CAPABILITIES,
): SceneCapability[] {
  return missingCapabilities(requiredCapabilities(scene), supported)
}
