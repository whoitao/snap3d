export default {
  // 暂存文件先过 Prettier，避免格式问题拖到流水线才暴露。
  '*.{js,cjs,mjs,jsx,ts,tsx,css,md,mdx,json,yml,yaml}': 'prettier --check',
  // 代码改动触发全仓 ESLint（turbo 有缓存，通常只重跑受影响的包）。
  '*.{js,cjs,mjs,jsx,ts,tsx}': () => 'pnpm lint',
}
