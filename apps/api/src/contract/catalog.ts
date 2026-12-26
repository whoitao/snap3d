import * as shared from '@snap3d/shared'
import { z } from 'zod'

const E = shared.ERROR_CODES
const P = shared.ADMIN_PERMISSIONS

export type ContractMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
export type ContractGroup = 'foundation' | 'auth' | 'public' | 'projects' | 'user' | 'admin'
export type ContractAuth = 'public' | 'web' | 'admin' | 'any'
export type ContractCsrf = 'none' | 'web' | 'admin' | 'any'
export type HeaderMode = 'required' | 'optional'

export interface FieldPermissionRule {
  /** `otherFields` 表示除排除项外的所有可更新字段。 */
  fields: readonly string[] | 'otherFields'
  exclude?: readonly string[]
  permission: shared.AdminPermission
}

export interface PermissionContract {
  /** 空数组表示不需要权限；非空数组采用任一权限即可（OR）语义。 */
  anyOf: readonly shared.AdminPermission[]
  fieldRules?: readonly FieldPermissionRule[]
}

export interface MultipartContract {
  /** 经过路由读取/归一化后的非文件字段。 */
  fields: z.ZodType
  file: {
    required: true
    maxBytes: number
    mimeTypes: readonly string[]
    extensions?: readonly string[]
  }
}

export interface ApiEndpointContract {
  method: ContractMethod
  path: string
  group: ContractGroup
  auth: ContractAuth
  csrf: ContractCsrf
  permissions: PermissionContract
  query: z.ZodType
  body: z.ZodType
  params: z.ZodType
  headers: Readonly<Record<string, HeaderMode>>
  multipart: MultipartContract | null
  responseData: z.ZodType
  successStatus: 200 | 201
  /** 路由显式返回的业务错误；通用错误由 ERROR_CODE_MATRIX 派生。 */
  errors: readonly shared.ErrorCode[]
}

interface EndpointOptions {
  method: ContractMethod
  path: string
  group: ContractGroup
  auth: ContractAuth
  csrf?: ContractCsrf
  permissions?: PermissionContract
  query?: z.ZodType
  body?: z.ZodType
  params?: z.ZodType
  headers?: Readonly<Record<string, HeaderMode>>
  multipart?: MultipartContract
  responseData: z.ZodType
  successStatus?: 200 | 201
  errors?: readonly shared.ErrorCode[]
}

const EMPTY_OBJECT = z.strictObject({})
const NULL_DATA = z.null()
const NO_PERMISSIONS: PermissionContract = { anyOf: [] }
const COMMON_HEADERS: Readonly<Record<string, HeaderMode>> = {
  'accept-language': 'optional',
  'x-request-id': 'optional',
}

function endpoint(options: EndpointOptions): ApiEndpointContract {
  return {
    csrf: 'none',
    permissions: NO_PERMISSIONS,
    query: EMPTY_OBJECT,
    body: EMPTY_OBJECT,
    params: EMPTY_OBJECT,
    headers: COMMON_HEADERS,
    multipart: null,
    successStatus: 200,
    errors: [],
    ...options,
  }
}

function permission(permission: shared.AdminPermission): PermissionContract {
  return { anyOf: [permission] }
}

function anyPermission(...permissions: shared.AdminPermission[]): PermissionContract {
  return { anyOf: permissions }
}

function itemsData(item: z.ZodType): z.ZodType {
  return z.strictObject({ items: z.array(item) })
}

function publicListData(item: z.ZodType): z.ZodType {
  return z.strictObject({ items: z.array(item), locale: z.string() })
}

function headers(
  extra: Readonly<Record<string, HeaderMode>>,
): Readonly<Record<string, HeaderMode>> {
  return { ...COMMON_HEADERS, ...extra }
}

