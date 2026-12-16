import { createDefaultScene, createEducationTemplateScene, type Scene } from '@snap3d/scene'
import type { ProjectTypeView } from '@snap3d/shared'

/** 教育教学类型 code；新建项目走默认模板而不是空场景。 */
export const EDUCATION_PROJECT_TYPE_CODE = 'education'

export interface CreateInitialProjectSceneOptions {
  /** 后台 scene_templates 里的默认 v3 场景；缺失时回退代码内置模板。 */
  templateScene?: Record<string, unknown> | null
}

/**
 * 新建项目的初始场景（仅在客户端未带 scene 时使用）。
 *
 * - education：优先取该类型默认 scene_template（v3），数据库不可用或未配置时
 *   回退到代码内置的「地球自转」模板；
 * - 其它类型：保持原有空场景逻辑，只带默认相机。
 */
export function createInitialProjectScene(
  projectType: Pick<ProjectTypeView, 'code' | 'config'>,
  options: CreateInitialProjectSceneOptions = {},
): Scene {
  if (projectType.code !== EDUCATION_PROJECT_TYPE_CODE) {
    return createDefaultScene({
      projectType: projectType.code,
      camera: projectType.config.defaultCamera,
    })
  }

  if (options.templateScene) return options.templateScene as unknown as Scene
  return createEducationTemplateScene('earth')
}
