/** 注入 JSON-LD；转义 `<` 防止数据提前闭合 script。 */
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  // 数组必须拆成多个 script：顶层数组没有 `@context`，部分解析器（浏览器插件、
  // 结构化数据检查工具）会直接读 `["@context"].toLowerCase()` 并在页面上抛错。
  const items = Array.isArray(data) ? data : [data]
  return (
    <>
      {items.map((item, index) => (
        <script
          key={index}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(item).replace(/</g, '\\u003c') }}
        />
      ))}
    </>
  )
}
