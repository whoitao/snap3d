'use client'

import {
  isRenderQualityTier,
  suggestRenderQualityTier,
  type DeviceHints,
  type RenderQualityTier,
} from '@snap3d/scene'
import { create } from 'zustand'

/**
 * M4-5/M4-3/M4-6：视口与渲染质量设置（编辑器本地）。
 *
 * 只影响观察与预览，绝不写入 Scene：
 * - 投影/显示模式/裁切/漫游都是观察态；
 * - 质量档默认按设备能力自动选择，用户可覆盖；
 * - 自动实例化是性能预览开关，默认关闭。
 */

export const VIEW_MODES = ['orbit', 'walk', 'fly'] as const
export type ViewMode = (typeof VIEW_MODES)[number]

export const VIEWPORT_PROJECTIONS = ['auto', 'perspective', 'orthographic'] as const
export type ViewportProjection = (typeof VIEWPORT_PROJECTIONS)[number]

export const VIEWPORT_SHADINGS = ['shaded', 'wireframe', 'xray'] as const
export type ViewportShading = (typeof VIEWPORT_SHADINGS)[number]

export const CLIP_AXES = ['x', 'y', 'z'] as const
export type ClipAxis = (typeof CLIP_AXES)[number]

export type QualityChoice = 'auto' | RenderQualityTier

export interface ViewportSettings {
  viewMode: ViewMode
  projection: ViewportProjection
  shading: ViewportShading
  clipEnabled: boolean
  clipAxis: ClipAxis
  clipOffset: number
  clipFlip: boolean
  quality: QualityChoice
  autoInstancing: boolean
}

export interface ViewportState extends ViewportSettings {
  setViewMode: (mode: ViewMode) => void
  setProjection: (projection: ViewportProjection) => void
  setShading: (shading: ViewportShading) => void
  setClip: (
    patch: Partial<Pick<ViewportSettings, 'clipEnabled' | 'clipAxis' | 'clipOffset' | 'clipFlip'>>,
  ) => void
  setQuality: (quality: QualityChoice) => void
  setAutoInstancing: (value: boolean) => void
}

export const DEFAULT_VIEWPORT_SETTINGS: ViewportSettings = {
  viewMode: 'orbit',
  projection: 'auto',
  shading: 'shaded',
  clipEnabled: false,
  clipAxis: 'y',
  clipOffset: 0,
  clipFlip: false,
  quality: 'auto',
  autoInstancing: false,
}

const STORAGE_KEY = 'snap3d:viewport-settings'

function isViewMode(value: unknown): value is ViewMode {
  return VIEW_MODES.includes(value as ViewMode)
}

function isProjection(value: unknown): value is ViewportProjection {
  return VIEWPORT_PROJECTIONS.includes(value as ViewportProjection)
}

function isShading(value: unknown): value is ViewportShading {
  return VIEWPORT_SHADINGS.includes(value as ViewportShading)
}

function isClipAxis(value: unknown): value is ClipAxis {
  return CLIP_AXES.includes(value as ClipAxis)
}

function readSettings(): ViewportSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_VIEWPORT_SETTINGS }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_VIEWPORT_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<ViewportSettings>
    return {
      viewMode: isViewMode(parsed.viewMode) ? parsed.viewMode : 'orbit',
      projection: isProjection(parsed.projection) ? parsed.projection : 'auto',
      shading: isShading(parsed.shading) ? parsed.shading : 'shaded',
      clipEnabled: parsed.clipEnabled === true,
      clipAxis: isClipAxis(parsed.clipAxis) ? parsed.clipAxis : 'y',
      clipOffset:
        typeof parsed.clipOffset === 'number' && Number.isFinite(parsed.clipOffset)
          ? Math.min(50, Math.max(-50, parsed.clipOffset))
          : 0,
      clipFlip: parsed.clipFlip === true,
      quality:
        parsed.quality === 'auto' || isRenderQualityTier(parsed.quality) ? parsed.quality : 'auto',
      autoInstancing: parsed.autoInstancing === true,
    }
  } catch {
    return { ...DEFAULT_VIEWPORT_SETTINGS }
  }
}

function persist(settings: ViewportSettings) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // 本地存储不可用时退化为内存态。
  }
}

/** 浏览器设备信号 → 质量档建议；SSR 时按 medium。 */
export function detectDeviceHints(): DeviceHints {
  if (typeof navigator === 'undefined') return { cores: 4, memoryGb: 4 }
  const nav = navigator as Navigator & {
    deviceMemory?: number
    connection?: { saveData?: boolean }
    userAgentData?: { mobile?: boolean }
  }
  const mobile =
    nav.userAgentData?.mobile === true || /Android|iPhone|iPad|Mobile/i.test(nav.userAgent)
  return {
    mobile,
    cores: nav.hardwareConcurrency ?? 4,
    memoryGb: nav.deviceMemory ?? 8,
    saveData: nav.connection?.saveData === true,
  }
}

export function resolveQualityTier(choice: QualityChoice, hints?: DeviceHints): RenderQualityTier {
  if (choice !== 'auto') return choice
  return suggestRenderQualityTier(hints ?? detectDeviceHints())
}

function currentSettings(state: ViewportState): ViewportSettings {
  return {
    viewMode: state.viewMode,
    projection: state.projection,
    shading: state.shading,
    clipEnabled: state.clipEnabled,
    clipAxis: state.clipAxis,
    clipOffset: state.clipOffset,
    clipFlip: state.clipFlip,
    quality: state.quality,
    autoInstancing: state.autoInstancing,
  }
}

export const useViewportStore = create<ViewportState>((set, get) => {
  const apply = (patch: Partial<ViewportSettings>) => {
    const next = { ...currentSettings(get()), ...patch }
    set(patch)
    persist(next)
  }

  return {
    ...readSettings(),
    setViewMode: (viewMode) => apply({ viewMode }),
    setProjection: (projection) => apply({ projection }),
    setShading: (shading) => apply({ shading }),
    setClip: (patch) =>
      apply({
        ...patch,
        ...(patch.clipOffset !== undefined
          ? { clipOffset: Math.min(50, Math.max(-50, patch.clipOffset)) }
          : {}),
      }),
    setQuality: (quality) => apply({ quality }),
    setAutoInstancing: (autoInstancing) => apply({ autoInstancing }),
  }
})
