'use client'

import {
  PRIMITIVE_SHAPES,
  PROCEDURAL_SHAPES,
  formatWebMessage,
  type AssetPresetView,
  type PrimitiveShape,
  type ProceduralShape,
  type PublicAssetPreset,
  type PublicEnvironment,
  type PublicLight,
  type PublicMaterial,
} from '@snap3d/shared'
import type { Scene, SceneNode } from '@snap3d/scene'
import { ChevronDown, ChevronLeft, HelpCircle, Spline, Upload } from 'lucide-react'
import Image from 'next/image'
import { useMemo, useState, useEffect, useRef } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { FieldHelp } from '@/components/field-help'
import { TruncatedText, useTruncatedTitle } from '@/components/truncated-text'
import { storageUrl } from '@/lib/storage'

import { useEditorPreviewStore } from './preview-settings'
import { setDragPayload } from './scene-factory'

export type LibraryTab = 'primitives' | 'assets' | 'materials' | 'scene'

export interface LibraryPanelProps {
  scene: Scene
  selectedNode: SceneNode | null
  assets: PublicAssetPreset[]
  /** P1-2：素材分页懒加载状态与触发回调。 */
  assetsHasMore?: boolean
  assetsLoadingMore?: boolean
  onLoadMoreAssets?: () => void
  /** C1a：本人提交的素材（含待审/驳回），仅在本人的编辑器里出现。 */
  myAssets: AssetPresetView[]
  materials: PublicMaterial[]
  environments: PublicEnvironment[]
  lights: PublicLight[]
  onAddPrimitive: (shape: PrimitiveShape) => void
  onAddProcedural: (shape: ProceduralShape) => void
  onAddSweep: () => void
  /** 2A：墙体只在室内项目开放（外墙/建筑场景后续再放开）。 */
  projectTypeCode: string
  onAddAsset: (asset: PublicAssetPreset) => void
  onApplyMaterial: (material: PublicMaterial) => void
  onApplyEnvironment: (environment: PublicEnvironment) => void
  onAddLight: (light: PublicLight) => void
  onImportModel: () => void
  tab: LibraryTab
  onTabChange: (tab: LibraryTab) => void
  onCollapse?: () => void
}

/** 搜索统一按 NFKC 归一化，兼容全角字母/数字与大小写。 */
function normalizeSearch(value: string): string {
  return value.normalize('NFKC').trim().toLowerCase()
}

