import type { AdminMessageKey, AdminMessages } from './admin-messages'

/** 后台权限常量：Admin 导航与 API 中间件共用。 */
export const ADMIN_PERMISSIONS = {
  DASHBOARD_READ: 'dashboard:read',
  PROJECT_TYPES_READ: 'project_types:read',
  PROJECT_TYPES_WRITE: 'project_types:write',
  LIBRARY_READ: 'library:read',
  LIBRARY_WRITE: 'library:write',
  LIBRARY_REVIEW: 'library:review',
  PROJECTS_READ_ALL: 'projects:read_all',
  PROJECTS_MODERATE: 'projects:moderate',
  USERS_READ: 'users:read',
  USERS_WRITE: 'users:write',
  ROLES_READ: 'roles:read',
  ROLES_WRITE: 'roles:write',
  SETTINGS_READ: 'settings:read',
  SETTINGS_WRITE: 'settings:write',
} as const

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[keyof typeof ADMIN_PERMISSIONS]

export interface AdminPageDefinition {
  key: string
  route: string
  titleKey: keyof AdminMessages
  descriptionKey: keyof AdminMessages
  icon: string
  permission: AdminPermission
}

/** 后台主导航。 */
export const ADMIN_PAGES: AdminPageDefinition[] = [
  {
    key: 'dashboard',
    route: '/dashboard',
    titleKey: 'navDashboard',
    descriptionKey: 'dashboardSubtitle',
    icon: 'dashboard',
    permission: ADMIN_PERMISSIONS.DASHBOARD_READ,
  },
  {
    key: 'project-types',
    route: '/project-types',
    titleKey: 'navProjectTypes',
    descriptionKey: 'pageProjectTypesDesc',
    icon: 'layers',
    permission: ADMIN_PERMISSIONS.PROJECT_TYPES_READ,
  },
  {
    key: 'library',
    route: '/library',
    titleKey: 'navLibrary',
    descriptionKey: 'pageLibraryDesc',
    icon: 'library',
    permission: ADMIN_PERMISSIONS.LIBRARY_READ,
  },
  {
    key: 'geometry',
    route: '/geometry',
    titleKey: 'navGeometry',
    descriptionKey: 'pageGeometryDesc',
    icon: 'box',
    permission: ADMIN_PERMISSIONS.LIBRARY_READ,
  },
  {
    key: 'languages',
    route: '/languages',
    titleKey: 'navLanguages',
    descriptionKey: 'pageLanguagesDesc',
    icon: 'global',
    permission: ADMIN_PERMISSIONS.SETTINGS_READ,
  },
  {
    key: 'projects',
    route: '/projects',
    titleKey: 'navProjects',
    descriptionKey: 'pageProjectsDesc',
    icon: 'folder',
    permission: ADMIN_PERMISSIONS.PROJECTS_READ_ALL,
  },
  {
    key: 'models',
    route: '/models',
    titleKey: 'navModels',
    descriptionKey: 'pageModelsDesc',
    icon: 'package',
    permission: ADMIN_PERMISSIONS.PROJECTS_READ_ALL,
  },
  {
    key: 'users',
    route: '/users',
    titleKey: 'navUsers',
    descriptionKey: 'pageUsersDesc',
    icon: 'users',
    permission: ADMIN_PERMISSIONS.USERS_READ,
  },
  {
    key: 'roles',
    route: '/roles',
    titleKey: 'navRoles',
    descriptionKey: 'pageRolesDesc',
    icon: 'shield',
    permission: ADMIN_PERMISSIONS.ROLES_READ,
  },
  {
    key: 'settings',
    route: '/settings',
    titleKey: 'navSettings',
    descriptionKey: 'pageSettingsDesc',
    icon: 'settings',
    permission: ADMIN_PERMISSIONS.SETTINGS_READ,
  },
  {
    key: 'audit',
    route: '/audit',
    titleKey: 'navAudit',
    descriptionKey: 'pageAuditDesc',
    icon: 'scroll',
    permission: ADMIN_PERMISSIONS.SETTINGS_READ,
  },
]

