import path from 'node:path'

import { defineConfig } from 'vitest/config'

/** 与 tsconfig 的 `@/*` 别名保持一致，让 app/ 路由模块可被测试直接导入。 */
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname),
    },
  },
})
