'use client'

import type {
  CameraBookmark,
  RenderProfilePostProcessing,
  SceneV3Presentation,
} from '@snap3d/scene'
import { create } from 'zustand'

/**
 * D9/D10/D11 的编辑器渲染覆盖层。
 *
 * 这些字段一一对应 Scene v3（editor.bookmarks / rendering.postProcessing /
 * rendering.shadows.type+radius / environment.environmentIntensity /
 * materials.*.envMapIntensity / light.groundColor）。V2.1.1 起：
 * - 打开 v3 项目时由持久化场景 hydrate（`attach(projectId, initial)`）；
 * - 编辑过程仍走本层以保证 Inspector 响应速度，保存时合回 v3；
 * - localStorage 只做刷新兜底，不再是分享页/发布快照的唯一来源。
 */
export interface EditorRenderSettings {
  postProcessing: RenderProfilePostProcessing
  shadowType: 'pcfsoft' | 'vsm'
  shadowRadius: number
  /** null 表示跟随环境预设；数值表示本项目覆盖。 */
  environmentIntensity: number | null
  /** 材质 id → envMapIntensity（默认 1）。 */
  materialEnvMapIntensity: Record<string, number>
  /** 灯光节点 id → 半球地色（v3 字段的本地覆盖）。 */
  hemisphereGroundColors: Record<string, string>
  /** 视角书签（v3 editor.bookmarks 的本地副本）。 */
  bookmarks: CameraBookmark[]
}

interface RenderSettingsState extends EditorRenderSettings {
  projectId: string | null
  /** 进入项目：优先读取本地兜底，其次使用持久化 v3 展示字段。 */
  attach: (projectId: string, initial?: EditorRenderSettings) => void
  /** 恢复版本/丢弃本地草稿：强制采用给定快照并覆盖本地兜底。 */
  adopt: (projectId: string, initial: EditorRenderSettings) => void
  update: (patch: Partial<EditorRenderSettings>) => void
  setPostProcessing: (postProcessing: RenderProfilePostProcessing) => void
  setShadow: (type: 'pcfsoft' | 'vsm', radius: number) => void
  setEnvironmentIntensity: (value: number | null) => void
  setMaterialEnvMapIntensity: (materialId: string, value: number) => void
  setHemisphereGroundColor: (nodeId: string, color: string | null) => void
  addBookmark: (bookmark: CameraBookmark) => boolean
  renameBookmark: (id: string, name: string) => void
  removeBookmark: (id: string) => void
}

export const MAX_CAMERA_BOOKMARKS = 20

function createDefaultPostProcessing(): RenderProfilePostProcessing {
  return { version: 1, enabled: false, quality: 'medium', effects: [] }
}

export const DEFAULT_EDITOR_RENDER_SETTINGS: EditorRenderSettings = {
  postProcessing: createDefaultPostProcessing(),
  shadowType: 'pcfsoft',
  shadowRadius: 1,
  environmentIntensity: null,
  materialEnvMapIntensity: {},
  hemisphereGroundColors: {},
  bookmarks: [],
}

/** 持久化 v3 展示字段 → 编辑器本地覆盖层（同一语义，便于 Inspector 直接读写）。 */
export function editorRenderSettingsFromPresentation(
  presentation: SceneV3Presentation,
): EditorRenderSettings {
  return {
    postProcessing: presentation.postProcessing,
    shadowType: presentation.shadowType,
    shadowRadius: presentation.shadowRadius,
    environmentIntensity: presentation.environmentIntensity,
    materialEnvMapIntensity: { ...presentation.materialEnvMapIntensity },
    hemisphereGroundColors: { ...presentation.hemisphereGroundColors },
    bookmarks: presentation.bookmarks.map((bookmark) => ({ ...bookmark })),
  }
}

/** 编辑器本地覆盖层 → 持久化 v3 展示字段。 */
export function presentationFromEditorRenderSettings(
  settings: EditorRenderSettings,
): SceneV3Presentation {
  return {
    postProcessing: settings.postProcessing,
    shadowType: settings.shadowType,
    shadowRadius: settings.shadowRadius,
    environmentIntensity: settings.environmentIntensity,
    materialEnvMapIntensity: settings.materialEnvMapIntensity,
    hemisphereGroundColors: settings.hemisphereGroundColors,
    bookmarks: settings.bookmarks,
  }
}

const STORAGE_PREFIX = 'snap3d:render-settings:'

function cloneDefaults(): EditorRenderSettings {
  return {
    ...DEFAULT_EDITOR_RENDER_SETTINGS,
    postProcessing: createDefaultPostProcessing(),
    materialEnvMapIntensity: {},
    hemisphereGroundColors: {},
    bookmarks: [],
  }
}

