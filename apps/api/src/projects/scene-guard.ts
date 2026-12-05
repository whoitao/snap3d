import {
  ERROR_CODES,
  type ProjectTypeView,
  type SceneBudgetAdvice,
  type SceneBudgetFailureDetail,
} from '@snap3d/shared'
import {
  DEFAULT_SCENE_LIMITS,
  SCENE_SCHEMA_VERSION,
  SCENE_V3_SCHEMA_VERSION,
  computeSceneBudget,
  parseScene,
  parseSceneV3,
  toSceneBudgetFailureDetail,
  type SceneBudgetModelCatalog,
  type SceneBudgetResult,
  type SceneBudgetScene,
} from '@snap3d/scene'

/**
 * 发布 / 恢复 / 保存共用的 Scene 闸门：
 * 1. 按目标写入版本校验（v3 走 parseSceneV3，v1/v2 入参由迁移/parseScene 处理）；
 * 2. 用 A5 预算做体检；
 * 失败时返回可直接交给 fail() 的结构。
 */
export function validateSceneForType(
  scene: Record<string, unknown>,
  projectType: ProjectTypeView,
  targetVersion: number = SCENE_SCHEMA_VERSION,
):
  | { ok: true; scene: Record<string, unknown> }
  | { ok: false; message: string; fields: Record<string, string> } {
  const limits = {
    maxNodes: projectType.config.sceneLimits.maxNodes,
    maxShadowLights: projectType.config.sceneLimits.maxShadowLights,
  }
  const parsed =
    targetVersion >= SCENE_V3_SCHEMA_VERSION
      ? parseSceneV3(scene, limits)
      : parseScene(scene, limits)

  if (parsed.success === false) {
    const fields: Record<string, string> = {}
    for (const issue of parsed.issues.slice(0, 20)) {
      const key = issue.path.length > 0 ? `scene.${issue.path.join('.')}` : 'scene'
      if (!(key in fields)) fields[key] = issue.message
    }
    return { ok: false, message: '场景数据不合法', fields }
  }

  if (parsed.warnings.length > 0) {
    console.warn(
      '[snap3d-api] scene migration warnings',
      parsed.warnings.map((warning) => warning.code).join(','),
      `projectType=${projectType.code}`,
    )
  }

  if (parsed.data.projectType !== projectType.code) {
    return {
      ok: false,
      message: '场景项目类型与项目不一致',
      fields: { 'scene.projectType': '场景项目类型与项目不一致' },
    }
  }

  return { ok: true, scene: parsed.data as unknown as Record<string, unknown> }
}

export function budgetLimits(projectType: ProjectTypeView) {
  return {
    maxNodes: projectType.config.sceneLimits.maxNodes,
    maxTriangles: projectType.config.sceneLimits.maxTriangles,
    maxShadowLights: projectType.config.sceneLimits.maxShadowLights,
    maxBytes: DEFAULT_SCENE_LIMITS.maxBytes,
  }
}

function budgetSuggestion(advice: SceneBudgetAdvice, locale: string): string {
  const zh = locale === 'zh-CN'
  switch (advice) {
    case 'reduce_nodes':
      return zh
        ? '请删除或合并不必要的节点后重试'
        : 'Remove or merge unnecessary nodes and try again'
    case 'reduce_triangles':
      return zh
        ? '请删除或简化高面数对象（见响应中的节点明细）后重试'
        : 'Remove or simplify high-poly objects (see node details) and try again'
    case 'disable_shadow_lights':
      return zh
        ? '请关闭部分灯光的阴影投射后重试'
        : 'Disable shadow casting on some lights and try again'
    case 'reduce_scene_bytes':
      return zh
        ? '请减少节点/材质数量，或缩短名称与贴图路径后重试'
        : 'Reduce nodes/materials or shorten names and texture paths, then try again'
    case 'replace_unknown_geometry':
      return zh
        ? '请升级客户端或移除无法识别的几何对象后重试'
        : 'Upgrade the client or remove the unknown geometry, then try again'
  }
}

