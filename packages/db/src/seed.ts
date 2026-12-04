import { ADMIN_PERMISSIONS, SUPER_ADMIN_PERMISSIONS, type AdminPermission } from '@snap3d/shared'
import { eq, sql } from 'drizzle-orm'
import { pathToFileURL } from 'node:url'

import type { Database } from './client'
import { createDatabase } from './client'
import { readDatabaseUrl } from './env'
import { hashPassword } from './password'
import { languages, roles, users } from './schema'
import { seedContent } from './seed-content'

export type SeedOptions = {
  adminEmail: string
  adminUsername: string
  adminPassword: string
  adminDisplayName: string
}

const CONTENT_ADMIN_PERMISSIONS: AdminPermission[] = [
  ADMIN_PERMISSIONS.DASHBOARD_READ,
  ADMIN_PERMISSIONS.PROJECT_TYPES_READ,
  ADMIN_PERMISSIONS.PROJECT_TYPES_WRITE,
  ADMIN_PERMISSIONS.LIBRARY_READ,
  ADMIN_PERMISSIONS.LIBRARY_WRITE,
  ADMIN_PERMISSIONS.LIBRARY_REVIEW,
  ADMIN_PERMISSIONS.PROJECTS_READ_ALL,
  ADMIN_PERMISSIONS.PROJECTS_MODERATE,
  ADMIN_PERMISSIONS.USERS_READ,
]

/** RBAC 内置角色：权限矩阵与 packages/shared 的 ADMIN_PERMISSIONS 保持同步。 */
export const SEED_ROLES = [
  {
    code: 'super_admin',
    name: 'Super Admin',
    description: '平台超级管理员，拥有全部后台权限',
    permissions: [...SUPER_ADMIN_PERMISSIONS],
    maxProjects: null,
    isSystem: true,
    sortOrder: 1,
  },
  {
    code: 'content_admin',
    name: 'Content Admin',
    description: '内容管理员，可维护项目类型、素材与项目，不可修改角色与系统设置',
    permissions: CONTENT_ADMIN_PERMISSIONS,
    maxProjects: null,
    isSystem: true,
    sortOrder: 2,
  },
  {
    code: 'user',
    name: 'User',
    description: '普通用户，可创建 5 个项目，无后台权限',
    permissions: [],
    maxProjects: 5,
    isSystem: true,
    sortOrder: 3,
  },
  {
    code: 'lite',
    name: 'Lite',
    description: 'Lite 会员，可创建 20 个项目，无后台权限',
    permissions: [],
    maxProjects: 20,
    isSystem: true,
    sortOrder: 4,
  },
  {
    code: 'pro',
    name: 'Pro',
    description: 'Pro 会员，可创建 50 个项目，无后台权限',
    permissions: [],
    maxProjects: 50,
    isSystem: true,
    sortOrder: 5,
  },
  {
    code: 'ultra',
    name: 'Ultra',
    description: 'Ultra 会员，可创建 100 个项目，无后台权限',
    permissions: [],
    maxProjects: 100,
    isSystem: true,
    sortOrder: 6,
  },
]

export const DEFAULT_SEED_ADMIN_EMAIL = 'admin@snap3d.local'
export const DEFAULT_SEED_ADMIN_USERNAME = 'admin'

/** 由邮箱前缀推导合法用户名，供未显式配置 SEED_ADMIN_USERNAME 时使用。 */
export function deriveUsername(email: string): string {
  const local =
    email
      .split('@')[0]
      ?.toLowerCase()
      .replace(/[^a-z0-9._-]/g, '-') ?? ''
  const trimmed = local.replace(/^[^a-z0-9]+/, '').slice(0, 50)
  return trimmed.length >= 3 ? trimmed : DEFAULT_SEED_ADMIN_USERNAME
}