const ID_PARAMS = z.strictObject({ id: z.string().uuid() })
const VERSION_PARAMS = z.strictObject({ id: z.string().uuid(), versionId: z.string().uuid() })
const SHARE_PARAMS = z.strictObject({ id: z.string().uuid(), shareId: z.string().uuid() })
const LOCALE_QUERY = z.strictObject({ locale: z.string().trim().max(15).optional() })
const TRANSLATION_PARAMS = z.strictObject({ id: z.string().uuid() })
const TRANSLATION_LOCALE_PARAMS = z.strictObject({
  id: z.string().uuid(),
  locale: shared.languageCodeSchema,
})
const SHARE_TOKEN_PARAMS = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
})
const CAPABILITY_HEADERS = headers({ 'x-snap3d-capabilities': 'optional' })
const REVISION_HEADERS = headers({
  'if-match': 'required',
  'x-snap3d-capabilities': 'optional',
})

const readyDataSchema = shared.healthDataSchema.extend({
  database: z.enum(['not_configured', 'ok']),
})

const metaDataSchema = z.strictObject({
  service: z.string(),
  version: z.string(),
  apps: z.array(z.strictObject({ name: z.string(), port: z.number().int() })),
  packages: z.array(z.string()),
})

const assetManifestImportResultSchema = z.strictObject({
  dryRun: z.boolean(),
  applied: z.boolean(),
  summary: z.strictObject({
    total: z.number().int().nonnegative(),
    create: z.number().int().nonnegative(),
    update: z.number().int().nonnegative(),
    unchanged: z.number().int().nonnegative(),
    error: z.number().int().nonnegative(),
  }),
  results: z.array(
    z.strictObject({
      key: z.string(),
      action: z.enum(['create', 'update', 'unchanged', 'error']),
      id: z.string().uuid().optional(),
      errors: z.array(z.strictObject({ path: z.string(), message: z.string() })).optional(),
    }),
  ),
  assets: z.array(shared.assetPresetViewSchema).optional(),
})

const thumbnailJobCreateResultSchema = z.strictObject({
  items: z.array(shared.thumbnailJobViewSchema),
  skipped: z.number().int().nonnegative(),
})

const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
const ADMIN_IMAGE_MIME_TYPES = [...IMAGE_MIME_TYPES, 'image/svg+xml'] as const
const MODEL_MIME_TYPES = [
  'model/gltf-binary',
  'model/gltf+json',
  'application/json',
  'text/plain',
  'model/stl',
] as const

function multipart(
  fields: z.ZodType,
  maxBytes: number,
  mimeTypes: readonly string[],
  extensions?: readonly string[],
): MultipartContract {
  return {
    fields,
    file: { required: true, maxBytes, mimeTypes, ...(extensions ? { extensions } : {}) },
  }
}

const userTextureMultipart = multipart(
  z.strictObject({ projectId: z.string().uuid() }),
  shared.TEXTURE_UPLOAD_MAX_BYTES,
  shared.TEXTURE_UPLOAD_MIME_TYPES,
)
const userAvatarMultipart = multipart(
  EMPTY_OBJECT,
  shared.AVATAR_UPLOAD_MAX_BYTES,
  shared.AVATAR_UPLOAD_MIME_TYPES,
)
const userModelMultipart = multipart(
  z.strictObject({ projectId: z.string().uuid() }),
  shared.MODEL_UPLOAD_MAX_BYTES,
  MODEL_MIME_TYPES,
  shared.MODEL_FORMATS,
)
const adminAssetModelMultipart = multipart(
  shared.createAssetModelBodySchema.omit({ manifest: true }).extend({
    projectTypeId: z.string().uuid().nullable().optional(),
    materialId: z.string().uuid().nullable().optional(),
    category: z.string().max(40).default('model'),
    createDraft: z.boolean().default(true),
  }),
  shared.MODEL_UPLOAD_MAX_BYTES,
  MODEL_MIME_TYPES,
  shared.MODEL_FORMATS,
)

const assetPatchPermissions: PermissionContract = {
  anyOf: [P.LIBRARY_WRITE, P.LIBRARY_REVIEW],
  fieldRules: [
    { fields: ['reviewStatus', 'reviewNote'], permission: P.LIBRARY_REVIEW },
    {
      fields: 'otherFields',
      exclude: ['reviewStatus', 'reviewNote'],
      permission: P.LIBRARY_WRITE,
    },
  ],
}

