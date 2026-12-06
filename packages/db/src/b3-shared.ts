import type { AssetGeometry, CompositeNode, ProceduralGeometry } from '@snap3d/shared'

/**
 * B3 内容清单共用类型与几何小工具。
 *
 * - 工业零件（primitive/procedural）参数按 mm 录入，插场景时统一换算成米；
 *   工业组合件按约定用米。
 * - 家电 / 空间素材一律用米。
 * - 节点不内嵌材质，沿用素材级 materialKey，保持清单紧凑。
 */

export const B3_LOCALES = [
  'zh-CN',
  'zh-TW',
  'en-US',
  'ja-JP',
  'ko-KR',
  'fr-FR',
  'de-DE',
  'es-ES',
  'pt-BR',
  'ru-RU',
  'ar-SA',
  'hi-IN',
  'id-ID',
  'vi-VN',
] as const

export type B3Locale = (typeof B3_LOCALES)[number]
export type Localized = Record<B3Locale, string>

export type B3ProjectType = 'industrial' | 'appliance' | 'interior' | 'generic'

export interface B3AssetSeed {
  key: string
  projectType: B3ProjectType
  category: string
  room?: 'living' | 'bedroom' | 'kitchen' | 'bath'
  materialKey: string
  familyKey: string
  variantParams: Record<string, unknown>
  tags: string[]
  name: Localized
  geometry: AssetGeometry
  sortOrder: number
}

export type Vec3 = [number, number, number]

