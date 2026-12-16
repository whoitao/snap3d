import { createEducationTemplateScene, type Scene } from '@snap3d/scene'

import type { EducationTemplateSeedKind } from './education-content'

/** 教育教学模板 kind → 场景底稿；保存前由调用方 composeSceneV3 校验。 */
export function createEducationSeedTemplateScene(kind: EducationTemplateSeedKind): Scene {
  return createEducationTemplateScene(kind)
}

/** 与项目类型 config.sceneLimits 对齐的模板预算。 */
export const EDUCATION_TEMPLATE_LIMITS = {
  maxNodes: 400,
  maxTriangles: 200_000,
  maxShadowLights: 6,
} as const