/** 预置 14 种语言：zh-CN 为默认语言，阿拉伯语从右向左展示。 */
export const SEED_LANGUAGES = [
  { code: 'zh-CN', nativeName: '简体中文', direction: 'ltr', isDefault: true, sortOrder: 1 },
  { code: 'zh-TW', nativeName: '繁體中文', direction: 'ltr', isDefault: false, sortOrder: 2 },
  { code: 'en-US', nativeName: 'English', direction: 'ltr', isDefault: false, sortOrder: 3 },
  { code: 'ja-JP', nativeName: '日本語', direction: 'ltr', isDefault: false, sortOrder: 4 },
  { code: 'ko-KR', nativeName: '한국어', direction: 'ltr', isDefault: false, sortOrder: 5 },
  { code: 'fr-FR', nativeName: 'Français', direction: 'ltr', isDefault: false, sortOrder: 6 },
  { code: 'de-DE', nativeName: 'Deutsch', direction: 'ltr', isDefault: false, sortOrder: 7 },
  { code: 'es-ES', nativeName: 'Español', direction: 'ltr', isDefault: false, sortOrder: 8 },
  { code: 'pt-BR', nativeName: 'Português', direction: 'ltr', isDefault: false, sortOrder: 9 },
  { code: 'ru-RU', nativeName: 'Русский', direction: 'ltr', isDefault: false, sortOrder: 10 },
  { code: 'ar-SA', nativeName: 'العربية', direction: 'rtl', isDefault: false, sortOrder: 11 },
  { code: 'hi-IN', nativeName: 'हिन्दी', direction: 'ltr', isDefault: false, sortOrder: 12 },
  {
    code: 'id-ID',
    nativeName: 'Bahasa Indonesia',
    direction: 'ltr',
    isDefault: false,
    sortOrder: 13,
  },
  { code: 'vi-VN', nativeName: 'Tiếng Việt', direction: 'ltr', isDefault: false, sortOrder: 14 },
] as const

/**
 * 基础资料种子：全部使用 upsert，重复执行不会产生重复数据。
 * M1 只写入内置角色与受控管理员，业务配置在 M4 扩展。
 */
export async function seedDatabase(db: Database, options: SeedOptions): Promise<void> {
  for (const language of SEED_LANGUAGES) {
    await db
      .insert(languages)
      .values({ ...language, isEnabled: true })
      .onConflictDoNothing({ target: languages.code })
  }

  for (const role of SEED_ROLES) {
    await db
      .insert(roles)
      .values(role)
      .onConflictDoUpdate({
        target: roles.code,
        set: {
          name: role.name,
          description: role.description,
          permissions: role.permissions,
          maxProjects: role.maxProjects,
          isSystem: role.isSystem,
          sortOrder: role.sortOrder,
          updatedAt: new Date(),
        },
      })
  }

  const adminEmail = options.adminEmail.trim()
  const passwordHash = await hashPassword(options.adminPassword)
  const [existingAdmin] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${adminEmail.toLowerCase()}`)
    .limit(1)

  if (existingAdmin) {
    await db
      .update(users)
      .set({
        username: options.adminUsername,
        passwordHash,
        displayName: options.adminDisplayName,
        roleCode: 'super_admin',
        isActive: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existingAdmin.id))
  } else {
    await db.insert(users).values({
      email: adminEmail,
      username: options.adminUsername,
      passwordHash,
      displayName: options.adminDisplayName,
      roleCode: 'super_admin',
      preferredLocale: 'zh-CN',
      isActive: true,
    })
  }

  await seedContent(db)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const databaseUrl = readDatabaseUrl()
  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim() || DEFAULT_SEED_ADMIN_EMAIL
  const adminPassword = process.env.SEED_ADMIN_PASSWORD

  if (!adminPassword) {
    console.error('种子失败：缺少环境变量 SEED_ADMIN_PASSWORD，无法初始化管理员登录密码。')
    process.exit(1)
  }

  const connection = createDatabase(databaseUrl)

  try {
    await seedDatabase(connection.db, {
      adminEmail,
      adminUsername: process.env.SEED_ADMIN_USERNAME?.trim() || deriveUsername(adminEmail),
      adminPassword,
      adminDisplayName: process.env.SEED_ADMIN_DISPLAY_NAME?.trim() || 'Snap3D Admin',
    })
    console.log(
      `种子完成：${SEED_ROLES.length} 个角色、超级管理员 ${adminEmail} 与 M4 业务配置已初始化（可重复执行）。`,
    )
  } catch (error) {
    console.error('种子失败：', error)
    process.exitCode = 1
  } finally {
    await connection.pool.end()
  }
}
