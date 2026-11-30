'use client'

import type { AuditLogView, PaginatedData, RoleView, ShowcaseVisitsStats } from '@snap3d/shared'
import {
  ADMIN_PERMISSIONS,
  formatAdminMessage,
  hasPermission,
  visibleAdminPages,
} from '@snap3d/shared'
import { Button, Card, Col, Row, Space, Statistic, Tag, Typography } from 'antd'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AppIcon, type AppIconName } from '@/components/app-icon'
import { useAdminPreferences } from '@/components/preferences-provider'
import { apiFetch } from '@/lib/api'
import type { AdminUser } from '@snap3d/shared'

const HERO_GRADIENT = 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 60%, #075985 100%)'

export function DashboardPanel() {
  const { messages: t } = useAdminPreferences()
  const admin = useAdminProfile()
  const router = useRouter()

  const [users, setUsers] = useState<number | null>(null)
  const [roles, setRoles] = useState<number | null>(null)
  const [audits, setAudits] = useState<number | null>(null)
  const [showcase, setShowcase] = useState<ShowcaseVisitsStats | null>(null)

  const canReadUsers = hasPermission(admin.permissions, ADMIN_PERMISSIONS.USERS_READ)
  const canReadRoles = hasPermission(admin.permissions, ADMIN_PERMISSIONS.ROLES_READ)
  const canReadAudit = hasPermission(admin.permissions, ADMIN_PERMISSIONS.SETTINGS_READ)
  const canReadProjects = hasPermission(admin.permissions, ADMIN_PERMISSIONS.PROJECTS_READ_ALL)

  useEffect(() => {
    let active = true

    if (canReadUsers) {
      apiFetch<PaginatedData<AdminUser>>('/api/v1/admin/users?page=1&limit=1')
        .then((data) => {
          if (active) setUsers(data.pagination.total)
        })
        .catch(() => {})
    }
    if (canReadRoles) {
      apiFetch<{ items: RoleView[] }>('/api/v1/admin/roles')
        .then((data) => {
          if (active) setRoles(data.items.length)
        })
        .catch(() => {})
    }
    if (canReadAudit) {
      apiFetch<PaginatedData<AuditLogView>>('/api/v1/admin/audit-logs?page=1&limit=1')
        .then((data) => {
          if (active) setAudits(data.pagination.total)
        })
        .catch(() => {})
    }
    if (canReadProjects) {
      apiFetch<ShowcaseVisitsStats>('/api/v1/admin/stats/showcase')
        .then((data) => {
          if (active) setShowcase(data)
        })
        .catch(() => {})
    }

    return () => {
      active = false
    }
  }, [canReadUsers, canReadRoles, canReadAudit, canReadProjects])

  const quickLinks = useMemo(
    () => visibleAdminPages(admin.permissions).filter((page) => page.key !== 'dashboard'),
    [admin.permissions],
  )

  const stat = (value: number | null) => (value === null ? '—' : value)

  return (
    <div style={{ padding: 24, display: 'grid', gap: 18 }}>
      <Card
        styles={{ body: { padding: 28 } }}
        style={{
          background: HERO_GRADIENT,
          border: 'none',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <div
          style={{
            position: 'absolute',
            width: 260,
            height: 260,
            borderRadius: '50%',
            right: -70,
            top: -110,
            background: 'rgba(255,255,255,.16)',
          }}
        />
        <Space orientation="vertical" size={10} style={{ position: 'relative' }}>
          <Tag color="cyan" style={{ width: 'fit-content', marginInlineEnd: 0 }}>
            {t.foundationBadge}
          </Tag>
          <Typography.Title level={2} style={{ color: '#fff', margin: 0 }}>
            {formatAdminMessage(t.dashboardWelcome, { name: admin.displayName })}
          </Typography.Title>
          <Typography.Paragraph style={{ color: 'rgba(255,255,255,.82)', margin: 0 }}>
            {t.dashboardSubtitle}
          </Typography.Paragraph>
          <Space size={8} wrap>
            <Tag style={{ marginInlineEnd: 0 }}>{admin.roleName}</Tag>
            <Tag style={{ marginInlineEnd: 0 }}>{admin.email}</Tag>
          </Space>
        </Space>
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} xl={6}>
          <Card>
            <Statistic
              title={t.dashboardUsersStat}
              value={stat(users)}
              prefix={<AppIcon name="users" />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card>
            <Statistic
              title={t.dashboardRolesStat}
              value={stat(roles)}
              prefix={<AppIcon name="shield" />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card>
            <Statistic
              title={t.dashboardAuditStat}
              value={stat(audits)}
              prefix={<AppIcon name="scroll" />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card>
            <Statistic
              title={t.dashboardPermissionCount}
              value={admin.permissions.length}
              prefix={<AppIcon name="key" />}
            />
          </Card>
        </Col>
      </Row>

      {canReadProjects && (
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={12} xl={6}>
            <Card>
              <Statistic
                title={t.dashboardShowcaseViews}
                value={showcase?.total}
                prefix={<AppIcon name="global" />}
              />
            </Card>
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <Card>
              <Statistic title={t.dashboardShowcase7d} value={showcase?.day7} />
            </Card>
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <Card>
              <Statistic title={t.dashboardShowcase30d} value={showcase?.day30} />
            </Card>
          </Col>
          <Col xs={24} sm={12} xl={6}>
            <Card>
              <Statistic
                title={t.dashboardShowcaseShares}
                value={showcase?.shareOpenCount}
                prefix={<AppIcon name="link" />}
              />
            </Card>
          </Col>
        </Row>
      )}

      <Card title={t.dashboardQuickLinks}>
        {quickLinks.length === 0 ? (
          <Typography.Text type="secondary">{t.dashboardNoAccess}</Typography.Text>
        ) : (
          <Space size={10} wrap>
            {quickLinks.map((page) => (
              <Button
                key={page.key}
                icon={<AppIcon name={page.icon as AppIconName} />}
                onClick={() => router.push(page.route)}
              >
                {t[page.titleKey]}
              </Button>
            ))}
          </Space>
        )}
      </Card>
    </div>
  )
}
