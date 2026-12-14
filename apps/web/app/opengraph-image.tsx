import { ImageResponse } from 'next/og'

export const alt = 'Snap3D — browser-based 3D modeling and scene building'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

/** 默认社交分享图；具体页面可用 page.tsx 的 openGraph.images 覆盖。 */
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '72px 80px',
        background: 'linear-gradient(135deg, #0b1220 0%, #13233d 55%, #1b3558 100%)',
        color: '#f5f8ff',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: 14,
            background: '#3b82f6',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 30,
            fontWeight: 700,
          }}
        >
          3D
        </div>
        <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: -0.5 }}>Snap3D</div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            fontSize: 72,
            fontWeight: 700,
            lineHeight: 1.05,
            letterSpacing: -2,
            maxWidth: 900,
          }}
        >
          Build 3D scenes in your browser
        </div>
        <div style={{ marginTop: 26, fontSize: 30, color: '#b8c7e0', maxWidth: 900 }}>
          Parametric parts, PBR materials, walkthroughs, and GLB export — no installation.
        </div>
      </div>

      <div style={{ display: 'flex', fontSize: 24, color: '#8fa6c8' }}>
        snap3d.top · Lightweight 3D modeling
      </div>
    </div>,
    size,
  )
}