const foundationContracts = [
  endpoint({
    method: 'GET',
    path: '/health',
    group: 'foundation',
    auth: 'public',
    responseData: shared.healthDataSchema,
  }),
  endpoint({
    method: 'GET',
    path: '/healthz',
    group: 'foundation',
    auth: 'public',
    responseData: shared.healthDataSchema,
  }),
  endpoint({
    method: 'GET',
    path: '/readyz',
    group: 'foundation',
    auth: 'public',
    responseData: readyDataSchema,
  }),
  endpoint({
    method: 'GET',
    path: '/v1/meta',
    group: 'foundation',
    auth: 'public',
    responseData: metaDataSchema,
  }),
]

const authContracts = [
  endpoint({
    method: 'POST',
    path: '/v1/auth/register',
    group: 'auth',
    auth: 'public',
    body: shared.registerBodySchema,
    responseData: shared.sessionViewSchema,
    successStatus: 201,
    errors: [E.FORBIDDEN, E.INVALID_STATE],
  }),
  endpoint({
    method: 'POST',
    path: '/v1/auth/login',
    group: 'auth',
    auth: 'public',
    body: shared.loginBodySchema,
    responseData: shared.sessionViewSchema,
    errors: [E.FORBIDDEN, E.UNAUTHORIZED, E.RATE_LIMITED],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/auth/session',
    group: 'auth',
    auth: 'any',
    query: z.strictObject({ audience: z.enum(shared.SESSION_AUDIENCES).optional() }),
    responseData: shared.sessionViewSchema,
  }),
  endpoint({
    method: 'POST',
    path: '/v1/auth/logout',
    group: 'auth',
    auth: 'any',
    csrf: 'any',
    responseData: NULL_DATA,
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/auth/profile',
    group: 'auth',
    auth: 'web',
    csrf: 'web',
    body: shared.updateProfileBodySchema,
    responseData: shared.sessionViewSchema,
  }),
  endpoint({
    method: 'POST',
    path: '/v1/auth/password',
    group: 'auth',
    auth: 'web',
    csrf: 'web',
    body: shared.changePasswordBodySchema,
    responseData: NULL_DATA,
  }),
]

const publicContracts = [
  endpoint({
    method: 'GET',
    path: '/v1/languages',
    group: 'public',
    auth: 'public',
    responseData: shared.languageListDataSchema,
  }),
  endpoint({
    method: 'GET',
    path: '/v1/project-types',
    group: 'public',
    auth: 'public',
    query: shared.publicLibraryQuerySchema,
    responseData: publicListData(shared.publicProjectTypeSchema),
  }),
  endpoint({
    method: 'GET',
    path: '/v1/library/assets',
    group: 'public',
    auth: 'public',
    query: shared.publicLibraryQuerySchema,
    responseData: publicListData(shared.publicAssetPresetSchema),
  }),
  endpoint({
    method: 'GET',
    path: '/v1/library/materials',
    group: 'public',
    auth: 'public',
    query: shared.publicLibraryQuerySchema,
    responseData: publicListData(shared.publicMaterialSchema),
  }),
  endpoint({
    method: 'GET',
    path: '/v1/library/environments',
    group: 'public',
    auth: 'public',
    query: shared.publicLibraryQuerySchema,
    responseData: publicListData(shared.publicEnvironmentSchema),
  }),
  endpoint({
    method: 'GET',
    path: '/v1/library/lights',
    group: 'public',
    auth: 'public',
    query: shared.publicLibraryQuerySchema,
    responseData: publicListData(shared.publicLightSchema),
  }),
  endpoint({
    method: 'GET',
    path: '/v1/templates',
    group: 'public',
    auth: 'public',
    query: shared.publicSceneTemplateQuerySchema,
    responseData: publicListData(shared.publicSceneTemplateSchema),
  }),
  endpoint({
    method: 'GET',
    path: '/v1/showcase/:slug',
    group: 'public',
    auth: 'public',
    params: z.strictObject({ slug: shared.showcaseSlugSchema }),
    query: LOCALE_QUERY,
    responseData: shared.publicShowcaseSchema,
  }),
  endpoint({
    method: 'GET',
    path: '/v1/showcase/featured',
    group: 'public',
    auth: 'public',
    responseData: itemsData(shared.publicFeaturedProjectSchema),
  }),
  endpoint({
    method: 'GET',
    path: '/v1/showcase/share/:token/status',
    group: 'public',
    auth: 'public',
    params: SHARE_TOKEN_PARAMS,
    responseData: z.strictObject({ status: z.literal('ok') }),
    errors: [E.SHARE_REVOKED],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/showcase/share/:token',
    group: 'public',
    auth: 'public',
    params: SHARE_TOKEN_PARAMS,
    query: LOCALE_QUERY,
    responseData: shared.publicSharedShowcaseSchema,
    errors: [E.SHARE_REVOKED],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/library/models/:id',
    group: 'public',
    auth: 'public',
    params: ID_PARAMS,
    responseData: shared.modelManifestSchema,
  }),
]

