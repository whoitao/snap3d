'use client'

import { MULTIPLAYER_PEER_CULL_DISTANCE } from '@snap3d/shared'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'

import type { RoomPeerRuntime, RoomPeerView } from './use-room-session'

const AVATAR_CACHE = new Map<string, THREE.Texture>()
const LABEL_CACHE = new Map<string, THREE.Texture>()

function nowMs(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now()
}

function initialOf(nickname: string): string {
  return [...nickname.trim()][0]?.toUpperCase() ?? '?'
}

/** 无头像时用主色圆盘 + 首字母兜底，避免每个远端玩家都发一张网络请求。 */
function fallbackAvatar(color: string, nickname: string): THREE.Texture {
  const key = `fallback:${color}:${initialOf(nickname)}`
  const cached = AVATAR_CACHE.get(key)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = color
    context.beginPath()
    context.arc(64, 64, 62, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = 'rgba(15, 23, 42, 0.85)'
    context.font = '700 56px system-ui, -apple-system, "Segoe UI", sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(initialOf(nickname), 64, 68)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  AVATAR_CACHE.set(key, texture)
  return texture
}

function useAvatarTexture(peer: RoomPeerView): THREE.Texture {
  const fallback = useMemo(
    () => fallbackAvatar(peer.color, peer.nickname),
    [peer.color, peer.nickname],
  )
  const [texture, setTexture] = useState<THREE.Texture>(fallback)

  useEffect(() => {
    const url = peer.avatarUrl
    if (!url) {
      setTexture(fallback)
      return
    }
    const cached = AVATAR_CACHE.get(url)
    if (cached) {
      setTexture(cached)
      return
    }
    let active = true
    new THREE.TextureLoader().load(
      url,
      (loaded) => {
        loaded.colorSpace = THREE.SRGBColorSpace
        loaded.needsUpdate = true
        AVATAR_CACHE.set(url, loaded)
        if (active) setTexture(loaded)
      },
      undefined,
      () => {
        if (active) setTexture(fallback)
      },
    )
    return () => {
      active = false
    }
  }, [fallback, peer.avatarUrl])

  return texture
}

function roundRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  context.beginPath()
  context.moveTo(x + radius, y)
  context.lineTo(x + width - radius, y)
  context.quadraticCurveTo(x + width, y, x + width, y + radius)
  context.lineTo(x + width, y + height - radius)
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height)
  context.lineTo(x + radius, y + height)
  context.quadraticCurveTo(x, y + height, x, y + height - radius)
  context.lineTo(x, y + radius)
  context.quadraticCurveTo(x, y, x + radius, y)
  context.closePath()
}

/** 昵称贴图用 CanvasTexture 生成，颜色与玩家主色一致，便于在人群中对号。 */
function useLabelTexture(peer: RoomPeerView): THREE.Texture {
  return useMemo(() => {
    const name = peer.nickname.trim().slice(0, 12) || '?'
    const key = `label:${name}:${peer.color}`
    const cached = LABEL_CACHE.get(key)
    if (cached) return cached
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    const font = '600 52px system-ui, -apple-system, "Segoe UI", sans-serif'
    let width = 256
    if (context) {
      context.font = font
      width = Math.min(512, Math.max(160, Math.ceil(context.measureText(name).width) + 72))
    }
    canvas.width = width
    canvas.height = 112
    if (context) {
      context.clearRect(0, 0, width, 112)
      context.fillStyle = 'rgba(15, 23, 42, 0.72)'
      roundRect(context, 4, 4, width - 8, 104, 32)
      context.fill()
      context.lineWidth = 4
      context.strokeStyle = peer.color
      context.stroke()
      context.font = font
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillStyle = '#f8fafc'
      context.fillText(name, width / 2, 58)
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.needsUpdate = true
    LABEL_CACHE.set(key, texture)
    return texture
  }, [peer.color, peer.nickname])
}

/**
 * L1 公告牌：头像圆盘 + 昵称 + 朝向箭头。
 * 超过 30m 只保留昵称，避免远端满房时同时绘制大量头像贴图。
 */
export function PeerAvatar({
  peer,
  peersRef,
}: {
  peer: RoomPeerView
  peersRef: RefObject<Map<string, RoomPeerRuntime>>
}) {
  const group = useRef<THREE.Group>(null)
  const avatar = useRef<THREE.Sprite>(null)
  const arrow = useRef<THREE.Mesh>(null)
  const camera = useThree((state) => state.camera)
  const avatarTexture = useAvatarTexture(peer)
  const labelTexture = useLabelTexture(peer)

  useFrame(() => {
    const node = group.current
    if (!node) return
    const runtime = peersRef.current?.get(peer.id)
    const pose = runtime?.buffer.sample(nowMs())
    if (!pose) {
      node.visible = false
      return
    }
    node.visible = true
    node.position.set(pose.position[0], pose.position[1], pose.position[2])
    const near = camera.position.distanceTo(node.position) <= MULTIPLAYER_PEER_CULL_DISTANCE
    if (avatar.current) avatar.current.visible = near
    if (arrow.current) {
      arrow.current.visible = near
      arrow.current.rotation.y = pose.yaw + Math.PI
    }
  })

  return (
    <group ref={group} visible={false}>
      {/* 头像中心约在胸口高度，避免贴地或被地面裁切。 */}
      <sprite ref={avatar} position={[0, 1.35, 0]} scale={[0.72, 0.72, 0.72]}>
        <spriteMaterial map={avatarTexture} transparent depthWrite={false} toneMapped={false} />
      </sprite>
      <mesh ref={arrow} position={[0, 0.08, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.07, 0.18, 10]} />
        <meshBasicMaterial color={peer.color} toneMapped={false} />
      </mesh>
      {/* 昵称不做距离衰减，远处玩家也能看清名字。 */}
      <sprite position={[0, 1.95, 0]} scale={[0.22, 0.052, 1]}>
        <spriteMaterial
          map={labelTexture}
          transparent
          depthWrite={false}
          depthTest={false}
          sizeAttenuation={false}
          toneMapped={false}
        />
      </sprite>
    </group>
  )
}
