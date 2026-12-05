'use client'

import {
  Bloom,
  DepthOfField,
  EffectComposer,
  SSAO,
  SMAA,
  ToneMapping,
  Vignette,
  wrapEffect,
} from '@react-three/postprocessing'
import type {
  RenderProfileEnvironment,
  RenderProfilePostProcessing,
  RenderProfilePostQuality,
} from '@snap3d/scene'
import * as THREE from 'three'

import { ExposureEffect, TONE_MAPPING_MODES } from '@/lib/post-fx'

const QUALITY_SAMPLES: Record<RenderProfilePostQuality, number> = {
  low: 0,
  medium: 4,
  high: 8,
}

const SSAO_SAMPLES: Record<RenderProfilePostQuality, number> = {
  low: 8,
  medium: 16,
  high: 32,
}

const DOF_SCALE: Record<RenderProfilePostQuality, number> = {
  low: 0.5,
  medium: 0.75,
  high: 1,
}

const Exposure = wrapEffect(ExposureEffect)

/**
 * D11：共享后处理合成器。
 *
 * - 只有总开关打开时才挂载 EffectComposer；关闭时组件返回 null，画面与 V2.0 完全一致；
 * - 效果顺序固定（Bloom → SSAO → DOF → Vignette → SMAA），由 profile 保证；
 * - 曝光与色调映射由合成器末尾补回（见 lib/post-fx.ts），避免开启后发灰或双重 ACES。
 */
export function PostProcessing({
  config,
  toneMapping,
  exposure,
}: {
  config: RenderProfilePostProcessing
  toneMapping: RenderProfileEnvironment['toneMapping']
  exposure: number
}) {
  if (!config.enabled || config.effects.length === 0) return null

  return (
    <EffectComposer
      multisampling={QUALITY_SAMPLES[config.quality]}
      frameBufferType={THREE.HalfFloatType}
      enableNormalPass={config.effects.some((effect) => effect.type === 'ssao' && effect.enabled)}
    >
      <Exposure exposure={exposure} />
      {config.effects.map((effect) => {
        if (!effect.enabled) return null
        if (effect.type === 'bloom') {
          return (
            <Bloom
              key="bloom"
              intensity={effect.intensity}
              luminanceThreshold={effect.luminanceThreshold}
              luminanceSmoothing={effect.luminanceSmoothing}
              mipmapBlur
            />
          )
        }
        if (effect.type === 'ssao') {
          return (
            <SSAO
              key="ssao"
              radius={effect.radius}
              intensity={effect.intensity}
              samples={SSAO_SAMPLES[config.quality]}
              rings={config.quality === 'high' ? 7 : 4}
            />
          )
        }
        if (effect.type === 'dof') {
          return (
            <DepthOfField
              key="dof"
              focusDistance={effect.focusDistance}
              focalLength={effect.focalLength}
              bokehScale={effect.bokehScale * DOF_SCALE[config.quality]}
            />
          )
        }
        if (effect.type === 'vignette') {
          return <Vignette key="vignette" offset={effect.offset} darkness={effect.darkness} />
        }
        if (effect.type === 'smaa') {
          return <SMAA key="smaa" />
        }
        return null
      })}
      <ToneMapping mode={TONE_MAPPING_MODES[toneMapping]} />
    </EffectComposer>
  )
}
