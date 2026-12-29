import { z } from 'zod'

import { ADMIN_PERMISSIONS, type AdminPermission } from './admin'
import { paginationQuerySchema } from './pagination'

/** 会话受众：管理端与用户端 Cookie 分离，跨端令牌无效（PRD 6.7）。 */
export const SESSION_AUDIENCES = ['admin', 'web'] as const

export type SessionAudience = (typeof SESSION_AUDIENCES)[number]

/** PRD 6.7：Admin 与 Web 使用不同的会话 Cookie 名称。 */
export const SESSION_COOKIE_NAMES: Record<SessionAudience, string> = {
  admin: 's3d_admin_session',
  web: 's3d_user_session',
}

export const CSRF_COOKIE_NAMES: Record<SessionAudience, string> = {
  admin: 's3d_admin_csrf',
  web: 's3d_user_csrf',
}

/** 会话有效期 8 小时。 */
export const SESSION_TTL_SECONDS = 8 * 60 * 60

/** 勾选「记住我」时的会话有效期：30 天。 */
export const REMEMBER_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60

/** 注册、改密与后台创建用户共用同一套密码策略。 */
export const passwordSchema = z
  .string()
  .min(8, '密码至少 8 个字符')
  .max(200)
  .regex(/[A-Za-z]/, '密码需包含字母')
  .regex(/[0-9]/, '密码需包含数字')

const KNOWN_PERMISSIONS = new Set<string>(Object.values(ADMIN_PERMISSIONS))

/**
 * 数据库里的权限是字符串数组；未知权限不授予任何能力。
 * 查询与校验都先经过这里，避免角色表脏数据放大权限。
 */
export function toAdminPermissions(values: readonly string[]): AdminPermission[] {
  return values.filter((value): value is AdminPermission => KNOWN_PERMISSIONS.has(value))
}

/** 登录标识可以是邮箱或用户名，服务端按小写匹配。 */
export const loginBodySchema = z.strictObject({
  identifier: z.string().trim().min(3, '请输入邮箱或用户名').max(320),
  password: z.string().min(1, '密码不能为空').max(200),
  remember: z.boolean().optional(),
})

export type LoginBody = z.infer<typeof loginBodySchema>

/** PRD 5.2：邮箱 + 密码注册；用户名由服务端按邮箱前缀生成。 */
/** 用户偏好语言可来自语言表，不再限定中英文。 */
const preferredLocaleSchema = z.string().trim().min(2).max(15)

export const registerBodySchema = z.strictObject({
  email: z
    .string()
    .trim()
    .max(320)
    .email('邮箱格式不正确')
    .transform((value) => value.toLowerCase()),
  password: passwordSchema,
  displayName: z.string().trim().min(1, '显示名不能为空').max(80).optional(),
  preferredLocale: preferredLocaleSchema.optional(),
})

export type RegisterBody = z.infer<typeof registerBodySchema>

/**
 * 头像存两种形态：上传接口返回的存储相对路径（`avatars/...`），
 * 或兼容历史数据/外链的 http(s) 绝对地址。
 */
const avatarUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => value.startsWith('avatars/') || /^https?:\/\//i.test(value), '头像地址不合法')

