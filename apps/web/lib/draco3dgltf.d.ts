/**
 * draco3dgltf 只发布 Emscripten 胶水代码，没有类型声明。
 * 这里声明 M5-5 用到的两个入口，避免 any 泄漏到调用方。
 */
declare module 'draco3dgltf' {
  export function createDecoderModule(): Promise<unknown>
  export function createEncoderModule(): Promise<unknown>
}
