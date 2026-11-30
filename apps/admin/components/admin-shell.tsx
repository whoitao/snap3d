'use client'

import {
  findAdminPage,
  formatAdminMessage,
  hasPermission,
  visibleAdminPages,
  type SessionUser,
} from '@snap3d/shared'
import { Breadcrumb, Button, Layout, Menu, theme as antdTheme } from 'antd'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'

import { AccountMenu } from '@/components/account-menu'
import { AppIcon, type AppIconName } from '@/components/app-icon'
import { AdminPageHeaderContext } from '@/components/page-header'
import { useAdminPreferences } from '@/components/preferences-provider'

const { Sider, Content } = Layout

export function AdminShell({ admin, children }: { admin: SessionUser; children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { messages: t } = useAdminPreferences()
  const [collapsed, setCollapsed] = useState(false)
  const [headerActions, setHeaderActions] = useState<ReactNode>(null)
  const {
    token: { colorBgContainer, colorBorderSecondary, colorTextSecondary },
  } = antdTheme.useToken()

  const headerContext = useMemo(() => ({ setActions: setHeaderActions }), [])

  // 路由切换先清空注入的操作按钮，避免上一页的按钮残留。
  useLayoutEffect(() => {
    setHeaderActions(null)
  }, [pathname])

  // 导航按当前账号权限过滤：无权限的模块不出现在菜单里。
  const navPages = useMemo(() => visibleAdminPages(admin.permissions), [admin.permissions])

  const activePage = findAdminPage(pathname)

  // 无权限直达时退回概览；菜单本身已按权限过滤，这里兜底手输 URL。
  useEffect(() => {
    if (activePage && !hasPermission(admin.permissions, activePage.permission)) {
      router.replace('/dashboard')
    }
  }, [activePage, admin.permissions, router])

  const title = activePage ? t[activePage.titleKey] : t.adminTitle

  const navItems = useMemo(
    () =>
      navPages.map((page) => ({
        key: page.route,
        icon: <AppIcon name={page.icon as AppIconName} />,
        label: t[page.titleKey],
      })),
    [navPages, t],
  )

  const breadcrumbItems =
    activePage && activePage.key !== 'dashboard'
      ? [{ title: <Link href="/dashboard">{t.navDashboard}</Link> }, { title }]
      : [{ title: t.navDashboard }]

  return (
    <Layout style={{ height: '100vh', overflow: 'hidden' }}>
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        width={232}
        breakpoint="lg"
        trigger={null}
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          background: colorBgContainer,
          borderRight: `1px solid ${colorBorderSecondary}`,
        }}
      >
        <div
          style={{
            height: 56,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '0 20px',
            borderBottom: `1px solid ${colorBorderSecondary}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span
              style={{
                width: 28,
                height: 28,
                borderRadius: 9,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                fontWeight: 700,
                fontSize: 15,
                background: 'linear-gradient(135deg, #38bdf8, #0284c7)',
                flex: '0 0 auto',
              }}
            >
              S
            </span>
            {!collapsed && (
              <span style={{ lineHeight: 1.15, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>Snap3D</span>
                <span style={{ display: 'block', fontSize: 10, color: colorTextSecondary }}>
                  Admin
                </span>
              </span>
            )}
          </div>
          <Button
            type="text"
            aria-label={collapsed ? t.expandNav : t.collapseNav}
            icon={<AppIcon name={collapsed ? 'unfold' : 'fold'} />}
            onClick={() => setCollapsed(!collapsed)}
            style={{ width: 32, height: 32 }}
          />
        </div>

        <Menu
          mode="inline"
          selectedKeys={activePage ? [activePage.route] : []}
          items={navItems}
          onClick={({ key }) => {
            if (typeof key === 'string' && key.startsWith('/') && key !== pathname) {
              router.push(key)
            }
          }}
          style={{
            borderInlineEnd: 'none',
            padding: 8,
            paddingBottom: 88,
            flex: 1,
            overflow: 'auto',
          }}
        />

        <div
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            padding: 12,
            display: 'grid',
            gap: 4,
            borderTop: `1px solid ${colorBorderSecondary}`,
            background: colorBgContainer,
          }}
        >
          <AccountMenu admin={admin} collapsed={collapsed} />
        </div>
      </Sider>

      <Layout style={{ height: '100vh', minWidth: 0 }}>
        <div
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 10,
            height: 56,
            flexShrink: 0,
            background: colorBgContainer,
            borderBottom: `1px solid ${colorBorderSecondary}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 24px',
            gap: 16,
          }}
        >
          <Breadcrumb items={breadcrumbItems} style={{ minWidth: 0 }} />

          <div
            style={{
              flex: 1,
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'center',
              gap: 12,
              minWidth: 0,
            }}
          >
            {headerActions}
            {headerActions ? null : (
              <span style={{ fontSize: 12, color: colorTextSecondary }}>
                {formatAdminMessage(t.adminRoleLabel, { role: admin.roleName })}
              </span>
            )}
          </div>
        </div>

        <Content style={{ padding: 0, overflow: 'auto', minHeight: 0 }}>
          <AdminPageHeaderContext.Provider value={headerContext}>
            {children}
          </AdminPageHeaderContext.Provider>
        </Content>
      </Layout>
    </Layout>
  )
}