function matchesSearch(value: string | null | undefined, keyword: string): boolean {
  return Boolean(value) && normalizeSearch(value as string).includes(keyword)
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
  const fullPrecision = useEditorPreviewStore((state) => state.fullPrecision)
  const setFullPrecision = useEditorPreviewStore((state) => state.setFullPrecision)
  const lodEnabled = useEditorPreviewStore((state) => state.lodEnabled)
  const setLodEnabled = useEditorPreviewStore((state) => state.setLodEnabled)
  const [query, setQuery] = useState('')
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({})
  const tab = props.tab
  const { assetsHasMore, assetsLoadingMore, onLoadMoreAssets } = props
  const bodyRef = useRef<HTMLDivElement>(null)
  const assetSentinelRef = useRef<HTMLDivElement>(null)

  // 素材页签滚动到底部时懒加载下一页；本页未取满时不会触发。
  useEffect(() => {
    if (tab !== 'assets' || !assetsHasMore) return
    const sentinel = assetSentinelRef.current
    if (!sentinel) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !assetsLoadingMore) {
          onLoadMoreAssets?.()
        }
      },
      { root: bodyRef.current, rootMargin: '120px' },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [tab, assetsHasMore, assetsLoadingMore, onLoadMoreAssets])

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
    trapezoidWall: messages.editorPrimitiveTrapezoidWall,
    cylinderWall: messages.editorPrimitiveCylinderWall,
    dome: messages.editorPrimitiveDome,
  }

  const proceduralLabels: Record<ProceduralShape, string> = {
    hyperbolicParaboloid: messages.editorSurfaceHyperbolicParaboloid,
    hyperboloidOneSheet: messages.editorSurfaceHyperboloidOneSheet,
    hyperboloidTwoSheet: messages.editorSurfaceHyperboloidTwoSheet,
    helicoid: messages.editorSurfaceHelicoid,
    surfaceOfRevolution: messages.editorSurfaceRevolution,
    threadedFastener: messages.editorSurfaceThreadedFastener,
    involuteGear: messages.editorSurfaceInvoluteGear,
    rack: messages.editorSurfaceRack,
    sprocket: messages.editorSurfaceSprocket,
    shaft: messages.editorSurfaceShaft,
    extrusionProfile: messages.editorSurfaceExtrusionProfile,
    bearing: messages.editorSurfaceBearing,
    wall: messages.editorSurfaceWall,
  }

  const proceduralDescriptions: Record<ProceduralShape, string> = {
    hyperbolicParaboloid: messages.editorSurfaceHyperbolicParaboloidDesc,
    hyperboloidOneSheet: messages.editorSurfaceHyperboloidOneSheetDesc,
    hyperboloidTwoSheet: messages.editorSurfaceHyperboloidTwoSheetDesc,
    helicoid: messages.editorSurfaceHelicoidDesc,
    surfaceOfRevolution: messages.editorSurfaceRevolutionDesc,
    threadedFastener: messages.editorSurfaceThreadedFastenerDesc,
    involuteGear: messages.editorSurfaceInvoluteGearDesc,
    rack: messages.editorSurfaceRackDesc,
    sprocket: messages.editorSurfaceSprocketDesc,
    shaft: messages.editorSurfaceShaftDesc,
    extrusionProfile: messages.editorSurfaceExtrusionProfileDesc,
    bearing: messages.editorSurfaceBearingDesc,
    wall: messages.editorSurfaceWallDesc,
  }

  const keyword = normalizeSearch(query)

  const filteredLights = useMemo(() => {
    if (!keyword) return props.lights
    return props.lights.filter(
      (light) => matchesSearch(light.name, keyword) || matchesSearch(light.key, keyword),
    )
  }, [props.lights, keyword])

  const filteredEnvironments = useMemo(() => {
    if (!keyword) return props.environments
    return props.environments.filter(
      (environment) =>
        matchesSearch(environment.name, keyword) || matchesSearch(environment.key, keyword),
    )
  }, [props.environments, keyword])

  const filteredAssets = useMemo(() => {
    if (!keyword) return props.assets
    return props.assets.filter(
      (asset) =>
        matchesSearch(asset.name, keyword) ||
        matchesSearch(asset.key, keyword) ||
        matchesSearch(asset.category, keyword) ||
        asset.tags.some((tag) => matchesSearch(tag, keyword)),
    )
  }, [props.assets, keyword])

  const filteredMyAssets = useMemo(() => {
    if (!keyword) return props.myAssets
    return props.myAssets.filter(
      (asset) =>
        matchesSearch(asset.name, keyword) ||
        matchesSearch(asset.key, keyword) ||
        matchesSearch(asset.category, keyword) ||
        asset.tags.some((tag) => matchesSearch(tag, keyword)),
    )
  }, [props.myAssets, keyword])

  const filteredMaterials = useMemo(() => {
    if (!keyword) return props.materials
    return props.materials.filter(
      (material) => matchesSearch(material.name, keyword) || matchesSearch(material.key, keyword),
    )
  }, [props.materials, keyword])

  const filteredPrimitives = PRIMITIVE_SHAPES.filter(
    (shape) =>
      !keyword || matchesSearch(shape, keyword) || matchesSearch(primitiveLabels[shape], keyword),
  )

  const filteredProcedural = PROCEDURAL_SHAPES.filter(
    (shape) =>
      (shape !== 'wall' || props.projectTypeCode === 'interior') &&
      (!keyword ||
        matchesSearch(shape, keyword) ||
        matchesSearch(proceduralLabels[shape], keyword) ||
        matchesSearch(proceduralDescriptions[shape], keyword)),
  )

  const sweepMatches =
    !keyword ||
    matchesSearch('sweep', keyword) ||
    matchesSearch(messages.editorSweep, keyword) ||
    matchesSearch(messages.editorSweepDesc, keyword)

  const searchPlaceholder =
    tab === 'primitives'
      ? messages.editorSearchPrimitives
      : tab === 'materials'
        ? messages.editorSearchMaterials
        : tab === 'scene'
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
    { id: 'scene', label: messages.editorTabScene },
  ]

  return (
    <aside className="editor-library">
      <header className="editor-panel-head">
        <h2>{messages.editorLibrary}</h2>
        <div className="panel-head-actions">
          <button
            type="button"
            className="icon-button tiny"
            title={messages.editorImportTitle}
            aria-label={messages.editorImportTitle}
            onClick={props.onImportModel}
          >
            <Upload size={13} aria-hidden="true" />
          </button>
          {props.onCollapse && (
            <button
              type="button"
              className="icon-button tiny panel-collapse"
              title={messages.editorCollapse}
              aria-label={messages.editorCollapse}
              onClick={props.onCollapse}
            >
              <ChevronLeft size={14} aria-hidden="true" />
            </button>
          )}
        </div>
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

      <div className="editor-library-body" ref={bodyRef}>
        {(tab === 'primitives' || tab === 'assets' || tab === 'materials' || tab === 'scene') && (
          <input
            type="search"
            className="editor-search"
            value={query}
            placeholder={searchPlaceholder}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}

        {tab === 'primitives' &&
          (filteredPrimitives.length === 0 && filteredProcedural.length === 0 && !sweepMatches ? (
            <p className="editor-empty">
              {keyword ? messages.editorNoSearchResults : messages.editorNoAssets}
            </p>
          ) : (
            <div className="asset-groups">
              {sweepMatches && (
                <section className="asset-group">
                  <p className="asset-group-head">{messages.editorCurveGroup}</p>
                  <div className="asset-list">
                    <button
                      type="button"
                      draggable
                      className="asset-card primitive-row"
                      onDragStart={(event) => setDragPayload(event, { kind: 'sweep' })}
                      onClick={() => props.onAddSweep()}
                      title={messages.editorDragHint}
                    >
                      <Spline size={18} className="sweep-card-icon" aria-hidden="true" />
                      <span className="asset-meta">
                        <TruncatedText as="strong" text={messages.editorSweep} />
                        <TruncatedText as="small" text={messages.editorSweepDesc} />
                      </span>
                    </button>
                  </div>
                </section>
              )}
              {filteredProcedural.length > 0 && (
                <section className="asset-group">
                  <p className="asset-group-head">
                    {messages.editorSurfaceGroup}
                    <span className="library-section-count"> ({filteredProcedural.length})</span>
                  </p>
                  <div className="asset-list">
                    {filteredProcedural.map((shape) => (
                      <button
                        type="button"
                        key={shape}
                        draggable
                        className="asset-card primitive-row"
                        onDragStart={(event) =>
                          setDragPayload(event, { kind: 'procedural', shape })
                        }
                        onClick={() => props.onAddProcedural(shape)}
                        title={messages.editorDragHint}
                      >
                        <span className={`surface-icon surface-${shape}`} aria-hidden="true" />
                        <span className="asset-meta">
                          <TruncatedText as="strong" text={proceduralLabels[shape]} />
                          <TruncatedText as="small" text={proceduralDescriptions[shape]} />
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {filteredPrimitives.length > 0 && (
                <section className="asset-group">
                  <p className="asset-group-head">{messages.editorPrimitiveGroup}</p>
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
                </section>
              )}
            </div>
          ))}

        {tab === 'assets' &&
          (filteredAssets.length === 0 && filteredMyAssets.length === 0 ? (
            <p className="editor-empty">
              {keyword ? messages.editorNoSearchResults : messages.editorNoAssets}
            </p>
          ) : (
            <div className="asset-groups">
              {filteredMyAssets.length > 0 && (
                <section className="asset-group">
                  <p className="asset-group-head">{messages.editorMyAssets}</p>
                  <div className="asset-list">
                    {filteredMyAssets.map((asset) => (
                      <button
                        type="button"
                        key={asset.id}
                        draggable
                        className="asset-card asset-row"
                        onDragStart={(event) =>
                          setDragPayload(event, { kind: 'asset', assetId: asset.id })
                        }
                        onClick={() =>
                          props.onAddAsset({
                            ...asset,
                            description: null,
                            locale: '',
                            translated: false,
                          })
                        }
                        title={messages.editorDragHint}
                      >
                        {asset.thumbnailUrl ? (
                          <Image
                            src={storageUrl(asset.thumbnailUrl) ?? ''}
                            alt=""
                            width={32}
                            height={32}
                          />
                        ) : (
                          <span className="asset-thumb" />
                        )}
                        <span className="asset-meta">
                          <TruncatedText as="strong" text={asset.name} />
                          <span className="asset-subline">
                            <TruncatedText as="small" text={asset.category} />
                            <span className={`asset-status-badge is-${asset.reviewStatus}`}>
                              {asset.reviewStatus === 'approved'
                                ? messages.editorAssetStatusApproved
                                : asset.reviewStatus === 'rejected'
                                  ? messages.editorAssetStatusRejected
                                  : messages.editorAssetStatusPending}
                            </span>
                            {asset.reviewStatus === 'rejected' && asset.reviewNote ? (
                              <span
                                className="asset-reject-help"
                                title={formatWebMessage(messages.editorAssetRejectReason, {
                                  note: asset.reviewNote,
                                })}
                                role="img"
                                aria-label={formatWebMessage(messages.editorAssetRejectReason, {
                                  note: asset.reviewNote,
                                })}
                              >
                                <HelpCircle size={12} aria-hidden="true" />
                              </span>
                            ) : null}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {filteredAssets.length > 0 && (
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
                        <Image
                          src={storageUrl(asset.thumbnailUrl) ?? ''}
                          alt=""
                          width={32}
                          height={32}
                        />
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
              )}
            </div>
          ))}

        {tab === 'assets' && props.assetsHasMore && (
          <div ref={assetSentinelRef} aria-hidden="true" style={{ minHeight: 1 }}>
            {props.assetsLoadingMore ? (
              <span className="muted" style={{ display: 'block', padding: '8px 12px' }}>
                {messages.loading}
              </span>
            ) : null}
          </div>
        )}

        {tab === 'materials' &&
          (filteredMaterials.length === 0 ? (
            <p className="editor-empty">
              {keyword ? messages.editorNoSearchResults : messages.editorNoMaterials}
            </p>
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
                  <span className="library-section-count"> ({filteredEnvironments.length})</span>
                </h3>
              </button>
              {!collapsedSections.environments &&
                (filteredEnvironments.length === 0 ? (
                  <p className="editor-empty">
                    {keyword ? messages.editorNoSearchResults : messages.editorNoEnvironments}
                  </p>
                ) : (
                  <div className="asset-list environment-list">
                    {filteredEnvironments.map((environment) => (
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
                  <span className="library-section-count"> ({filteredLights.length})</span>
                </h3>
              </button>
              {!collapsedSections.lights &&
                (filteredLights.length === 0 ? (
                  <p className="editor-empty">
                    {keyword ? messages.editorNoSearchResults : messages.editorNoLights}
                  </p>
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

            <div className="inspector-section is-separated">
              <label className="editor-preview-row">
                <span className="editor-preview-label">
                  {messages.editorFullPrecisionPreview}
                  <FieldHelp text={messages.editorFullPrecisionHint} />
                </span>
                <input
                  type="checkbox"
                  checked={fullPrecision}
                  onChange={(event) => setFullPrecision(event.target.checked)}
                />
              </label>
            </div>

            <div className="inspector-section is-separated">
              <label className="editor-preview-row">
                <span className="editor-preview-label">
                  {messages.editorExperimentalLod}{' '}
                  <span className="editor-experimental-tag">
                    {messages.editorExperimentalBadge}
                  </span>
                  <FieldHelp text={messages.editorExperimentalLodHint} />
                </span>
                <input
                  type="checkbox"
                  checked={lodEnabled}
                  onChange={(event) => setLodEnabled(event.target.checked)}
                />
              </label>
            </div>
          </>
        )}
      </div>
    </aside>
  )
}
