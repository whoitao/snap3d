'use client'

import {
  ASSET_THUMBNAIL_MAX_BYTES,
  type AssetPresetView,
  type CompositeNodeMaterial,
  type MaterialParams,
  type MaterialView,
} from '@snap3d/shared'
import {
  buildSceneGroup,
  createDefaultMaterial,
  createDefaultScene,
  createIdentityTransform,
  type Scene,
  type SceneMaterial,
  type SceneNode,
} from '@snap3d/scene'
import { Modal, Tag, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

import { useAdminPreferences } from '@/components/preferences-provider'
import { resolveAdminModelGeometry } from '@/lib/model-loader'
import { storageUrl } from '@/lib/storage'

const TEXTURE_CHANNELS = [
  'map',
  'normalMap',
  'roughnessMap',
  'aoMap',
  'metalnessMap',
  'emissiveMap',
  'alphaMap',
] as const

const PREVIEW_FOV = 35

/** C4 素材缩略图：固定 180×120（3:2），WebP 按质量阶梯压缩到 32 KB 以内。 */
const THUMBNAIL_WIDTH = 180
const THUMBNAIL_HEIGHT = 120
const THUMBNAIL_MAX_BYTES = ASSET_THUMBNAIL_MAX_BYTES
const THUMBNAIL_QUALITIES = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3] as const

function canvasToWebp(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('缩略图编码失败'))),
      'image/webp',
      quality,
    )
  })
}

/** 从高到低尝试质量；最低质量仍超限则抛错，调用方按失败计数且不上传。 */
async function encodeThumbnail(canvas: HTMLCanvasElement): Promise<Blob> {
  let smallest = 0
  for (const quality of THUMBNAIL_QUALITIES) {
    const blob = await canvasToWebp(canvas, quality)
    if (blob.size <= THUMBNAIL_MAX_BYTES) return blob
    smallest = blob.size
  }
  throw new Error(
    `缩略图压缩后仍超过 ${Math.round(THUMBNAIL_MAX_BYTES / 1024)} KB（${smallest} B）`,
  )
}

function resolveMaterialParams(params: MaterialParams): MaterialParams {
  const resolved = { ...params }
  for (const channel of TEXTURE_CHANNELS) {
    const value = params[channel]
    if (value) resolved[channel] = storageUrl(value) ?? value
  }
  return resolved
}

function toSceneMaterial(name: string, params: MaterialParams): SceneMaterial {
  return {
    name: name.slice(0, 80) || 'Preview material',
    sourceMaterialId: null,
    ...resolveMaterialParams(params),
  }
}

/** 把后台素材快照拼成只读 Scene，复用 @snap3d/scene 的材质/贴图构建。 */
function buildPreviewScene(asset: AssetPresetView, material: MaterialView | undefined): Scene {
  const scene = createDefaultScene({ projectType: asset.projectTypeId ?? 'preview' })
  const materials: Record<string, SceneMaterial> = {}
  const nodes: SceneNode[] = []

  const presetMaterialId = material ? 'mat_preview0000' : null
  if (material) {
    materials[presetMaterialId!] = toSceneMaterial(material.name, material.params)
  }

  const defaultMaterialId = 'mat_previewdefault'
  const ensureDefault = () => {
    if (!materials[defaultMaterialId]) {
      materials[defaultMaterialId] = createDefaultMaterial()
    }
    return defaultMaterialId
  }

  if (asset.geometry.kind === 'primitive' || asset.geometry.kind === 'procedural') {
    nodes.push({
      id: 'n_preview0000',
      type: 'mesh',
      name: asset.name,
      parentId: null,
      transform: createIdentityTransform(),
      geometry: asset.geometry,
      materialId: presetMaterialId ?? ensureDefault(),
      visible: true,
      locked: false,
      castShadow: true,
      receiveShadow: true,
    })
  } else {
    const inlineMaterials = new Map<string, string>()
    const idMap = new Map(asset.geometry.nodes.map((node, index) => [node.id, `n_preview${index}`]))

    const resolveInlineMaterial = (snapshot: CompositeNodeMaterial, fallbackName: string) => {
      const { name, ...params } = snapshot
      const cacheKey = JSON.stringify(params)
      const cached = inlineMaterials.get(cacheKey)
      if (cached) return cached

      const id = `mat_preview${inlineMaterials.size.toString().padStart(4, '0')}`
      materials[id] = toSceneMaterial(name ?? fallbackName, params)
      inlineMaterials.set(cacheKey, id)
      return id
    }

    asset.geometry.nodes.forEach((node) => {
      const id = idMap.get(node.id)!
      const parentId = node.parentId ? (idMap.get(node.parentId) ?? null) : null

      if (node.type === 'group') {
        nodes.push({
          id,
          type: 'group',
          name: node.name,
          parentId,
          transform: node.transform,
          visible: node.visible,
          locked: false,
        })
        return
      }

      // 缺失几何的网格无法渲染，直接跳过，避免预览整体失败。
      if (!node.geometry) return

      nodes.push({
        id,
        type: 'mesh',
        name: node.name,
        parentId,
        transform: node.transform,
        geometry: node.geometry,
        materialId: node.material
          ? resolveInlineMaterial(node.material, node.name)
          : (presetMaterialId ?? ensureDefault()),
        visible: node.visible,
        locked: false,
        castShadow: node.castShadow,
        receiveShadow: node.receiveShadow,
      })
    })
  }

  return { ...scene, materials, nodes }
}

