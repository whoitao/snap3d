import type {
  AdminProjectListQuery,
  AdminProjectView,
  AdminUser,
  LanguageView,
  ProjectDetail,
  UpdateProjectBody,
} from '@snap3d/shared'
import { errorEnvelopeSchema } from '@snap3d/shared'
import { verifyPassword } from '@snap3d/db'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createApp } from '../app'
import type { AuditEntry, AuthStore } from '../auth/store'
import type { ContentStore, PublicShareStatus } from '../content/store'
import type { ProjectStore } from '../projects/store'

interface FixtureCase {
  name: string
  scenario: string
  method: string
  path: string
  headers: Record<string, string>
  body?: unknown
  expected: {
    status: number
    headers: Record<string, string>
    absentHeaders?: string[]
    body: unknown
  }
}

interface Fixture {
  version: number
  clock: string
  sessionSecret: string
  passwordVector: { password: string; hash: string }
  cases: FixtureCase[]
}

const fixture = JSON.parse(
  readFileSync(new URL('../../testdata/contract/node-baseline.json', import.meta.url), 'utf8'),
) as Fixture

const NOW = new Date(fixture.clock).getTime()
const ADMIN_ID = '11111111-1111-4111-8111-111111111111'
const WEB_USER_ID = '22222222-2222-4222-8222-222222222222'
const PROJECT_ID = '33333333-3333-4333-8333-333333333333'
const ADMIN_PROJECT_ID = '55555555-5555-4555-8555-555555555555'

const adminUser: AdminUser = {
  id: ADMIN_ID,
  email: 'admin@snap3d.local',
  username: 'admin',
  displayName: 'Admin',
  avatarUrl: null,
  roleCode: 'content_admin',
  roleName: 'Content Admin',
  permissions: ['projects:read_all', 'projects:moderate'],
  maxProjects: 100,
  preferredLocale: 'zh-CN',
  isActive: true,
  lastLoginAt: null,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
}

const webUser: AdminUser = {
  ...adminUser,
  id: WEB_USER_ID,
  email: 'user@snap3d.local',
  username: 'web_user',
  displayName: 'Web User',
  roleCode: 'user',
  roleName: 'User',
  permissions: [],
  maxProjects: 50,
}

const project: ProjectDetail = {
  id: PROJECT_ID,
  name: 'Living room',
  description: null,
  projectTypeId: '44444444-4444-4444-8444-444444444444',
  projectTypeCode: 'interior',
  projectTypeName: 'Interior',
  status: 'draft',
  visibility: 'private',
  thumbnailUrl: null,
  revision: 7,
  lastSavedAt: '2025-12-24T00:00:00.000Z',
  createdAt: '2025-12-01T00:00:00.000Z',
  updatedAt: '2025-12-24T00:00:00.000Z',
  ownerId: WEB_USER_ID,
  schemaVersion: 2,
  scene: { schemaVersion: 2, nodes: [] },
}

const adminProject: AdminProjectView = {
  id: ADMIN_PROJECT_ID,
  name: 'Moderated project',
  description: null,
  ownerId: WEB_USER_ID,
  ownerEmail: webUser.email,
  ownerDisplayName: webUser.displayName,
  projectTypeId: project.projectTypeId,
  projectTypeCode: project.projectTypeCode,
  projectTypeName: project.projectTypeName,
  status: 'archived',
  visibility: 'private',
  slug: 'moderated-project',
  thumbnailUrl: null,
  revision: 3,
  featured: false,
  featuredSort: 0,
  publishedAt: '2025-12-20T00:00:00.000Z',
  lastSavedAt: '2025-12-20T00:00:00.000Z',
  createdAt: '2025-12-01T00:00:00.000Z',
  updatedAt: '2025-12-25T00:00:00.000Z',
}

const languages: LanguageView[] = [
  {
    code: 'zh-CN',
    nativeName: '简体中文',
    direction: 'ltr',
    isEnabled: true,
    isDefault: true,
    sortOrder: 1,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  },
  {
    code: 'en-US',
    nativeName: 'English',
    direction: 'ltr',
    isEnabled: true,
    isDefault: false,
    sortOrder: 2,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
  },
]

