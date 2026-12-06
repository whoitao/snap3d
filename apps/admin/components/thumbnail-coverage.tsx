'use client'

import type { ThumbnailCoverage, ThumbnailEntityType } from '@snap3d/shared'
import { Tag, Tooltip, Typography } from 'antd'
import { useEffect, useState } from 'react'

import { useAdminPreferences } from '@/components/preferences-provider'
import { apiFetch } from '@/lib/api'

/** C1.6：素材库顶部缩略图覆盖条；数字与 /v1/admin/library/coverage 的 SQL 统计一致。 */
export function ThumbnailCoverageStrip() {
  const { messages: t } = useAdminPreferences()
  const [coverage, setCoverage] = useState<ThumbnailCoverage | null>(null)

  useEffect(() => {
    let active = true
    apiFetch<ThumbnailCoverage>('/v1/admin/library/coverage')
      .then((data) => {
        if (active) setCoverage(data)
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [])

  if (!coverage) return null

  const labels: Record<ThumbnailEntityType, string> = {
    asset: t.assetTab,
    material: t.materialTab,
    environment: t.environmentTab,
    light: t.lightTab,
    template: t.sceneTemplateTab,
    project_type: t.navProjectTypes,
  }

  return (
    <div
      className="oc-thumb-coverage"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 8,
        padding: '6px 0 10px',
      }}
    >
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {t.thumbnailCoverageTitle}
      </Typography.Text>
      {coverage.items.map((item) => {
        const complete = item.missing === 0
        return (
          <Tooltip
            key={item.entityType}
            title={`${item.withThumb}/${item.total}${item.failed > 0 ? ` · failed ${item.failed}` : ''}`}
          >
            <Tag color={complete ? 'success' : item.missing > 0 ? 'warning' : 'default'}>
              {labels[item.entityType]} {item.withThumb}/{item.total}
              {complete ? '' : ` · ${t.thumbnailMissingLabel} ${item.missing}`}
            </Tag>
          </Tooltip>
        )
      })}
    </div>
  )
}