export interface AssetPreviewProps {
  asset: AssetPresetView
  material?: MaterialView
  height?: number
}

/**
 * C4 批量导入后的缩略图：复用预览的场景构建与取景，固定 180×120、深色背景，
 * 在浏览器内离屏渲染为 WebP，并按质量阶梯压到 32 KB 以内，保证这批素材背景/机位一致。
 */
export async function renderAssetThumbnail(
  asset: AssetPresetView,
  material?: MaterialView,
): Promise<Blob> {
  const width = THUMBNAIL_WIDTH
  const height = THUMBNAIL_HEIGHT
  const built = await buildSceneGroup(buildPreviewScene(asset, material), {
    includeLights: false,
    includeCameras: false,
    resolveModel: resolveAdminModelGeometry,
  })

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  })

  try {
    renderer.setPixelRatio(1)
    renderer.setSize(width, height, false)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#0d1420')
    scene.add(new THREE.HemisphereLight('#ffffff', '#3d4652', 1.6))
    const key = new THREE.DirectionalLight('#ffffff', 2.4)
    key.position.set(2.5, 3, 2)
    scene.add(key)
    const fill = new THREE.DirectionalLight('#cfe0ff', 0.8)
    fill.position.set(-2, 1, -2)
    scene.add(fill)

    const box = new THREE.Box3().setFromObject(built.group)
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1))
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    built.group.position.sub(center)

    const camera = new THREE.PerspectiveCamera(PREVIEW_FOV, width / height, 0.01, 1000)
    const radius = Math.max(size.length() / 2, 0.1)
    const distance = (radius / Math.sin(THREE.MathUtils.degToRad(PREVIEW_FOV / 2))) * 1.15
    camera.position.set(0.78, 0.52, 1).normalize().multiplyScalar(distance)
    camera.near = Math.max(distance / 1000, 0.001)
    camera.far = distance * 20
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()

    scene.add(built.group)
    renderer.render(scene, camera)

    return await encodeThumbnail(canvas)
  } finally {
    built.group.traverse((object) => {
      const mesh = object as THREE.Mesh
      const materialValue = mesh.material
      const list = Array.isArray(materialValue)
        ? materialValue
        : materialValue
          ? [materialValue]
          : []
      for (const item of list) {
        for (const channel of TEXTURE_CHANNELS) {
          const texture = (item as THREE.MeshStandardMaterial)[channel]
          if (texture instanceof THREE.Texture) texture.dispose()
        }
        item.dispose()
      }
    })
    built.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}

