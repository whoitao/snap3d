'use client'

import type { Scene } from '@snap3d/scene'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import type * as THREE from 'three'

import { collectSharePlacements, type MeshPlacement } from './optimized-mesh-layer'
import { ViewerMesh } from './share-mesh'
import { doorSwingDirection, doorSwingMatrix, type SceneDoors } from './walk-doors'

/** 漫游自动门：靠近开门、离开关门，开启角度足够后放行碰撞。 */
const OPEN_SPEED = 3.6
/** 超过该角度才撤掉门扇碰撞，给开门留出时间。 */
const CLEAR_ANGLE = 0.22

interface DoorMotion {
  angle: number
  direction: readonly [number, number]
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
  const motions = useRef(new Map<string, DoorMotion>())

  useEffect(() => {
    const next = new Map<string, DoorMotion>()
    for (const cluster of doors.clusters) {
      next.set(cluster.id, { angle: 0, direction: [1, 0], target: 0 })
    }
    motions.current = next
    collisionRef.current = new Set()
  }, [doors, collisionRef])

  useFrame((_, delta) => {
    const d = Math.min(delta, 0.1)
    const player = playerRef.current
    const ignored = new Set<string>()

    for (const cluster of doors.clusters) {
      let motion = motions.current.get(cluster.id)
      if (!motion) {
        motion = { angle: 0, direction: [1, 0], target: 0 }
        motions.current.set(cluster.id, motion)
      }

      const playerX = player?.x ?? cluster.center[0]
      const playerZ = player?.z ?? cluster.center[1]
      const distance = Math.hypot(playerX - cluster.center[0], playerZ - cluster.center[1])

      if (!active) motion.target = 0
      else if (motion.target === 1) {
        if (cluster.motion.autoClose && distance >= cluster.motion.closeDistance) motion.target = 0
      } else if (distance <= cluster.motion.openDistance) {
        motion.target = 1
      }

      if (motion.target === 0 && motion.angle <= 0.001) motion.direction = [1, 0]
      if (motion.target === 1 && motion.angle <= 0.001) {
        motion.direction = doorSwingDirection(cluster, playerX, playerZ)
      }

      const targetAngle = motion.target === 1 ? cluster.motion.openAngle : 0
      const diff = targetAngle - motion.angle
      if (Math.abs(diff) <= 1e-4) motion.angle = targetAngle
      else motion.angle += Math.sign(diff) * Math.min(Math.abs(diff), OPEN_SPEED * d)

      if (motion.angle > CLEAR_ANGLE) {
        for (const id of cluster.meshIds) ignored.add(id)
      }

      for (const leaf of cluster.leaves) {
        const group = leafRefs.current.get(`${cluster.id}:${leaf.groupId}`)
        if (!group) continue
        group.matrix.copy(doorSwingMatrix(leaf, motion.direction, motion.angle))
        group.matrixWorldNeedsUpdate = true
      }
    }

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
                        materialEnvMapIntensity={materialEnvMapIntensity}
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