function readSettings(projectId: string): EditorRenderSettings | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${projectId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<EditorRenderSettings>
    return {
      postProcessing: parsed.postProcessing ?? createDefaultPostProcessing(),
      shadowType: parsed.shadowType === 'vsm' ? 'vsm' : 'pcfsoft',
      shadowRadius:
        typeof parsed.shadowRadius === 'number' && Number.isFinite(parsed.shadowRadius)
          ? parsed.shadowRadius
          : 1,
      environmentIntensity:
        typeof parsed.environmentIntensity === 'number' &&
        Number.isFinite(parsed.environmentIntensity)
          ? parsed.environmentIntensity
          : null,
      materialEnvMapIntensity: parsed.materialEnvMapIntensity ?? {},
      hemisphereGroundColors: parsed.hemisphereGroundColors ?? {},
      bookmarks: Array.isArray(parsed.bookmarks)
        ? parsed.bookmarks.slice(0, MAX_CAMERA_BOOKMARKS)
        : [],
    }
  } catch {
    return null
  }
}

function cloneSettings(settings: EditorRenderSettings): EditorRenderSettings {
  return {
    postProcessing: settings.postProcessing,
    shadowType: settings.shadowType,
    shadowRadius: settings.shadowRadius,
    environmentIntensity: settings.environmentIntensity,
    materialEnvMapIntensity: { ...settings.materialEnvMapIntensity },
    hemisphereGroundColors: { ...settings.hemisphereGroundColors },
    bookmarks: settings.bookmarks.map((bookmark) => ({ ...bookmark })),
  }
}

function writeSettings(projectId: string | null, settings: EditorRenderSettings) {
  if (!projectId || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${projectId}`, JSON.stringify(settings))
  } catch {
    // 本地存储不可用（隐私模式/配额）时退化为内存态，不阻塞编辑。
  }
}

export const useEditorRenderSettings = create<RenderSettingsState>((set, get) => {
  const persist = (patch: Partial<EditorRenderSettings>) => {
    const state = get()
    const next: EditorRenderSettings = {
      postProcessing: patch.postProcessing ?? state.postProcessing,
      shadowType: patch.shadowType ?? state.shadowType,
      shadowRadius: patch.shadowRadius ?? state.shadowRadius,
      environmentIntensity:
        patch.environmentIntensity !== undefined
          ? patch.environmentIntensity
          : state.environmentIntensity,
      materialEnvMapIntensity: patch.materialEnvMapIntensity ?? state.materialEnvMapIntensity,
      hemisphereGroundColors: patch.hemisphereGroundColors ?? state.hemisphereGroundColors,
      bookmarks: patch.bookmarks ?? state.bookmarks,
    }
    set(next)
    writeSettings(state.projectId, next)
  }

  return {
    ...cloneDefaults(),
    projectId: null,

    attach: (projectId, initial) => {
      if (get().projectId === projectId) return
      const stored = readSettings(projectId)
      const next = stored ?? (initial ? cloneSettings(initial) : cloneDefaults())
      set({ projectId, ...next })
      // 首次进入且没有本地兜底时，把持久化 v3 值落到本地，刷新后保持一致。
      if (!stored && initial) writeSettings(projectId, next)
    },

    adopt: (projectId, initial) => {
      const next = cloneSettings(initial)
      set({ projectId, ...next })
      writeSettings(projectId, next)
    },

    update: (patch) => persist(patch),

    setPostProcessing: (postProcessing) => persist({ postProcessing }),

    setShadow: (type, radius) =>
      persist({ shadowType: type, shadowRadius: Math.min(50, Math.max(0, radius)) }),

    setEnvironmentIntensity: (value) =>
      persist({
        environmentIntensity:
          value === null ? null : Math.min(4, Math.max(0, Number.isFinite(value) ? value : 1)),
      }),

    setMaterialEnvMapIntensity: (materialId, value) => {
      const next = { ...get().materialEnvMapIntensity }
      const clamped = Math.min(2, Math.max(0, Number.isFinite(value) ? value : 1))
      if (Math.abs(clamped - 1) < 0.001) delete next[materialId]
      else next[materialId] = clamped
      persist({ materialEnvMapIntensity: next })
    },

    setHemisphereGroundColor: (nodeId, color) => {
      const next = { ...get().hemisphereGroundColors }
      if (!color) delete next[nodeId]
      else next[nodeId] = color
      persist({ hemisphereGroundColors: next })
    },

    addBookmark: (bookmark) => {
      const state = get()
      if (state.bookmarks.length >= MAX_CAMERA_BOOKMARKS) return false
      persist({ bookmarks: [...state.bookmarks, bookmark] })
      return true
    },

    renameBookmark: (id, name) =>
      persist({
        bookmarks: get().bookmarks.map((item) =>
          item.id === id ? { ...item, name: name.trim().slice(0, 80) || item.name } : item,
        ),
      }),

    removeBookmark: (id) =>
      persist({ bookmarks: get().bookmarks.filter((item) => item.id !== id) }),
  }
})