const projectContracts = [
  endpoint({
    method: 'GET',
    path: '/v1/projects',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    query: shared.projectListQuerySchema,
    responseData: shared.projectListDataSchema,
  }),
  endpoint({
    method: 'POST',
    path: '/v1/projects',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    body: shared.createProjectBodySchema,
    headers: CAPABILITY_HEADERS,
    responseData: shared.projectDetailSchema,
    successStatus: 201,
    errors: [E.INVALID_STATE, E.UPGRADE_REQUIRED, E.QUOTA_EXCEEDED],
  }),
  endpoint({
    method: 'POST',
    path: '/v1/projects/:id/copy',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: ID_PARAMS,
    responseData: shared.projectDetailSchema,
    successStatus: 201,
    errors: [E.QUOTA_EXCEEDED],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/projects/:id',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: ID_PARAMS,
    responseData: shared.projectDetailSchema,
  }),
  ...(['PATCH', 'PUT'] as const).map((method) =>
    endpoint({
      method,
      path: '/v1/projects/:id',
      group: 'projects',
      auth: 'web',
      csrf: 'web',
      params: ID_PARAMS,
      headers: REVISION_HEADERS,
      body: shared.updateProjectBodySchema,
      responseData: shared.projectDetailSchema,
      errors: [E.INVALID_STATE, E.REVISION_MISMATCH, E.SCENE_SHRINK_BLOCKED, E.UPGRADE_REQUIRED],
    }),
  ),
  endpoint({
    method: 'DELETE',
    path: '/v1/projects/:id',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: ID_PARAMS,
    responseData: NULL_DATA,
  }),
  endpoint({
    method: 'POST',
    path: '/v1/projects/:id/thumbnail',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: ID_PARAMS,
    multipart: multipart(EMPTY_OBJECT, 4 * 1024 * 1024, IMAGE_MIME_TYPES),
    responseData: shared.uploadResultSchema,
    successStatus: 201,
    errors: [E.UNSUPPORTED_FORMAT],
  }),
  endpoint({
    method: 'POST',
    path: '/v1/projects/:id/publish',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: ID_PARAMS,
    headers: CAPABILITY_HEADERS,
    body: shared.publishProjectBodySchema,
    responseData: shared.publishProjectResultSchema,
    errors: [E.INVALID_STATE, E.UPGRADE_REQUIRED, E.QUOTA_EXCEEDED, E.SCENE_BUDGET_EXCEEDED],
  }),
  endpoint({
    method: 'POST',
    path: '/v1/projects/:id/unpublish',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: ID_PARAMS,
    responseData: shared.projectDetailSchema,
  }),
  endpoint({
    method: 'GET',
    path: '/v1/projects/:id/shares',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: ID_PARAMS,
    responseData: shared.projectShareListDataSchema,
  }),
  endpoint({
    method: 'POST',
    path: '/v1/projects/:id/shares',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: ID_PARAMS,
    body: shared.createProjectShareBodySchema,
    responseData: shared.projectShareViewSchema,
    successStatus: 201,
    errors: [E.QUOTA_EXCEEDED],
  }),
  endpoint({
    method: 'DELETE',
    path: '/v1/projects/:id/shares/:shareId',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: SHARE_PARAMS,
    responseData: NULL_DATA,
  }),
  endpoint({
    method: 'GET',
    path: '/v1/projects/:id/versions',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: ID_PARAMS,
    query: shared.paginationQuerySchema,
    responseData: shared.projectVersionListDataSchema,
    errors: [E.FORBIDDEN],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/projects/:id/versions/:versionId',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: VERSION_PARAMS,
    responseData: shared.projectVersionDetailSchema,
    errors: [E.FORBIDDEN],
  }),
  endpoint({
    method: 'POST',
    path: '/v1/projects/:id/versions/:versionId/restore',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: VERSION_PARAMS,
    headers: REVISION_HEADERS,
    responseData: shared.restoreProjectVersionResultSchema,
    errors: [
      E.FORBIDDEN,
      E.INVALID_STATE,
      E.REVISION_MISMATCH,
      E.UPGRADE_REQUIRED,
      E.SCENE_BUDGET_EXCEEDED,
    ],
  }),
  endpoint({
    method: 'DELETE',
    path: '/v1/projects/:id/versions/:versionId',
    group: 'projects',
    auth: 'web',
    csrf: 'web',
    params: VERSION_PARAMS,
    responseData: z.strictObject({ id: z.string().uuid() }),
    errors: [E.FORBIDDEN],
  }),
]

