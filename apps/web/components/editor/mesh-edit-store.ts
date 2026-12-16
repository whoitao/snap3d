'use client'

import {
  buildEditableTopology,
  editableMeshTriangleCount,
  selectEdgeLoop,
  type EditableMesh,
  type EditableTopology,
} from '@snap3d/scene'
import { create } from 'zustand'

/**
 * M3-2：单 mesh 编辑模式状态。
 *
 * 只保存编辑会话（当前节点、元素模式、选择集合、缓存的 EditableMesh），
 * 几何本身仍写回 Scene，因此撤销/保存/分享完全复用现有场景管线。
 */
export type MeshElementMode = 'vertex' | 'edge' | 'face'
export type MeshSelectionMode = 'replace' | 'add' | 'subtract'

interface MeshEditState {
  nodeId: string | null
  mode: MeshElementMode
  selected: ReadonlySet<number>
  mesh: EditableMesh | null
  topology: EditableTopology | null
  boxSelect: boolean
  status: string

  enter: (nodeId: string, mesh: EditableMesh) => void
  exit: () => void
  setMesh: (mesh: EditableMesh) => void
  setMode: (mode: MeshElementMode) => void
  select: (index: number, mode?: MeshSelectionMode) => void
  selectMany: (indices: Iterable<number>, mode?: MeshSelectionMode) => void
  clear: () => void
  setBoxSelect: (active: boolean) => void
  setStatus: (status: string) => void
  selectLoop: () => number[]
}

export const useMeshEditStore = create<MeshEditState>((set, get) => {
  const withTopology = (mesh: EditableMesh) => ({
    mesh,
    topology: buildEditableTopology(mesh),
  })

  return {
    nodeId: null,
    mode: 'face',
    selected: new Set<number>(),
    mesh: null,
    topology: null,
    boxSelect: false,
    status: '',

    enter: (nodeId, mesh) =>
      set({
        nodeId,
        mode: 'face',
        selected: new Set<number>(),
        boxSelect: false,
        status: '',
        ...withTopology(mesh),
      }),
    exit: () =>
      set({
        nodeId: null,
        selected: new Set<number>(),
        mesh: null,
        topology: null,
        boxSelect: false,
        status: '',
      }),
    setMesh: (mesh) => set(withTopology(mesh)),
    setMode: (mode) => set({ mode, selected: new Set<number>() }),
    select: (index, mode = 'replace') => {
      const state = get()
      if (mode === 'replace') {
        set({ selected: new Set([index]) })
        return
      }
      const next = new Set(state.selected)
      if (mode === 'add') next.add(index)
      else next.delete(index)
      set({ selected: next })
    },
    selectMany: (indices, mode = 'replace') => {
      const state = get()
      if (mode === 'replace') {
        set({ selected: new Set(indices) })
        return
      }
      const next = new Set(state.selected)
      for (const index of indices) {
        if (mode === 'add') next.add(index)
        else next.delete(index)
      }
      set({ selected: next })
    },
    clear: () => set({ selected: new Set<number>() }),
    setBoxSelect: (boxSelect) => set({ boxSelect }),
    setStatus: (status) => set({ status }),
    selectLoop: () => {
      const state = get()
      if (!state.mesh || !state.topology || state.mode !== 'edge') return []
      const start = state.selected.values().next()
      if (start.done) return []
      const loop = selectEdgeLoop(state.mesh, state.topology, start.value)
      set({ selected: new Set(loop) })
      return loop
    },
  }
})

export function meshElementCount(
  mesh: EditableMesh,
  topology: EditableTopology,
  mode: MeshElementMode,
): number {
  if (mode === 'vertex') return mesh.positions.length / 3
  if (mode === 'edge') return topology.edges.length
  return editableMeshTriangleCount(mesh)
}
