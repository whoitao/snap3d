'use client'

import type {
  TranslationEntityType,
  TranslationEntryView,
  TranslationMatrixView,
} from '@snap3d/shared'
import { App, Button, Drawer, Input, Space, Tabs, Tag, Typography } from 'antd'
import { useCallback, useEffect, useState } from 'react'

import { useAdminPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch } from '@/lib/api'

const ENTITY_PATHS: Record<TranslationEntityType, string> = {
  project_type: 'project-types',
  asset_preset: 'library/assets',
  material: 'library/materials',
  environment: 'library/environments',
  light: 'library/lights',
  scene_template: 'scene-templates',
}

interface Draft {
  name: string
  description: string
}

interface TranslationMatrixEditorProps {
  entity: TranslationEntityType
  entityId: string | null
  canWrite: boolean
}

/** 多语言翻译编辑器：语言以水平 Tab 展示，默认语言必填且不可删除。 */
export function TranslationMatrixEditor({
  entity,
  entityId,
  canWrite,
}: TranslationMatrixEditorProps) {
  const { message, modal } = App.useApp()
  const { messages: t } = useAdminPreferences()
  const [matrix, setMatrix] = useState<TranslationMatrixView | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [loading, setLoading] = useState(false)
  const [savingLocale, setSavingLocale] = useState<string | null>(null)

  const basePath = `/v1/admin/${ENTITY_PATHS[entity]}`

  const load = useCallback(async () => {
    if (!entityId) {
      setMatrix(null)
      return
    }
    setLoading(true)
    try {
      const data = await apiFetch<TranslationMatrixView>(`${basePath}/${entityId}/translations`)
      setMatrix(data)
      setDrafts(
        Object.fromEntries(
          data.items.map((item) => [
            item.locale,
            { name: item.name ?? '', description: item.description ?? '' },
          ]),
        ),
      )
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.translationLoadFailed)
    } finally {
      setLoading(false)
    }
  }, [basePath, entityId, message, t.translationLoadFailed])

  useEffect(() => {
    void load()
  }, [load])

  const updateDraft = (locale: string, patch: Partial<Draft>) => {
    setDrafts((current) => ({
      ...current,
      [locale]: { ...(current[locale] ?? { name: '', description: '' }), ...patch },
    }))
  }

  const save = async (item: TranslationEntryView) => {
    const draft = drafts[item.locale] ?? { name: '', description: '' }
    if (!draft.name.trim()) {
      message.error(t.translationNameRequired)
      return
    }

    setSavingLocale(item.locale)
    try {
      await apiFetch(`${basePath}/${entityId}/translations/${encodeURIComponent(item.locale)}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: draft.name.trim(),
          description: draft.description.trim() ? draft.description.trim() : null,
        }),
      })
      message.success(t.translationSaved)
      await load()
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.requestFailed)
    } finally {
      setSavingLocale(null)
    }
  }

  const remove = async (item: TranslationEntryView) => {
    setSavingLocale(item.locale)
    try {
      await apiFetch(`${basePath}/${entityId}/translations/${encodeURIComponent(item.locale)}`, {
        method: 'DELETE',
      })
      message.success(t.translationDeleted)
      await load()
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 409) {
        message.error(t.translationDefaultLocked)
      } else {
        message.error(caught instanceof ApiError ? caught.message : t.requestFailed)
      }
    } finally {
      setSavingLocale(null)
    }
  }

  const confirmRemove = (item: TranslationEntryView) => {
    modal.confirm({
      title: t.translationDeleteLocale,
      content: `${item.nativeName} (${item.locale})`,
      okText: t.delete,
      okButtonProps: { danger: true },
      cancelText: t.cancel,
      onOk: () => remove(item),
    })
  }

  if (!entityId) {
    return <Typography.Text type="secondary">{t.translationCreateHint}</Typography.Text>
  }

  if (loading && !matrix) {
    return <Typography.Text type="secondary">…</Typography.Text>
  }

  const enabledItems = matrix?.items.filter((item) => item.isEnabled) ?? []
  const translatedCount = enabledItems.filter((item) => item.translated).length

  return (
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      <Typography.Text type="secondary">
        {t.translationCoverage}: {translatedCount}/{enabledItems.length}
      </Typography.Text>
      <Tabs
        items={
          matrix?.items.map((item) => ({
            key: item.locale,
            label: (
              <Space size={4}>
                <span>{item.nativeName}</span>
                {item.isDefault && <Tag color="blue">{t.translationDefault}</Tag>}
                {!item.translated && <Tag color="warning">{t.translationMissing}</Tag>}
              </Space>
            ),
            children: (
              <Space orientation="vertical" size={12} style={{ width: '100%' }}>
                <div>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {t.translationNameLabel}
                  </Typography.Text>
                  <Input
                    value={drafts[item.locale]?.name ?? ''}
                    maxLength={120}
                    disabled={!canWrite}
                    onChange={(event) => updateDraft(item.locale, { name: event.target.value })}
                  />
                </div>
                <div>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {t.translationDescriptionLabel}
                  </Typography.Text>
                  <Input.TextArea
                    value={drafts[item.locale]?.description ?? ''}
                    maxLength={2000}
                    autoSize={{ minRows: 3, maxRows: 8 }}
                    disabled={!canWrite}
                    onChange={(event) =>
                      updateDraft(item.locale, { description: event.target.value })
                    }
                  />
                </div>
                <Space>
                  <Button
                    type="primary"
                    loading={savingLocale === item.locale}
                    disabled={!canWrite}
                    onClick={() => void save(item)}
                  >
                    {t.translationSaveLocale}
                  </Button>
                  {!item.isDefault && item.translated && (
                    <Button
                      danger
                      loading={savingLocale === item.locale}
                      disabled={!canWrite}
                      onClick={() => confirmRemove(item)}
                    >
                      {t.translationDeleteLocale}
                    </Button>
                  )}
                  {!item.isEnabled && <Tag>{t.translationDisabled}</Tag>}
                </Space>
              </Space>
            ),
          })) ?? []
        }
      />
    </Space>
  )
}

interface ContentTranslationDrawerProps {
  open: boolean
  entity: TranslationEntityType
  entityId: string | null
  entityLabel: string
  canWrite: boolean
  onClose: () => void
}

/** 独立翻译抽屉：供未合并翻译 Tab 的模块使用。 */
export function ContentTranslationDrawer({
  open,
  entity,
  entityId,
  entityLabel,
  canWrite,
  onClose,
}: ContentTranslationDrawerProps) {
  const { messages: t } = useAdminPreferences()

  return (
    <Drawer
      title={`${t.translationDrawerTitle} · ${entityLabel}`}
      open={open}
      size={640}
      onClose={onClose}
      destroyOnHidden
    >
      <TranslationMatrixEditor entity={entity} entityId={entityId} canWrite={canWrite} />
    </Drawer>
  )
}
