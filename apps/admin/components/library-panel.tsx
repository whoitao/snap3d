'use client'

import { Tabs } from 'antd'

import { AssetPresetPanel } from '@/components/asset-preset-panel'
import { EnvironmentPanel } from '@/components/environment-panel'
import { MaterialPanel } from '@/components/material-panel'
import { useAdminPreferences } from '@/components/preferences-provider'

export function LibraryPanel() {
  const { messages: t } = useAdminPreferences()

  return (
    <Tabs
      tabBarStyle={{ padding: '0 24px', marginBottom: 0 }}
      items={[
        { key: 'assets', label: t.assetTab, children: <AssetPresetPanel /> },
        { key: 'materials', label: t.materialTab, children: <MaterialPanel /> },
        { key: 'environments', label: t.environmentTab, children: <EnvironmentPanel /> },
      ]}
    />
  )
}
