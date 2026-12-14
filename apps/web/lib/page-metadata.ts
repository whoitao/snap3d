import type { Metadata } from 'next'

import { buildPageAlternates, toOgLocale } from './locale-routing'
import { DEFAULT_OG_IMAGE, SITE_NAME } from './site'

interface PageMetadataInput {
  title: string
  description: string
  locale: string
  localeExplicit: boolean
  path: string
  type?: 'website' | 'article'
  images?: { url: string; alt: string; width?: number; height?: number }[]
  robots?: Metadata['robots']
}

/** 公开页统一生成 canonical、hreflang 与 OG/Twitter。 */
export function buildPageMetadata(input: PageMetadataInput): Metadata {
  const alternates = buildPageAlternates(input.locale, input.localeExplicit, input.path)
  const images = input.images ?? [DEFAULT_OG_IMAGE]

  return {
    title: input.title,
    description: input.description,
    alternates,
    robots: input.robots,
    openGraph: {
      type: input.type ?? 'website',
      url: alternates.canonical,
      siteName: SITE_NAME,
      title: input.title,
      description: input.description,
      locale: toOgLocale(input.locale),
      images,
    },
    twitter: {
      card: 'summary_large_image',
      title: input.title,
      description: input.description,
      images: images.map((image) => image.url),
    },
  }
}
