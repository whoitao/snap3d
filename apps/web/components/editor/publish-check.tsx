'use client'

import type { SceneBudgetViolation } from '@snap3d/shared'
import type { SceneBudgetResult } from '@snap3d/scene'

import { useWebPreferences } from '@/components/preferences-provider'

interface PublishCheckProps {
  result: SceneBudgetResult | null
  onLocateNode?: (id: string) => void
}

/**
 * 发布前体检面板：按项列出超限指标与相关节点。
 * 只展示 computeSceneBudget 的结果，具体拦截仍以发布接口的 422 为准。
 */
export function PublishCheck({ result, onLocateNode }: PublishCheckProps) {
  const { messages, locale } = useWebPreferences()

  if (!result || result.ok) return null

  const nodeNames = new Map(result.breakdown.map((node) => [node.id, node.name]))
  const formatNumber = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)
  const formatValue = (metric: SceneBudgetViolation['metric'], value: number | string) => {
    if (typeof value === 'string') return value
    if (metric === 'bytes') return `${(value / 1_000_000).toFixed(1)} MB`
    return formatNumber(value)
  }

  const labels: Record<SceneBudgetViolation['metric'], string> = {
    nodes: messages.editorCheckMetricNodes,
    triangles: messages.editorCheckMetricTriangles,
    shadowLights: messages.editorCheckMetricShadowLights,
    bytes: messages.editorCheckMetricBytes,
    unknownGeometry: messages.editorCheckMetricUnknownGeometry,
  }

  return (
    <section className="publish-check" aria-live="polite">
      <strong>{messages.editorCheckTitle}</strong>
      <p className="muted">{messages.editorCheckBlocked}</p>
      <ul className="publish-check-list">
        {result.violations.map((violation) => (
          <li key={violation.metric} className="publish-check-item">
            <div className="publish-check-row">
              <span>{labels[violation.metric]}</span>
              <span className="publish-check-value">
                {formatValue(violation.metric, violation.value)}
                {violation.limit !== null
                  ? ` / ${formatValue(violation.metric, violation.limit)}`
                  : ''}
              </span>
            </div>
            {violation.nodeIds.length > 0 && (
              <div className="publish-check-nodes">
                {violation.nodeIds.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="publish-check-node"
                    disabled={!onLocateNode}
                    onClick={() => onLocateNode?.(id)}
                    title={messages.editorCheckLocate}
                  >
                    {nodeNames.get(id) || id}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
