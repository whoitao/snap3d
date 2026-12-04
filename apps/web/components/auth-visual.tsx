/** 登录页左侧品牌动画：可旋转的立体 Logo 方块 + Snap3D 逐字描边填充。 */
const LETTERS = ['S', 'n', 'a', 'p', '3', 'D'] as const
const CELL_WIDTH = 84
const FIRST_CENTER = 50

export function AuthVisual() {
  return (
    <div className="auth-visual" aria-hidden="true">
      <div className="auth-mark">
        <div className="auth-logo">
          <div className="auth-logo-cube">
            {['front', 'back', 'right', 'left', 'top', 'bottom'].map((face) => (
              <span key={face} className={`auth-cube-face is-${face}`} />
            ))}
          </div>
        </div>

        <svg className="auth-word" viewBox="0 0 520 128" role="presentation">
          <g transform="skewX(-6)">
            {LETTERS.map((letter, index) => (
              <text
                key={letter}
                className="auth-letter"
                x={FIRST_CENTER + index * CELL_WIDTH}
                y={100}
                textAnchor="middle"
                style={{ animationDelay: `${(index * 0.24).toFixed(2)}s` }}
              >
                {letter}
              </text>
            ))}
          </g>
        </svg>
      </div>
    </div>
  )
}
