import type { Scene, SceneNode } from '@snap3d/scene'

import { readEditorView } from './editor-view'
import { createCameraNode } from './scene-factory'

/**
 * D9.3：以编辑器当前观察视角创建相机。
 *
 * 层级面板与工具栏相机菜单共用这一份取景逻辑，避免两处默认机位漂移；
 * 名称由调用方按当前语言拼接，序号按场景内已有相机数量递增。
 */
export function createCameraFromCurrentView(scene: Scene, name: string): SceneNode {
  const view = readEditorView()
  const count = scene.nodes.filter((node) => node.type === 'camera').length

  return createCameraNode({
    name: `${name} ${count + 1}`,
    position: view?.position ?? [2.4, 1.6, 3.2],
    target: view?.target ?? [0, 0.9, 0],
    kind: view?.projection ?? 'perspective',
    fov: view?.fov,
    near: view?.near,
    far: view?.far,
    zoom: view?.zoom,
  })
}
