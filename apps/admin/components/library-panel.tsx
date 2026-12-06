'use client'

import { Tabs } from 'antd'
import { useCallback, useMemo, useState, type ReactNode } from 'react'

import { AssetModelPanel } from '@/components/asset-model-panel'
import { AssetPresetPanel } from '@/components/asset-preset-panel'
import { EnvironmentPanel } from '@/components/environment-panel'
import { LightPanel } from '@/components/light-panel'
import { MaterialPanel } from '@/components/material-panel'
import { SceneTemplatePanel } from '@/components/scene-template-panel'
import { ThumbnailCoverageStrip } from '@/components/thumbnail-coverage'
import { useHeaderNav, usePageActions } from '@/components/page-header'
import { useAdminPreferences } from '@/components/preferences-provider'

type LibraryTabKey = 'assets' | 'models' | 'templates' | 'materials' | 'environments' | 'lights'

export function LibraryPanel() {
  const { messages: t } = useAdminPreferences()
  const [activeKey, setActiveKey] = useState<LibraryTabKey>('assets')
  const [tabActions, setTabActions] = useState<Partial<Record<LibraryTabKey, ReactNode>>>({})

  const registerTabAction = useCallback((key: string, node: ReactNode) => {
    setTabActions((current) =>
      current[key as LibraryTabKey] === node ? current : { ...current, [key]: node },
    )
  }, [])

  const tabs = useMemo(
    () => [
      { key: 'assets' as const, label: t.assetTab },
      { key: 'models' as const, label: t.assetModelTab },
      { key: 'templates' as const, label: t.sceneTemplateTab },
      { key: 'materials' as const, label: t.materialTab },
      { key: 'environments' as const, label: t.environmentTab },
      { key: 'lights' as const, label: t.lightTab },
    ],
    [t.assetTab, t.assetModelTab, t.sceneTemplateTab, t.materialTab, t.environmentTab, t.lightTab],
  )

  // 页签栏上提到顶部页头，列表上方不再占一行；「新增」按钮走页头右侧。
  const nav = useMemo(
    () => (
      <div className="oc-header-tabs" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeKey === tab.key}
            className="oc-header-tabs__tab"
            onClick={() => setActiveKey(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>
    ),
    [activeKey, tabs],
  )

  useHeaderNav(nav)
  usePageActions(tabActions[activeKey])

  return (
    <>
      <ThumbnailCoverageStrip />
      <Tabs
        activeKey={activeKey}
        onChange={(key) => setActiveKey(key as LibraryTabKey)}
        renderTabBar={() => <div style={{ display: 'none' }} />}
        items={[
          {
            key: 'assets',
            label: t.assetTab,
            children: <AssetPresetPanel registerTabAction={registerTabAction} />,
          },
          {
            key: 'models',
            label: t.assetModelTab,
            children: <AssetModelPanel registerTabAction={registerTabAction} />,
          },
          {
            key: 'templates',
            label: t.sceneTemplateTab,
            children: <SceneTemplatePanel registerTabAction={registerTabAction} />,
          },
          {
            key: 'materials',
            label: t.materialTab,
            children: <MaterialPanel registerTabAction={registerTabAction} />,
          },
          {
            key: 'environments',
            label: t.environmentTab,
            children: <EnvironmentPanel registerTabAction={registerTabAction} />,
          },
          {
            key: 'lights',
            label: t.lightTab,
            children: <LightPanel registerTabAction={registerTabAction} />,
          },
        ]}
      />
    </>
  )
}
