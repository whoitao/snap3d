'use client'

import {
  PRIMITIVE_SHAPES,
  type PrimitiveShape,
  type PublicAssetPreset,
  type PublicEnvironment,
  type PublicLight,
  type PublicMaterial,
} from '@snap3d/shared'
import type { Scene, SceneNode } from '@snap3d/scene'
import { ChevronDown, ChevronLeft } from 'lucide-react'
import { useMemo, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { TruncatedText, useTruncatedTitle } from '@/components/truncated-text'
import { storageUrl } from '@/lib/storage'

import { setDragPayload } from './scene-factory'

export type LibraryTab = 'primitives' | 'assets' | 'materials' | 'scene'

export interface LibraryPanelProps {
  scene: Scene
  selectedNode: SceneNode | null
  assets: PublicAssetPreset[]
  materials: PublicMaterial[]
  environments: PublicEnvironment[]
  lights: PublicLight[]
  onAddPrimitive: (shape: PrimitiveShape) => void
  onAddAsset: (asset: PublicAssetPreset) => void
  onApplyMaterial: (material: PublicMaterial) => void
  onApplyEnvironment: (environment: PublicEnvironment) => void
  onAddLight: (light: PublicLight) => void
  tab: LibraryTab
  onTabChange: (tab: LibraryTab) => void
  onCollapse?: () => void
}

/** 页签本身溢出时截断，悬停仅在文字未完整显示时给出完整标签。 */
function LibraryTabButton({
  label,
  active,
  onSelect,
}: {
  label: string
  active: boolean
  onSelect: () => void
}) {
  const { ref, title } = useTruncatedTitle<HTMLButtonElement>(label)

  return (
    <button
      ref={ref}
      type="button"
      role="tab"
      aria-selected={active}
      title={title}
      className={active ? 'editor-tab is-active' : 'editor-tab'}
      onClick={onSelect}
    >
      {label}
    </button>
  )
}

export function LibraryPanel(props: LibraryPanelProps) {
  const { messages } = useWebPreferences()
  const [query, setQuery] = useState('')
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({})
  const tab = props.tab

  const toggleSection = (key: string) => {
    setCollapsedSections((current) => ({ ...current, [key]: !current[key] }))
  }

  const primitiveLabels: Record<PrimitiveShape, string> = {
    box: messages.editorPrimitiveBox,
    wedge: messages.editorPrimitiveWedge,
    sphere: messages.editorPrimitiveSphere,
    cylinder: messages.editorPrimitiveCylinder,
    cone: messages.editorPrimitiveCone,
    torus: messages.editorPrimitiveTorus,
    plane: messages.editorPrimitivePlane,
    capsule: messages.editorPrimitiveCapsule,
    roundedBox: messages.editorPrimitiveRoundedBox,
  }

  const filteredLights = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return props.lights
    return props.lights.filter(
      (light) =>
        light.name.toLowerCase().includes(keyword) || light.key.toLowerCase().includes(keyword),
    )
  }, [props.lights, query])

  const filteredAssets = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return props.assets
    return props.assets.filter(
      (asset) =>
        asset.name.toLowerCase().includes(keyword) ||
        asset.tags.some((tag) => tag.toLowerCase().includes(keyword)),
    )
  }, [props.assets, query])

  const filteredMaterials = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return props.materials
    return props.materials.filter((material) => material.name.toLowerCase().includes(keyword))
  }, [props.materials, query])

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
    { id: 'scene', label: messages.editorTabScene },
  ]

  return (
    <aside className="editor-library">
      <header className="editor-panel-head">
        <h2>{messages.editorLibrary}</h2>
        {props.onCollapse && (
          <div className="panel-head-actions">
            <button
              type="button"
              className="icon-button tiny panel-collapse"
              title={messages.editorCollapse}
              aria-label={messages.editorCollapse}
              onClick={props.onCollapse}
            >
              <ChevronLeft size={14} aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      <div className="editor-tabs" role="tablist">
        {tabs.map((item) => (
          <LibraryTabButton
            key={item.id}
            label={item.label}
            active={tab === item.id}
            onSelect={() => props.onTabChange(item.id)}
          />
        ))}
      </div>

      <div className="editor-library-body">
        {(tab === 'primitives' || tab === 'assets' || tab === 'materials') && (
          <input
            type="search"
            className="editor-search"
            value={query}
            placeholder={searchPlaceholder}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}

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
                    <TruncatedText as="strong" text={primitiveLabels[shape]} />
                    <TruncatedText as="small" text={shape} />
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
                    <img src={storageUrl(asset.thumbnailUrl) ?? ''} alt="" />
                  ) : (
                    <span className="asset-thumb" />
                  )}
                  <span className="asset-meta">
                    <TruncatedText as="strong" text={asset.name} />
                    <TruncatedText as="small" text={asset.category} />
                  </span>
                </button>
              ))}
            </div>
          ))}

        {tab === 'materials' &&
          (filteredMaterials.length === 0 ? (
            <p className="editor-empty">{messages.editorNoMaterials}</p>
          ) : (
            <div className="asset-list">
              {filteredMaterials.map((material) => {
                const hasMap = Boolean(material.params.map)
                const swatchBg = hasMap
                  ? `url(${storageUrl(material.params.map as string)}) center/cover no-repeat, ${material.params.baseColor}`
                  : material.params.baseColor
                const disabled = !props.selectedNode || props.selectedNode.type !== 'mesh'
                return (
                  <button
                    type="button"
                    key={material.id}
                    className={
                      activeMaterialSource === material.id
                        ? 'asset-card material-row is-active'
                        : 'asset-card material-row'
                    }
                    onClick={() => props.onApplyMaterial(material)}
                    disabled={disabled}
                    title={disabled ? messages.editorSelectMeshFirst : undefined}
                  >
                    <span className="material-swatch" style={{ background: swatchBg }} />
                    <span className="asset-meta">
                      <TruncatedText as="strong" text={material.name} />
                      <small
                        className="material-meta-line"
                        title={`${messages.editorMaterialMetalness} / ${messages.editorMaterialRoughness}`}
                      >
                        <span>M {material.params.metalness.toFixed(2)}</span>
                        <span aria-hidden="true">·</span>
                        <span>R {material.params.roughness.toFixed(2)}</span>
                      </small>
                    </span>
                  </button>
                )
              })}
            </div>
          ))}

        {tab === 'scene' && (
          <>
            <div className="inspector-section is-flush">
              <button
                type="button"
                className="library-section-head"
                aria-expanded={!collapsedSections.environments}
                onClick={() => toggleSection('environments')}
              >
                <ChevronDown size={12} aria-hidden="true" />
                <h3>
                  {messages.editorEnvironment}
                  <span className="library-section-count"> ({props.environments.length})</span>
                </h3>
              </button>
              {!collapsedSections.environments &&
                (props.environments.length === 0 ? (
                  <p className="editor-empty">{messages.editorNoEnvironments}</p>
                ) : (
                  <div className="asset-list environment-list">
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
                          style={{
                            background:
                              environment.config.background.type === 'gradient'
                                ? `linear-gradient(${environment.config.background.from}, ${environment.config.background.to})`
                                : environment.config.background.color,
                          }}
                        />
                        <span className="asset-meta">
                          <TruncatedText as="strong" text={environment.name} />
                          <small>
                            {environment.config.lights.length} lights ·{' '}
                            {environment.config.toneMapping}
                          </small>
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
            </div>

            <div
              className={
                collapsedSections.environments
                  ? 'inspector-section is-separated'
                  : 'inspector-section is-separated is-line-hidden'
              }
            >
              <button
                type="button"
                className="library-section-head"
                aria-expanded={!collapsedSections.lights}
                onClick={() => toggleSection('lights')}
              >
                <ChevronDown size={12} aria-hidden="true" />
                <h3>
                  {messages.editorTabLights}
                  <span className="library-section-count"> ({props.lights.length})</span>
                </h3>
              </button>
              {!collapsedSections.lights &&
                (filteredLights.length === 0 ? (
                  <p className="editor-empty">{messages.editorNoLights}</p>
                ) : (
                  <div className="asset-list">
                    {filteredLights.map((light) => (
                      <button
                        type="button"
                        key={light.id}
                        draggable
                        className="asset-card light-row"
                        onDragStart={(event) =>
                          setDragPayload(event, { kind: 'light', lightId: light.id })
                        }
                        onClick={() => props.onAddLight(light)}
                        title={messages.editorDragHint}
                      >
                        <span className={`light-icon light-${light.kind}`} />
                        <span className="asset-meta">
                          <TruncatedText as="strong" text={light.name} />
                          <TruncatedText as="small" text={light.key} />
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
            </div>
          </>
        )}
      </div>
    </aside>
  )
}
