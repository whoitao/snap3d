'use client'

import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'

import { getNode } from '@snap3d/scene'

import { useEditorStore } from './editor-store'
import { applyMarqueeSelection, eligibleSelectionIds } from './selection-service'
import type { SelectionMode } from './editor-store'

interface ScreenPoint {
  x: number
  y: number
}

function pointInPolygon(point: ScreenPoint, polygon: ScreenPoint[]): boolean {
  let inside = false
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const a = polygon[index]
    const b = polygon[previous]
    const intersects =
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y || 1e-6) + a.x
    if (intersects) inside = !inside
  }
  return inside
}

function isDescendantOrSelf(root: THREE.Object3D, child: THREE.Object3D): boolean {
  let cursor: THREE.Object3D | null = child
  while (cursor) {
    if (cursor === root) return true
    cursor = cursor.parent
  }
  return false
}

/**
 * 框选/套索控制器（M1-5）。在矩形/多边形内按包围盒投影选中最上层节点；
 * 关闭 X-Ray 时用中心射线剔除被遮挡对象。
 */
export function MarqueeSelectController() {
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const scene3d = useThree((state) => state.scene)
  const mode = useEditorStore((state) => state.marqueeMode)

  useEffect(() => {
    if (!mode) return
    const element = gl.domElement
    let points: ScreenPoint[] = []
    let dragging = false
    let selectionMode: SelectionMode = 'replace'

    const rect = () => element.getBoundingClientRect()
    const toLocal = (event: PointerEvent): ScreenPoint => {
      const bounds = rect()
      return { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
    }

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      dragging = true
      selectionMode = event.altKey ? 'subtract' : event.ctrlKey || event.metaKey ? 'add' : 'replace'
      points = [toLocal(event)]
      useEditorStore.getState().setMarqueeOverlay({
        mode,
        points,
        additive: selectionMode === 'add',
        subtractive: selectionMode === 'subtract',
      })
      element.setPointerCapture(event.pointerId)
    }

    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return
      points = [...points, toLocal(event)]
      useEditorStore.getState().setMarqueeOverlay({
        mode,
        points,
        additive: selectionMode === 'add',
        subtractive: selectionMode === 'subtract',
      })
    }

    const computeSelection = () => {
      const state = useEditorStore.getState()
      const scene = state.scene
      if (!scene || points.length < 2) return
      const eligible = eligibleSelectionIds(scene, state.selectionFilter, state.isolatedIds)
      const xs = points.map((point) => point.x)
      const ys = points.map((point) => point.y)
      const bounds = {
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
      }
      const boundsRect = rect()
      const width = boundsRect.width
      const height = boundsRect.height
      const raycaster = new THREE.Raycaster()
      const selected: string[] = []
      const objects = new Map<string, THREE.Object3D>()
      scene3d.traverse((object) => {
        const id = object.userData?.nodeId
        if (typeof id === 'string' && !objects.has(id)) objects.set(id, object)
      })

      for (const id of eligible) {
        const node = getNode(scene, id)
        if (!node) continue
        const target = objects.get(id)
        if (!target) continue
        target.updateWorldMatrix(true, true)
        const box = new THREE.Box3().setFromObject(target)
        if (box.isEmpty()) continue

        const corners: ScreenPoint[] = []
        for (const x of [box.min.x, box.max.x]) {
          for (const y of [box.min.y, box.max.y]) {
            for (const z of [box.min.z, box.max.z]) {
              const projected = new THREE.Vector3(x, y, z).project(camera)
              corners.push({
                x: (projected.x * 0.5 + 0.5) * width,
                y: (-projected.y * 0.5 + 0.5) * height,
              })
            }
          }
        }
        const box2d = {
          minX: Math.min(...corners.map((point) => point.x)),
          maxX: Math.max(...corners.map((point) => point.x)),
          minY: Math.min(...corners.map((point) => point.y)),
          maxY: Math.max(...corners.map((point) => point.y)),
        }
        if (
          box2d.maxX < bounds.minX ||
          box2d.minX > bounds.maxX ||
          box2d.maxY < bounds.minY ||
          box2d.minY > bounds.maxY
        ) {
          continue
        }

        if (mode === 'lasso') {
          const center2d = {
            x: (box2d.minX + box2d.maxX) / 2,
            y: (box2d.minY + box2d.maxY) / 2,
          }
          if (!pointInPolygon(center2d, points)) continue
        }

        if (!state.xray) {
          const center = box.getCenter(new THREE.Vector3())
          const direction = center.clone().sub(camera.position).normalize()
          raycaster.set(camera.position, direction)
          raycaster.far = camera.position.distanceTo(center) + 0.5
          const hits = raycaster.intersectObjects(scene3d.children, true)
          const first = hits.find((hit) => hit.object.visible)
          if (first && !isDescendantOrSelf(target, first.object)) continue
        }

        selected.push(id)
      }

      applyMarqueeSelection(selected, selectionMode)
    }

    const onPointerUp = (event: PointerEvent) => {
      if (!dragging) return
      dragging = false
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId)
      computeSelection()
      useEditorStore.getState().setMarqueeOverlay(null)
      useEditorStore.getState().setMarqueeMode(null)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      dragging = false
      useEditorStore.getState().setMarqueeOverlay(null)
      useEditorStore.getState().setMarqueeMode(null)
    }

    element.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('pointermove', onPointerMove, true)
    window.addEventListener('pointerup', onPointerUp, true)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      element.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointermove', onPointerMove, true)
      window.removeEventListener('pointerup', onPointerUp, true)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [camera, gl, mode, scene3d])

  return null
}
