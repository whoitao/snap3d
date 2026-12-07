'use client'

import type { Scene } from '@snap3d/scene'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import type * as THREE from 'three'

import { collectSharePlacements, type MeshPlacement } from './optimized-mesh-layer'
import { ViewerMesh } from './share-mesh'
import { doorSideForPlayer, doorSwingMatrix, type SceneDoors } from './walk-doors'

/** 漫游自动门：靠近开门、离开关门，开启角度足够后放行碰撞。 */
const OPEN_DISTANCE = 2.2
const CLOSE_DISTANCE = 3.2
const OPEN_ANGLE = Math.PI / 2
const OPEN_SPEED = 3.6
/** 超过该角度才撤掉门扇碰撞，给开门留出时间。 */
const CLEAR_ANGLE = 0.22

interface DoorMotion {
  angle: number
  side: 1 | -1
  target: 0 | 1
}

export function ShareDoors({
  scene,
  doors,
  playerRef,
  active,
  collisionRef,
  materialEnvMapIntensity,
}: {
  scene: Scene
  doors: SceneDoors
  playerRef: RefObject<{ x: number; z: number }>
  /** 仅漫游模式驱动；环绕/巡游时门保持关闭。 */
  active: boolean
  /** 开启中的门扇网格 id，供碰撞解算忽略。 */
  collisionRef: RefObject<ReadonlySet<string>>
  materialEnvMapIntensity: Record<string, number>
}) {
  const placements = useMemo(() => {
    const result = new Map<string, MeshPlacement>()
    if (doors.excludedMeshIds.size === 0) return result
    for (const placement of collectSharePlacements(scene, false)) {
      if (doors.excludedMeshIds.has(placement.item.node.id)) {
        result.set(placement.item.node.id, placement)
      }
    }
    return result
  }, [scene, doors])

  const leafRefs = useRef(new Map<string, THREE.Group>())
  const motions = useRef<DoorMotion[]>([])

  useEffect(() => {
    motions.current = doors.clusters.map(() => ({ angle: 0, side: 1, target: 0 }))
    collisionRef.current = new Set()
  }, [doors, collisionRef])

  useFrame((_, delta) => {
    const d = Math.min(delta, 0.1)
    const player = playerRef.current
    const ignored = new Set<string>()

    doors.clusters.forEach((cluster, index) => {
      let motion = motions.current[index]
      if (!motion) {
        motion = { angle: 0, side: 1, target: 0 }
        motions.current[index] = motion
      }

      const dx = (player?.x ?? cluster.center[0]) - cluster.center[0]
      const dz = (player?.z ?? cluster.center[1]) - cluster.center[1]
      const distance = Math.hypot(dx, dz)

      if (!active) motion.target = 0
      else if (distance <= OPEN_DISTANCE) motion.target = 1
      else if (distance >= CLOSE_DISTANCE) motion.target = 0

      if (motion.target === 0 && motion.angle <= 0.001) motion.side = 1
      if (motion.target === 1 && motion.angle <= 0.001) {
        motion.side = doorSideForPlayer(
          cluster,
          player?.x ?? cluster.center[0],
          player?.z ?? cluster.center[1],
        )
      }

      const targetAngle = motion.target === 1 ? OPEN_ANGLE : 0
      const diff = targetAngle - motion.angle
      if (Math.abs(diff) <= 1e-4) motion.angle = targetAngle
      else motion.angle += Math.sign(diff) * Math.min(Math.abs(diff), OPEN_SPEED * d)

      if (motion.angle > CLEAR_ANGLE) {
        for (const id of cluster.meshIds) ignored.add(id)
      }

      for (const leaf of cluster.leaves) {
        const group = leafRefs.current.get(`${cluster.id}:${leaf.groupId}`)
        if (!group) continue
        group.matrix.copy(doorSwingMatrix(leaf, motion.side, motion.angle))
        group.matrixWorldNeedsUpdate = true
      }
    })

    collisionRef.current = ignored
  })

  return (
    <>
      {doors.clusters.map((cluster) => (
        <group key={cluster.id}>
          {cluster.leaves.map((leaf) => {
            const key = `${cluster.id}:${leaf.groupId}`
            return (
              <group
                key={leaf.groupId}
                matrixAutoUpdate={false}
                ref={(element) => {
                  if (element) leafRefs.current.set(key, element)
                  else leafRefs.current.delete(key)
                }}
              >
                {leaf.meshIds.map((meshId) => {
                  const placement = placements.get(meshId)
                  if (!placement) return null
                  const node = placement.item.node
                  return (
                    <group key={meshId} matrixAutoUpdate={false} matrix={placement.matrix}>
                      <ViewerMesh
                        node={node}
                        scene={scene}
                        envMapIntensity={
                          node.materialId ? (materialEnvMapIntensity[node.materialId] ?? 1) : 1
                        }
                        lodEnabled={false}
                      />
                    </group>
                  )
                })}
              </group>
            )
          })}
        </group>
      ))}
    </>
  )
}
