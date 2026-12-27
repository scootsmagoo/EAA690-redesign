'use client'

import type { PortableTextBlock } from '@portabletext/types'
import { PortableText, type PortableTextComponents } from '@portabletext/react'
import { richTextComponents } from '@/components/rich-text-components'
import { urlFor } from '@/lib/sanity'

type InlineImageValue = {
  asset?: { _ref?: string }
  alt?: string
  caption?: string
  align?: 'left' | 'right' | 'center' | 'full'
  size?: 'sm' | 'md' | 'lg'
  isDecorative?: boolean
}

/**
 * Sanity asset refs follow `image-{id}-{W}x{H}-{ext}`. Parsing the dimensions
 * lets us pass intrinsic width/height to <img> so the browser reserves space
 * (avoids cumulative layout shift; supports WCAG 2.4.4 reflow).
 */
function parseAssetDimensions(ref: string | undefined): { width: number; height: number } | null {
  if (!ref) return null
  const m = /^image-[a-zA-Z0-9]+-(\d+)x(\d+)-[a-zA-Z0-9]+$/.exec(ref)
  if (!m) return null
  const w = Number.parseInt(m[1], 10)
  const h = Number.parseInt(m[2], 10)
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null
  return { width: w, height: h }
}

function inlineImageClasses(
  align: InlineImageValue['align'],
  size: InlineImageValue['size']
): string {
  const a = align ?? 'right'
  const s = size ?? 'md'

  if (a === 'full') {
    return 'block w-full my-6 clear-both'
  }
  if (a === 'center') {
    const w = s === 'lg' ? 'md:max-w-3xl' : s === 'sm' ? 'md:max-w-sm' : 'md:max-w-xl'
    return `block mx-auto my-6 clear-both ${w}`
  }
  // Cap the width rather than setting it: `md:w-1/3` loses to `md:w-auto` in the
  // generated CSS, and a cap keeps images smaller than the column from being stretched.
  const wFloat = s === 'lg' ? 'md:max-w-1/2' : s === 'sm' ? 'md:max-w-1/4' : 'md:max-w-1/3'
  if (a === 'left') {
    return `block w-full md:w-auto md:float-left md:mr-6 md:mb-3 my-4 ${wFloat}`
  }
  return `block w-full md:w-auto md:float-right md:ml-6 md:mb-3 my-4 ${wFloat}`
}

export type ProgramPortableTextVariant = 'default' | 'onDark'

const LINK_ON_DARK =
  'text-eaa-yellow underline decoration-eaa-yellow/80 rounded-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-eaa-yellow focus-visible:ring-offset-2 focus-visible:ring-offset-eaa-blue'
const LINK_ON_LIGHT =
  'text-eaa-light-blue underline rounded-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-eaa-blue focus-visible:ring-offset-2'

function buildComponents(variant: ProgramPortableTextVariant): PortableTextComponents {
  const isDark = variant === 'onDark'
  const text = isDark ? 'text-white/95' : 'text-gray-700'
  const heading = isDark ? 'text-white' : 'text-eaa-blue'

  const classes = {
    normal: `mb-4 leading-relaxed ${text}`,
    h3: `text-xl font-bold ${heading} mt-6 mb-2`,
    h4: `text-lg font-bold ${heading} mt-4 mb-2`,
    // The light variant also sits on the yellow alert and banner, where a yellow rule would vanish.
    blockquote: `border-l-4 ${isDark ? 'border-eaa-yellow' : 'border-eaa-blue/40'} pl-4 italic ${text} my-4`,
    bullet: `list-disc list-inside space-y-2 ${text} mb-4`,
    number: `list-decimal list-inside space-y-2 ${text} mb-4`,
    listItem: 'ml-1',
    link: isDark ? LINK_ON_DARK : LINK_ON_LIGHT,
    brokenLink: `underline ${isDark ? 'text-white/80' : 'decoration-gray-400'}`,
  }

  return richTextComponents(classes, {
    image: ({ value }: { value?: InlineImageValue }) => {
      if (!value?.asset?._ref) return null
      let src: string
      try {
        src = urlFor(value).width(1200).fit('max').auto('format').url()
      } catch {
        return null
      }
      const decorative = value.isDecorative === true
      // WCAG 1.1.1: decorative images carry no information — empty alt + hidden from AT.
      const alt = decorative ? '' : (value.alt ?? '').trim()
      const caption = decorative ? '' : (value.caption ?? '').trim()
      const figureClass = inlineImageClasses(value.align, value.size)
      // text-white/90 on dark surfaces clears WCAG AA at 14px; /80 was borderline.
      const captionClass = isDark ? 'text-white/90' : 'text-gray-500'
      const dims = parseAssetDimensions(value.asset?._ref)
      return (
        <figure
          className={figureClass}
          {...(decorative ? { 'aria-hidden': 'true', role: 'presentation' as const } : {})}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            className="rounded-md w-full h-auto"
            loading="lazy"
            decoding="async"
            {...(dims ? { width: dims.width, height: dims.height } : {})}
          />
          {caption ? (
            <figcaption className={`text-sm mt-1 ${captionClass}`}>{caption}</figcaption>
          ) : null}
        </figure>
      )
    },
  })
}

type Props = {
  value: PortableTextBlock[] | null | undefined
  /** Use on navy/dark chapter panels (e.g. CTA banner) so body copy is not gray-on-blue. */
  variant?: ProgramPortableTextVariant
}

export default function ProgramPortableText({ value, variant = 'default' }: Props) {
  if (!value || !Array.isArray(value) || value.length === 0) return null
  return <PortableText value={value} components={buildComponents(variant)} />
}
