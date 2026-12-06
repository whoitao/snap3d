import {
  createApplianceTemplateScene,
  createIndustrialTemplateScene,
  createInteriorTemplateScene,
  createTemplateScene,
  type Scene,
} from '@snap3d/scene'

import type { B3TemplateKind } from './b3-templates'

/** B3 模板 kind → 场景底稿；保存前由调用方 composeSceneV3。 */
export function createB3TemplateScene(kind: B3TemplateKind): Scene {
  if (kind === 'generic') return createTemplateScene('generic')
  if (kind === 'industrial-inspection') return createIndustrialTemplateScene('inspection')
  if (kind === 'industrial-gearbox') return createIndustrialTemplateScene('gearbox')
  if (kind === 'industrial-profile') return createIndustrialTemplateScene('profile')
  if (kind === 'appliance-fridge') return createApplianceTemplateScene('fridge')
  if (kind === 'appliance-washer') return createApplianceTemplateScene('washer')
  if (kind === 'appliance-kitchen') return createApplianceTemplateScene('kitchen')
  if (kind === 'interior-living') return createInteriorTemplateScene('living')
  if (kind === 'interior-bedroom') return createInteriorTemplateScene('bedroom')
  if (kind === 'interior-dining') return createInteriorTemplateScene('dining')
  return createInteriorTemplateScene('empty')
}

/** 各模板场景预算上限（与项目类型 sceneLimits 对齐）。 */
export const B3_TEMPLATE_LIMITS: Record<
  'generic' | 'industrial' | 'appliance' | 'interior',
  { maxNodes: number; maxShadowLights: number; maxTriangles: number }
> = {
  generic: { maxNodes: 500, maxShadowLights: 8, maxTriangles: 300_000 },
  industrial: { maxNodes: 500, maxShadowLights: 8, maxTriangles: 300_000 },
  appliance: { maxNodes: 300, maxShadowLights: 6, maxTriangles: 200_000 },
  interior: { maxNodes: 500, maxShadowLights: 8, maxTriangles: 300_000 },
}
