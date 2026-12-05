import type { RenderProfileEnvironment } from '@snap3d/scene'
import { BlendFunction, Effect, ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'

/**
 * D11.4：后处理合成器会把 renderer.toneMapping 置为 NoToneMapping，
 * 曝光和色调映射必须由合成器补回，否则开启后处理会发灰 / 过亮。
 *
 * ExposureEffect 用线性乘色模拟 three 的 toneMappingExposure；
 * 编辑器 / 分享页（R3F）与缩略图（原生 EffectComposer）共用同一套映射。
 */
export class ExposureEffect extends Effect {
  constructor({ exposure = 1 }: { exposure?: number } = {}) {
    super(
      'ExposureEffect',
      /* glsl */ `
        uniform float exposure;
        void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
          outputColor = vec4(inputColor.rgb * exposure, inputColor.a);
        }
      `,
      {
        blendFunction: BlendFunction.NORMAL,
        uniforms: new Map([['exposure', new THREE.Uniform(exposure)]]),
      },
    )
  }

  set exposure(value: number) {
    const uniform = this.uniforms.get('exposure')
    if (uniform) uniform.value = value
  }
}

export const TONE_MAPPING_MODES: Record<RenderProfileEnvironment['toneMapping'], ToneMappingMode> =
  {
    ACESFilmic: ToneMappingMode.ACES_FILMIC,
    AgX: ToneMappingMode.AGX,
    Neutral: ToneMappingMode.NEUTRAL,
    Linear: ToneMappingMode.LINEAR,
    Reinhard: ToneMappingMode.REINHARD,
    Cineon: ToneMappingMode.CINEON,
  }
