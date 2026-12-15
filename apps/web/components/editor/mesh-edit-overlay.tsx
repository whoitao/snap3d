'use client'

import type { EditableMesh, EditableTopology } from '@snap3d/scene'
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

import { useMeshEditStore, type MeshSelectionMode } from './mesh-edit-store'

function edgePositions(mesh: EditableMesh, topology: EditableTopology): Float32Array {
  const values = new Float32Array(topology.edges.length * 6)
  topology.edges.forEach((edge, index) => {
    values[index * 6] = mesh.positions[edge.a * 3]!
    values[index * 6 + 1] = mesh.positions[edge.a * 3 + 1]!
    values[index * 6 + 2] = mesh.positions[edge.a * 3 + 2]!
    values[index * 6 + 3] = mesh.positions[edge.b * 3]!
    values[index * 6 + 4] = mesh.positions[edge.b * 3 + 1]!
    values[index * 6 + 5] = mesh.positions[edge.b * 3 + 2]!
  })
  return values
}

function vertexPositions(mesh: EditableMesh, vertices?: ReadonlySet<number>): Float32Array {
  const count = vertices ? vertices.size : mesh.positions.length / 3
  const values = new Float32Array(count * 3)
  if (vertices) {
    let offset = 0
    for (const vertex of vertices) {
      values[offset] = mesh.positions[vertex * 3]!
      values[offset + 1] = mesh.positions[vertex * 3 + 1]!
      values[offset + 2] = mesh.positions[vertex * 3 + 2]!
      offset += 3
    }
  } else {
    values.set(mesh.positions)
  }
  return values
}

function facePositions(mesh: EditableMesh, faces: readonly number[]): Float32Array {
  const values = new Float32Array(faces.length * 9)
  faces.forEach((face, index) => {
    for (let corner = 0; corner < 3; corner += 1) {
      const vertex = mesh.indices[face * 3 + corner]!
      values[index * 9 + corner * 3] = mesh.positions[vertex * 3]!
      values[index * 9 + corner * 3 + 1] = mesh.positions[vertex * 3 + 1]!
      values[index * 9 + corner * 3 + 2] = mesh.positions[vertex * 3 + 2]!
    }
  })
  return values
}

export function meshEditPickVertex(
  mesh: EditableMesh,
  point: THREE.Vector3,
  threshold: number,
): number | null {
  let best = -1
  let distance = threshold
  for (let vertex = 0; vertex < mesh.positions.length / 3; vertex += 1) {
    const dx = mesh.positions[vertex * 3]! - point.x
    const dy = mesh.positions[vertex * 3 + 1]! - point.y
    const dz = mesh.positions[vertex * 3 + 2]! - point.z
    const next = Math.hypot(dx, dy, dz)
    if (next < distance) {
      distance = next
      best = vertex
    }
  }
  return best >= 0 ? best : null
}

function distanceToSegment(
  point: THREE.Vector3,
  a: [number, number, number],
  b: [number, number, number],
): number {
  const ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  const ap = new THREE.Vector3(point.x - a[0], point.y - a[1], point.z - a[2])
  const lengthSq = ab.lengthSq()
  const t = lengthSq > 0 ? Math.max(0, Math.min(1, ap.dot(ab) / lengthSq)) : 0
  return ap.distanceTo(ab.multiplyScalar(t))
}

export function meshEditPickEdge(
  mesh: EditableMesh,
  topology: EditableTopology,
  point: THREE.Vector3,
  threshold: number,
): number | null {
  let best = -1
  let distance = threshold
  topology.edges.forEach((edge, index) => {
    const next = distanceToSegment(
      point,
      [
        mesh.positions[edge.a * 3]!,
        mesh.positions[edge.a * 3 + 1]!,
        mesh.positions[edge.a * 3 + 2]!,
      ],
      [
        mesh.positions[edge.b * 3]!,
        mesh.positions[edge.b * 3 + 1]!,
        mesh.positions[edge.b * 3 + 2]!,
      ],
    )
    if (next < distance) {
      distance = next
      best = index
    }
  })
  return best >= 0 ? best : null
}

