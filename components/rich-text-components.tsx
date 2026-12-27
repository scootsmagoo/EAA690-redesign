import type { ReactNode } from 'react'
import Link from 'next/link'
import type { PortableTextComponents } from '@portabletext/react'
import { safePortableTextLinkHref } from '@/lib/search-safety'

/**
 * Everything the Studio toolbars in `sanity/schemas/richText.ts` can produce. A test keeps the two
 * in step, so an editor can't pick a format that the site then drops.
 */
export const SUPPORTED_RICH_TEXT = {
  styles: ['normal', 'h2', 'h3', 'h4', 'blockquote'],
  lists: ['bullet', 'number'],
  decorators: ['strong', 'em', 'underline', 'strike-through'],
  annotations: ['link'],
} as const

type RichTextClasses = {
  normal: string
  h2: string
  h3: string
  h4: string
  blockquote: string
  bullet: string
  number: string
  listItem: string
  strong: string
  link: string
  /** Link text whose address was rejected as unsafe or malformed. */
  brokenLink: string
}

const DEFAULT_CLASSES: RichTextClasses = {
  normal: 'mb-4 leading-relaxed text-gray-700',
  h2: 'text-2xl font-bold text-eaa-blue mt-8 mb-3',
  h3: 'text-xl font-bold text-eaa-blue mt-6 mb-2',
  h4: 'text-lg font-bold text-eaa-blue mt-4 mb-2',
  blockquote: 'border-l-4 border-eaa-yellow pl-4 italic text-gray-600 my-4',
  bullet: 'list-disc pl-6 space-y-2 text-gray-700 mb-4',
  number: 'list-decimal pl-6 space-y-2 text-gray-700 mb-4',
  listItem: '',
  strong: 'font-bold',
  link: 'text-eaa-blue underline rounded-sm focus:outline-hidden focus-visible:ring-2 focus-visible:ring-eaa-blue focus-visible:ring-offset-2',
  brokenLink: 'underline decoration-gray-400',
}

type ChildrenProps = { children?: ReactNode }
type LinkProps = ChildrenProps & { value?: { href?: string } }

/**
 * PortableText component map for formatted CMS text. Pass only the classes a page styles
 * differently, plus renderers for any embedded types (images).
 */
export function richTextComponents(
  overrides: Partial<RichTextClasses> = {},
  types?: PortableTextComponents['types']
): PortableTextComponents {
  const c = { ...DEFAULT_CLASSES, ...overrides }
  return {
    ...(types ? { types } : {}),
    block: {
      normal: ({ children }: ChildrenProps) => <p className={c.normal}>{children}</p>,
      h2: ({ children }: ChildrenProps) => <h2 className={c.h2}>{children}</h2>,
      h3: ({ children }: ChildrenProps) => <h3 className={c.h3}>{children}</h3>,
      h4: ({ children }: ChildrenProps) => <h4 className={c.h4}>{children}</h4>,
      blockquote: ({ children }: ChildrenProps) => (
        <blockquote className={c.blockquote}>{children}</blockquote>
      ),
    },
    list: {
      bullet: ({ children }: ChildrenProps) => <ul className={c.bullet}>{children}</ul>,
      number: ({ children }: ChildrenProps) => <ol className={c.number}>{children}</ol>,
    },
    listItem: {
      bullet: ({ children }: ChildrenProps) => <li className={c.listItem || undefined}>{children}</li>,
      number: ({ children }: ChildrenProps) => <li className={c.listItem || undefined}>{children}</li>,
    },
    marks: {
      strong: ({ children }: ChildrenProps) => <strong className={c.strong}>{children}</strong>,
      em: ({ children }: ChildrenProps) => <em>{children}</em>,
      underline: ({ children }: ChildrenProps) => <u>{children}</u>,
      'strike-through': ({ children }: ChildrenProps) => <s>{children}</s>,
      // OWASP A03 (DOM XSS) + open redirect: hrefs come from the CMS, so only same-site paths and
      // absolute http(s) URLs become links.
      link: ({ children, value }: LinkProps) => {
        const safe = safePortableTextLinkHref(value?.href)
        if (!safe) return <span className={c.brokenLink}>{children}</span>
        if (safe.startsWith('http://') || safe.startsWith('https://')) {
          return (
            <a href={safe} className={c.link} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          )
        }
        return (
          <Link href={safe} className={c.link}>
            {children}
          </Link>
        )
      },
    },
  }
}