export function groupNode(
  id: string,
  name: string,
  position: Vec3 = [0, 0, 0],
  parentId: string | null = null,
): CompositeNode {
  return {
    id,
    name,
    parentId,
    type: 'group',
    transform: { position, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    visible: true,
    castShadow: true,
    receiveShadow: true,
  }
}

export function meshBox(
  id: string,
  name: string,
  position: Vec3,
  size: Vec3,
  parentId: string | null,
  rotation: [number, number, number, number] = [0, 0, 0, 1],
): CompositeNode {
  return {
    id,
    name,
    parentId,
    type: 'mesh',
    transform: { position, rotation, scale: [1, 1, 1] },
    geometry: {
      kind: 'primitive',
      shape: 'box',
      params: { width: size[0], height: size[1], depth: size[2] },
    },
    visible: true,
    castShadow: true,
    receiveShadow: true,
  }
}

export function meshCylinder(
  id: string,
  name: string,
  position: Vec3,
  radius: number,
  height: number,
  parentId: string | null,
  rotation: [number, number, number, number] = [0, 0, 0, 1],
  radialSegments = 24,
): CompositeNode {
  return {
    id,
    name,
    parentId,
    type: 'mesh',
    transform: { position, rotation, scale: [1, 1, 1] },
    geometry: {
      kind: 'primitive',
      shape: 'cylinder',
      params: { radiusTop: radius, radiusBottom: radius, height, radialSegments },
    },
    visible: true,
    castShadow: true,
    receiveShadow: true,
  }
}

export function meshRoundedBox(
  id: string,
  name: string,
  position: Vec3,
  size: Vec3,
  parentId: string | null,
  radius = 0.02,
  rotation: [number, number, number, number] = [0, 0, 0, 1],
): CompositeNode {
  return {
    id,
    name,
    parentId,
    type: 'mesh',
    transform: { position, rotation, scale: [1, 1, 1] },
    geometry: {
      kind: 'primitive',
      shape: 'roundedBox',
      params: {
        width: size[0],
        height: size[1],
        depth: size[2],
        radius: Math.min(radius, Math.min(size[0], size[1], size[2]) / 2),
        segments: 4,
      },
    },
    visible: true,
    castShadow: true,
    receiveShadow: true,
  }
}

export function meshTorus(
  id: string,
  name: string,
  position: Vec3,
  radius: number,
  tube: number,
  parentId: string | null,
  rotation: [number, number, number, number] = [0, 0, 0, 1],
): CompositeNode {
  return {
    id,
    name,
    parentId,
    type: 'mesh',
    transform: { position, rotation, scale: [1, 1, 1] },
    geometry: {
      kind: 'primitive',
      shape: 'torus',
      params: { radius, tube, radialSegments: 16, tubularSegments: 48 },
    },
    visible: true,
    castShadow: true,
    receiveShadow: true,
  }
}

export function meshPlane(
  id: string,
  name: string,
  position: Vec3,
  width: number,
  height: number,
  parentId: string | null,
  rotation: [number, number, number, number] = [-0.7071068, 0, 0, 0.7071068],
): CompositeNode {
  return {
    id,
    name,
    parentId,
    type: 'mesh',
    transform: { position, rotation, scale: [1, 1, 1] },
    geometry: {
      kind: 'primitive',
      shape: 'plane',
      params: { width, height },
    },
    visible: true,
    castShadow: true,
    receiveShadow: true,
  }
}

export function composite(nodes: CompositeNode[]): AssetGeometry {
  return { kind: 'composite', nodes }
}

/** 绕 X 轴 (度) 的四元数：轴向 +Y 的零件转为沿 Z 或平躺时用。 */
export function rotationX(degrees: number): [number, number, number, number] {
  const half = (degrees * Math.PI) / 360
  return [Math.sin(half), 0, 0, Math.cos(half)]
}

/** 绕 Z 轴 (度) 的四元数。 */
export function rotationZ(degrees: number): [number, number, number, number] {
  const half = (degrees * Math.PI) / 360
  return [0, 0, Math.sin(half), Math.cos(half)]
}

export function localizedName(noun: Localized, spec: string): Localized {
  const result = {} as Localized
  for (const locale of B3_LOCALES) {
    result[locale] = spec ? `${noun[locale]} ${spec}` : noun[locale]
  }
  return result
}

// —— 工业几何（mm） ——

export function gearGeometry(options: {
  module: number
  teeth: number
  faceWidth?: number
  bore?: number
  keyway?: [number, number]
  helixAngle?: number
}): ProceduralGeometry {
  return {
    kind: 'procedural',
    shape: 'involuteGear',
    params: {
      module: options.module,
      teeth: options.teeth,
      pressureAngle: 20,
      faceWidth: options.faceWidth ?? 10,
      bore: options.bore ?? 0,
      keywayWidth: options.keyway?.[0] ?? 0,
      keywayDepth: options.keyway?.[1] ?? 0,
      helixAngle: options.helixAngle ?? 0,
      samplesPerFlank: 8,
    },
  }
}

export function rackGeometry(options: {
  module: number
  teeth: number
  faceWidth?: number
  height?: number
}): ProceduralGeometry {
  return {
    kind: 'procedural',
    shape: 'rack',
    params: {
      module: options.module,
      teeth: options.teeth,
      pressureAngle: 20,
      faceWidth: options.faceWidth ?? 10,
      height: options.height ?? 10,
      samplesPerFlank: 8,
    },
  }
}

export function sprocketGeometry(options: {
  pitch: number
  teeth: number
  rollerDiameter: number
  thickness: number
  bore?: number
}): ProceduralGeometry {
  return {
    kind: 'procedural',
    shape: 'sprocket',
    params: {
      pitch: options.pitch,
      teeth: options.teeth,
      rollerDiameter: options.rollerDiameter,
      thickness: options.thickness,
      bore: options.bore ?? 0,
    },
  }
}

export function shaftGeometry(options: {
  diameter: number
  length: number
  chamfer?: number
}): ProceduralGeometry {
  return {
    kind: 'procedural',
    shape: 'shaft',
    params: {
      diameter: options.diameter,
      length: options.length,
      chamfer: options.chamfer ?? 0.5,
      radialSegments: 32,
    },
  }
}

export function bearingGeometry(options: {
  bore: number
  outerDiameter: number
  width: number
  ballCount: number
  ballDiameter: number
}): ProceduralGeometry {
  return {
    kind: 'procedural',
    shape: 'bearing',
    params: {
      bore: options.bore,
      outerDiameter: options.outerDiameter,
      width: options.width,
      ballCount: options.ballCount,
      ballDiameter: options.ballDiameter,
    },
  }
}

export function profileGeometry(
  series: '2020' | '3030' | '4040',
  length: number,
): ProceduralGeometry & { series: '2020' | '3030' | '4040' } {
  const size = series === '2020' ? 20 : series === '3030' ? 30 : 40
  return {
    kind: 'procedural',
    shape: 'extrusionProfile',
    series,
    params: { size, length, capStart: 1, capEnd: 1 },
  }
}

export function normalizeKeyPart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}