const userContracts = [
  endpoint({
    method: 'POST',
    path: '/v1/uploads/texture',
    group: 'user',
    auth: 'web',
    csrf: 'web',
    multipart: userTextureMultipart,
    responseData: shared.textureUploadResultSchema,
    successStatus: 201,
    errors: [E.FORBIDDEN, E.RATE_LIMITED],
  }),
  endpoint({
    method: 'POST',
    path: '/v1/uploads/avatar',
    group: 'user',
    auth: 'web',
    csrf: 'web',
    multipart: userAvatarMultipart,
    responseData: shared.avatarUploadResultSchema,
    successStatus: 201,
  }),
  endpoint({
    method: 'POST',
    path: '/v1/uploads/model',
    group: 'user',
    auth: 'web',
    csrf: 'web',
    multipart: userModelMultipart,
    responseData: shared.modelUploadResultSchema,
    successStatus: 201,
    errors: [E.FORBIDDEN, E.RATE_LIMITED],
  }),
  endpoint({
    method: 'POST',
    path: '/v1/library/assets',
    group: 'user',
    auth: 'web',
    csrf: 'web',
    body: shared.createUserAssetBodySchema,
    responseData: shared.assetPresetViewSchema,
    successStatus: 201,
    errors: [E.FORBIDDEN],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/library/my-assets',
    group: 'user',
    auth: 'web',
    query: shared.userAssetListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.assetPresetViewSchema),
  }),
  endpoint({
    method: 'GET',
    path: '/v1/api-keys',
    group: 'user',
    auth: 'web',
    responseData: itemsData(shared.apiKeyViewSchema),
  }),
  endpoint({
    method: 'POST',
    path: '/v1/api-keys',
    group: 'user',
    auth: 'web',
    body: shared.createApiKeyBodySchema,
    responseData: shared.apiKeyCreatedViewSchema,
    successStatus: 201,
    errors: [E.QUOTA_EXCEEDED],
  }),
  endpoint({
    method: 'DELETE',
    path: '/v1/api-keys/:id',
    group: 'user',
    auth: 'web',
    params: ID_PARAMS,
    responseData: z.strictObject({ ok: z.literal(true) }),
  }),
]

