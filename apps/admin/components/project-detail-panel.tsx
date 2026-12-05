'use client'

import type { AdminProjectView } from '@snap3d/shared'
import { Alert, Button, Card, Descriptions, Space, Spin, Tag, Typography } from 'antd'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

import { useAdminPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch } from '@/lib/api'

const STATUS_COLORS: Record<AdminProjectView['status'], string> = {
  draft: 'default',
  published: 'green',
  archived: 'red',
}

const VISIBILITY_COLORS: Record<AdminProjectView['visibility'], string> = {
  private: 'default',
  unlisted: 'orange',
  public: 'blue',
}

export function ProjectDetailPanel() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const { messages: t, locale } = useAdminPreferences()
  const [project, setProject] = useState<AdminProjectView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    apiFetch<AdminProjectView>(`/v1/admin/projects/${params.id}`)
      .then((data) => {
        if (active) setProject(data)
      })
      .catch((caught) => {
        if (active) {
          setError(caught instanceof ApiError ? caught.message : t.requestFailed)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [params.id, t.requestFailed])

  const statusLabel = {
    draft: t.projectStatusDraft,
    published: t.projectStatusPublished,
    archived: t.projectStatusArchived,
  }
  const visibilityLabel = {
    private: t.projectVisibilityPrivate,
    unlisted: t.projectVisibilityUnlisted,
    public: t.projectVisibilityPublic,
  }

  return (
    <div style={{ padding: 24 }}>
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        <Button onClick={() => router.push('/projects')}>{t.navProjects}</Button>
        {error ? <Alert type="error" showIcon message={error} /> : null}
        {loading ? <Spin /> : null}
        {project ? (
          <Card title={project.name}>
            <Descriptions
              bordered
              size="small"
              column={2}
              items={[
                { key: 'id', label: 'ID', children: project.id },
                { key: 'slug', label: t.projectSlugLabel, children: project.slug ?? '—' },
                { key: 'type', label: t.projectTypeLabel, children: project.projectTypeName },
                {
                  key: 'status',
                  label: t.status,
                  children: (
                    <Tag color={STATUS_COLORS[project.status]}>{statusLabel[project.status]}</Tag>
                  ),
                },
                {
                  key: 'visibility',
                  label: t.projectVisibilityLabel,
                  children: (
                    <Tag color={VISIBILITY_COLORS[project.visibility]}>
                      {visibilityLabel[project.visibility]}
                    </Tag>
                  ),
                },
                { key: 'revision', label: t.projectRevisionLabel, children: project.revision },
                {
                  key: 'owner',
                  label: t.projectOwnerLabel,
                  children: (
                    <Space orientation="vertical" size={0}>
                      <Typography.Text>{project.ownerDisplayName}</Typography.Text>
                      <Typography.Text type="secondary">{project.ownerEmail}</Typography.Text>
                    </Space>
                  ),
                },
                {
                  key: 'featured',
                  label: t.featuredLabel,
                  children: project.featured ? t.featuredYes : t.featuredNo,
                },
                {
                  key: 'publishedAt',
                  label: t.projectPublishedAt,
                  children: project.publishedAt
                    ? new Date(project.publishedAt).toLocaleString(locale)
                    : '—',
                },
                {
                  key: 'updatedAt',
                  label: t.projectUpdatedAt,
                  children: new Date(project.updatedAt).toLocaleString(locale),
                },
              ]}
            />
          </Card>
        ) : null}
      </Space>
    </div>
  )
}
