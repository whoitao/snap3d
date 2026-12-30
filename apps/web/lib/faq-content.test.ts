import { describe, expect, it } from 'vitest'

import { buildFaqLd, getFaqContent } from './faq-content'

describe('faq content', () => {
  it('keeps en and zh item sets aligned', () => {
    const en = getFaqContent('en-US')
    const zh = getFaqContent('zh-CN')
    expect(en.items).toHaveLength(zh.items.length)
    expect(en.items.length).toBeGreaterThanOrEqual(20)
    for (const content of [en, zh]) {
      const questions = new Set(content.items.map((item) => item.question))
      expect(questions.size).toBe(content.items.length)
      for (const item of content.items) {
        expect(item.question.length).toBeGreaterThan(3)
        expect(item.answer.length).toBeGreaterThan(30)
      }
    }
  })

  it('falls back by language family only', () => {
    expect(getFaqContent('zh-TW')).toBe(getFaqContent('zh-CN'))
    expect(getFaqContent('fr-FR')).toBe(getFaqContent('en-US'))
    expect(getFaqContent('ja-JP')).toBe(getFaqContent('en-US'))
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