const adminContracts = [
  endpoint({
    method: 'GET',
    path: '/v1/admin/users',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.USERS_READ),
    query: shared.adminUserListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.adminUserSchema),
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/users',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.USERS_WRITE),
    body: shared.createUserBodySchema,
    responseData: shared.adminUserSchema,
    successStatus: 201,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/admin/users/:id',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.USERS_WRITE),
    params: ID_PARAMS,
    body: shared.updateUserBodySchema,
    responseData: shared.adminUserSchema,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'PUT',
    path: '/v1/admin/users/:id/password',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.USERS_WRITE),
    params: ID_PARAMS,
    body: shared.resetUserPasswordBodySchema,
    responseData: NULL_DATA,
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/roles',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.ROLES_READ),
    responseData: itemsData(shared.roleSchema),
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/admin/roles/:code',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.ROLES_WRITE),
    params: z.strictObject({ code: z.string().min(1) }),
    body: shared.updateRoleBodySchema,
    responseData: shared.roleSchema,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/audit-logs',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.SETTINGS_READ),
    query: shared.auditLogListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.auditLogSchema),
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/models',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.PROJECTS_READ_ALL),
    query: shared.adminModelListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.adminModelViewSchema),
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/projects',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.PROJECTS_READ_ALL),
    query: shared.adminProjectListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.adminProjectViewSchema),
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/projects/:id',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.PROJECTS_READ_ALL),
    params: ID_PARAMS,
    responseData: shared.adminProjectViewSchema,
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/projects/:id/unpublish',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.PROJECTS_MODERATE),
    params: ID_PARAMS,
    // admin.ts 的先生效 Handler 不读取 body；包括 reason 在内的任意内容均被接受并忽略。
    body: z.unknown(),
    responseData: shared.adminProjectViewSchema,
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/admin/projects/:id/featured',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.PROJECTS_MODERATE),
    params: ID_PARAMS,
    body: shared.updateFeaturedProjectBodySchema,
    responseData: shared.adminProjectViewSchema,
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/stats/showcase',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.PROJECTS_READ_ALL),
    responseData: shared.showcaseVisitsStatsSchema,
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/project-types',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.PROJECT_TYPES_READ),
    query: shared.projectTypeListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.projectTypeViewSchema),
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/project-types',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.PROJECT_TYPES_WRITE),
    body: shared.createProjectTypeBodySchema,
    responseData: shared.projectTypeViewSchema,
    successStatus: 201,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/admin/project-types/:id',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.PROJECT_TYPES_WRITE),
    params: ID_PARAMS,
    body: shared.updateProjectTypeBodySchema,
    responseData: shared.projectTypeViewSchema,
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/library/assets',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_READ),
    query: shared.assetPresetListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.assetPresetViewSchema),
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/library/assets',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    body: shared.createAssetPresetBodySchema,
    responseData: shared.assetPresetViewSchema,
    successStatus: 201,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/admin/library/assets/:id',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: assetPatchPermissions,
    params: ID_PARAMS,
    body: shared.updateAssetPresetBodySchema,
    responseData: shared.assetPresetViewSchema,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/library/assets/import-manifests',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    body: shared.assetManifestImportBodySchema,
    responseData: assetManifestImportResultSchema,
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/library/materials',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_READ),
    query: shared.materialListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.materialViewSchema),
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/library/materials',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    body: shared.createMaterialBodySchema,
    responseData: shared.materialViewSchema,
    successStatus: 201,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/admin/library/materials/:id',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    params: ID_PARAMS,
    body: shared.updateMaterialBodySchema,
    responseData: shared.materialViewSchema,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/library/environments',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_READ),
    query: shared.environmentListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.environmentViewSchema),
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/library/environments',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    body: shared.createEnvironmentBodySchema,
    responseData: shared.environmentViewSchema,
    successStatus: 201,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/admin/library/environments/:id',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    params: ID_PARAMS,
    body: shared.updateEnvironmentBodySchema,
    responseData: shared.environmentViewSchema,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/library/lights',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_READ),
    query: shared.lightListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.lightViewSchema),
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/library/lights',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    body: shared.createLightBodySchema,
    responseData: shared.lightViewSchema,
    successStatus: 201,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/admin/library/lights/:id',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    params: ID_PARAMS,
    body: shared.updateLightBodySchema,
    responseData: shared.lightViewSchema,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/scene-templates',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_READ),
    query: shared.sceneTemplateListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.sceneTemplateViewSchema),
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/scene-templates',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    body: shared.createSceneTemplateBodySchema,
    responseData: shared.sceneTemplateViewSchema,
    successStatus: 201,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/admin/scene-templates/:id',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    params: ID_PARAMS,
    body: shared.updateSceneTemplateBodySchema,
    responseData: shared.sceneTemplateViewSchema,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/uploads/thumbnail',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: anyPermission(P.PROJECT_TYPES_WRITE, P.LIBRARY_WRITE),
    multipart: multipart(
      z.strictObject({ replace: z.string().optional() }),
      shared.ASSET_THUMBNAIL_MAX_BYTES,
      ADMIN_IMAGE_MIME_TYPES,
    ),
    responseData: shared.uploadResultSchema,
    successStatus: 201,
    errors: [E.UNSUPPORTED_FORMAT],
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/uploads/texture',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    multipart: multipart(
      z.strictObject({ replace: z.string().optional() }),
      4 * 1024 * 1024,
      ADMIN_IMAGE_MIME_TYPES,
    ),
    responseData: shared.uploadResultSchema,
    successStatus: 201,
    errors: [E.UNSUPPORTED_FORMAT],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/asset-models',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_READ),
    query: shared.assetModelListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.assetModelViewSchema),
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/asset-models',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    multipart: adminAssetModelMultipart,
    responseData: shared.assetModelUploadResultSchema,
    successStatus: 201,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/admin/asset-models/:id',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    params: ID_PARAMS,
    body: shared.updateAssetModelBodySchema,
    responseData: shared.assetModelViewSchema,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/languages',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.SETTINGS_READ),
    responseData: shared.languageListDataSchema,
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/languages',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.SETTINGS_WRITE),
    body: shared.createLanguageBodySchema,
    responseData: shared.languageViewSchema,
    successStatus: 201,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/admin/languages/:code',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.SETTINGS_WRITE),
    params: z.strictObject({ code: shared.languageCodeSchema }),
    body: shared.updateLanguageBodySchema,
    responseData: shared.languageViewSchema,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/languages/:code/default',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.SETTINGS_WRITE),
    params: z.strictObject({ code: shared.languageCodeSchema }),
    responseData: shared.languageViewSchema,
  }),
  endpoint({
    method: 'DELETE',
    path: '/v1/admin/languages/:code',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.SETTINGS_WRITE),
    params: z.strictObject({ code: shared.languageCodeSchema }),
    responseData: NULL_DATA,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/thumbnail-jobs',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_READ),
    query: shared.thumbnailJobListQuerySchema,
    responseData: shared.paginatedDataSchema(shared.thumbnailJobViewSchema),
  }),
  endpoint({
    method: 'POST',
    path: '/v1/admin/thumbnail-jobs',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    body: shared.createThumbnailJobsBodySchema,
    responseData: thumbnailJobCreateResultSchema,
    successStatus: 201,
  }),
  endpoint({
    method: 'PATCH',
    path: '/v1/admin/thumbnail-jobs/:id',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_WRITE),
    params: ID_PARAMS,
    body: shared.updateThumbnailJobBodySchema,
    responseData: shared.thumbnailJobViewSchema,
  }),
  endpoint({
    method: 'GET',
    path: '/v1/admin/library/coverage',
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(P.LIBRARY_READ),
    responseData: shared.thumbnailCoverageSchema,
  }),
]