function createHarness(scenario: string) {
  const audits: AuditEntry[] = []
  const calls = {
    listLanguages: 0,
    publicLocales: [] as string[],
    shareStatusTokens: [] as string[],
    adminList: null as { params: AdminProjectListQuery; locale: string | undefined } | null,
    unpublishIds: [] as string[],
    findProjectByIdIds: [] as string[],
    projectUpdates: [] as UpdateProjectBody[],
  }

  const authStore = {
    async findUserById(id: string) {
      if (id === ADMIN_ID) return adminUser
      if (id === WEB_USER_ID) return webUser
      return null
    },
    async writeAudit(entry: AuditEntry) {
      audits.push(entry)
    },
  }

  const contentStore = {
    async listLanguages() {
      calls.listLanguages += 1
      return languages
    },
    async listPublicProjectTypes(locale: string) {
      calls.publicLocales.push(locale)
      return []
    },
    async getPublicShareStatus(token: string): Promise<PublicShareStatus> {
      calls.shareStatusTokens.push(token)
      if (scenario === 'share-revoked') return 'revoked'
      if (scenario === 'share-missing') return 'missing'
      return 'ok'
    },
    async listProjects(params: AdminProjectListQuery, locale?: string) {
      calls.adminList = { params, locale }
      return { items: [], total: 0 }
    },
    async findProjectById(id: string) {
      calls.findProjectByIdIds.push(id)
      return adminProject
    },
    async unpublishProject(id: string) {
      calls.unpublishIds.push(id)
      return adminProject
    },
  }

  const projectStore = {
    async findProjectForOwner(id: string, ownerId: string) {
      return id === PROJECT_ID && ownerId === WEB_USER_ID ? project : null
    },
    async updateProject(id: string, ownerId: string, patch: UpdateProjectBody) {
      if (id !== PROJECT_ID || ownerId !== WEB_USER_ID) return null
      calls.projectUpdates.push(patch)
      return { ...project, ...patch }
    },
  }

  const app = createApp({
    startedAt: NOW - 5000,
    version: '0.1.0',
    sessionSecret: fixture.sessionSecret,
    secureCookies: false,
    store: authStore as unknown as AuthStore,
    contentStore: contentStore as unknown as ContentStore,
    projectStore: projectStore as unknown as ProjectStore,
    now: () => NOW,
  })

  return { app, audits, calls }
}

describe('P0 Node golden fixtures', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('fixture 中名称唯一且包含跨语言密码向量', async () => {
    expect(fixture.version).toBe(1)
    expect(new Set(fixture.cases.map((item) => item.name)).size).toBe(fixture.cases.length)
    await expect(
      verifyPassword(fixture.passwordVector.password, fixture.passwordVector.hash),
    ).resolves.toBe(true)
    await expect(verifyPassword('WrongPassword123', fixture.passwordVector.hash)).resolves.toBe(
      false,
    )
  })

  for (const testCase of fixture.cases) {
    it(testCase.name, async () => {
      const harness = createHarness(testCase.scenario)
      const headers = { ...testCase.headers }
      const init: RequestInit = { method: testCase.method, headers }

      if (testCase.body !== undefined) {
        headers['content-type'] = 'application/json'
        init.body = JSON.stringify(testCase.body)
      }

      const response = await harness.app.request(testCase.path, init)
      const body: unknown = await response.json()

      expect(response.status).toBe(testCase.expected.status)
      expect(body).toEqual(testCase.expected.body)
      for (const [name, value] of Object.entries(testCase.expected.headers)) {
        expect(response.headers.get(name)).toBe(value)
      }
      for (const name of testCase.expected.absentHeaders ?? []) {
        expect(response.headers.get(name)).toBeNull()
      }
      if (testCase.expected.status >= 400) {
        expect(errorEnvelopeSchema.safeParse(body).success).toBe(true)
      }

      if (testCase.scenario === 'public-locale') {
        const data = testCase.expected.body as { data: { locale: string } }
        expect(harness.calls.publicLocales).toEqual([data.data.locale])
      }

      if (testCase.scenario.startsWith('share-')) {
        expect(harness.calls.shareStatusTokens).toEqual(['abcdefgh_1234567'])
        expect(harness.calls.listLanguages).toBe(0)
        expect(harness.audits).toEqual([])
      }

      if (testCase.scenario === 'project-save') {
        expect(harness.calls.projectUpdates).toHaveLength(testCase.expected.status === 200 ? 1 : 0)
      }

      if (testCase.scenario === 'admin-project-list') {
        expect(harness.calls.listLanguages).toBe(1)
        expect(harness.calls.adminList).toEqual({
          params: {
            page: 2,
            limit: 5,
            status: 'all',
            visibility: 'all',
            featured: 'all',
          },
          locale: 'en-US',
        })
      }

      if (testCase.scenario === 'admin-project-list-invalid-locale') {
        expect(harness.calls.listLanguages).toBe(0)
        expect(harness.calls.adminList).toBeNull()
      }

      if (testCase.scenario === 'admin-unpublish') {
        expect(harness.calls.findProjectByIdIds).toEqual([])
        expect(harness.calls.unpublishIds).toEqual([ADMIN_PROJECT_ID])
        expect(harness.audits).toHaveLength(1)
        expect(harness.audits[0]).toMatchObject({
          actorId: ADMIN_ID,
          action: 'project.unpublish',
          targetType: 'project',
          targetId: ADMIN_PROJECT_ID,
        })
        expect(harness.audits[0]?.metadata).toEqual({ name: adminProject.name })
      }

      if (testCase.scenario === 'admin-unpublish-invalid-id') {
        expect(harness.calls.findProjectByIdIds).toEqual([])
        expect(harness.calls.unpublishIds).toEqual([])
        expect(harness.audits).toEqual([])
      }
    })
  }
})
