/**
 * 动效 Inspector 入口开关（M0-04）。
 * 开发环境默认开放；生产默认关闭，验证齿轮箱后通过
 * NEXT_PUBLIC_ENABLE_MOTION_INSPECTOR=1 再开启。
 * 关闭入口只影响编辑，不影响已保存 motion 的读取与分享页播放。
 */
export const MOTION_INSPECTOR_ENABLED =
  process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_ENABLE_MOTION_INSPECTOR === '1'