const translationTargets = [
  { basePath: '/project-types', read: P.PROJECT_TYPES_READ, write: P.PROJECT_TYPES_WRITE },
  { basePath: '/library/assets', read: P.LIBRARY_READ, write: P.LIBRARY_WRITE },
  { basePath: '/library/materials', read: P.LIBRARY_READ, write: P.LIBRARY_WRITE },
  { basePath: '/library/environments', read: P.LIBRARY_READ, write: P.LIBRARY_WRITE },
  { basePath: '/library/lights', read: P.LIBRARY_READ, write: P.LIBRARY_WRITE },
  { basePath: '/scene-templates', read: P.LIBRARY_READ, write: P.LIBRARY_WRITE },
] as const

const translationContracts = translationTargets.flatMap(({ basePath, read, write }) => [
  endpoint({
    method: 'GET',
    path: `/v1/admin${basePath}/:id/translations`,
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(read),
    params: TRANSLATION_PARAMS,
    responseData: shared.translationMatrixViewSchema,
  }),
  endpoint({
    method: 'PUT',
    path: `/v1/admin${basePath}/:id/translations/:locale`,
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(write),
    params: TRANSLATION_LOCALE_PARAMS,
    body: shared.upsertTranslationBodySchema,
    responseData: shared.translationMatrixViewSchema,
  }),
  endpoint({
    method: 'DELETE',
    path: `/v1/admin${basePath}/:id/translations/:locale`,
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(write),
    params: TRANSLATION_LOCALE_PARAMS,
    responseData: shared.translationMatrixViewSchema,
    errors: [E.INVALID_STATE],
  }),
  endpoint({
    method: 'PUT',
    path: `/v1/admin${basePath}/:id/translations`,
    group: 'admin',
    auth: 'admin',
    csrf: 'admin',
    permissions: permission(write),
    params: TRANSLATION_PARAMS,
    body: shared.batchTranslationsBodySchema,
    responseData: shared.translationMatrixViewSchema,
  }),
])

