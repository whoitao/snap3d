'use client'

import { OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import {
  createThreeGeometry,
  isModelGeometry,
  planStaticRender,
  RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
  resolveRenderProfile,
  type LightSceneNode,
  type RenderProfile,
  type RenderProfileShadows,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import { DEFAULT_ENVIRONMENT_CONFIG } from '@snap3d/shared'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

import { RenderProfileStage } from '@/components/scene/render-profile-stage'
import { collectSharePlacements, OptimizedMeshLayer } from '@/components/share/optimized-mesh-layer'
import { buildPerfFixture, type PerfFixture, type PerfGeometryMode } from './fixture'
import { measureGlbExport, measurePngExport } from './measure'

declare global {
  interface Window {
    __SNAP3D_PERF_RESULT__?: unknown
    __SNAP3D_PERF_DONE__?: boolean
  }
}

export type PerfRenderMode = 'raw' | 'optimized'

interface PerfMetrics {
  ok: true
  fixture: {
    /** Scene 契约版本（v3 起由 schemaVersion 标明）。 */
    schemaVersion: number
    requestedNodes: number
    nodeCount: number
    meshCount: number
    triangles: number
    geometryMode: PerfGeometryMode
    renderMode: PerfRenderMode
    /** 走优化层时实际规划的实例化/合批/单例数量，用于证明测到的是目标路径。 */
    optimizedPlan: {
      instancedGroups: number
      instancedItems: number
      batchGroups: number
      batchItems: number
      singles: number
    } | null
    grid: PerfFixture['grid']
    sphereSegments: PerfFixture['sphereSegments']
    /** D10.8：本次采样是否启用 HDRI，以及使用的白名单键。 */
    hdri: string | null
  }
  timing: {
    warmupMs: number
    durationMs: number
    measuredFrames: number
    fpsAvg: number
    fpsP1Low: number
    frameTimeP50Ms: number
    frameTimeP99Ms: number
    /** 自 navigationStart 起，到第一帧渲染回调的毫秒数。 */
    firstFrameMs: number
    domContentLoadedMs: number
    navigationResponseEndMs: number
  }
  renderer: {
    calls: number
    triangles: number
    points: number
    lines: number
    geometries: number
    textures: number
    programs: number
    rendererName: string
    vendorName: string
  }
  memory: {
    usedJsHeapBytes: number | null
  }
  exports: {
    glb: { ms: number; bytes: number }
    png: { ms: number; bytes: number; width: number; height: number }
  }
  environment: {
    userAgent: string
    devicePixelRatio: number
    viewport: { width: number; height: number }
    hardwareConcurrency: number
    deviceMemoryGb: number | null
  }
}

function readRendererName(gl: THREE.WebGLRenderer) {
  try {
    const context = gl.getContext()
    const extension = context.getExtension('WEBGL_debug_renderer_info') as {
      UNMASKED_RENDERER_WEBGL: number
      UNMASKED_VENDOR_WEBGL: number
    } | null
    if (!extension) return { rendererName: 'unknown', vendorName: 'unknown' }
    return {
      rendererName: String(context.getParameter(extension.UNMASKED_RENDERER_WEBGL)),
      vendorName: String(context.getParameter(extension.UNMASKED_VENDOR_WEBGL)),
    }
  } catch {
    return { rendererName: 'unknown', vendorName: 'unknown' }
  }
}

function navigationTiming() {
  const entry = performance.getEntriesByType('navigation')[0] as
    PerformanceNavigationTiming | undefined
  return {
    domContentLoadedMs: entry?.domContentLoadedEventEnd ?? 0,
    responseEndMs: entry?.responseEnd ?? 0,
  }
}

/**
 * 导出耗时取 3 次采样的中位数：单次 GLB/PNG 只有几十毫秒，
 * 首次调用会带上 JIT/GC 抖动，单样本会把 50 节点基线的偏差放大到 20%+。
 */
async function medianExport<T extends { ms: number }>(
  measure: () => Promise<T>,
  samples = 3,
): Promise<T> {
  const results: T[] = []
  for (let index = 0; index < samples; index += 1) results.push(await measure())
  return results.sort((a, b) => a.ms - b.ms)[Math.floor(results.length / 2)]!
}

export function PerfRunner({
  nodes,
  durationSeconds,
  warmupSeconds,
  hdri = null,
  renderMode = 'raw',
  geometryMode = 'shared',
  autoRotate = true,
}: {
  nodes: number
  durationSeconds: number
  warmupSeconds: number
  hdri?: string | null
  renderMode?: PerfRenderMode
  geometryMode?: PerfGeometryMode
  autoRotate?: boolean
}) {
  const fixture = useMemo(() => {
    const base = buildPerfFixture(nodes, { geometryMode })
    if (!hdri) return base
    // D10.8：把白名单 HDRI 键写进场景环境，再由下面的目录解析为 environmentMapUrl。
    return {
      ...base,
      scene: {
        ...base.scene,
        environment: { ...base.scene.environment, environmentId: hdri },
      },
    }
  }, [nodes, hdri, geometryMode])

  // 与环境预设目录解耦：无 HDRI 时固定空目录走 DEFAULT_ENVIRONMENT_CONFIG；
  // 开 HDRI 时注入一条同键目录，灯光/背景仍保持默认，只额外加载环境贴图。
  const environments = useMemo(
    () =>
      hdri
        ? [
            {
              key: hdri,
              config: { ...DEFAULT_ENVIRONMENT_CONFIG, environmentMap: hdri },
            },
          ]
        : [],
    [hdri],
  )
  const profile = useMemo(
    () => resolveRenderProfile(fixture.scene, { environments }),
    [fixture, environments],
  )

  // 只读镜像 OptimizedMeshLayer 的规划结果，写进结果文件证明当前采样确实
  // 经过实例化 / 静态合批，而不是普通 mesh 路径。
  const optimizedPlan = useMemo(() => {
    if (renderMode !== 'optimized') return null
    const placements = collectSharePlacements(fixture.scene, false)
    const plan = planStaticRender(placements.map((placement) => placement.item))
    return {
      instancedGroups: plan.instanced.length,
      instancedItems: plan.instanced.reduce((total, group) => total + group.items.length, 0),
      batchGroups: plan.batches.length,
      batchItems: plan.batches.reduce((total, group) => total + group.items.length, 0),
      singles: plan.singles.length,
    }
  }, [fixture, renderMode])

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000' }}>
      <Canvas
        shadows={profile.shadows.enabled}
        dpr={1}
        camera={{
          position: fixture.camera.position,
          fov: fixture.camera.fov,
          near: fixture.camera.near,
          far: fixture.camera.far,
        }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <RenderProfileStage profile={profile} groundOffset={0} />
        {fixture.scene.nodes
          .filter((node) => node.parentId === null)
          .map((node) => (
            <PerfNode
              key={node.id}
              node={node}
              scene={fixture.scene}
              shadows={profile.shadows}
              skipMeshes={renderMode === 'optimized'}
            />
          ))}
        {renderMode === 'optimized' && (
          <OptimizedMeshLayer
            scene={fixture.scene}
            lodEnabled={false}
            materialEnvMapIntensity={{}}
          />
        )}
        <OrbitControls
          autoRotate={autoRotate}
          autoRotateSpeed={2}
          enableDamping={false}
          target={fixture.camera.target}
        />
        <PerfRecorder
          fixture={fixture}
          profile={profile}
          hdri={hdri}
          renderMode={renderMode}
          optimizedPlan={optimizedPlan}
          durationMs={durationSeconds * 1000}
          warmupMs={warmupSeconds * 1000}
        />
      </Canvas>
      <div
        style={{
          position: 'absolute',
          left: 16,
          top: 16,
          color: '#9fb3c8',
          font: '12px/1.5 ui-monospace, monospace',
          pointerEvents: 'none',
        }}
      >
        V2.1.0 perf · {fixture.nodeCount} nodes · {fixture.triangles.toLocaleString()} tris ·{' '}
        {renderMode}/{geometryMode} · {durationSeconds}s{hdri ? ` · HDRI ${hdri}` : ' · no HDRI'}
      </div>
    </div>
  )
}

/** 与分享页 ViewerNode 同构：只做父级变换，不引入编辑器交互。 */
function PerfNode({
  node,
  scene,
  shadows,
  skipMeshes = false,
}: {
  node: SceneNode
  scene: Scene
  shadows: RenderProfileShadows
  skipMeshes?: boolean
}) {
  const children = scene.nodes.filter((child) => child.parentId === node.id)

  return (
    <group
      name={node.name}
      position={node.transform.position}
      quaternion={node.transform.rotation}
      scale={node.transform.scale}
    >
      {node.type === 'mesh' && !skipMeshes && <PerfMesh node={node} scene={scene} />}
      {node.type === 'light' && <PerfLight node={node} shadows={shadows} />}
      {children.map((child) => (
        <PerfNode
          key={child.id}
          node={child}
          scene={scene}
          shadows={shadows}
          skipMeshes={skipMeshes}
        />
      ))}
    </group>
  )
}

function PerfMesh({ node, scene }: { node: Extract<SceneNode, { type: 'mesh' }>; scene: Scene }) {
  const geometry = useMemo(
    () =>
      isModelGeometry(node.geometry)
        ? new THREE.BufferGeometry()
        : createThreeGeometry(node.geometry),
    [node.geometry],
  )
  useEffect(() => () => geometry.dispose(), [geometry])

  const material = node.materialId ? scene.materials[node.materialId] : undefined

  return (
    <mesh castShadow={node.castShadow} receiveShadow={node.receiveShadow}>
      <primitive object={geometry} attach="geometry" />
      <meshStandardMaterial
        color={material?.baseColor ?? '#c9ced6'}
        metalness={material?.metalness ?? 0.1}
        roughness={material?.roughness ?? 0.6}
        emissive={material?.emissive ?? '#000000'}
        emissiveIntensity={material?.emissiveIntensity ?? 0}
        flatShading={material?.flatShading ?? false}
        side={THREE.FrontSide}
      />
    </mesh>
  )
}

function PerfLight({ node, shadows }: { node: LightSceneNode; shadows: RenderProfileShadows }) {
  const relativeTarget = useMemo<[number, number, number]>(
    () => [
      node.light.target[0] - node.transform.position[0],
      node.light.target[1] - node.transform.position[1],
      node.light.target[2] - node.transform.position[2],
    ],
    [node.light.target, node.transform.position],
  )
  const target = useMemo(() => new THREE.Object3D(), [])

  useEffect(() => {
    target.position.fromArray(relativeTarget)
    target.updateMatrixWorld()
  }, [relativeTarget, target])

  const light = node.light
  const castShadow = shadows.enabled && light.castShadow
  const shadowProps = {
    'shadow-mapSize-width': shadows.mapSize,
    'shadow-mapSize-height': shadows.mapSize,
    'shadow-bias': shadows.bias,
    'shadow-normalBias': shadows.normalBias,
  } as const

  return (
    <>
      {light.kind === 'ambient' && <ambientLight color={light.color} intensity={light.intensity} />}
      {light.kind === 'hemisphere' && (
        <hemisphereLight
          color={light.color}
          groundColor={RENDER_PROFILE_HEMISPHERE_GROUND_COLOR}
          intensity={light.intensity}
        />
      )}
      {light.kind === 'directional' && (
        <directionalLight
          color={light.color}
          intensity={light.intensity}
          castShadow={castShadow}
          target={target}
          {...shadowProps}
        />
      )}
      {light.kind === 'point' && (
        <pointLight
          color={light.color}
          intensity={light.intensity}
          distance={light.distance}
          castShadow={castShadow}
          {...shadowProps}
        />
      )}
      {light.kind === 'spot' && (
        <spotLight
          color={light.color}
          intensity={light.intensity}
          angle={light.angle ?? Math.PI / 6}
          penumbra={light.penumbra ?? 0.3}
          distance={light.distance}
          castShadow={castShadow}
          target={target}
          {...shadowProps}
        />
      )}
      {light.kind === 'directional' || light.kind === 'spot' ? <primitive object={target} /> : null}
    </>
  )
}

function PerfRecorder({
  fixture,
  profile,
  hdri,
  renderMode,
  optimizedPlan,
  durationMs,
  warmupMs,
}: {
  fixture: PerfFixture
  profile: RenderProfile
  hdri: string | null
  renderMode: PerfRenderMode
  optimizedPlan: PerfMetrics['fixture']['optimizedPlan']
  durationMs: number
  warmupMs: number
}) {
  const gl = useThree((state) => state.gl)
  const started = useRef(false)
  const startAt = useRef(0)
  const firstFrameAt = useRef(0)
  const frames = useRef<number[]>([])
  const finished = useRef(false)

  useFrame((_state, delta) => {
    if (finished.current) return
    const now = performance.now()

    if (!started.current) {
      started.current = true
      startAt.current = now
      firstFrameAt.current = now
      return
    }

    const elapsed = now - startAt.current
    if (elapsed <= warmupMs) return

    frames.current.push(delta * 1000)
    if (elapsed < warmupMs + durationMs) return

    finished.current = true
    void finalize()
  })

  async function finalize() {
    try {
      const frameTimes = frames.current
      const measuredMs = frameTimes.reduce((sum, value) => sum + value, 0)
      const sorted = [...frameTimes].sort((a, b) => a - b)
      const percentile = (ratio: number) => {
        if (sorted.length === 0) return 0
        const index = Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))
        return sorted[index] ?? 0
      }
      const p50 = percentile(0.5)
      const p99 = percentile(0.99)
      const { domContentLoadedMs, responseEndMs } = navigationTiming()
      const debug = readRendererName(gl)
      const perfMemory = (performance as Performance & { memory?: { usedJSHeapSize: number } })
        .memory
      const viewport = gl.getSize(new THREE.Vector2())

      const glb = await medianExport(() => measureGlbExport(fixture.scene, profile))
      const png = await medianExport(() => measurePngExport(fixture.scene, profile))

      const result: PerfMetrics = {
        ok: true,
        fixture: {
          schemaVersion: fixture.scene.schemaVersion,
          requestedNodes: fixture.requestedNodes,
          nodeCount: fixture.nodeCount,
          meshCount: fixture.meshCount,
          triangles: fixture.triangles,
          geometryMode: fixture.geometryMode,
          renderMode,
          optimizedPlan,
          grid: fixture.grid,
          sphereSegments: fixture.sphereSegments,
          hdri,
        },
        timing: {
          warmupMs,
          durationMs,
          measuredFrames: frameTimes.length,
          fpsAvg: measuredMs > 0 ? (frameTimes.length / measuredMs) * 1000 : 0,
          fpsP1Low: p99 > 0 ? 1000 / p99 : 0,
          frameTimeP50Ms: p50,
          frameTimeP99Ms: p99,
          firstFrameMs: firstFrameAt.current,
          domContentLoadedMs,
          navigationResponseEndMs: responseEndMs,
        },
        renderer: {
          calls: gl.info.render.calls,
          triangles: gl.info.render.triangles,
          points: gl.info.render.points,
          lines: gl.info.render.lines,
          geometries: gl.info.memory.geometries,
          textures: gl.info.memory.textures,
          programs: gl.info.programs?.length ?? 0,
          rendererName: debug.rendererName,
          vendorName: debug.vendorName,
        },
        memory: {
          usedJsHeapBytes: perfMemory?.usedJSHeapSize ?? null,
        },
        exports: {
          glb: { ms: glb.ms, bytes: glb.bytes },
          png: { ms: png.ms, bytes: png.bytes, width: png.width, height: png.height },
        },
        environment: {
          userAgent: navigator.userAgent,
          devicePixelRatio: window.devicePixelRatio,
          viewport: { width: viewport.x, height: viewport.y },
          hardwareConcurrency: navigator.hardwareConcurrency,
          deviceMemoryGb: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
        },
      }

      window.__SNAP3D_PERF_RESULT__ = result
      window.__SNAP3D_PERF_DONE__ = true
    } catch (error) {
      window.__SNAP3D_PERF_RESULT__ = {
        ok: false,
        error: error instanceof Error ? (error.stack ?? error.message) : String(error),
      }
      window.__SNAP3D_PERF_DONE__ = true
    }
  }

  return null
}
