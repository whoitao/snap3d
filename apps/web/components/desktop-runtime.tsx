'use client'

import { useEffect } from 'react'

import { getDesktopBridge, reportWebBuild } from '@/lib/desktop-bridge'

/** 桌面壳就绪信号：页面脚本挂载后取消启动看门狗，断网时由壳展示错误页。 */
export function DesktopRuntime() {
  useEffect(() => {
    void getDesktopBridge()?.ready()
    reportWebBuild(process.env.NEXT_PUBLIC_S3D_WEB_BUILD ?? 'dev')
  }, [])

  return null
}