export const API_CONTRACT_CATALOG: readonly ApiEndpointContract[] = [
  ...foundationContracts,
  ...authContracts,
  ...publicContracts,
  ...projectContracts,
  ...userContracts,
  ...adminContracts,
  ...translationContracts,
]

export const CONTRACT_GROUPS = [
  'foundation',
  'auth',
  'public',
  'projects',
  'user',
  'admin',
] as const

export interface PermissionMatrixEntry {
  method: ContractMethod
  path: string
  group: ContractGroup
  auth: ContractAuth
  csrf: ContractCsrf
  permissions: PermissionContract
}

export const PERMISSION_MATRIX: readonly PermissionMatrixEntry[] = API_CONTRACT_CATALOG.map(
  ({ method, path, group, auth, csrf, permissions }) => ({
    method,
    path,
    group,
    auth,
    csrf,
    permissions,
  }),
)

export interface ErrorCodeMatrixEntry {
  method: ContractMethod
  path: string
  common: readonly shared.ErrorCode[]
  business: readonly shared.ErrorCode[]
  all: readonly shared.ErrorCode[]
}

const MUTATING_METHODS = new Set<ContractMethod>(['POST', 'PUT', 'PATCH', 'DELETE'])

function commonErrors(contract: ApiEndpointContract): shared.ErrorCode[] {
  const codes = new Set<shared.ErrorCode>([E.VALIDATION_FAILED, E.NOT_FOUND, E.INTERNAL_ERROR])
  if (contract.auth !== 'public') {
    codes.add(E.UNAUTHORIZED)
    codes.add(E.RATE_LIMITED)
  }
  if (
    contract.permissions.anyOf.length > 0 ||
    (contract.csrf !== 'none' && MUTATING_METHODS.has(contract.method))
  ) {
    codes.add(E.FORBIDDEN)
  }
  return [...codes].sort((a, b) => a - b)
}

export const ERROR_CODE_MATRIX: readonly ErrorCodeMatrixEntry[] = API_CONTRACT_CATALOG.map(
  (contract) => {
    const common = commonErrors(contract)
    const business = [...new Set(contract.errors)].sort((a, b) => a - b)
    return {
      method: contract.method,
      path: contract.path,
      common,
      business,
      all: [...new Set([...common, ...business])].sort((a, b) => a - b),
    }
  },
)

/** 每条契约的成功 envelope；requestId 位于响应头，不重复塞入 data。 */
export function successResponseSchema(
  contract: Pick<ApiEndpointContract, 'responseData'>,
): z.ZodType {
  return shared.successEnvelopeSchema(contract.responseData)
}

export const errorResponseSchema = shared.errorEnvelopeSchema
export const commonResponseHeadersSchema = z.looseObject({
  'x-request-id': z.string().min(1).max(64),
})
