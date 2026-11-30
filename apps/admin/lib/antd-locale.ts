import { resolveAdminLocale, type Locale } from '@snap3d/shared'
import enUS from 'antd/locale/en_US'
import zhCN from 'antd/locale/zh_CN'

type AntdLocale = typeof zhCN

/** antd 内置组件的文案跟随后台界面语言。 */
const ANTD_LOCALES: Record<Locale, AntdLocale> = {
  'zh-CN': zhCN,
  'en-US': enUS,
}

export function antdLocaleFor(locale?: string | null): AntdLocale {
  return ANTD_LOCALES[resolveAdminLocale(locale)]
}