export const updateProfileBodySchema = z
  .strictObject({
    displayName: z.string().trim().min(1, '显示名不能为空').max(80).optional(),
    avatarUrl: avatarUrlSchema.nullable().optional(),
    preferredLocale: preferredLocaleSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个可更新字段' })

export type UpdateProfileBody = z.infer<typeof updateProfileBodySchema>

export const changePasswordBodySchema = z.strictObject({
  currentPassword: z.string().min(1, '请输入当前密码').max(200),
  newPassword: passwordSchema,
})

export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>

export const sessionUserSchema = z.strictObject({
  id: z.string().uuid(),
  email: z.string(),
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  roleCode: z.string(),
  roleName: z.string(),
  permissions: z.array(z.string()),
  /** 角色配额；null 表示使用平台默认上限。 */
  maxProjects: z.number().int().nonnegative().nullable(),
  preferredLocale: z.string(),
  isActive: z.boolean(),
})

export type SessionUser = z.infer<typeof sessionUserSchema>

export const sessionViewSchema = z.strictObject({
  user: sessionUserSchema,
  audience: z.enum(SESSION_AUDIENCES),
})

export type SessionView = z.infer<typeof sessionViewSchema>

export const adminUserSchema = z.strictObject({
  id: z.string().uuid(),
  email: z.string(),
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  roleCode: z.string(),
  roleName: z.string(),
  permissions: z.array(z.string()),
  /** 角色配额；null 表示使用平台默认上限。 */
  maxProjects: z.number().int().nonnegative().nullable(),
  preferredLocale: z.string(),
  isActive: z.boolean(),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type AdminUser = z.infer<typeof adminUserSchema>

export const roleSchema = z.strictObject({
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  permissions: z.array(z.string()),
  /** 角色配额；null 表示使用平台默认上限。 */
  maxProjects: z.number().int().nonnegative().nullable(),
  isSystem: z.boolean(),
  sortOrder: z.number().int(),
})

export type RoleView = z.infer<typeof roleSchema>

export const auditLogSchema = z.strictObject({
  id: z.string().uuid(),
  actorId: z.string().uuid().nullable(),
  actorEmail: z.string().nullable(),
  action: z.string(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  ip: z.string().nullable(),
  requestId: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
})

export type AuditLogView = z.infer<typeof auditLogSchema>

const emailSchema = z
  .string()
  .trim()
  .min(3, '邮箱格式不正确')
  .max(320)
  .email('邮箱格式不正确')
  .transform((value) => value.toLowerCase())

const usernameSchema = z
  .string()
  .trim()
  .min(3, '用户名至少 3 个字符')
  .max(64)
  .regex(/^[a-zA-Z0-9._-]+$/, '用户名只能包含字母、数字、点、下划线与连字符')
  .transform((value) => value.toLowerCase())

const roleCodeSchema = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .regex(/^[a-z][a-z0-9_]*$/, '角色代码只能包含小写字母、数字与下划线')

export const adminUserListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  role: roleCodeSchema.optional(),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
})

export type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>

export const createUserBodySchema = z.strictObject({
  email: emailSchema,
  username: usernameSchema,
  displayName: z.string().trim().min(1, '显示名不能为空').max(80),
  password: passwordSchema,
  roleCode: roleCodeSchema.default('content_admin'),
  preferredLocale: preferredLocaleSchema.default('zh-CN'),
  isActive: z.boolean().default(true),
})

export type CreateUserBody = z.infer<typeof createUserBodySchema>

export const updateUserBodySchema = z
  .strictObject({
    username: usernameSchema.optional(),
    displayName: z.string().trim().min(1, '显示名不能为空').max(80).optional(),
    roleCode: roleCodeSchema.optional(),
    preferredLocale: preferredLocaleSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个可更新字段' })

export type UpdateUserBody = z.infer<typeof updateUserBodySchema>

export const resetUserPasswordBodySchema = z.strictObject({
  password: passwordSchema,
})

export type ResetUserPasswordBody = z.infer<typeof resetUserPasswordBodySchema>

export const updateRoleBodySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    permissions: z.array(z.string().trim().min(1).max(80)).optional(),
    /** null 表示改回平台默认上限。 */
    maxProjects: z.number().int().positive().max(100000).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个可更新字段' })

export type UpdateRoleBody = z.infer<typeof updateRoleBodySchema>

export const auditLogListQuerySchema = paginationQuerySchema.extend({
  action: z.string().trim().max(80).optional(),
  actorId: z.string().uuid().optional(),
})

export type AuditLogListQuery = z.infer<typeof auditLogListQuerySchema>

/** 审计动作常量：写入与后台展示共用，避免字符串漂移。 */
export const AUDIT_ACTIONS = {
  LOGIN: 'auth.login',
  LOGIN_FAILED: 'auth.login_failed',
  LOGOUT: 'auth.logout',
  REGISTER: 'auth.register',
  PROFILE_UPDATE: 'auth.profile_update',
  PASSWORD_CHANGE: 'auth.password_change',
  USER_CREATE: 'user.create',
  USER_UPDATE: 'user.update',
  USER_PASSWORD_RESET: 'user.password_reset',
  ROLE_UPDATE: 'role.update',
  PROJECT_TYPE_CREATE: 'project_type.create',
  PROJECT_TYPE_UPDATE: 'project_type.update',
  ASSET_CREATE: 'asset.create',
  ASSET_UPDATE: 'asset.update',
  ASSET_REVIEW: 'asset.review',
  MATERIAL_CREATE: 'material.create',
  MATERIAL_UPDATE: 'material.update',
  ENVIRONMENT_CREATE: 'environment.create',
  ENVIRONMENT_UPDATE: 'environment.update',
  LIGHT_CREATE: 'light.create',
  LIGHT_UPDATE: 'light.update',
  SCENE_TEMPLATE_CREATE: 'scene_template.create',
  SCENE_TEMPLATE_UPDATE: 'scene_template.update',
  PROJECT_CREATE: 'project.create',
  PROJECT_UPDATE: 'project.update',
  PROJECT_SAVE: 'project.save',
  PROJECT_DELETE: 'project.delete',
  PROJECT_UNPUBLISH: 'project.unpublish',
  PROJECT_FEATURE: 'project.feature',
  SHARE_CREATE: 'share.create',
  SHOWCASE_SHARE_VIEW: 'showcase_share.view',
  LOGIN_RATE_BLOCKED: 'auth.login_rate_blocked',
  API_KEY_CREATE: 'api_key.create',
  API_KEY_REVOKE: 'api_key.revoke',
  LANGUAGE_CREATE: 'language.create',
  LANGUAGE_UPDATE: 'language.update',
  LANGUAGE_DELETE: 'language.delete',
  LANGUAGE_SET_DEFAULT: 'language.set_default',
  TRANSLATION_UPDATE: 'translation.update',
  TRANSLATION_DELETE: 'translation.delete',
  SITE_SETTINGS_UPDATE: 'site_settings.update',
} as const

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS]
