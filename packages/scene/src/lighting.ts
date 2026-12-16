import type { LightNodeConfig, Scene, SceneNode } from './schema'

/**
 * M4-2：灯光进阶（纯函数）
 * ========================
 *
 * - 色温：Kelvin → RGB 近似（Tanner Helland 拟合），只用于展示色；
 * - IES：不解析任意文件，提供 4 个常用配光预设，运行时降级为聚光灯参数；
 * - 灯光链接：`linkNodeIds` / `linkCollectionIds` 解析成节点集合，渲染端用
 *   `Object3D.layers` 实现“只照亮指定对象”。glTF 不支持，导出时提示。
 */

export const KELVIN_MIN = 1000
export const KELVIN_MAX = 20000

/** 链接灯光所在层；默认层为 0，链接目标同时启用层 1。 */
export const LIGHT_LINK_LAYER = 1

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Kelvin → #rrggbb 近似；非法输入回退 6500K。 */
export function kelvinToHex(kelvin: number): string {
  const value = Number.isFinite(kelvin) ? clamp(kelvin, KELVIN_MIN, KELVIN_MAX) : 6500
  const t = value / 100

  let red: number
  let green: number
  let blue: number

  if (t <= 66) {
    red = 255
    green = 99.4708025861 * Math.log(t) - 161.1195681661
    blue = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307
  } else {
    red = 329.698727446 * (t - 60) ** -0.1332047592
    green = 288.1221695283 * (t - 60) ** -0.0755148492
    blue = 255
  }

  const channel = (input: number) =>
    Math.round(clamp(input, 0, 255))
      .toString(16)
      .padStart(2, '0')
  return `#${channel(red)}${channel(green)}${channel(blue)}`
}

/** 灯光最终颜色：色温存在时优先。 */
export function resolveLightColor(
  light: Pick<LightNodeConfig, 'color' | 'colorTemperature'>,
): string {
  if (typeof light.colorTemperature === 'number' && Number.isFinite(light.colorTemperature)) {
    return kelvinToHex(light.colorTemperature)
  }
  return light.color
}

type LightIesPreset = NonNullable<LightNodeConfig['ies']>

export interface IesProfile {
  key: Exclude<LightIesPreset, 'off'>
  angle: number
  penumbra: number
  /** 相对原强度的倍率（IES 峰值集中后的等效值）。 */
  intensityScale: number
  /** 相对原照射距离的倍率。 */
  distanceScale: number
  note: string
}

export const LIGHT_IES_PROFILES: Record<Exclude<LightIesPreset, 'off'>, IesProfile> = {
  downlight: {
    key: 'downlight',
    angle: Math.PI / 5,
    penumbra: 0.45,
    intensityScale: 1.35,
    distanceScale: 1,
    note: '筒灯配光：窄光斑、柔边',
  },
  wallwash: {
    key: 'wallwash',
    angle: Math.PI / 3,
    penumbra: 0.9,
    intensityScale: 0.85,
    distanceScale: 1,
    note: '洗墙配光：宽光斑、强柔边',
  },
  spot: {
    key: 'spot',
    angle: Math.PI / 9,
    penumbra: 0.15,
    intensityScale: 1.8,
    distanceScale: 1.2,
    note: '窄光束：小角度、硬边',
  },
}

/**
 * IES 预设 → 聚光灯参数。只对 point/spot/rectArea 生效；
 * 其它灯型返回 null（UI 应提示“IES 仅用于点光/聚光/面光”）。
 */
export function resolveIesLighting(
  light: LightNodeConfig,
): { angle: number; penumbra: number; intensity: number; distance?: number } | null {
  const preset = light.ies
  if (!preset || preset === 'off') return null
  if (light.kind !== 'point' && light.kind !== 'spot' && light.kind !== 'rectArea') return null

  const profile = LIGHT_IES_PROFILES[preset]
  if (!profile) return null

  return {
    angle: profile.angle,
    penumbra: profile.penumbra,
    intensity: Math.min(50, light.intensity * profile.intensityScale),
    distance: light.distance ? light.distance * profile.distanceScale : undefined,
  }
}

/** glTF 与 three 的核心灯光类型；面光不支持阴影。 */
export function lightSupportsShadow(kind: LightNodeConfig['kind']): boolean {
  return kind !== 'rectArea'
}

export function hasLightLinks(light: LightNodeConfig): boolean {
  return Boolean(light.linkNodeIds?.length || light.linkCollectionIds?.length)
}

function collectDescendantIds(scene: Scene, rootIds: Iterable<string>): Set<string> {
  const children = new Map<string, string[]>()
  for (const node of scene.nodes) {
    if (!node.parentId) continue
    const list = children.get(node.parentId) ?? []
    list.push(node.id)
    children.set(node.parentId, list)
  }

  const result = new Set<string>()
  const queue = [...rootIds]
  while (queue.length > 0) {
    const id = queue.shift()!
    if (result.has(id)) continue
    result.add(id)
    queue.push(...(children.get(id) ?? []))
  }
  return result
}

/**
 * 灯光链接解析：节点链接包含其子树；集合链接包含集合子树内的全部节点。
 * 返回稳定排序的节点 id；未配置链接返回空数组（表示照亮全部）。
 */
export function resolveLinkedNodeIds(scene: Scene, light: LightNodeConfig): string[] {
  if (!hasLightLinks(light)) return []

  const roots = new Set<string>(light.linkNodeIds ?? [])
  if (light.linkCollectionIds?.length) {
    const collectionIds = new Set<string>()
    const stack = [...light.linkCollectionIds]
    while (stack.length > 0) {
      const id = stack.pop()!
      if (collectionIds.has(id)) continue
      collectionIds.add(id)
      for (const collection of scene.collections ?? []) {
        if (collection.parentId === id) stack.push(collection.id)
      }
    }
    for (const node of scene.nodes) {
      if (node.collectionId && collectionIds.has(node.collectionId)) roots.add(node.id)
    }
  }

  return [...collectDescendantIds(scene, roots)].sort()
}

/** 渲染端归一化：灯节点 id → 链接目标集合；未链接的灯不出现在结果中。 */
export function resolveLightLinks(scene: Scene): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>()
  for (const node of scene.nodes) {
    if (node.type !== 'light') continue
    if (!hasLightLinks(node.light)) continue
    result.set(node.id, new Set(resolveLinkedNodeIds(scene, node.light)))
  }
  return result
}

/** 灯光节点是否只影响部分对象（用于导出提示）。 */
export function sceneHasLightLinks(scene: Scene): boolean {
  return scene.nodes.some((node: SceneNode) => node.type === 'light' && hasLightLinks(node.light))
}
