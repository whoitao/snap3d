'use client'

import type { ProjectTypeConfig, PublicEnvironment } from '@snap3d/shared'
import {
  exportSceneFile,
  ModifierEvaluationError,
  resolveRenderProfile,
  sceneExportWarnings,
  sceneV3RenderOverrides,
  type Scene,
  type SceneExportFormat,
} from '@snap3d/scene'
import { Download, X } from 'lucide-react'
import { useMemo, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { saveBlob } from '@/lib/desktop-bridge'
import { resolveModelGeometry } from '@/lib/model-loader'
import { resolveSceneTextures } from '@/lib/storage'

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
}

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
  const [unitScale, setUnitScale] = useState(defaults.unitScale)
  const [selectedOnly, setSelectedOnly] = useState(false)
  const [filename, setFilename] = useState(projectName || 'snap3d')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const unitChoices = useMemo(
    () => [
      { value: 1, label: '1 = 1 m' },
      { value: 0.01, label: '1 = 1 cm' },
      { value: 0.001, label: '1 = 1 mm' },
    ],
    [],
  )

  const modifierBake = useMemo(
    () =>
      scene.nodes.some(
        (node) =>
          node.type === 'mesh' && ((node as { modifiers?: unknown[] }).modifiers?.length ?? 0) > 0,
      ),
    [scene.nodes],
  )
  const exportWarnings = useMemo(() => sceneExportWarnings(scene, format), [scene, format])
  const triplanarDowngraded = exportWarnings.includes('triplanar_downgraded_to_box')
  const physicalApproximated = exportWarnings.includes('physical_material_approximated')
  const lightLinksDropped = exportWarnings.includes('light_links_not_exported')
  const iesApproximated = exportWarnings.includes('ies_preset_approximated')
  const rectAreaDowngraded = exportWarnings.includes('rect_area_light_downgraded')

  const lossItems = useMemo(() => {
    const common = [messages.editorExportLossEnvironment, messages.editorExportLossPost]
    const m2 = [
      ...(modifierBake ? [messages.editorExportLossModifierBake] : []),
      ...(triplanarDowngraded ? [messages.editorExportLossTriplanar] : []),
    ]
    const m4 = [
      ...(physicalApproximated ? [messages.editorExportLossPhysical] : []),
      ...(lightLinksDropped ? [messages.editorExportLossLightLinks] : []),
      ...(iesApproximated ? [messages.editorExportLossIes] : []),
      ...(rectAreaDowngraded ? [messages.editorExportLossRectArea] : []),
    ]
    if (format === 'obj') {
      return [
        ...common,
        ...m2,
        ...m4,
        messages.editorExportLossObjPbr,
        messages.editorExportLossLightsCameras,
      ]
    }
    if (format === 'stl') {
      return [
        ...m2,
        ...m4,
        messages.editorExportLossStlMaterial,
        messages.editorExportLossStlHierarchy,
        messages.editorExportLossLightsCameras,
      ]
    }
    return [...common, ...m2, ...m4]
  }, [
    format,
    modifierBake,
    triplanarDowngraded,
    physicalApproximated,
    lightLinksDropped,
    iesApproximated,
    rectAreaDowngraded,
    messages.editorExportLossEnvironment,
    messages.editorExportLossLightsCameras,
    messages.editorExportLossModifierBake,
    messages.editorExportLossObjPbr,
    messages.editorExportLossPost,
    messages.editorExportLossStlHierarchy,
    messages.editorExportLossStlMaterial,
    messages.editorExportLossTriplanar,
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
      })

      const blob = new Blob([result.data as BlobPart], { type: result.mimeType })
      const extension = FORMAT_EXTENSIONS[result.extension]
      const outputName = `${sanitizeFileName(filename)}.${extension}`
      const outcome = await saveBlob(blob, outputName)
      if (outcome.saved) {
        onExported(messages.editorExportDone.replace('{name}', outputName), outcome.path)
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
            disabled={busy}
          >
            <X size={14} aria-hidden="true" />
          </button>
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
        </div>
        {selectedIds.length === 0 && (
          <p className="muted small">{messages.editorExportSelectedEmpty}</p>
        )}

        <div className="export-loss">
          <p>{messages.editorExportLoss}</p>
          <ul>
            {lossItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          {format === 'obj' && <p className="muted small">{messages.editorExportObjNote}</p>}
          {format === 'stl' && <p className="muted small">{messages.editorExportStlNote}</p>}
        </div>

        {error && <p className="alert alert-error">{error}</p>}

        <div className="modal-actions">
          <button
            type="button"
            className="button button-ghost button-sm"
            onClick={onClose}
            disabled={busy}
          >
            {messages.cancel}
          </button>
          <button
            type="button"
            className="button button-primary button-sm"
            onClick={() => void handleExport()}
            disabled={busy}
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
