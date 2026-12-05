import type { SceneV3Presentation } from '@snap3d/scene'
import { describe, expect, it } from 'vitest'

import {
  DEFAULT_EDITOR_RENDER_SETTINGS,
  editorRenderSettingsFromPresentation,
  presentationFromEditorRenderSettings,
} from './render-settings'

const presentation: SceneV3Presentation = {
  postProcessing: {
    version: 1,
    enabled: true,
    quality: 'high',
    effects: [
      {
        type: 'bloom',
        enabled: true,
        intensity: 1.5,
        luminanceThreshold: 0.8,
        luminanceSmoothing: 0.2,
      },
      { type: 'smaa', enabled: true },
    ],
  },
  shadowType: 'vsm',
  shadowRadius: 2,
  environmentIntensity: 1.4,
  materialEnvMapIntensity: { mat_a: 1.2 },
  hemisphereGroundColors: { light_a: '#112233' },
  bookmarks: [
    {
      id: 'bm_1',
      name: '入口',
      position: [1, 2, 3],
      target: [0, 1, 0],
      kind: 'perspective',
      fov: 50,
    },
  ],
}

describe('V2.1.1 · v3 展示字段与编辑器覆盖层', () => {
  it('持久化字段进入编辑器后往返不丢值', () => {
    const settings = editorRenderSettingsFromPresentation(presentation)
    expect(settings.environmentIntensity).toBe(1.4)
    expect(settings.shadowType).toBe('vsm')
    expect(settings.materialEnvMapIntensity).toEqual({ mat_a: 1.2 })
    expect(settings.hemisphereGroundColors).toEqual({ light_a: '#112233' })
    expect(settings.bookmarks).toEqual(presentation.bookmarks)

    expect(presentationFromEditorRenderSettings(settings)).toEqual(presentation)
  })

  it('v1/v2 默认展示字段直接对应编辑器默认值', () => {
    const defaults = presentationFromEditorRenderSettings(DEFAULT_EDITOR_RENDER_SETTINGS)
    expect(defaults.environmentIntensity).toBeNull()
    expect(defaults.shadowType).toBe('pcfsoft')
    expect(defaults.shadowRadius).toBe(1)
    expect(defaults.materialEnvMapIntensity).toEqual({})
    expect(defaults.hemisphereGroundColors).toEqual({})
    expect(defaults.bookmarks).toEqual([])
    expect(defaults.postProcessing.enabled).toBe(false)
  })
})