/** 编辑模式覆盖层：顶点/边/面选择高亮 + 框选投影。 */
export function MeshEditOverlay({ mesh }: { mesh: EditableMesh }) {
  const nodeId = useMeshEditStore((state) => state.nodeId)
  const mode = useMeshEditStore((state) => state.mode)
  const selected = useMeshEditStore((state) => state.selected)
  const topology = useMeshEditStore((state) => state.topology)
  const selectMany = useMeshEditStore((state) => state.selectMany)
  const boxSelect = useMeshEditStore((state) => state.boxSelect)
  const groupRef = useRef<THREE.Group>(null)
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const size = useThree((state) => state.size)

  const allVertices = useMemo(
    () =>
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(vertexPositions(mesh), 3),
      ),
    [mesh],
  )
  const selectedVertices = useMemo(
    () =>
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(vertexPositions(mesh, selected), 3),
      ),
    [mesh, selected],
  )
  const allEdges = useMemo(
    () =>
      topology
        ? new THREE.BufferGeometry().setAttribute(
            'position',
            new THREE.BufferAttribute(edgePositions(mesh, topology), 3),
          )
        : new THREE.BufferGeometry(),
    [mesh, topology],
  )
  const selectedEdges = useMemo(() => {
    if (!topology) return new THREE.BufferGeometry()
    const values: number[] = []
    for (const index of selected) {
      const edge = topology.edges[index]
      if (!edge) continue
      values.push(
        mesh.positions[edge.a * 3]!,
        mesh.positions[edge.a * 3 + 1]!,
        mesh.positions[edge.a * 3 + 2]!,
        mesh.positions[edge.b * 3]!,
        mesh.positions[edge.b * 3 + 1]!,
        mesh.positions[edge.b * 3 + 2]!,
      )
    }
    return new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(values), 3),
    )
  }, [mesh, selected, topology])
  const selectedFaces = useMemo(
    () =>
      mode === 'face'
        ? new THREE.BufferGeometry().setAttribute(
            'position',
            new THREE.BufferAttribute(facePositions(mesh, [...selected]), 3),
          )
        : new THREE.BufferGeometry(),
    [mesh, mode, selected],
  )

  useEffect(
    () => () => {
      allVertices.dispose()
      selectedVertices.dispose()
      allEdges.dispose()
      selectedEdges.dispose()
      selectedFaces.dispose()
    },
    [allEdges, allVertices, selectedEdges, selectedFaces, selectedVertices],
  )

  useEffect(() => {
    if (!boxSelect || !nodeId) return
    const element = gl.domElement
    const parent = element.parentElement
    if (!parent) return
    parent.style.position = parent.style.position || 'relative'
    const overlay = document.createElement('div')
    overlay.style.position = 'absolute'
    overlay.style.border = '1px solid #38bdf8'
    overlay.style.background = 'rgba(56,189,248,0.12)'
    overlay.style.pointerEvents = 'none'
    overlay.style.display = 'none'
    parent.appendChild(overlay)

    let start: { x: number; y: number } | null = null
    const screenPoint = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect()
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || event.altKey) return
      start = screenPoint(event)
      overlay.style.display = 'block'
      overlay.style.left = `${start.x}px`
      overlay.style.top = `${start.y}px`
      overlay.style.width = '0px'
      overlay.style.height = '0px'
      event.preventDefault()
      event.stopPropagation()
    }
    const onMove = (event: PointerEvent) => {
      if (!start) return
      const point = screenPoint(event)
      overlay.style.left = `${Math.min(start.x, point.x)}px`
      overlay.style.top = `${Math.min(start.y, point.y)}px`
      overlay.style.width = `${Math.abs(point.x - start.x)}px`
      overlay.style.height = `${Math.abs(point.y - start.y)}px`
    }
    const onUp = (event: PointerEvent) => {
      if (!start) return
      const end = screenPoint(event)
      const rect = {
        minX: Math.min(start.x, end.x),
        maxX: Math.max(start.x, end.x),
        minY: Math.min(start.y, end.y),
        maxY: Math.max(start.y, end.y),
      }
      const additive = event.shiftKey || event.metaKey || event.ctrlKey
      const modeValue: MeshSelectionMode = additive ? 'add' : 'replace'
      const group = groupRef.current
      const matrix = group?.matrixWorld ?? new THREE.Matrix4()
      const inside = (local: [number, number, number]) => {
        const projected = new THREE.Vector3(...local).applyMatrix4(matrix).project(camera)
        const x = (projected.x * 0.5 + 0.5) * size.width
        const y = (-projected.y * 0.5 + 0.5) * size.height
        return x >= rect.minX && x <= rect.maxX && y >= rect.minY && y <= rect.maxY
      }
      const hits: number[] = []
      if (mode === 'vertex') {
        for (let vertex = 0; vertex < mesh.positions.length / 3; vertex += 1) {
          if (
            inside([
              mesh.positions[vertex * 3]!,
              mesh.positions[vertex * 3 + 1]!,
              mesh.positions[vertex * 3 + 2]!,
            ])
          ) {
            hits.push(vertex)
          }
        }
      } else if (mode === 'edge' && topology) {
        topology.edges.forEach((edge, index) => {
          const a = [
            mesh.positions[edge.a * 3]!,
            mesh.positions[edge.a * 3 + 1]!,
            mesh.positions[edge.a * 3 + 2]!,
          ]
          const b = [
            mesh.positions[edge.b * 3]!,
            mesh.positions[edge.b * 3 + 1]!,
            mesh.positions[edge.b * 3 + 2]!,
          ]
          if (inside([(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2, (a[2]! + b[2]!) / 2])) {
            hits.push(index)
          }
        })
      } else {
        for (let face = 0; face < mesh.indices.length / 3; face += 1) {
          const a = mesh.indices[face * 3]!
          const b = mesh.indices[face * 3 + 1]!
          const c = mesh.indices[face * 3 + 2]!
          const center: [number, number, number] = [0, 0, 0]
          for (let axis = 0; axis < 3; axis += 1) {
            center[axis] =
              (mesh.positions[a * 3 + axis]! +
                mesh.positions[b * 3 + axis]! +
                mesh.positions[c * 3 + axis]!) /
              3
          }
          if (inside(center)) hits.push(face)
        }
      }
      if (rect.maxX - rect.minX > 2 && rect.maxY - rect.minY > 2) {
        selectMany(hits, modeValue)
      }
      overlay.style.display = 'none'
      start = null
      event.preventDefault()
      event.stopPropagation()
    }

    element.addEventListener('pointerdown', onDown, true)
    element.addEventListener('pointermove', onMove, true)
    element.addEventListener('pointerup', onUp, true)
    return () => {
      element.removeEventListener('pointerdown', onDown, true)
      element.removeEventListener('pointermove', onMove, true)
      element.removeEventListener('pointerup', onUp, true)
      overlay.remove()
    }
  }, [boxSelect, camera, gl, mesh, mode, nodeId, selectMany, size.height, size.width, topology])

  return (
    <group ref={groupRef}>
      {mode === 'vertex' && (
        <>
          <points geometry={allVertices} renderOrder={20}>
            <pointsMaterial
              color="#93c5fd"
              size={5}
              sizeAttenuation={false}
              depthTest={false}
              transparent
            />
          </points>
          <points geometry={selectedVertices} renderOrder={21}>
            <pointsMaterial
              color="#fbbf24"
              size={7}
              sizeAttenuation={false}
              depthTest={false}
              transparent
            />
          </points>
        </>
      )}
      {mode === 'edge' && (
        <>
          <lineSegments geometry={allEdges} renderOrder={20}>
            <lineBasicMaterial color="#64748b" depthTest={false} transparent opacity={0.7} />
          </lineSegments>
          <lineSegments geometry={selectedEdges} renderOrder={21}>
            <lineBasicMaterial color="#fbbf24" depthTest={false} />
          </lineSegments>
        </>
      )}
      {mode === 'face' && (
        <mesh geometry={selectedFaces} renderOrder={21}>
          <meshBasicMaterial
            color="#fbbf24"
            transparent
            opacity={0.45}
            side={THREE.DoubleSide}
            depthTest={false}
          />
        </mesh>
      )}
    </group>
  )
}