/** 按路径前缀匹配导航注册表；用于高亮菜单与路由守卫。 */
export function findAdminPage(pathname: string): AdminPageDefinition | undefined {
  return ADMIN_PAGES.filter((page) => pathname.startsWith(page.route)).sort(
    (a, b) => b.route.length - a.route.length,
  )[0]
}

/** 权限矩阵展示分组：角色编辑页与权限标签共用。 */
export type AdminPermissionAction = 'read' | 'write' | 'manage'

export interface AdminPermissionItem {
  permission: AdminPermission
  action: AdminPermissionAction
}

export interface AdminPermissionGroup {
  labelKey: AdminMessageKey
  items: AdminPermissionItem[]
}

export const ADMIN_PERMISSION_GROUPS: AdminPermissionGroup[] = [
  {
    labelKey: 'navDashboard',
    items: [{ permission: ADMIN_PERMISSIONS.DASHBOARD_READ, action: 'read' }],
  },
  {
    labelKey: 'navProjectTypes',
    items: [
      { permission: ADMIN_PERMISSIONS.PROJECT_TYPES_READ, action: 'read' },
      { permission: ADMIN_PERMISSIONS.PROJECT_TYPES_WRITE, action: 'write' },
    ],
  },
  {
    labelKey: 'navLibrary',
    items: [
      { permission: ADMIN_PERMISSIONS.LIBRARY_READ, action: 'read' },
      { permission: ADMIN_PERMISSIONS.LIBRARY_WRITE, action: 'write' },
      { permission: ADMIN_PERMISSIONS.LIBRARY_REVIEW, action: 'manage' },
    ],
  },
  {
    labelKey: 'navProjects',
    items: [
      { permission: ADMIN_PERMISSIONS.PROJECTS_READ_ALL, action: 'read' },
      { permission: ADMIN_PERMISSIONS.PROJECTS_MODERATE, action: 'manage' },
    ],
  },
  {
    labelKey: 'navUsers',
    items: [
      { permission: ADMIN_PERMISSIONS.USERS_READ, action: 'read' },
      { permission: ADMIN_PERMISSIONS.USERS_WRITE, action: 'manage' },
    ],
  },
  {
    labelKey: 'navRoles',
    items: [
      { permission: ADMIN_PERMISSIONS.ROLES_READ, action: 'read' },
      { permission: ADMIN_PERMISSIONS.ROLES_WRITE, action: 'manage' },
    ],
  },
  {
    labelKey: 'navSettings',
    items: [
      { permission: ADMIN_PERMISSIONS.SETTINGS_READ, action: 'read' },
      { permission: ADMIN_PERMISSIONS.SETTINGS_WRITE, action: 'manage' },
    ],
  },
]

export type AdminRoleCode = 'super_admin' | 'content_admin'

export interface AdminProfile {
  id: string
  email: string
  username: string
  displayName: string
  role: AdminRoleCode
  permissions: AdminPermission[]
}

export const SUPER_ADMIN_PERMISSIONS = Object.values(ADMIN_PERMISSIONS)

/** M0 的静态展示账号；M2 起由 API 会话返回真实资料。 */
export const FOUNDATION_ADMIN_PROFILE: AdminProfile = {
  id: 'foundation-admin',
  email: 'admin@snap3d.local',
  username: 'admin',
  displayName: 'Snap3D Admin',
  role: 'super_admin',
  permissions: SUPER_ADMIN_PERMISSIONS,
}

export function hasPermission(
  permissions: readonly string[],
  required: AdminPermission | undefined,
): boolean {
  return required === undefined || permissions.includes(required)
}

export function visibleAdminPages(permissions: readonly string[]): AdminPageDefinition[] {
  return ADMIN_PAGES.filter((page) => hasPermission(permissions, page.permission))
}
