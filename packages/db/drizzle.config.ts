import { defineConfig } from 'drizzle-kit'

import { loadEnv } from './src/env'

loadEnv()

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './migrations',
  strict: true,
  verbose: true,
  dbCredentials: {
    // generate 不使用连接串；push / studio / migrate 时才需要真实 DATABASE_URL。
    url: process.env.DATABASE_URL ?? 'postgresql://postgres@127.0.0.1:5432/snap3d',
  },
})
