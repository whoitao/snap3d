'use client'

import type { PrimitiveGeometry } from '@snap3d/shared'
import { canReparent, createSceneId, type Scene, type SceneNode } from '@snap3d/scene'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

import { useWebPreferences } from '@/components/preferences-provider'
import { SelectField } from '@/components/select-field'
import { storageUrl } from '@/lib/storage'

import { useEditorStore } from './editor-store'

function formatNumber(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
}

interface NumberFieldProps {
  label: string
  value: number
  onChange: (value: number) => void
  step?: number
  min?: number
  max?: number
  integer?: boolean
}

function NumberField({ label, value, onChange, step = 0.01, min, max, integer }: NumberFieldProps) {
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
    <label className="number-field">
      <span>{label}</span>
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
      <span className="vector-label">{label}</span>
      <div className="vector-inputs">
        {(['X', 'Y', 'Z'] as const).map((axis, index) => (
          <NumberField
            key={axis}
            label={axis}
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

export function InspectorPanel({ scene, node }: { scene: Scene; node: SceneNode | null }) {
  const { messages } = useWebPreferences()
  const setName = useEditorStore((state) => state.setName)
  const patchNode = useEditorStore((state) => state.patchNode)
  const setTransform = useEditorStore((state) => state.setTransform)
  const setGeometry = useEditorStore((state) => state.setGeometry)
  const setMaterialRef = useEditorStore((state) => state.setMaterialRef)
  const setLight = useEditorStore((state) => state.setLight)
  const setCamera = useEditorStore((state) => state.setCamera)
  const setParent = useEditorStore((state) => state.setParent)
  const removeNode = useEditorStore((state) => state.removeNode)
  const duplicateNode = useEditorStore((state) => state.duplicateNode)
  const patchMaterial = useEditorStore((state) => state.patchMaterial)
  const upsertMaterial = useEditorStore((state) => state.upsertMaterial)

  const [name, setNameValue] = useState(node?.name ?? '')
  const [materialNotice, setMaterialNotice] = useState('')
  useEffect(() => setNameValue(node?.name ?? ''), [node?.id, node?.name])
  useEffect(() => setMaterialNotice(''), [node?.id])

  if (!node) {
    return (
      <section className="editor-inspector">
        <header className="editor-panel-head">
          <h2>{messages.editorInspector}</h2>
        </header>
        <p className="editor-empty">{messages.editorNoSelection}</p>
      </section>
    )
  }

  const parentOptions = scene.nodes.filter(
    (item) => item.type === 'group' && canReparent(scene, node.id, item.id),
  )

  const materialId = node.type === 'mesh' ? node.materialId : null
  const currentMaterial = materialId ? (scene.materials[materialId] ?? null) : null

  const duplicateMaterial = () => {
    if (!materialId || !currentMaterial) return

    const id = createSceneId('mat')
    upsertMaterial(id, {
      ...currentMaterial,
      name: `${currentMaterial.name} ${messages.editorCopySuffix}`.slice(0, 80),
    })
    setMaterialRef(node.id, id)
    setMaterialNotice(messages.editorMaterialDuplicated)
  }

  const commitName = () => {
    const value = name.trim()
    if (value && value !== node.name) setName(node.id, value)
    else setNameValue(node.name)
  }

  return (
    <section className="editor-inspector">
      <header className="editor-panel-head">
        <h2>{messages.editorInspector}</h2>
        <div className="inspector-actions">
          <button
            type="button"
            className="button button-ghost button-sm"
            onClick={() => duplicateNode(node.id)}
          >
            {messages.editorDuplicateNode}
          </button>
          <button
            type="button"
            className="button button-ghost button-sm danger"
            onClick={() => {
              if (window.confirm(messages.editorDeleteConfirm)) removeNode(node.id)
            }}
          >
            {messages.editorDeleteNode}
          </button>
        </div>
      </header>

      {node.locked && <div className="alert alert-info">{messages.editorLockedHint}</div>}

      <div className="inspector-body">
        <label className="field">
          <span>{messages.editorNodeName}</span>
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

        <div className="inspector-row">
          <label className="check-field">
            <input
              type="checkbox"
              checked={node.visible}
              onChange={(event) => patchNode(node.id, { visible: event.target.checked })}
            />
            <span>{messages.editorNodeVisible}</span>
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={node.locked}
              onChange={(event) => patchNode(node.id, { locked: event.target.checked })}
            />
            <span>{messages.editorNodeLocked}</span>
          </label>
        </div>

        <div className="field">
          <span>{messages.editorParent}</span>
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

        <div className="inspector-section">
          <h3>{messages.editorTransform}</h3>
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
        </div>

        {node.type === 'mesh' && (
          <>
            <div className="inspector-section">
              <h3>{messages.editorGeometry}</h3>
              <p className="enum-chip">{node.geometry.shape}</p>
              <div className="param-grid">
                {Object.entries(node.geometry.params).map(([key, value]) => {
                  const integer = key.includes('Segments')
                  return (
                    <NumberField
                      key={key}
                      label={messages[PARAM_LABEL_KEYS[key] ?? 'editorParamWidth'] ?? key}
                      value={value}
                      step={integer ? 1 : 0.01}
                      min={integer ? 1 : 0.001}
                      integer={integer}
                      onChange={(next) => {
                        const params = {
                          ...(node.geometry as PrimitiveGeometry).params,
                          [key]: next,
                        }
                        setGeometry(
                          node.id,
                          { ...(node.geometry as PrimitiveGeometry), params } as PrimitiveGeometry,
                          { record: false },
                        )
                      }}
                    />
                  )
                })}
              </div>
            </div>

            <div className="inspector-section">
              <h3>{messages.editorMaterial}</h3>
              <div className="field">
                <span>{messages.editorMaterial}</span>
                <SelectField
                  ariaLabel={messages.editorMaterial}
                  value={node.materialId ?? ''}
                  onChange={(next) => setMaterialRef(node.id, next || null)}
                  options={[
                    { value: '', label: messages.editorDefaultMaterial },
                    ...Object.entries(scene.materials).map(([id, material]) => ({
                      value: id,
                      label: material.name,
                    })),
                  ]}
                />
              </div>

              {currentMaterial && (
                <div className="inspector-section material-params">
                  <label className="field inline">
                    <span>{messages.editorMaterialBaseColor}</span>
                    <input
                      type="color"
                      value={currentMaterial.baseColor}
                      onChange={(event) =>
                        patchMaterial(
                          node.materialId!,
                          { baseColor: event.target.value },
                          { record: true },
                        )
                      }
                    />
                  </label>
                  <div className="param-grid equal-3">
                    <NumberField
                      label={messages.editorMaterialMetalness}
                      value={currentMaterial.metalness}
                      step={0.02}
                      min={0}
                      max={1}
                      onChange={(value) =>
                        patchMaterial(node.materialId!, { metalness: value }, { record: false })
                      }
                    />
                    <NumberField
                      label={messages.editorMaterialRoughness}
                      value={currentMaterial.roughness}
                      step={0.02}
                      min={0}
                      max={1}
                      onChange={(value) =>
                        patchMaterial(node.materialId!, { roughness: value }, { record: false })
                      }
                    />
                    <NumberField
                      label={messages.editorMaterialOpacity}
                      value={currentMaterial.opacity}
                      step={0.02}
                      min={0}
                      max={1}
                      onChange={(value) =>
                        patchMaterial(node.materialId!, { opacity: value }, { record: false })
                      }
                    />
                  </div>
                  <div className="field-pair">
                    <label className="field">
                      <span>{messages.editorMaterialEmissive}</span>
                      <input
                        type="color"
                        value={currentMaterial.emissive}
                        onChange={(event) =>
                          patchMaterial(
                            node.materialId!,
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
                        patchMaterial(
                          node.materialId!,
                          { emissiveIntensity: value },
                          { record: false },
                        )
                      }
                    />
                  </div>
                  <div className="param-grid equal-3">
                    <div className="field">
                      <span>{messages.editorMaterialMap}</span>
                      {currentMaterial.map ? (
                        <img
                          src={storageUrl(currentMaterial.map) ?? ''}
                          alt=""
                          className="texture-preview"
                          draggable={false}
                        />
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </div>
                    <div className="field">
                      <span>{messages.editorMaterialNormalMap}</span>
                      {currentMaterial.normalMap ? (
                        <img
                          src={storageUrl(currentMaterial.normalMap) ?? ''}
                          alt=""
                          className="texture-preview"
                          draggable={false}
                        />
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </div>
                    <div className="field">
                      <span>{messages.editorMaterialRoughnessMap}</span>
                      {currentMaterial.roughnessMap ? (
                        <img
                          src={storageUrl(currentMaterial.roughnessMap) ?? ''}
                          alt=""
                          className="texture-preview"
                          draggable={false}
                        />
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </div>
                  </div>
                  <div className="field-pair">
                    <NumberField
                      label={messages.editorMaterialMapRepeat}
                      value={currentMaterial.mapRepeat[0]}
                      step={0.5}
                      min={0}
                      onChange={(value) =>
                        patchMaterial(
                          node.materialId!,
                          { mapRepeat: [value, currentMaterial.mapRepeat[1]] },
                          { record: false },
                        )
                      }
                    />
                    <NumberField
                      label={messages.editorMaterialMapRepeat}
                      value={currentMaterial.mapRepeat[1]}
                      step={0.5}
                      min={0}
                      onChange={(value) =>
                        patchMaterial(
                          node.materialId!,
                          { mapRepeat: [currentMaterial.mapRepeat[0], value] },
                          { record: false },
                        )
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    onClick={duplicateMaterial}
                  >
                    {messages.editorMaterialDuplicate}
                  </button>
                  {materialNotice && <p className="muted">{materialNotice}</p>}
                </div>
              )}

              <div className="inspector-row">
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={node.castShadow}
                    onChange={(event) => patchNode(node.id, { castShadow: event.target.checked })}
                  />
                  <span>{messages.editorCastShadow}</span>
                </label>
                <label className="check-field">
                  <input
                    type="checkbox"
                    checked={node.receiveShadow}
                    onChange={(event) =>
                      patchNode(node.id, { receiveShadow: event.target.checked })
                    }
                  />
                  <span>{messages.editorReceiveShadow}</span>
                </label>
              </div>
            </div>
          </>
        )}

        {node.type === 'light' && (
          <div className="inspector-section">
            <h3>{messages.editorLight}</h3>
            <p className="enum-chip">{node.light.kind}</p>
            <div className="field-pair">
              <label className="field">
                <span>{messages.editorLightColor}</span>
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
              <span>{messages.editorCastShadow}</span>
            </label>
          </div>
        )}

        {node.type === 'camera' && (
          <div className="inspector-section">
            <h3>{messages.editorCamera}</h3>
            <p className="enum-chip">{node.camera.kind}</p>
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
    </section>
  )
}
