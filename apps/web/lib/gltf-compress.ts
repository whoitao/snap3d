/**
 * M5-5：GLB 网格压缩（Draco）。
 *
 * 依赖按需动态加载：`@gltf-transform/*` 与 `draco3dgltf` 体积较大，只在用户勾选
 * 压缩时才进入主线程；任何一步失败都抛出，由调用方回退未压缩 GLB 并提示。
 *
 * KTX2 纹理压缩需要 Basis Universal 编码器与外部 wasm 资源，本里程碑未接入，
 * 导出预检会明确提示（见 `docs/examples/m5-export-matrix.md`）。
 */

async function createDracoIO() {
  const [{ WebIO }, { ALL_EXTENSIONS }, draco3d] = await Promise.all([
    import('@gltf-transform/core'),
    import('@gltf-transform/extensions'),
    import('draco3dgltf'),
  ])
  const io = new WebIO().registerExtensions(ALL_EXTENSIONS)
  const [decoder, encoder] = await Promise.all([
    draco3d.createDecoderModule(),
    draco3d.createEncoderModule(),
  ])
  io.registerDependencies({
    'draco3d.decoder': decoder,
    'draco3d.encoder': encoder,
  })
  return io
}

export interface GlbCompressResult {
  data: Uint8Array
  /** 压缩前后字节数，用于导出提示。 */
  before: number
  after: number
}

/** 对自包含 GLB 做 Draco 网格压缩；纹理与材质保持原样。 */
export async function compressGlbWithDraco(data: Uint8Array): Promise<GlbCompressResult> {
  const [{ draco }, io] = await Promise.all([import('@gltf-transform/functions'), createDracoIO()])
  const document = await io.readBinary(data)
  await document.transform(draco())
  const output = await io.writeBinary(document)
  return { data: output, before: data.byteLength, after: output.byteLength }
}
