'use client'

import { ADMIN_PERMISSIONS, hasPermission } from '@snap3d/shared'
import {
  App,
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  Row,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
} from 'antd'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AppearanceControls } from '@/components/appearance-controls'
import { applyFieldErrors } from '@/components/content-form-utils'
import { usePageActions } from '@/components/page-header'
import { useAdminPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch } from '@/lib/api'

interface MaintenanceFormValues {
  maintenanceEnabled: boolean
  maintenanceMessageZh?: string
  maintenanceMessageEn?: string
}

interface SiteSettingsView {
  maintenanceEnabled: boolean
  maintenanceMessageZh: string | null
  maintenanceMessageEn: string | null
  updatedBy: string | null
  updatedAt: string
}

export function SettingsPanel() {
  const { message } = App.useApp()
  const { messages: t, locale, themeMode } = useAdminPreferences()
  const admin = useAdminProfile()
  const canWrite = hasPermission(admin.permissions, ADMIN_PERMISSIONS.SETTINGS_WRITE)

  const [form] = Form.useForm<MaintenanceFormValues>()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await apiFetch<SiteSettingsView>('/v1/admin/site-settings')
      form.setFieldsValue({
        maintenanceEnabled: data.maintenanceEnabled === true,
        maintenanceMessageZh: data.maintenanceMessageZh ?? '',
        maintenanceMessageEn: data.maintenanceMessageEn ?? '',
      })
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.settingsMaintenanceLoadFailed)
    } finally {
      setLoading(false)
    }
  }, [form, message, t.settingsMaintenanceLoadFailed])

  useEffect(() => {
    void load()
  }, [load])

  const headerActions = useMemo(
    () =>
      canWrite ? (
        <Button type="primary" loading={saving} disabled={loading} onClick={() => form.submit()}>
          {t.save}
        </Button>
      ) : null,
    [canWrite, saving, loading, form, t.save],
  )

  usePageActions(headerActions)

  const submit = async (values: MaintenanceFormValues) => {
    if (!canWrite) return
    setSaving(true)
    try {
      const saved = await apiFetch<SiteSettingsView>('/v1/admin/site-settings', {
        method: 'PUT',
        body: JSON.stringify({
          maintenanceEnabled: values.maintenanceEnabled === true,
          maintenanceMessageZh: values.maintenanceMessageZh ?? '',
          maintenanceMessageEn: values.maintenanceMessageEn ?? '',
        }),
      })
      form.setFieldsValue({
        maintenanceEnabled: saved.maintenanceEnabled === true,
        maintenanceMessageZh: saved.maintenanceMessageZh ?? '',
        maintenanceMessageEn: saved.maintenanceMessageEn ?? '',
      })
      message.success(t.settingsMaintenanceSaved)
    } catch (caught) {
      if (caught instanceof ApiError) {
        applyFieldErrors(form, caught.fields)
        message.error(caught.message)
      } else {
        message.error(t.settingsMaintenanceSaveFailed)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ padding: 24, display: 'grid', gap: 18 }}>
      <Form
        form={form}
        layout="vertical"
        onFinish={submit}
        disabled={!canWrite}
        initialValues={{
          maintenanceEnabled: false,
          maintenanceMessageZh: '',
          maintenanceMessageEn: '',
        }}
      >
        <Spin spinning={loading}>
          <Card title={t.settingsMaintenanceTitle}>
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  label={t.settingsMaintenanceEnabled}
                  name="maintenanceEnabled"
                  valuePropName="checked"
                  extra={t.settingsMaintenanceEnabledHint}
                >
                  <Switch />
                </Form.Item>
              </Col>
            </Row>
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  label={t.settingsMaintenanceMessageZh}
                  name="maintenanceMessageZh"
                  extra={t.settingsMaintenanceMessageHint}
                >
                  <Input.TextArea
                    rows={4}
                    maxLength={500}
                    showCount
                    placeholder="站点正在维护..."
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item label={t.settingsMaintenanceMessageEn} name="maintenanceMessageEn">
                  <Input.TextArea
                    rows={4}
                    maxLength={500}
                    showCount
                    placeholder="The site is under maintenance .."
                  />
                </Form.Item>
              </Col>
            </Row>
          </Card>
        </Spin>
      </Form>

      <Card title={t.settingsAppearanceTitle}>
        <Space orientation="vertical" size={14} style={{ width: '100%' }}>
          <Typography.Text type="secondary">{t.settingsAppearanceHint}</Typography.Text>
          <AppearanceControls />
          <Space size={8} wrap>
            <Tag>{locale}</Tag>
            <Tag>{themeMode}</Tag>
          </Space>
        </Space>
      </Card>

      <Card title={t.settingsAccountTitle}>
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          <Typography.Text type="secondary">{t.settingsAccountHint}</Typography.Text>
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label={t.userEmailLabel}>{admin.email}</Descriptions.Item>
            <Descriptions.Item label={t.userUsernameLabel}>{admin.username}</Descriptions.Item>
            <Descriptions.Item label={t.userDisplayNameLabel}>
              {admin.displayName}
            </Descriptions.Item>
            <Descriptions.Item label={t.userRoleLabel}>
              {admin.roleName} ({admin.roleCode})
            </Descriptions.Item>
            <Descriptions.Item label={t.rolePermissionsLabel}>
              {admin.permissions.length}
            </Descriptions.Item>
          </Descriptions>
        </Space>
      </Card>

      <Card title={t.settingsSystemTitle}>
        <Space orientation="vertical" size={8}>
          <Typography.Text type="secondary">{t.settingsSystemHint}</Typography.Text>
          <Space size={8} wrap>
            <Tag color="blue">Admin 3000</Tag>
            <Tag color="blue">API 6037</Tag>
            <Tag color="blue">Web 3002</Tag>
          </Space>
        </Space>
      </Card>
    </div>
  )
}
