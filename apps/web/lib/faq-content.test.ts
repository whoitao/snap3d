import { WEB_LOCALES } from '@snap3d/shared'
import { describe, expect, it } from 'vitest'

import { buildFaqLd, getFaqContent } from './faq-content'

describe('faq content', () => {
  it('covers every web locale with complete item sets', () => {
    const en = getFaqContent('en-US')
    expect(en.items.length).toBeGreaterThanOrEqual(19)
    for (const locale of WEB_LOCALES) {
      const content = getFaqContent(locale)
      expect(content.items).toHaveLength(en.items.length)
      expect(content.pageIntro.length).toBeGreaterThan(10)
      const questions = new Set(content.items.map((item) => item.question))
      expect(questions.size).toBe(content.items.length)
      for (const item of content.items) {
        expect(item.question.length).toBeGreaterThan(3)
        expect(item.answer.length).toBeGreaterThan(30)
      }
      const linked = content.items.filter((item) => item.link)
      expect(linked).toHaveLength(1)
      expect(linked[0].answer.split(linked[0].link!.text)).toHaveLength(2)
    }
    expect(getFaqContent('fr-FR')).not.toBe(en)
    expect(getFaqContent('zh-TW')).not.toBe(getFaqContent('zh-CN'))
  })

  it('falls back only for unknown locales', () => {
    expect(getFaqContent('zh-HK')).toBe(getFaqContent('zh-TW'))
    expect(getFaqContent('xx-XX')).toBe(getFaqContent('en-US'))
  })

  it('builds FAQPage json-ld from the same items', () => {
    const faq = getFaqContent('en-US')
    const ld = buildFaqLd('https://www.snap3d.top/faq', 'en-US', faq.items)
    expect(ld['@type']).toBe('FAQPage')
    expect(ld.mainEntity).toHaveLength(faq.items.length)
    for (const entity of ld.mainEntity) {
      expect(entity['@type']).toBe('Question')
      expect(entity.acceptedAnswer['@type']).toBe('Answer')
      expect(entity.acceptedAnswer.text.length).toBeGreaterThan(0)
    }
  })
})
