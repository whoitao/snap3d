import { parseSceneV3, type SceneV3 } from '@snap3d/scene'

export interface ImportedSceneFile {
  /** 去掉 .snap3d / .snap3d.json 后的项目名。 */
  name: string
  /** 场景内的项目类型代码，用于匹配可用的项目类型。 */
  projectType: string
  nodeCount: number
  scene: SceneV3
}

export type SceneImportResult =
  { ok: true; file: ImportedSceneFile } | { ok: false; reason: 'json' | 'schema'; detail: string }

/** 场景文件里的项目名：文件名去掉扩展名，空名回退 Snap3D。 */
export function projectNameFromFile(fileName: string): string {
  const base = fileName
    .trim()
    .replace(/\.snap3d(\.json)?$/i, '')
    .trim()
    .slice(0, 80)
  return base || 'Snap3D'
}

/**
 * 导入前先在本地校验场景：
 * 1. 必须是 JSON 对象；
 * 2. 走 parseSceneV3（v1/v2 自动迁移到 v3），避免把坏数据送到服务端。
 */
export function parseSceneImport(fileName: string, text: string): SceneImportResult {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, reason: 'json', detail: 'invalid-json' }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, reason: 'schema', detail: 'not-an-object' }
  }

  const parsed = parseSceneV3(value)
  if (parsed.success === false) {
    const issue = parsed.issues[0]
    const detail = issue
      ? `${issue.path.join('.') || 'scene'} ${issue.message}`.trim()
      : 'invalid-scene'
    return { ok: false, reason: 'schema', detail }
  }

  return {
    ok: true,
    file: {
      name: projectNameFromFile(fileName),
      projectType: parsed.data.projectType,
      nodeCount: parsed.data.nodes.length,
      scene: parsed.data,
    },
  }
}
