'use client'

import {
  computeSceneBudget,
  computeTextureBudget,
  estimateDrawCalls,
  lodEligibleNodeIds,
  planEditorInstancing,
  resolveRenderQuality,
  type Scene,
} from '@snap3d/scene'
import {
  Boxes,
  ChevronDown,
  Gauge,
  PersonStanding,
  PlaneTakeoff,
  Scissors,
  View,
} from 'lucide-react'
import { useMemo, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'

import { useEditorStore } from './editor-store'
import {
  resolveQualityTier,
  useViewportStore,
  VIEWPORT_PROJECTIONS,
  VIEWPORT_SHADINGS,
  type ViewportProjection,
  type ViewportShading,
} from './viewport-settings'

/**
 * M4-3/M4-5/M4-6：视口工具条。
 * 质量档、投影、显示模式、裁切、漫游、自动实例化与性能面板；
 * 全部是编辑器本地设置，不写 Scene。
 */
export function ViewportTools({ scene }: { scene: Scene }) {
  const { messages } = useWebPreferences()
  const store = useViewportStore()
  const tier = resolveQualityTier(store.quality)
  const preset = resolveRenderQuality(tier)
  const [clipOpen, setClipOpen] = useState(false)
  const [perfOpen, setPerfOpen] = useState(false)

  const projectionLabel: Record<ViewportProjection, string> = {
    auto: messages.editorProjectionAuto,
    perspective: messages.editorProjectionPerspective,
    orthographic: messages.editorProjectionOrthographic,
  }
  const shadingLabel: Record<ViewportShading, string> = {
    shaded: messages.editorShadingShaded,
    wireframe: messages.editorShadingWireframe,
    xray: messages.editorShadingXray,
  }

  return (
    <>
      <div className="editor-view-overlay__group">
        <label className="editor-view-select" title={messages.editorQualityHint}>
          <Gauge size={13} aria-hidden="true" />
          <select
            aria-label={messages.editorQuality}
            value={store.quality}
            onChange={(event) => store.setQuality(event.target.value as typeof store.quality)}
          >
            <option value="auto">
              {messages.editorQualityAuto} · {tier}
            </option>
            <option value="low">{messages.editorQualityLow}</option>
            <option value="medium">{messages.editorQualityMedium}</option>
            <option value="high">{messages.editorQualityHigh}</option>
          </select>
        </label>

        <label className="editor-view-select" title={messages.editorProjection}>
          <View size={13} aria-hidden="true" />
          <select
            aria-label={messages.editorProjection}
            value={store.projection}
            onChange={(event) => store.setProjection(event.target.value as ViewportProjection)}
          >
            {VIEWPORT_PROJECTIONS.map((value) => (
              <option key={value} value={value}>
                {projectionLabel[value]}
              </option>
            ))}
          </select>
        </label>

        <label className="editor-view-select" title={messages.editorShading}>
          <select
            aria-label={messages.editorShading}
            value={store.shading}
            onChange={(event) => store.setShading(event.target.value as ViewportShading)}
          >
            {VIEWPORT_SHADINGS.map((value) => (
              <option key={value} value={value}>
                {shadingLabel[value]}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className={store.clipEnabled ? 'editor-overlay-icon is-active' : 'editor-overlay-icon'}
          title={messages.editorClipping}
          aria-label={messages.editorClipping}
          aria-pressed={store.clipEnabled}
          onClick={() => {
            setClipOpen((value) => !value)
            if (!store.clipEnabled) store.setClip({ clipEnabled: true })
          }}
        >
          <Scissors size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={
            store.viewMode === 'walk' ? 'editor-overlay-icon is-active' : 'editor-overlay-icon'
          }
          title={messages.editorWalkMode}
          aria-label={messages.editorWalkMode}
          aria-pressed={store.viewMode === 'walk'}
          onClick={() => store.setViewMode(store.viewMode === 'walk' ? 'orbit' : 'walk')}
        >
          <PersonStanding size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={
            store.viewMode === 'fly' ? 'editor-overlay-icon is-active' : 'editor-overlay-icon'
          }
          title={messages.editorFlyMode}
          aria-label={messages.editorFlyMode}
          aria-pressed={store.viewMode === 'fly'}
          onClick={() => store.setViewMode(store.viewMode === 'fly' ? 'orbit' : 'fly')}
        >
          <PlaneTakeoff size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={store.autoInstancing ? 'editor-overlay-icon is-active' : 'editor-overlay-icon'}
          title={messages.editorPerformanceInstancing}
          aria-label={messages.editorPerformanceInstancing}
          aria-pressed={store.autoInstancing}
          onClick={() => store.setAutoInstancing(!store.autoInstancing)}
        >
          <Boxes size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className={perfOpen ? 'editor-overlay-icon is-active' : 'editor-overlay-icon'}
          title={messages.editorPerformance}
          aria-label={messages.editorPerformance}
          aria-pressed={perfOpen}
          onClick={() => setPerfOpen((value) => !value)}
        >
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      </div>

      {tier !== 'low' && preset.notes.length > 0 && (
        <span className="editor-quality-note" role="note">
          {messages.editorQuality} {tier}
        </span>
      )}

      {clipOpen && (
        <div className="editor-view-popover" role="dialog" aria-label={messages.editorClipping}>
          <div className="editor-view-popover__head">
            <strong>{messages.editorClipping}</strong>
            <button
              type="button"
              className="editor-overlay-icon"
              aria-label={messages.close}
              onClick={() => setClipOpen(false)}
            >
              ×
            </button>
          </div>
          <label className="editor-view-row">
            <input
              type="checkbox"
              checked={store.clipEnabled}
              onChange={(event) => store.setClip({ clipEnabled: event.target.checked })}
            />
            <span>{messages.enabled}</span>
          </label>
          <label className="editor-view-row">
            <span>{messages.editorClippingAxis}</span>
            <select
              value={store.clipAxis}
              onChange={(event) =>
                store.setClip({ clipAxis: event.target.value as typeof store.clipAxis })
              }
            >
              <option value="x">X</option>
              <option value="y">Y</option>
              <option value="z">Z</option>
            </select>
          </label>
          <label className="editor-view-row">
            <span>{messages.editorClippingOffset}</span>
            <input
              type="range"
              min={-10}
              max={10}
              step={0.05}
              value={store.clipOffset}
              onChange={(event) => store.setClip({ clipOffset: Number(event.target.value) })}
            />
            <span>{store.clipOffset.toFixed(2)}</span>
          </label>
          <label className="editor-view-row">
            <input
              type="checkbox"
              checked={store.clipFlip}
              onChange={(event) => store.setClip({ clipFlip: event.target.checked })}
            />
            <span>{messages.editorClippingFlip}</span>
          </label>
          <small className="field-hint">{messages.editorClippingHint}</small>
        </div>
      )}

      {perfOpen && <PerformancePanel scene={scene} />}
    </>
  )
}

/** M4-6：性能概览。数值来自 scene 纯函数，不依赖渲染统计。 */
function PerformancePanel({ scene }: { scene: Scene }) {
  const { messages } = useWebPreferences()
  const selectedIds = useEditorStore((state) => state.selectedIds)
  const autoInstancing = useViewportStore((state) => state.autoInstancing)

  const stats = useMemo(() => {
    const budget = computeSceneBudget(scene, { collectBreakdown: false })
    const plan = planEditorInstancing(scene, { selectedIds })
    const draws = estimateDrawCalls(scene, plan)
    const textures = computeTextureBudget(scene.materials)
    return {
      triangles: budget.totals.triangles,
      nodes: budget.totals.nodes,
      meshes: budget.totals.meshes,
      draws,
      textures,
      lod: lodEligibleNodeIds(scene).length,
    }
  }, [scene, selectedIds])

  return (
    <div
      className="editor-view-popover is-wide"
      role="dialog"
      aria-label={messages.editorPerformance}
    >
      <div className="editor-view-popover__head">
        <strong>{messages.editorPerformance}</strong>
      </div>
      <dl className="editor-view-stats">
        <div>
          <dt>{messages.editorPerformanceNodes}</dt>
          <dd>{stats.nodes}</dd>
        </div>
        <div>
          <dt>{messages.editorPerformanceTriangles}</dt>
          <dd>{stats.triangles.toLocaleString()}</dd>
        </div>
        <div>
          <dt>{messages.editorPerformanceDrawCalls}</dt>
          <dd>
            {stats.draws.drawCalls} / {stats.draws.baseline}
          </dd>
        </div>
        <div>
          <dt>{messages.editorPerformanceInstanced}</dt>
          <dd>
            {stats.draws.instancedMeshes} → {stats.draws.instancedGroups}
          </dd>
        </div>
        <div>
          <dt>{messages.editorPerformanceLod}</dt>
          <dd>{stats.lod}</dd>
        </div>
        <div>
          <dt>{messages.editorPerformanceTextures}</dt>
          <dd>{(stats.textures.totalBytes / (1024 * 1024)).toFixed(1)} MB</dd>
        </div>
      </dl>
      {!autoInstancing && stats.draws.instancedMeshes > 0 && (
        <small className="field-hint">{messages.editorPerformanceInstancingHint}</small>
      )}
      {stats.textures.overBudget && (
        <small className="field-hint is-warning">
          {messages.editorPerformanceTextureOverBudget}
        </small>
      )}
    </div>
  )
}
