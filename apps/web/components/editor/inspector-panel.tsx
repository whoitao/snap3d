'use client'

import {
  TONE_MAPPINGS,
  getGeometryDefinition,
  type PrimitiveGeometry,
  type PublicMaterial,
} from '@snap3d/shared'
import {
  canReparent,
  createSceneId,
  type Scene,
  type SceneBackground,
  type SceneNode,
} from '@snap3d/scene'
import {
  Check,
  ChevronRight,
  ClipboardCopy,
  Copy,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  Trash2,
  Unlock,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as THREE from 'three'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { useWebPreferences } from '@/components/preferences-provider'
import { SelectField } from '@/components/select-field'
import { TruncatedText } from '@/components/truncated-text'
import { storageUrl } from '@/lib/storage'

import { buildCompositeAsset, copyToClipboard } from './composite-export'
import { useEditorStore } from './editor-store'

function formatNumber(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
}

type Axis = 'x' | 'y' | 'z'

interface NumberFieldProps {
  label: string
  value: number
  onChange: (value: number) => void
  step?: number
  min?: number
  max?: number
  integer?: boolean
  axis?: Axis
}

function NumberField({
  label,
  value,
  onChange,
  step = 0.01,
  min,
  max,
  integer,
  axis,
}: NumberFieldProps) {
  const beginInteraction = useEditorStore((state) => state.beginInteraction)
  const endInteraction = useEditorStore((state) => state.endInteraction)
  const [text, setText] = useState(() => formatNumber(value))
  const focused = useRef(false)

  useEffect(() => {
    if (!focused.current) setText(formatNumber(value))
  }, [value])

  const clamp = (next: number) => {
    let result = integer ? Math.round(next) : next
    if (min !== undefined) result = Math.max(min, result)
    if (max !== undefined) result = Math.min(max, result)
    return result
  }

  return (
    <label className={axis ? `number-field is-axis is-${axis}` : 'number-field'}>
      <TruncatedText text={label} />
      <input
        type="number"
        value={text}
        step={step}
        min={min}
        max={max}
        onFocus={() => {
          focused.current = true
          beginInteraction()
        }}
        onChange={(event) => {
          setText(event.target.value)
          const parsed = Number(event.target.value)
          if (event.target.value !== '' && Number.isFinite(parsed)) onChange(clamp(parsed))
        }}
        onBlur={() => {
          focused.current = false
          endInteraction()
          setText(formatNumber(value))
        }}
      />
    </label>
  )
}

function VectorField({
  label,
  value,
  onChange,
  step = 0.01,
  min,
}: {
  label: string
  value: [number, number, number]
  onChange: (value: [number, number, number]) => void
  step?: number
  min?: number
}) {
  return (
    <div className="vector-field">
      <TruncatedText className="vector-label" text={label} />
      <div className="vector-inputs">
        {(['x', 'y', 'z'] as const).map((axis, index) => (
          <NumberField
            key={axis}
            label={axis.toUpperCase()}
            axis={axis}
            value={value[index]}
            step={step}
            min={min}
            onChange={(next) => {
              const copy: [number, number, number] = [...value]
              copy[index] = next
              onChange(copy)
            }}
          />
        ))}
      </div>
    </div>
  )
}

function EulerField({
  label,
  rotation,
  onChange,
}: {
  label: string
  rotation: [number, number, number, number]
  onChange: (value: [number, number, number, number]) => void
}) {
  const quaternion = new THREE.Quaternion(...rotation)
  const euler = new THREE.Euler().setFromQuaternion(quaternion, 'XYZ')
  const degrees: [number, number, number] = [
    THREE.MathUtils.radToDeg(euler.x),
    THREE.MathUtils.radToDeg(euler.y),
    THREE.MathUtils.radToDeg(euler.z),
  ]

  return (
    <VectorField
      label={label}
      value={degrees}
      step={1}
      onChange={(next) => {
        const nextEuler = new THREE.Euler(
          THREE.MathUtils.degToRad(next[0]),
          THREE.MathUtils.degToRad(next[1]),
          THREE.MathUtils.degToRad(next[2]),
          'XYZ',
        )
        const nextQuaternion = new THREE.Quaternion().setFromEuler(nextEuler).normalize()
        onChange([nextQuaternion.x, nextQuaternion.y, nextQuaternion.z, nextQuaternion.w])
      }}
    />
  )
}

interface TextureOption {
  path: string
  label: string
}

function TextureSlot({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string | null | undefined
  options: TextureOption[]
  onChange: (value: string | null) => void
}) {
  const { messages } = useWebPreferences()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    return () => window.removeEventListener('mousedown', onPointerDown)
  }, [open])

  return (
    <div className="field texture-slot" ref={rootRef}>
      <TruncatedText text={label} />
      <button
        type="button"
        className={value ? 'texture-slot-button' : 'texture-slot-button is-empty'}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label} · ${messages.editorTexturePick}`}
        onClick={() => setOpen((current) => !current)}
      >
        {value ? (
          <img src={storageUrl(value) ?? ''} alt="" className="texture-preview" draggable={false} />
        ) : (
          <span>{messages.editorTextureNone}</span>
        )}
      </button>

      {open && (
        <div className="texture-picker" role="listbox" aria-label={label}>
          <button
            type="button"
            role="option"
            aria-selected={!value}
            className={
              value ? 'texture-picker-item is-none' : 'texture-picker-item is-none is-active'
            }
            onClick={() => {
              onChange(null)
              setOpen(false)
            }}
          >
            {messages.editorTextureNone}
          </button>
          {options.length === 0 ? (
            <p className="texture-picker-empty">{messages.editorTextureEmpty}</p>
          ) : (
            options.map((option) => (
              <button
                key={option.path}
                type="button"
                role="option"
                aria-selected={value === option.path}
                className={
                  value === option.path ? 'texture-picker-item is-active' : 'texture-picker-item'
                }
                onClick={() => {
                  onChange(option.path)
                  setOpen(false)
                }}
              >
                <img
                  src={storageUrl(option.path) ?? ''}
                  alt=""
                  className="texture-picker-thumb"
                  draggable={false}
                />
                <TruncatedText className="texture-picker-label" text={option.label} />
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

function InspectorBlock({
  title,
  hint,
  children,
}: {
  title: ReactNode
  hint?: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(true)

  return (
    <section className={open ? 'inspector-block is-open' : 'inspector-block'}>
      <button
        type="button"
        className="inspector-block-head"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <ChevronRight size={12} aria-hidden="true" />
        <span>{title}</span>
        {hint && (
          <span
            className="inspector-block-hint"
            title={hint}
            aria-label={hint}
            onClick={(event) => event.stopPropagation()}
          >
            <HelpCircle size={12} aria-hidden="true" />
          </span>
        )}
      </button>
      {open && <div className="inspector-block-body">{children}</div>}
    </section>
  )
}

const PARAM_LABEL_KEYS: Record<string, keyof ReturnType<typeof useWebPreferences>['messages']> = {
  width: 'editorParamWidth',
  height: 'editorParamHeight',
  depth: 'editorParamDepth',
  radius: 'editorParamRadius',
  radiusTop: 'editorParamRadiusTop',
  radiusBottom: 'editorParamRadiusBottom',
  tube: 'editorParamTube',
  length: 'editorParamLength',
  segments: 'editorParamSegments',
  widthSegments: 'editorParamWidthSegments',
  heightSegments: 'editorParamHeightSegments',
  radialSegments: 'editorParamRadialSegments',
  tubularSegments: 'editorParamTubularSegments',
  capSegments: 'editorParamCapSegments',
}

function EnvironmentForm({ scene }: { scene: Scene }) {
  const { messages } = useWebPreferences()
  const setEnvironment = useEditorStore((state) => state.setEnvironment)
  const environment = scene.environment
  const background = environment.background

  const patchBackground = (patch: Partial<SceneBackground>, record = false) => {
    setEnvironment({ ...environment, background: { ...background, ...patch } }, { record })
  }

  return (
    <>
      <div className="field">
        <TruncatedText text={messages.editorEnvironmentBackgroundType} />
        <div className="environment-options">
          <button
            type="button"
            aria-pressed={background.type === 'color'}
            className={
              background.type === 'color'
                ? 'button button-sm environment-type-option is-active'
                : 'button button-sm environment-type-option'
            }
            onClick={() => patchBackground({ type: 'color' }, true)}
          >
            {messages.editorEnvironmentSolid}
          </button>
          <button
            type="button"
            aria-pressed={background.type === 'gradient'}
            className={
              background.type === 'gradient'
                ? 'button button-sm environment-type-option is-active'
                : 'button button-sm environment-type-option'
            }
            onClick={() => patchBackground({ type: 'gradient' }, true)}
          >
            {messages.editorEnvironmentGradient}
          </button>
        </div>
      </div>

      {background.type === 'gradient' ? (
        <div className="environment-grid">
          <label className="field">
            <TruncatedText text={messages.editorEnvironmentGradientFrom} />
            <input
              type="color"
              value={background.from}
              onChange={(event) => patchBackground({ from: event.target.value })}
            />
          </label>
          <label className="field">
            <TruncatedText text={messages.editorEnvironmentGradientTo} />
            <input
              type="color"
              value={background.to}
              onChange={(event) => patchBackground({ to: event.target.value })}
            />
          </label>
          <span
            className="environment-gradient-preview"
            style={{ background: `linear-gradient(${background.from}, ${background.to})` }}
            aria-hidden="true"
          />
        </div>
      ) : (
        <div className="environment-grid">
          <label className="field environment-color-field">
            <TruncatedText text={messages.editorEnvironmentBackground} />
            <input
              type="color"
              value={background.color}
              onChange={(event) => patchBackground({ color: event.target.value })}
            />
          </label>
        </div>
      )}

      <div className="environment-grid">
        <NumberField
          label={messages.editorEnvironmentExposure}
          value={environment.exposure}
          step={0.05}
          min={0.1}
          max={5}
          onChange={(exposure) => setEnvironment({ ...environment, exposure }, { record: false })}
        />
        <div className="field">
          <TruncatedText text={messages.editorEnvironmentToneMapping} />
          <SelectField
            ariaLabel={messages.editorEnvironmentToneMapping}
            value={environment.toneMapping}
            options={TONE_MAPPINGS.map((value) => ({ value, label: value }))}
            onChange={(value) =>
              setEnvironment(
                { ...environment, toneMapping: value as Scene['environment']['toneMapping'] },
                { record: true },
              )
            }
          />
        </div>
      </div>
    </>
  )
}

export function InspectorPanel({
  scene,
  node,
  materials,
  environmentPresetName,
  onCollapse,
}: {
  scene: Scene
  node: SceneNode | null
  materials: PublicMaterial[]
  environmentPresetName?: string | null
  onCollapse?: () => void
}) {
  const { messages } = useWebPreferences()
  const environmentSelected = useEditorStore((state) => state.environmentSelected)
  const setName = useEditorStore((state) => state.setName)
  const patchNode = useEditorStore((state) => state.patchNode)
  const setTransform = useEditorStore((state) => state.setTransform)
  const setLocked = useEditorStore((state) => state.setLocked)
  const setGeometry = useEditorStore((state) => state.setGeometry)
  const setMaterialRef = useEditorStore((state) => state.setMaterialRef)
  const setLight = useEditorStore((state) => state.setLight)
  const setCamera = useEditorStore((state) => state.setCamera)
  const setParent = useEditorStore((state) => state.setParent)
  const removeNode = useEditorStore((state) => state.removeNode)
  const duplicateNode = useEditorStore((state) => state.duplicateNode)
  const patchNodeMaterial = useEditorStore((state) => state.patchNodeMaterial)
  const upsertMaterial = useEditorStore((state) => state.upsertMaterial)
  const removeMaterial = useEditorStore((state) => state.removeMaterial)

  const [name, setNameValue] = useState(node?.name ?? '')
  const [pendingMaterialDelete, setPendingMaterialDelete] = useState('')
  const [pendingDeleteId, setPendingDeleteId] = useState('')
  const [copiedCompositeId, setCopiedCompositeId] = useState('')
  useEffect(() => setNameValue(node?.name ?? ''), [node?.id, node?.name])

  const collapseButton = onCollapse ? (
    <button
      type="button"
      className="icon-button tiny panel-collapse"
      title={messages.editorCollapse}
      aria-label={messages.editorCollapse}
      onClick={onCollapse}
    >
      <ChevronRight size={14} aria-hidden="true" />
    </button>
  ) : null

  if (environmentSelected) {
    return (
      <section className="editor-inspector">
        <header className="editor-panel-head">
          <h2>{messages.editorInspector}</h2>
          <div className="inspector-actions">{collapseButton}</div>
        </header>
        <div className="inspector-body">
          <InspectorBlock
            title={
              environmentPresetName
                ? `${messages.editorEnvironment}（${environmentPresetName}）`
                : messages.editorEnvironment
            }
          >
            <EnvironmentForm scene={scene} />
          </InspectorBlock>
        </div>
      </section>
    )
  }

  if (!node) {
    return (
      <section className="editor-inspector">
        <header className="editor-panel-head">
          <h2>{messages.editorInspector}</h2>
          {collapseButton}
        </header>
        <p className="editor-empty">{messages.editorNoSelection}</p>
      </section>
    )
  }

  const parentOptions = scene.nodes.filter(
    (item) => item.type === 'group' && canReparent(scene, node.id, item.id),
  )

  const materialId = node.type === 'mesh' ? node.materialId : null
  const defaultMaterialId =
    Object.entries(scene.materials).find(
      ([, material]) => material.sourceMaterialId === null,
    )?.[0] ?? null
  const currentMaterial = materialId ? (scene.materials[materialId] ?? null) : null
  const wedgeParams =
    node.type === 'mesh' && node.geometry.shape === 'wedge' ? node.geometry.params : null

  // 素材库中所有可用贴图（三个槽位去重），供 Inspector 贴图槽选择。
  const textureOptions: TextureOption[] = []
  const seenPaths = new Set<string>()
  for (const item of materials) {
    for (const path of [item.params.map, item.params.normalMap, item.params.roughnessMap]) {
      if (path && !seenPaths.has(path)) {
        seenPaths.add(path)
        textureOptions.push({ path, label: item.name })
      }
    }
  }

  const duplicateMaterial = () => {
    if (!materialId || !currentMaterial) return

    const id = createSceneId('mat')
    upsertMaterial(id, {
      ...currentMaterial,
      name: `${currentMaterial.name} ${messages.editorCopySuffix}`.slice(0, 80),
    })
    setMaterialRef(node.id, id)
  }

  const commitName = () => {
    const value = name.trim()
    if (value && value !== node.name) setName(node.id, value)
    else setNameValue(node.name)
  }

  const copyComposite = async () => {
    if (node.type !== 'group') return
    const result = buildCompositeAsset(scene, node.id)
    if (!result.ok) return
    if (!(await copyToClipboard(result.json))) return
    setCopiedCompositeId(node.id)
    window.setTimeout(() => {
      setCopiedCompositeId((current) => (current === node.id ? '' : current))
    }, 1500)
  }

  return (
    <section className="editor-inspector">
      <header className="editor-panel-head">
        <h2>{messages.editorInspector}</h2>
        <div className="inspector-toggles">
          {node.type === 'group' && (
            <button
              type="button"
              className="icon-button tiny"
              title={
                copiedCompositeId === node.id
                  ? messages.editorCompositeCopied
                  : messages.editorCompositeCopy
              }
              aria-label={messages.editorCompositeCopy}
              onClick={() => {
                void copyComposite()
              }}
            >
              {copiedCompositeId === node.id ? (
                <Check size={14} aria-hidden="true" />
              ) : (
                <ClipboardCopy size={14} aria-hidden="true" />
              )}
            </button>
          )}
          <button
            type="button"
            className="icon-button tiny"
            aria-pressed={node.visible}
            aria-label={messages.editorNodeVisible}
            title={messages.editorNodeVisible}
            onClick={() => patchNode(node.id, { visible: !node.visible })}
          >
            {node.visible ? (
              <Eye size={14} aria-hidden="true" />
            ) : (
              <EyeOff size={14} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="icon-button tiny"
            aria-pressed={node.locked}
            aria-label={messages.editorNodeLocked}
            title={messages.editorNodeLocked}
            onClick={() => setLocked(node.id, !node.locked)}
          >
            {node.locked ? (
              <Lock size={14} aria-hidden="true" />
            ) : (
              <Unlock size={14} aria-hidden="true" />
            )}
          </button>
        </div>
        <div className="inspector-actions">
          <button
            type="button"
            className="icon-button tiny"
            title={messages.editorDuplicateNode}
            aria-label={messages.editorDuplicateNode}
            onClick={() => duplicateNode(node.id)}
          >
            <Copy size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button tiny danger"
            title={messages.editorDeleteNode}
            aria-label={messages.editorDeleteNode}
            onClick={() => setPendingDeleteId(node.id)}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
          {collapseButton}
        </div>
      </header>

      {node.locked && <div className="alert alert-info">{messages.editorLockedHint}</div>}

      <div className="inspector-body">
        <div className="inspector-name-row">
          <label className="field inline">
            <TruncatedText text={messages.editorNodeName} />
            <input
              value={name}
              maxLength={120}
              onChange={(event) => setNameValue(event.target.value)}
              onBlur={commitName}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commitName()
              }}
            />
          </label>

          <div className="field inline">
            <TruncatedText text={messages.editorParent} />
            <SelectField
              ariaLabel={messages.editorParent}
              value={node.parentId ?? ''}
              onChange={(next) => setParent(node.id, next || null)}
              options={[
                { value: '', label: '—' },
                ...parentOptions.map((item) => ({ value: item.id, label: item.name })),
              ]}
            />
          </div>
        </div>

        <InspectorBlock title={messages.editorTransform}>
          <VectorField
            label={`${messages.editorPosition} (m)`}
            value={node.transform.position}
            onChange={(position) =>
              setTransform(node.id, { ...node.transform, position }, { record: false })
            }
          />
          <EulerField
            label={`${messages.editorRotation}°`}
            rotation={node.transform.rotation}
            onChange={(rotation) =>
              setTransform(node.id, { ...node.transform, rotation }, { record: false })
            }
          />
          <VectorField
            label={messages.editorScale}
            value={node.transform.scale}
            step={0.05}
            min={0.001}
            onChange={(scale) =>
              setTransform(
                node.id,
                {
                  ...node.transform,
                  scale: scale.map((item) => Math.max(0.001, item)) as [number, number, number],
                },
                { record: false },
              )
            }
          />
        </InspectorBlock>

        {node.type === 'mesh' && (
          <>
            <InspectorBlock
              title={
                <>
                  {messages.editorGeometry} (
                  <span className="block-title-code">{node.geometry.shape}</span>)
                </>
              }
            >
              <div className="param-grid">
                {(() => {
                  const definition = getGeometryDefinition(node.geometry.shape)
                  const params = node.geometry.params as Record<string, number>

                  const fields = definition
                    ? definition.params.map((param) => ({
                        key: param.key,
                        label: param.label,
                        value: params[param.key] ?? param.default,
                        step: param.step,
                        min: param.min,
                        max: param.max,
                        integer: param.integer,
                      }))
                    : Object.entries(params).map(([key, value]) => ({
                        key,
                        label: key,
                        value,
                        step: key.includes('Segments') ? 1 : 0.01,
                        min: key.includes('Segments') ? 1 : 0.001,
                        max: undefined,
                        integer: key.includes('Segments'),
                      }))

                  return fields.map((field) => {
                    // 楔形纹理角度作为派生控件单独展示（与高度/顶点角联动）。
                    if (field.key === 'uvRotation') return null
                    return (
                      <NumberField
                        key={field.key}
                        label={
                          messages[PARAM_LABEL_KEYS[field.label] ?? 'editorParamWidth'] ??
                          field.label
                        }
                        value={field.value}
                        step={field.step}
                        min={field.min}
                        max={field.max}
                        integer={field.integer}
                        onChange={(next) => {
                          const nextParams = { ...params, [field.key]: next }
                          setGeometry(
                            node.id,
                            {
                              ...(node.geometry as PrimitiveGeometry),
                              params: nextParams,
                            } as PrimitiveGeometry,
                            { record: false },
                          )
                        }}
                      />
                    )
                  })
                })()}
                {wedgeParams && (
                  <NumberField
                    label={messages.editorParamApexAngle}
                    value={Number(
                      (
                        2 *
                        Math.atan(wedgeParams.width / 2 / wedgeParams.height) *
                        (180 / Math.PI)
                      ).toFixed(1),
                    )}
                    step={1}
                    min={5}
                    max={175}
                    onChange={(next) => {
                      const height = wedgeParams.width / 2 / Math.tan((next * Math.PI) / 360)
                      setGeometry(
                        node.id,
                        {
                          ...(node.geometry as PrimitiveGeometry),
                          params: { ...wedgeParams, height },
                        } as PrimitiveGeometry,
                        { record: false },
                      )
                    }}
                  />
                )}
                {wedgeParams && (
                  <NumberField
                    label={messages.editorParamTextureAngle}
                    value={wedgeParams.uvRotation ?? 0}
                    step={1}
                    min={-180}
                    max={180}
                    onChange={(next) => {
                      setGeometry(
                        node.id,
                        {
                          ...(node.geometry as PrimitiveGeometry),
                          params: { ...wedgeParams, uvRotation: next },
                        } as PrimitiveGeometry,
                        { record: false },
                      )
                    }}
                  />
                )}
              </div>
            </InspectorBlock>

            <InspectorBlock title={messages.editorMaterial}>
              <div>
                <div className="field">
                  <div className="material-select-row">
                    <SelectField
                      ariaLabel={messages.editorMaterial}
                      value={node.materialId ?? ''}
                      onChange={(next) =>
                        setMaterialRef(node.id, next || defaultMaterialId || null)
                      }
                      options={[
                        { value: '', label: messages.editorDefaultMaterial },
                        ...Object.entries(scene.materials).map(([id, material]) => ({
                          value: id,
                          label: material.name,
                        })),
                      ]}
                    />
                    {currentMaterial && (
                      <>
                        <button
                          type="button"
                          className="icon-button tiny"
                          title={messages.editorMaterialDuplicate}
                          aria-label={messages.editorMaterialDuplicate}
                          onClick={duplicateMaterial}
                        >
                          <Copy size={12} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-button tiny danger"
                          title={messages.editorMaterialDelete}
                          aria-label={messages.editorMaterialDelete}
                          onClick={() => setPendingMaterialDelete(materialId ?? '')}
                        >
                          <Trash2 size={12} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {currentMaterial && (
                <div className="inspector-section material-params">
                  <div className="param-grid equal-3">
                    <NumberField
                      label={messages.editorMaterialMetalness}
                      value={currentMaterial.metalness}
                      step={0.02}
                      min={0}
                      max={1}
                      onChange={(value) =>
                        patchNodeMaterial(node.id, { metalness: value }, { record: false })
                      }
                    />
                    <NumberField
                      label={messages.editorMaterialRoughness}
                      value={currentMaterial.roughness}
                      step={0.02}
                      min={0}
                      max={1}
                      onChange={(value) =>
                        patchNodeMaterial(node.id, { roughness: value }, { record: false })
                      }
                    />
                    <NumberField
                      label={messages.editorMaterialOpacity}
                      value={currentMaterial.opacity}
                      step={0.02}
                      min={0}
                      max={1}
                      onChange={(value) =>
                        patchNodeMaterial(node.id, { opacity: value }, { record: false })
                      }
                    />
                  </div>
                  <div className="param-grid equal-3">
                    <label className="field">
                      <TruncatedText text={messages.editorMaterialBaseColor} />
                      <input
                        type="color"
                        value={currentMaterial.baseColor}
                        onChange={(event) =>
                          patchNodeMaterial(
                            node.id,
                            { baseColor: event.target.value },
                            { record: true },
                          )
                        }
                      />
                    </label>
                    <label className="field">
                      <TruncatedText text={messages.editorMaterialEmissive} />
                      <input
                        type="color"
                        value={currentMaterial.emissive}
                        onChange={(event) =>
                          patchNodeMaterial(
                            node.id,
                            { emissive: event.target.value },
                            { record: true },
                          )
                        }
                      />
                    </label>
                    <NumberField
                      label={messages.editorMaterialEmissiveIntensity}
                      value={currentMaterial.emissiveIntensity}
                      step={0.1}
                      min={0}
                      max={20}
                      onChange={(value) =>
                        patchNodeMaterial(node.id, { emissiveIntensity: value }, { record: false })
                      }
                    />
                  </div>
                  <div className="param-grid equal-3">
                    <TextureSlot
                      label={messages.editorMaterialMap}
                      value={currentMaterial.map}
                      options={textureOptions}
                      onChange={(value) =>
                        patchNodeMaterial(node.id, { map: value }, { record: true })
                      }
                    />
                    <TextureSlot
                      label={messages.editorMaterialNormalMap}
                      value={currentMaterial.normalMap}
                      options={textureOptions}
                      onChange={(value) =>
                        patchNodeMaterial(node.id, { normalMap: value }, { record: true })
                      }
                    />
                    <TextureSlot
                      label={messages.editorMaterialRoughnessMap}
                      value={currentMaterial.roughnessMap}
                      options={textureOptions}
                      onChange={(value) =>
                        patchNodeMaterial(node.id, { roughnessMap: value }, { record: true })
                      }
                    />
                  </div>
                  <div className="param-grid equal-3">
                    <NumberField
                      label={`${messages.editorMaterialMapRepeat} ${messages.editorMaterialMapRepeatX}`}
                      value={currentMaterial.mapRepeat[0]}
                      step={0.5}
                      min={0}
                      onChange={(value) =>
                        patchNodeMaterial(
                          node.id,
                          { mapRepeat: [value, currentMaterial.mapRepeat[1]] },
                          { record: false },
                        )
                      }
                    />
                    <NumberField
                      label={`${messages.editorMaterialMapRepeat} ${messages.editorMaterialMapRepeatY}`}
                      value={currentMaterial.mapRepeat[1]}
                      step={0.5}
                      min={0}
                      onChange={(value) =>
                        patchNodeMaterial(
                          node.id,
                          { mapRepeat: [currentMaterial.mapRepeat[0], value] },
                          { record: false },
                        )
                      }
                    />
                  </div>
                </div>
              )}
              <div className="inspector-row">
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={node.castShadow}
                    onChange={(event) => patchNode(node.id, { castShadow: event.target.checked })}
                  />
                  <TruncatedText text={messages.editorCastShadow} />
                </label>
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={node.receiveShadow}
                    onChange={(event) =>
                      patchNode(node.id, { receiveShadow: event.target.checked })
                    }
                  />
                  <TruncatedText text={messages.editorReceiveShadow} />
                </label>
              </div>
            </InspectorBlock>
          </>
        )}

        {node.type === 'light' && (
          <div className="inspector-section">
            <h3>
              {messages.editorLight} (<span className="block-title-code">{node.light.kind}</span>)
            </h3>
            <div className="param-grid equal-3">
              <label className="field">
                <TruncatedText text={messages.editorLightColor} />
                <input
                  type="color"
                  value={node.light.color}
                  onChange={(event) =>
                    setLight(node.id, { color: event.target.value }, { record: true })
                  }
                />
              </label>
              <NumberField
                label={messages.editorLightIntensity}
                value={node.light.intensity}
                step={0.1}
                min={0}
                max={50}
                onChange={(value) => setLight(node.id, { intensity: value }, { record: false })}
              />
            </div>
            <VectorField
              label={messages.editorLightTarget}
              value={node.light.target}
              onChange={(target) => setLight(node.id, { target }, { record: false })}
            />
            <label className="check-field">
              <input
                type="checkbox"
                checked={node.light.castShadow}
                onChange={(event) =>
                  setLight(node.id, { castShadow: event.target.checked }, { record: true })
                }
              />
              <TruncatedText text={messages.editorCastShadow} />
            </label>
          </div>
        )}

        {node.type === 'camera' && (
          <div className="inspector-section">
            <h3>
              {messages.editorCamera} (<span className="block-title-code">{node.camera.kind}</span>)
            </h3>
            <div className="param-grid equal-3">
              <NumberField
                label={messages.editorCameraFov}
                value={node.camera.fov}
                step={1}
                min={10}
                max={120}
                onChange={(value) => setCamera(node.id, { fov: value })}
              />
              <NumberField
                label={messages.editorCameraNear}
                value={node.camera.near}
                step={0.01}
                min={0.001}
                onChange={(value) => setCamera(node.id, { near: value })}
              />
              <NumberField
                label={messages.editorCameraFar}
                value={node.camera.far}
                step={1}
                min={0.1}
                onChange={(value) => setCamera(node.id, { far: value })}
              />
            </div>
            <VectorField
              label={messages.editorCameraTarget}
              value={node.camera.target}
              onChange={(target) => setCamera(node.id, { target })}
            />
            <button
              type="button"
              className="button button-ghost button-sm"
              onClick={() => {
                const next = { ...scene, editor: { ...scene.editor, activeCameraId: node.id } }
                useEditorStore.getState().applyScene(next)
              }}
            >
              {messages.editorCamera}
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={pendingMaterialDelete !== ''}
        title={messages.editorMaterialDelete}
        message={messages.editorMaterialDeleteConfirm}
        confirmLabel={messages.editorMaterialDelete}
        cancelLabel={messages.cancel}
        tone="danger"
        onConfirm={() => {
          removeMaterial(pendingMaterialDelete)
          setPendingMaterialDelete('')
        }}
        onClose={() => setPendingMaterialDelete('')}
      />

      <ConfirmDialog
        open={pendingDeleteId !== ''}
        title={messages.editorDeleteNode}
        message={messages.editorDeleteConfirm}
        confirmLabel={messages.editorDeleteNode}
        cancelLabel={messages.cancel}
        tone="danger"
        onConfirm={() => {
          removeNode(pendingDeleteId)
          setPendingDeleteId('')
        }}
        onClose={() => setPendingDeleteId('')}
      />
    </section>
  )
}
