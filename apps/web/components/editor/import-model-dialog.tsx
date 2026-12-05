'use client'

import type { ModelManifest } from '@snap3d/shared'
import { MODEL_UPLOAD_MAX_BYTES, ModelValidationError } from '@snap3d/shared'
import type { ImportedModelTemplate } from '@snap3d/scene'
import { ModelImportError } from '@snap3d/scene'
import { FileUp, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import {
  ModelUploadValidationError,
  parseModelUpload,
  uploadParsedModel,
  type ParsedUploadModel,
} from '@/lib/model-loader'

import type { ImportedMaterialStrategy } from './scene-factory'

interface ImportModelDialogProps {
  /** 访客编辑器没有项目归属，不能上传；传 null 展示登录提示。 */
  projectId: string | null
  onImported: (payload: {
    model: ModelManifest
    template: ImportedModelTemplate
    name: string
    materialStrategy: ImportedMaterialStrategy
  }) => void
  onClose: () => void
}

type Status = 'idle' | 'parsing' | 'ready' | 'uploading'

function disposeTemplate(template: ImportedModelTemplate | null): void {
  for (const mesh of template?.meshes ?? []) mesh.geometry.dispose()
}

function fileBaseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').trim() || 'model'
}

export function ImportModelDialog({ projectId, onImported, onClose }: ImportModelDialogProps) {
  const { messages } = useWebPreferences()
  const inputRef = useRef<HTMLInputElement>(null)
  const parsedRef = useRef<ParsedUploadModel | null>(null)
  const [parsed, setParsed] = useState<ParsedUploadModel | null>(null)
  const [status, setStatus] = useState<Status>('idle')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [fileName, setFileName] = useState('')
  const [strategy, setStrategy] = useState<ImportedMaterialStrategy>('preserve')

  useEffect(() => () => disposeTemplate(parsedRef.current?.template ?? null), [])

  const handleFile = async (file: File) => {
    if (!projectId) return
    disposeTemplate(parsedRef.current?.template ?? null)
    parsedRef.current = null
    setParsed(null)
    setFileName(file.name)
    setError('')
    setStatus('parsing')
    setProgress(15)
    try {
      const value = await parseModelUpload(file)
      parsedRef.current = value
      setParsed(value)
      setProgress(100)
      setStatus('ready')
    } catch (caught) {
      if (caught instanceof ModelUploadValidationError) {
        setError(
          caught.reason === 'type'
            ? messages.editorImportFormatError
            : messages.editorImportSizeError,
        )
      } else if (caught instanceof ModelValidationError || caught instanceof ModelImportError) {
        setError(caught.message)
      } else {
        setError(messages.editorImportFailed)
      }
      setStatus('idle')
      setProgress(0)
    }
  }

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    const file = event.dataTransfer.files?.[0]
    if (file) void handleFile(file)
  }

  const handleImport = async () => {
    if (!projectId || !parsed || status !== 'ready') return
    setStatus('uploading')
    setProgress(35)
    setError('')
    try {
      const result = await uploadParsedModel(projectId, parsed)
      setProgress(100)
      parsedRef.current = null
      onImported({
        model: result.model,
        template: parsed.template,
        name: fileBaseName(parsed.file.name),
        materialStrategy: strategy,
      })
      setParsed(null)
      onClose()
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message ? caught.message : messages.editorImportFailed,
      )
      setStatus('ready')
      setProgress(100)
    }
  }

  const busy = status === 'parsing' || status === 'uploading'
  const template = parsed?.template ?? null

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={() => {
        // 解析/上传中不允许关闭，避免请求完成后向已关闭的对话框插入节点。
        if (!busy) onClose()
      }}
    >
      <div
        className="modal import-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-model-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="import-model-title">{messages.editorImportTitle}</h2>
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

        {!projectId ? (
          <p className="muted">{messages.editorImportGuest}</p>
        ) : (
          <>
            <p className="muted import-hint">
              {messages.editorImportHint}
              {` · ≤ ${Math.round(MODEL_UPLOAD_MAX_BYTES / 1024 / 1024)} MB`}
            </p>

            <input
              ref={inputRef}
              type="file"
              accept=".glb,.gltf,.obj,.stl,model/gltf-binary,model/gltf+json,model/stl,text/plain"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void handleFile(file)
                event.target.value = ''
              }}
            />

            <button
              type="button"
              className="import-drop"
              onClick={() => inputRef.current?.click()}
              onDragOver={(event) => event.preventDefault()}
              onDrop={handleDrop}
              disabled={busy}
            >
              {status === 'parsing' ? (
                <span className="import-drop-icon is-busy">
                  <FileUp size={22} aria-hidden="true" />
                </span>
              ) : (
                <span className="import-drop-icon">
                  <FileUp size={22} aria-hidden="true" />
                </span>
              )}
              <span className="import-drop-title">{fileName || messages.editorImportDrop}</span>
              <span className="muted import-drop-sub">{messages.editorImportChoose}</span>
            </button>

            {(busy || progress > 0) && (
              <div className="import-progress" role="progressbar" aria-valuenow={progress}>
                <span style={{ width: `${progress}%` }} />
              </div>
            )}
            {status === 'parsing' && <p className="muted">{messages.editorImportParsing}</p>}
            {status === 'uploading' && <p className="muted">{messages.editorImportUploading}</p>}

            {template && (
              <div className="import-summary">
                <p>
                  {messages.editorImportStats
                    .replace('{triangles}', String(template.triangleCount))
                    .replace('{meshes}', String(template.meshes.length))
                    .replace('{materials}', String(template.materials.length))}
                </p>
                <fieldset className="import-strategy">
                  <legend>{messages.editorImportMaterialStrategy}</legend>
                  <label>
                    <input
                      type="radio"
                      name="import-material-strategy"
                      checked={strategy === 'preserve'}
                      onChange={() => setStrategy('preserve')}
                    />
                    {messages.editorImportKeepMaterials}
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="import-material-strategy"
                      checked={strategy === 'replace'}
                      onChange={() => setStrategy('replace')}
                    />
                    {messages.editorImportReplaceMaterial}
                  </label>
                </fieldset>
                {template.format === 'obj' && (
                  <p className="muted small">{messages.editorImportObjHint}</p>
                )}
              </div>
            )}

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
                onClick={() => void handleImport()}
                disabled={!parsed || status !== 'ready'}
              >
                <Upload size={14} aria-hidden="true" />
                <span className="button-label">{messages.editorImportAction}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