function describeBudgetViolation(
  violation: SceneBudgetResult['violations'][number],
  result: SceneBudgetResult,
  locale: string,
): string {
  const zh = locale === 'zh-CN'
  switch (violation.metric) {
    case 'nodes':
      return zh
        ? `节点 ${violation.value} 个，超过上限 ${violation.limit}`
        : `${violation.value} nodes exceed the limit of ${violation.limit}`
    case 'triangles':
      return zh
        ? `三角面 ${violation.value}，超过上限 ${violation.limit}`
        : `${violation.value} triangles exceed the limit of ${violation.limit}`
    case 'shadowLights':
      return zh
        ? `阴影灯 ${violation.value} 盏，超过上限 ${violation.limit}`
        : `${violation.value} shadow lights exceed the limit of ${violation.limit}`
    case 'bytes':
      return zh
        ? `场景体积 ${violation.value} 字节，超过上限 ${violation.limit}`
        : `Scene size ${violation.value} bytes exceeds the limit of ${violation.limit}`
    case 'unknownGeometry': {
      const shapes = [
        ...new Set(
          result.breakdown
            .filter((node) => violation.nodeIds.includes(node.id))
            .map((node) => node.shape),
        ),
      ]
      return zh
        ? `包含 ${violation.value} 个无法估算的几何形状${shapes.length > 0 ? `（${shapes.join('、')}）` : ''}`
        : `${violation.value} geometries cannot be estimated${
            shapes.length > 0 ? ` (${shapes.join(', ')})` : ''
          }`
    }
  }
}

/** 把预算结果转换为 422 响应：message 给人看，fields 给表单，budget 给程序。 */
export function budgetFailure(
  result: SceneBudgetResult,
  locale: string,
  action: SceneGuardAction = 'publish',
): { message: string; fields: Record<string, string>; budget: SceneBudgetFailureDetail } {
  const zh = locale === 'zh-CN'
  const parts = result.violations.map((violation) =>
    describeBudgetViolation(violation, result, locale),
  )
  const message = `${parts.join(zh ? '；' : '; ')}${
    zh
      ? action === 'restore'
        ? '，无法恢复'
        : '，无法发布'
      : action === 'restore'
        ? '. Restore is blocked.'
        : '. Publishing is blocked.'
  }`

  const fields: Record<string, string> = { scene: message }
  for (const violation of result.violations) {
    fields[`scene.budget.${violation.metric}`] = describeBudgetViolation(violation, result, locale)
  }

  const detail = toSceneBudgetFailureDetail(result)
  detail.violations = detail.violations.map((violation) => ({
    ...violation,
    suggestion: budgetSuggestion(violation.advice, locale),
  }))

  return { message, fields, budget: detail }
}

export type SceneGuardAction = 'publish' | 'restore'

export type SceneGuardFailure = {
  ok: false
  status: 400 | 422
  code: typeof ERROR_CODES.VALIDATION_FAILED | typeof ERROR_CODES.SCENE_BUDGET_EXCEEDED
  message: string
  fields: Record<string, string>
  budget?: SceneBudgetFailureDetail
}

export type SceneGuardResult =
  { ok: true; scene: Record<string, unknown>; budget: SceneBudgetResult } | SceneGuardFailure

/**
 * 发布 / 恢复的完整闸门：原始快照先做预算预检（未知几何也能得到明确 422），
 * 再走 Schema 校验与迁移，最后按迁移后的结构复测一次字节口径。
 */
export function guardSceneForProjectType(
  rawScene: Record<string, unknown>,
  projectType: ProjectTypeView,
  locale: string,
  action: SceneGuardAction = 'publish',
  targetVersion: number = SCENE_SCHEMA_VERSION,
  modelCatalog?: SceneBudgetModelCatalog,
): SceneGuardResult {
  const limits = budgetLimits(projectType)

  const rawBudget = computeSceneBudget(rawScene as unknown as SceneBudgetScene, {
    limits,
    modelCatalog,
  })
  if (!rawBudget.ok) {
    const failure = budgetFailure(rawBudget, locale, action)
    return {
      ok: false,
      status: 422,
      code: ERROR_CODES.SCENE_BUDGET_EXCEEDED,
      ...failure,
    }
  }

  const parsed = validateSceneForType(rawScene, projectType, targetVersion)
  if (parsed.ok === false) {
    return {
      ok: false,
      status: 400,
      code: ERROR_CODES.VALIDATION_FAILED,
      message: parsed.message,
      fields: parsed.fields,
    }
  }

  const budget = computeSceneBudget(parsed.scene as unknown as SceneBudgetScene, {
    limits,
    modelCatalog,
  })
  if (!budget.ok) {
    const failure = budgetFailure(budget, locale, action)
    return {
      ok: false,
      status: 422,
      code: ERROR_CODES.SCENE_BUDGET_EXCEEDED,
      ...failure,
    }
  }

  return { ok: true, scene: parsed.scene, budget }
}
