/**
 * 数值字段的表达式解析（M1-3）。
 *
 * 支持整数/小数、`+ - * /`、括号、正负号与 `mm/cm/m` 单位后缀；
 * 不使用 `eval`/`Function`，非法输入返回 null，由调用方回退到旧值。
 *
 * 返回值统一为「显示单位」：裸数字按显示单位解释；
 * 带单位后缀的字面量先换成米，再除以 metersPerDisplayUnit。
 */

const UNIT_METERS: Record<string, number> = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
}

type Token =
  | { type: 'number'; value: number; unit: string | null }
  | { type: 'operator'; value: '+' | '-' | '*' | '/' }
  | { type: 'paren'; value: '(' | ')' }

export interface NumberExpressionOptions {
  /** 1 个显示单位等于多少米；默认 1（按米显示）。 */
  metersPerDisplayUnit?: number
}

export function formatNumber(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
}

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = []
  let index = 0
  while (index < input.length) {
    const char = input[index]
    if (/\s/.test(char)) {
      index += 1
      continue
    }
    if (char === '+' || char === '-' || char === '*' || char === '/') {
      tokens.push({ type: 'operator', value: char })
      index += 1
      continue
    }
    if (char === '(' || char === ')') {
      tokens.push({ type: 'paren', value: char })
      index += 1
      continue
    }
    if (/[0-9.]/.test(char)) {
      const start = index
      let dots = 0
      while (index < input.length && /[0-9.]/.test(input[index])) {
        if (input[index] === '.') dots += 1
        index += 1
      }
      const raw = input.slice(start, index)
      if (dots > 1 || raw === '.') return null
      const value = Number(raw)
      if (!Number.isFinite(value)) return null
      let unit: string | null = null
      const unitMatch = /^(mm|cm|m)/.exec(input.slice(index))
      if (unitMatch) {
        unit = unitMatch[1]
        index += unit.length
      }
      tokens.push({ type: 'number', value, unit })
      continue
    }
    return null
  }
  return tokens
}

/** 递归下降：expr := term (('+'|'-') term)*；term := unary (('*'|'/') unary)*。 */
export function parseNumberExpression(
  input: string,
  options: NumberExpressionOptions = {},
): number | null {
  const metersPerDisplayUnit =
    Number.isFinite(options.metersPerDisplayUnit) && (options.metersPerDisplayUnit ?? 0) > 0
      ? (options.metersPerDisplayUnit as number)
      : 1
  const trimmed = input.trim()
  if (!trimmed) return null
  const tokens = tokenize(trimmed)
  if (!tokens || tokens.length === 0) return null

  let cursor = 0
  const peek = () => tokens[cursor]

  const parsePrimary = (): number | null => {
    const token = peek()
    if (!token) return null
    if (token.type === 'number') {
      cursor += 1
      // 单位后缀按米换算，再折回显示单位；裸数字就是显示单位。
      if (token.unit) return (token.value * UNIT_METERS[token.unit]) / metersPerDisplayUnit
      return token.value
    }
    if (token.type === 'paren' && token.value === '(') {
      cursor += 1
      const value = parseExpression()
      const closing = peek()
      if (value === null || !closing || closing.type !== 'paren' || closing.value !== ')') {
        return null
      }
      cursor += 1
      return value
    }
    return null
  }

  const parseUnary = (): number | null => {
    const token = peek()
    if (token && token.type === 'operator' && (token.value === '+' || token.value === '-')) {
      cursor += 1
      const value = parseUnary()
      if (value === null) return null
      return token.value === '-' ? -value : value
    }
    return parsePrimary()
  }

  const parseTerm = (): number | null => {
    let value = parseUnary()
    if (value === null) return null
    while (true) {
      const token = peek()
      if (token && token.type === 'operator' && (token.value === '*' || token.value === '/')) {
        cursor += 1
        const right = parseUnary()
        if (right === null) return null
        if (token.value === '/' && right === 0) return null
        value = token.value === '*' ? value * right : value / right
        continue
      }
      break
    }
    return value
  }

  const parseExpression = (): number | null => {
    let value = parseTerm()
    if (value === null) return null
    while (true) {
      const token = peek()
      if (token && token.type === 'operator' && (token.value === '+' || token.value === '-')) {
        cursor += 1
        const right = parseTerm()
        if (right === null) return null
        value = token.value === '+' ? value + right : value - right
        continue
      }
      break
    }
    return value
  }

  const result = parseExpression()
  if (result === null || cursor !== tokens.length || !Number.isFinite(result)) return null
  return result
}
