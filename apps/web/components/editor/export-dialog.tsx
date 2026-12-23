'use client'

import { formatWebMessage, type ProjectTypeConfig, type PublicEnvironment } from '@snap3d/shared'
import {
  animationDuration,
  exportSceneFile,
  ModifierEvaluationError,
  readExplodeConfig,
  resolveRenderProfile,
  sceneExportWarnings,
  sceneHasExplode,
  sceneV3RenderOverrides,
  type ExplodeExportMode,
  type Scene,
  type SceneExportFormat,
  type SceneExportWarning,
} from '@snap3d/scene'
import { Download, Film, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { saveBlob } from '@/lib/desktop-bridge'
import { compressGlbWithDraco } from '@/lib/gltf-compress'
import { resolveModelGeometry } from '@/lib/model-loader'
import { resolveSceneTextures } from '@/lib/storage'
import { exportSceneVideo, VIDEO_LIMITS, VideoExportCancelled } from '@/lib/video-export'

import { presentationFromEditorRenderSettings, useEditorRenderSettings } from './render-settings'

interface ExportDialogProps {
  scene: Scene
  environments: readonly PublicEnvironment[]
  projectName: string
  defaults: ProjectTypeConfig['exportDefaults']
  selectedIds: readonly string[]
  onClose: () => void
  onExported: (notice: string, path?: string) => void
  onError: (message: string) => void
}

const FORMAT_EXTENSIONS: Record<SceneExportFormat, string> = {
  glb: 'glb',
  gltf: 'gltf',
  obj: 'zip',
  stl: 'stl',
  usdz: 'usdz',
}

type ExportPreset = 'web' | 'ar' | 'print'

const VIDEO_SIZES = ['1280x720', '1920x1080', '960x540'] as const
const VIDEO_FPS = [24, 30, 60] as const
const VIDEO_BITRATES = [4_000_000, 8_000_000, 12_000_000] as const

function sanitizeFileName(value: string): string {
  return value.trim().replace(/[^\w\u4e00-\u9fa5-]+/g, '-') || 'snap3d'
}

export function ExportDialog({
  scene,
  environments,
  projectName,
  defaults,
  selectedIds,
  onClose,
  onExported,
  onError,
}: ExportDialogProps) {
  const { messages } = useWebPreferences()
  const [format, setFormat] = useState<SceneExportFormat>(defaults.format)
  const [includeLights, setIncludeLights] = useState(defaults.includeLights)
  const [includeCameras, setIncludeCameras] = useState(defaults.includeCameras)
  const [includeAnimation, setIncludeAnimation] = useState(true)
  const [draco, setDraco] = useState(false)
  const [unitScale, setUnitScale] = useState(defaults.unitScale)
  const [selectedOnly, setSelectedOnly] = useState(false)
  const [filename, setFilename] = useState(projectName || 'snap3d')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const animation = scene.animation
  const hasAnimation = (animation?.tracks.length ?? 0) > 0
  const hasExplode = useMemo(() => sceneHasExplode(scene), [scene])
  const explodeSeconds = useMemo(() => {
    let max = 0
    for (const node of scene.nodes) {
      const config = readExplodeConfig(node)
      if (config) max = Math.max(max, config.duration)
    }
    return max
  }, [scene.nodes])
  const [explodeMode, setExplodeMode] = useState<ExplodeExportMode>(
    hasExplode && (defaults.format === 'glb' || defaults.format === 'gltf')
      ? 'animation'
      : 'assembly',
  )
  const animationSeconds = animation
    ? animationDuration(animation)
    : explodeSeconds > 0
      ? explodeSeconds
      : 5
  const supportsAnimation = format === 'glb' || format === 'gltf'

  // M5-4：视频导出（独立按钮，不影响 3D 文件导出流程）。
  const [videoSize, setVideoSize] = useState<(typeof VIDEO_SIZES)[number]>('1280x720')
  const [videoFps, setVideoFps] = useState<(typeof VIDEO_FPS)[number]>(30)
  const [videoDuration, setVideoDuration] = useState(animationSeconds)
  const [videoBitrate, setVideoBitrate] = useState<(typeof VIDEO_BITRATES)[number]>(8_000_000)
  const [videoBusy, setVideoBusy] = useState(false)
  const [videoProgress, setVideoProgress] = useState(0)
  const abortRef = useRef<AbortController | null>(null)

  const unitChoices = useMemo(
    () => [
      { value: 1, label: '1 = 1 m' },
      { value: 0.01, label: '1 = 1 cm' },
      { value: 0.001, label: '1 = 1 mm' },
    ],
    [],
  )

  const applyPreset = (preset: ExportPreset) => {
    if (preset === 'web') {
      setFormat('glb')
      setIncludeAnimation(true)
      setIncludeCameras(true)
    } else if (preset === 'ar') {
      setFormat('usdz')
      setIncludeAnimation(false)
      setIncludeCameras(false)
    } else {
      setFormat('stl')
      setIncludeAnimation(false)
      setIncludeCameras(false)
    }
  }

  const modifierBake = useMemo(
    () =>
      scene.nodes.some(
        (node) =>
          node.type === 'mesh' && ((node as { modifiers?: unknown[] }).modifiers?.length ?? 0) > 0,
      ),
    [scene.nodes],
  )
  const exportWarnings = useMemo(
    () =>
      sceneExportWarnings(scene, format, {
        explodeMode: hasExplode ? explodeMode : undefined,
      }),
    [scene, format, explodeMode, hasExplode],
  )
  const warningText: Partial<Record<SceneExportWarning, string>> = useMemo(
    () => ({
      triplanar_downgraded_to_box: messages.editorExportLossTriplanar,
      physical_material_approximated: messages.editorExportLossPhysical,
      light_links_not_exported: messages.editorExportLossLightLinks,
      ies_preset_approximated: messages.editorExportLossIes,
      rect_area_light_downgraded: messages.editorExportLossRectArea,
      material_animation_not_exported: messages.editorExportWarningMaterialAnimation,
      camera_cuts_baked: messages.editorExportWarningCameraCuts,
      motion_not_exported: messages.editorExportWarningMotion,
      usdz_animation_not_supported: messages.editorExportWarningUsdzAnimation,
      explode_animation_limits_exceeded: messages.editorExportWarningExplodeLimits,
      explode_animation_not_supported: messages.editorExportWarningExplodeUnsupported,
      modifier_geometry_fallback: messages.editorExportModifierError,
      obj_mtl_textures_missing: messages.editorExportLossObjPbr,
      obj_pbr_approximated: messages.editorExportLossObjPbr,
      stl_no_materials: messages.editorExportLossStlMaterial,
    }),
    [
      messages.editorExportLossIes,
      messages.editorExportLossLightLinks,
      messages.editorExportLossObjPbr,
      messages.editorExportLossPhysical,
      messages.editorExportLossRectArea,
      messages.editorExportLossStlMaterial,
      messages.editorExportLossTriplanar,
      messages.editorExportModifierError,
      messages.editorExportWarningCameraCuts,
      messages.editorExportWarningExplodeLimits,
      messages.editorExportWarningExplodeUnsupported,
      messages.editorExportWarningMaterialAnimation,
      messages.editorExportWarningMotion,
      messages.editorExportWarningUsdzAnimation,
    ],
  )

  // 预检：格式固有限制 + 当前场景触发的降级项。
  const preflightItems = useMemo(() => {
    const items: string[] = exportWarnings
      .map((warning) => warningText[warning])
      .filter((text): text is string => Boolean(text))
    if (modifierBake) items.push(messages.editorExportLossModifierBake)
    if (format === 'obj') items.push(messages.editorExportLossLightsCameras)
    if (format === 'stl')
      items.push(messages.editorExportLossStlMaterial, messages.editorExportLossLightsCameras)
    if (supportsAnimation && hasAnimation && !includeAnimation) {
      items.push(messages.editorExportAnimationUnavailable)
    }
    if (format === 'glb' && draco) items.push(messages.editorExportDracoHint)
    return items
  }, [
    includeAnimation,
    draco,
    exportWarnings,
    format,
    hasAnimation,
    modifierBake,
    supportsAnimation,
    warningText,
    messages.editorExportAnimationUnavailable,
    messages.editorExportDracoHint,
    messages.editorExportLossLightsCameras,
    messages.editorExportLossModifierBake,
    messages.editorExportLossStlMaterial,
  ])

  const handleExport = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const renderSettings = useEditorRenderSettings.getState()
      const currentPresentation = presentationFromEditorRenderSettings(renderSettings)
      const profile = resolveRenderProfile(
        scene,
        { environments },
        sceneV3RenderOverrides(currentPresentation),
      )
      const result = await exportSceneFile(resolveSceneTextures(scene), {
        format,
        includeLights,
        includeCameras,
        unitScale,
        profile,
        materialEnvMapIntensity: currentPresentation.materialEnvMapIntensity,
        selectedIds: selectedOnly ? selectedIds : undefined,
        resolveModel: resolveModelGeometry,
        stlBinary: true,
        // M2：带错误修改器时禁止静默导出回退几何。
        failOnModifierIssue: true,
        includeAnimation: supportsAnimation ? includeAnimation : false,
        explodeMode: hasExplode ? explodeMode : 'assembly',
      })

      let data = result.data
      let notice = messages.editorExportDone
      // M5-5：Draco 为可选后处理；失败回退未压缩，不阻断交付。
      if (format === 'glb' && draco) {
        try {
          const compressed = await compressGlbWithDraco(data)
          data = compressed.data
          notice = `${notice} · ${messages.editorExportDracoApplied}`
        } catch {
          notice = `${notice} · ${messages.editorExportDracoFailed}`
        }
      }

      const blob = new Blob([data as BlobPart], { type: result.mimeType })
      const extension = FORMAT_EXTENSIONS[result.extension]
      const outputName = `${sanitizeFileName(filename)}.${extension}`
      const outcome = await saveBlob(blob, outputName)
      if (outcome.saved) {
        onExported(notice.replace('{name}', outputName), outcome.path)
      }
      onClose()
    } catch (caught) {
      setError(
        caught instanceof ModifierEvaluationError
          ? messages.editorExportModifierError
          : caught instanceof Error && caught.message
            ? caught.message
            : messages.editorExportFailed,
      )
      onError(messages.editorExportFailed)
    } finally {
      setBusy(false)
    }
  }

  const handleVideoExport = async () => {
    if (videoBusy) return
    setVideoBusy(true)
    setVideoProgress(0)
    setError('')
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const renderSettings = useEditorRenderSettings.getState()
      const currentPresentation = presentationFromEditorRenderSettings(renderSettings)
      const profile = resolveRenderProfile(
        scene,
        { environments },
        sceneV3RenderOverrides(currentPresentation),
      )
      const [width, height] = videoSize.split('x').map(Number) as [number, number]
      const result = await exportSceneVideo({
        scene,
        profile,
        animation: scene.animation,
        duration: videoDuration,
        fps: videoFps,
        width,
        height,
        bitrate: videoBitrate,
        materialEnvMapIntensity: currentPresentation.materialEnvMapIntensity,
        explodeMode: hasExplode ? explodeMode : 'assembly',
        resolveModel: resolveModelGeometry,
        onProgress: ({ ratio }) => setVideoProgress(Math.round(ratio * 100)),
        signal: controller.signal,
      })
      const outputName = `${sanitizeFileName(filename)}.${result.extension}`
      const outcome = await saveBlob(result.blob, outputName)
      if (outcome.saved) {
        const notice = formatWebMessage(messages.editorVideoDone, { name: outputName })
        onExported(
          result.fallback ? `${notice} · ${messages.editorVideoFallback}` : notice,
          outcome.path,
        )
      }
      onClose()
    } catch (caught) {
      if (caught instanceof VideoExportCancelled) {
        setError(messages.editorVideoCancelled)
      } else {
        setError(
          caught instanceof Error && caught.message === 'video_export_unsupported'
            ? messages.editorVideoUnsupported
            : caught instanceof Error && caught.message
              ? caught.message
              : messages.editorVideoUnsupported,
        )
      }
    } finally {
      abortRef.current = null
      setVideoBusy(false)
    }
  }

  const cancelVideo = () => {
    abortRef.current?.abort()
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div
        className="modal export-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="export-dialog-title">{messages.editorExportDialogTitle}</h2>
          <button
            type="button"
            className="icon-button tiny"
            aria-label={messages.cancel}
            title={messages.cancel}
            onClick={onClose}
            disabled={busy || videoBusy}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="export-presets">
          <span>{messages.editorExportPreset}</span>
          <div className="export-preset-buttons">
            <button
              type="button"
              className="button button-ghost button-sm"
              onClick={() => applyPreset('web')}
            >
              {messages.editorExportPresetWeb}
            </button>
            <button
              type="button"
              className="button button-ghost button-sm"
              onClick={() => applyPreset('ar')}
            >
              {messages.editorExportPresetAr}
            </button>
            <button
              type="button"
              className="button button-ghost button-sm"
              onClick={() => applyPreset('print')}
            >
              {messages.editorExportPresetPrint}
            </button>
          </div>
        </div>

        <div className="export-grid">
          <label>
            <span>{messages.editorExportFormat}</span>
            <select
              value={format}
              onChange={(event) => setFormat(event.target.value as SceneExportFormat)}
            >
              <option value="glb">GLB</option>
              <option value="gltf">glTF</option>
              <option value="obj">OBJ (ZIP + MTL)</option>
              <option value="stl">STL</option>
              <option value="usdz">USDZ</option>
            </select>
          </label>

          <label>
            <span>{messages.editorExportUnit}</span>
            <select
              value={unitScale}
              onChange={(event) => setUnitScale(Number(event.target.value))}
            >
              {unitChoices.map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
              {!unitChoices.some((choice) => choice.value === unitScale) && (
                <option value={unitScale}>{unitScale}</option>
              )}
            </select>
          </label>

          <label className="export-field-wide">
            <span>{messages.editorExportFilename}</span>
            <input
              value={filename}
              maxLength={120}
              onChange={(event) => setFilename(event.target.value)}
            />
          </label>

          {hasExplode && (
            <label className="export-field-wide">
              <span>{messages.editorExportExplodeMode}</span>
              <select
                value={explodeMode}
                onChange={(event) => setExplodeMode(event.target.value as ExplodeExportMode)}
              >
                <option value="assembly">{messages.editorExportExplodeAssembly}</option>
                <option value="exploded">{messages.editorExportExplodeExploded}</option>
                <option value="animation">{messages.editorExportExplodeAnimation}</option>
              </select>
            </label>
          )}
        </div>

        <div className="export-options">
          <label>
            <input
              type="checkbox"
              checked={includeLights}
              onChange={(event) => setIncludeLights(event.target.checked)}
            />
            {messages.editorExportLights}
          </label>
          <label>
            <input
              type="checkbox"
              checked={includeCameras}
              onChange={(event) => setIncludeCameras(event.target.checked)}
            />
            {messages.editorExportCameras}
          </label>
          <label>
            <input
              type="checkbox"
              checked={selectedOnly}
              disabled={selectedIds.length === 0}
              onChange={(event) => setSelectedOnly(event.target.checked)}
            />
            {messages.editorExportSelectedOnly}
          </label>
          <label>
            <input
              type="checkbox"
              checked={supportsAnimation && includeAnimation}
              disabled={!hasAnimation || !supportsAnimation}
              title={supportsAnimation ? undefined : messages.editorExportAnimationUnavailable}
              onChange={(event) => setIncludeAnimation(event.target.checked)}
            />
            {messages.editorExportIncludeAnimation}
          </label>
          <label title={messages.editorExportDracoHint}>
            <input
              type="checkbox"
              checked={draco}
              disabled={format !== 'glb'}
              onChange={(event) => setDraco(event.target.checked)}
            />
            {messages.editorExportDraco}
          </label>
        </div>
        {selectedIds.length === 0 && (
          <p className="muted small">{messages.editorExportSelectedEmpty}</p>
        )}

        <div className="export-loss">
          <p>{messages.editorExportPreflight}</p>
          {preflightItems.length === 0 ? (
            <p className="muted small">{messages.editorExportPreflightOk}</p>
          ) : (
            <ul>
              {preflightItems.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {format === 'obj' && <p className="muted small">{messages.editorExportObjNote}</p>}
          {format === 'stl' && <p className="muted small">{messages.editorExportStlNote}</p>}
        </div>

        <section className="export-video" aria-label={messages.editorVideoExport}>
          <header>
            <Film size={14} aria-hidden="true" />
            <span>{messages.editorVideoExport}</span>
          </header>
          <p className="muted small">{messages.editorVideoHint}</p>
          <div className="export-grid">
            <label>
              <span>{messages.editorVideoResolution}</span>
              <select
                value={videoSize}
                onChange={(event) =>
                  setVideoSize(event.target.value as (typeof VIDEO_SIZES)[number])
                }
              >
                {VIDEO_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size.replace('x', ' × ')}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{messages.editorVideoFps}</span>
              <select
                value={videoFps}
                onChange={(event) =>
                  setVideoFps(Number(event.target.value) as (typeof VIDEO_FPS)[number])
                }
              >
                {VIDEO_FPS.map((fps) => (
                  <option key={fps} value={fps}>
                    {fps}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{messages.editorVideoDuration}</span>
              <input
                type="number"
                min={VIDEO_LIMITS.minDuration}
                max={VIDEO_LIMITS.maxDuration}
                step={0.5}
                value={videoDuration}
                onChange={(event) => setVideoDuration(Number(event.target.value))}
              />
            </label>
            <label>
              <span>{messages.editorVideoBitrate}</span>
              <select
                value={videoBitrate}
                onChange={(event) =>
                  setVideoBitrate(Number(event.target.value) as (typeof VIDEO_BITRATES)[number])
                }
              >
                {VIDEO_BITRATES.map((bitrate) => (
                  <option key={bitrate} value={bitrate}>
                    {bitrate / 1_000_000} Mbps
                  </option>
                ))}
              </select>
            </label>
          </div>
          {videoBusy && (
            <div className="export-video-progress">
              <progress max={100} value={videoProgress} />
              <span>
                {formatWebMessage(messages.editorVideoProgress, { percent: videoProgress })}
              </span>
              <button type="button" className="button button-ghost button-sm" onClick={cancelVideo}>
                {messages.editorVideoCancel}
              </button>
            </div>
          )}
          <button
            type="button"
            className="button button-ghost button-sm"
            disabled={videoBusy || busy}
            onClick={() => void handleVideoExport()}
          >
            <Film size={13} aria-hidden="true" />
            <span className="button-label">{messages.editorVideoStart}</span>
          </button>
        </section>

        {error && <p className="alert alert-error">{error}</p>}

        <div className="modal-actions">
          <button
            type="button"
            className="button button-ghost button-sm"
            onClick={onClose}
            disabled={busy || videoBusy}
          >
            {messages.cancel}
          </button>
          <button
            type="button"
            className="button button-primary button-sm"
            onClick={() => void handleExport()}
            disabled={busy || videoBusy}
          >
            <Download size={14} aria-hidden="true" />
            <span className="button-label">
              {busy ? messages.editorExporting : messages.editorExportStart}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