/** 只读 3D 预览：包围盒自适应取景 + 自动旋转；卸载时释放 geometry/material/texture。 */
export function AssetPreview({ asset, material, height = 360 }: AssetPreviewProps) {
  const { messages: t } = useAdminPreferences()
  const mountRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return

    let disposed = false
    let frame = 0
    let renderer: THREE.WebGLRenderer | null = null
    let built: Awaited<ReturnType<typeof buildSceneGroup>> | null = null
    let observer: ResizeObserver | null = null

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(PREVIEW_FOV, 1, 0.01, 1000)
    const pivot = new THREE.Group()
    scene.add(pivot)

    setStatus('loading')

    void buildSceneGroup(buildPreviewScene(asset, material), {
      includeLights: false,
      includeCameras: false,
      resolveModel: resolveAdminModelGeometry,
    })
      .then((result) => {
        if (disposed) {
          result.dispose()
          return
        }
        built = result

        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
        renderer.toneMapping = THREE.ACESFilmicToneMapping
        renderer.toneMappingExposure = 1
        mount.appendChild(renderer.domElement)
        renderer.domElement.style.display = 'block'
        renderer.domElement.style.width = '100%'
        renderer.domElement.style.height = '100%'

        pivot.add(result.group)

        const box = new THREE.Box3().setFromObject(result.group)
        if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1))
        const size = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        result.group.position.sub(center)

        const radius = Math.max(size.length() / 2, 0.1)
        const distance = (radius / Math.sin(THREE.MathUtils.degToRad(PREVIEW_FOV / 2))) * 1.15
        camera.position.set(0.78, 0.52, 1).normalize().multiplyScalar(distance)
        camera.near = Math.max(distance / 1000, 0.001)
        camera.far = distance * 20
        camera.lookAt(0, 0, 0)
        camera.updateProjectionMatrix()

        scene.add(new THREE.HemisphereLight('#ffffff', '#3d4652', 1.6))
        const key = new THREE.DirectionalLight('#ffffff', 2.4)
        key.position.set(2.5, 3, 2)
        scene.add(key)
        const fill = new THREE.DirectionalLight('#cfe0ff', 0.8)
        fill.position.set(-2, 1, -2)
        scene.add(fill)

        const resize = () => {
          const width = mount.clientWidth || 1
          const h = mount.clientHeight || 1
          renderer?.setSize(width, h, false)
          camera.aspect = width / h
          camera.updateProjectionMatrix()
        }
        resize()
        observer = new ResizeObserver(resize)
        observer.observe(mount)

        const animate = () => {
          pivot.rotation.y += 0.006
          renderer?.render(scene, camera)
          frame = requestAnimationFrame(animate)
        }
        animate()
        setStatus('ready')
      })
      .catch((error) => {
        console.error('[snap3d-admin] asset preview failed', error)
        if (!disposed) setStatus('failed')
      })

    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      observer?.disconnect()
      pivot.clear()
      built?.group.traverse((object) => {
        const mesh = object as THREE.Mesh
        const materialValue = mesh.material
        const list = Array.isArray(materialValue)
          ? materialValue
          : materialValue
            ? [materialValue]
            : []
        for (const item of list) {
          for (const channel of TEXTURE_CHANNELS) {
            const texture = (item as THREE.MeshStandardMaterial)[channel]
            if (texture instanceof THREE.Texture) texture.dispose()
          }
          item.dispose()
        }
      })
      built?.dispose()
      renderer?.dispose()
      renderer?.domElement.remove()
    }
  }, [asset, material])

  return (
    <div
      data-testid="asset-preview"
      style={{
        position: 'relative',
        height,
        borderRadius: 10,
        overflow: 'hidden',
        background: 'linear-gradient(160deg, #1b2735 0%, #0d1420 100%)',
      }}
    >
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
      {status !== 'ready' ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'rgba(255,255,255,0.72)',
            fontSize: 13,
            pointerEvents: 'none',
          }}
        >
          {status === 'failed' ? t.assetPreviewFailed : t.assetPreviewLoading}
        </div>
      ) : null}
    </div>
  )
}

export interface AssetPreviewModalProps {
  asset: AssetPresetView | null
  material?: MaterialView
  onClose: () => void
}

/** 列表/详情共用的预览弹层；打开时才挂载 three 场景。 */
export function AssetPreviewModal({ asset, material, onClose }: AssetPreviewModalProps) {
  const { messages: t } = useAdminPreferences()

  const metrics = asset?.metrics
  const reviewTag =
    asset?.reviewStatus === 'approved'
      ? { color: 'success', label: t.assetReviewApproved }
      : asset?.reviewStatus === 'rejected'
        ? { color: 'error', label: t.assetReviewRejected }
        : { color: 'warning', label: t.assetReviewPending }
  const reviewHint =
    asset?.reviewStatus === 'approved'
      ? t.assetReviewHintApproved
      : asset?.reviewStatus === 'rejected'
        ? t.assetReviewHintRejected
        : t.assetReviewHintPending

  return (
    <Modal
      open={asset !== null}
      title={asset ? `${t.assetPreviewTitle} · ${asset.name}` : t.assetPreviewTitle}
      footer={null}
      width={880}
      destroyOnHidden
      onCancel={onClose}
    >
      {asset ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.6fr) minmax(220px, 1fr)',
            gap: 20,
          }}
        >
          <AssetPreview asset={asset} material={material} height={420} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {asset.thumbnailUrl ? (
              <img
                src={storageUrl(asset.thumbnailUrl) ?? ''}
                alt=""
                style={{
                  width: '100%',
                  aspectRatio: '4 / 3',
                  objectFit: 'contain',
                  borderRadius: 8,
                  background: 'rgba(127,127,127,0.08)',
                }}
              />
            ) : null}

            <div>
              <Typography.Text type="secondary">{t.assetMetricsLabel}</Typography.Text>
              <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <Tag>{t.assetMetricNodes.replace('{count}', String(metrics?.nodes ?? '—'))}</Tag>
                <Tag>
                  {t.assetMetricTriangles.replace('{count}', String(metrics?.triangles ?? '—'))}
                </Tag>
                <Tag>
                  {t.assetMetricMaterials.replace('{count}', String(metrics?.materials ?? '—'))}
                </Tag>
              </div>
            </div>

            <div>
              <Typography.Text type="secondary">{t.assetReviewStatusLabel}</Typography.Text>
              <div style={{ marginTop: 6 }}>
                <Tag color={reviewTag.color}>{reviewTag.label}</Tag>
              </div>
              <Typography.Paragraph type="secondary" style={{ margin: '6px 0 0', fontSize: 12 }}>
                {reviewHint}
              </Typography.Paragraph>
              {asset.reviewStatus === 'rejected' && asset.reviewNote ? (
                <Typography.Paragraph style={{ margin: '6px 0 0', fontSize: 12 }}>
                  {t.assetReviewNoteLabel}: {asset.reviewNote}
                </Typography.Paragraph>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  )
}
