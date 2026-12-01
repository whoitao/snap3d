'use client'

import {
  PRIMITIVE_SHAPES,
  type PrimitiveShape,
  type PublicAssetPreset,
  type PublicEnvironment,
  type PublicMaterial,
} from '@snap3d/shared'
import type { Scene, SceneNode } from '@snap3d/scene'
import { useMemo, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'

import type { LightKind } from './scene-factory'
import { setDragPayload } from './scene-factory'

type LibraryTab = 'primitives' | 'assets' | 'materials' | 'environments' | 'lights'

export interface LibraryPanelProps {
  scene: Scene
  selectedNode: SceneNode | null
  assets: PublicAssetPreset[]
  materials: PublicMaterial[]
  environments: PublicEnvironment[]
  onAddPrimitive: (shape: PrimitiveShape) => void
  onAddAsset: (asset: PublicAssetPreset) => void
  onApplyMaterial: (material: PublicMaterial) => void
  onApplyEnvironment: (environment: PublicEnvironment) => void
  onAddLight: (kind: LightKind) => void
}

export function LibraryPanel(props: LibraryPanelProps) {
  const { messages } = useWebPreferences()
  const [tab, setTab] = useState<LibraryTab>('primitives')
  const [query, setQuery] = useState('')

  const primitiveLabels: Record<PrimitiveShape, string> = {
    box: messages.editorPrimitiveBox,
    sphere: messages.editorPrimitiveSphere,
    cylinder: messages.editorPrimitiveCylinder,
    cone: messages.editorPrimitiveCone,
    torus: messages.editorPrimitiveTorus,
    plane: messages.editorPrimitivePlane,
    capsule: messages.editorPrimitiveCapsule,
    roundedBox: messages.editorPrimitiveRoundedBox,
  }

  const lightEntries: { kind: LightKind; label: string }[] = [
    { kind: 'ambient', label: messages.editorLightAmbient },
    { kind: 'hemisphere', label: messages.editorLightHemisphere },
    { kind: 'directional', label: messages.editorLightDirectional },
    { kind: 'point', label: messages.editorLightPoint },
    { kind: 'spot', label: messages.editorLightSpot },
  ]

  const filteredAssets = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return props.assets
    return props.assets.filter(
      (asset) =>
        asset.name.toLowerCase().includes(keyword) ||
        asset.tags.some((tag) => tag.toLowerCase().includes(keyword)),
    )
  }, [props.assets, query])

  const keyword = query.trim().toLowerCase()
  const filteredPrimitives = PRIMITIVE_SHAPES.filter(
    (shape) =>
      !keyword ||
      shape.toLowerCase().includes(keyword) ||
      primitiveLabels[shape].toLowerCase().includes(keyword),
  )

  const searchPlaceholder =
    tab === 'primitives'
      ? messages.editorSearchPrimitives
      : tab === 'materials'
        ? messages.editorSearchMaterials
        : tab === 'environments'
          ? messages.editorSearchEnvironments
          : messages.editorSearchAssets

  const selectedMaterialId =
    props.selectedNode?.type === 'mesh' ? props.selectedNode.materialId : null
  const activeMaterialSource = selectedMaterialId
    ? props.scene.materials[selectedMaterialId]?.sourceMaterialId
    : null

  const tabs: { id: LibraryTab; label: string }[] = [
    { id: 'primitives', label: messages.editorTabPrimitives },
    { id: 'assets', label: messages.editorTabAssets },
    { id: 'materials', label: messages.editorTabMaterials },
    { id: 'environments', label: messages.editorTabEnvironments },
    { id: 'lights', label: messages.editorTabLights },
  ]

  return (
    <aside className="editor-library">
      <header className="editor-panel-head">
        <h2>{messages.editorLibrary}</h2>
      </header>

      <div className="editor-tabs" role="tablist">
        {tabs.map((item) => (
          <button
            type="button"
            key={item.id}
            role="tab"
            aria-selected={tab === item.id}
            className={tab === item.id ? 'editor-tab is-active' : 'editor-tab'}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {(tab === 'primitives' ||
        tab === 'assets' ||
        tab === 'materials' ||
        tab === 'environments') && (
        <input
          type="search"
          className="editor-search"
          value={query}
          placeholder={searchPlaceholder}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}

      <div className="editor-library-body">
        {tab === 'primitives' &&
          (filteredPrimitives.length === 0 ? (
            <p className="editor-empty">{messages.editorNoAssets}</p>
          ) : (
            <div className="asset-list">
              {filteredPrimitives.map((shape) => (
                <button
                  type="button"
                  key={shape}
                  draggable
                  className="asset-card primitive-row"
                  onDragStart={(event) => setDragPayload(event, { kind: 'primitive', shape })}
                  onClick={() => props.onAddPrimitive(shape)}
                  title={messages.editorDragHint}
                >
                  <span className={`primitive-icon shape-${shape}`} />
                  <span className="asset-meta">
                    <strong>{primitiveLabels[shape]}</strong>
                    <small>{shape}</small>
                  </span>
                </button>
              ))}
            </div>
          ))}

        {tab === 'assets' &&
          (filteredAssets.length === 0 ? (
            <p className="editor-empty">{messages.editorNoAssets}</p>
          ) : (
            <div className="asset-list">
              {filteredAssets.map((asset) => (
                <button
                  type="button"
                  key={asset.id}
                  draggable
                  className="asset-card asset-row"
                  onDragStart={(event) =>
                    setDragPayload(event, { kind: 'asset', assetId: asset.id })
                  }
                  onClick={() => props.onAddAsset(asset)}
                  title={messages.editorDragHint}
                >
                  {asset.thumbnailUrl ? (
                    <img src={asset.thumbnailUrl} alt="" />
                  ) : (
                    <span className="asset-thumb" />
                  )}
                  <span className="asset-meta">
                    <strong>{asset.name}</strong>
                    <small>{asset.category}</small>
                  </span>
                </button>
              ))}
            </div>
          ))}

        {tab === 'materials' &&
          (props.materials.length === 0 ? (
            <p className="editor-empty">{messages.editorNoMaterials}</p>
          ) : (
            <div className="asset-list">
              {props.materials.map((material) => (
                <button
                  type="button"
                  key={material.id}
                  className={
                    activeMaterialSource === material.id
                      ? 'asset-card material-row is-active'
                      : 'asset-card material-row'
                  }
                  onClick={() => props.onApplyMaterial(material)}
                  disabled={!props.selectedNode || props.selectedNode.type !== 'mesh'}
                >
                  <span
                    className="material-swatch"
                    style={{ background: material.params.baseColor }}
                  />
                  <span className="asset-meta">
                    <strong>{material.name}</strong>
                    <small>
                      M {material.params.metalness.toFixed(2)} · R{' '}
                      {material.params.roughness.toFixed(2)}
                    </small>
                  </span>
                </button>
              ))}
            </div>
          ))}

        {tab === 'environments' &&
          (props.environments.length === 0 ? (
            <p className="editor-empty">{messages.editorNoEnvironments}</p>
          ) : (
            <div className="asset-list">
              {props.environments.map((environment) => (
                <button
                  type="button"
                  key={environment.id}
                  className={
                    props.scene.environment.environmentId === environment.key
                      ? 'asset-card material-row is-active'
                      : 'asset-card material-row'
                  }
                  onClick={() => props.onApplyEnvironment(environment)}
                >
                  <span
                    className="material-swatch"
                    style={{ background: environment.config.background.color }}
                  />
                  <span className="asset-meta">
                    <strong>{environment.name}</strong>
                    <small>
                      {environment.config.lights.length} lights · {environment.config.toneMapping}
                    </small>
                  </span>
                </button>
              ))}
            </div>
          ))}

        {tab === 'lights' && (
          <div className="asset-list">
            {lightEntries.map((entry) => (
              <button
                type="button"
                key={entry.kind}
                draggable
                className="asset-card light-row"
                onDragStart={(event) =>
                  setDragPayload(event, { kind: 'light', lightKind: entry.kind })
                }
                onClick={() => props.onAddLight(entry.kind)}
                title={messages.editorDragHint}
              >
                <span className={`light-icon light-${entry.kind}`} />
                <span className="asset-meta">
                  <strong>{entry.label}</strong>
                  <small>{entry.kind}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <footer className="editor-panel-foot">{messages.editorDragHint}</footer>
    </aside>
  )
}
