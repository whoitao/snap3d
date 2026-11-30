// 操作列统一固定在表格最右侧；内边距由 globals.css 的 .oc-actions-column 补 24px，
// 与首列 padding-inline-start 对称。width 不写死像素，让 auto 布局按按钮组 min-content 收紧。
const ACTIONS_COLUMN_WIDTH = 1

export const FIXED_ACTIONS_COLUMN = {
  fixed: 'right' as const,
  align: 'right' as const,
  width: ACTIONS_COLUMN_WIDTH,
  className: 'oc-actions-column',
}

// 横向按内容实际宽度铺开，仅当内容超出容器时出现横向滚动条。
export const TABLE_SCROLL_X = 'max-content' as const
