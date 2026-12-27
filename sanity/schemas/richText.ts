// Shared formatting toolbars for the Studio's text editors.
//
//   pageText     long-form body copy: Heading 2–4, quote, lists, all text styles, links
//   sectionText  the same without Heading 2, for text that already sits under one
//   shortText    summaries, intros and bios: text styles and links only
//   cardText     like shortText without links, for cards that are one big link themselves
//
// Heading 1 is never offered: every page's title is its Heading 1 (WCAG 1.3.1).
// Anything added here also needs a renderer in components/rich-text-components.tsx.
import { plainToRichText, richTextToPlain } from '@/lib/rich-text'
import { safePortableTextLinkHref } from '@/lib/search-safety'

const decorators = [
  { title: 'Bold', value: 'strong' },
  { title: 'Italic', value: 'em' },
  { title: 'Underline', value: 'underline' },
  { title: 'Strikethrough', value: 'strike-through' },
]

const link = {
  name: 'link',
  type: 'object',
  title: 'Link',
  fields: [
    {
      name: 'href',
      type: 'string',
      title: 'URL or path',
      description: 'https://… for other websites, or a path on this site like /programs/young-eagles',
      validation: (Rule: any) =>
        Rule.custom((value: string | undefined) =>
          safePortableTextLinkHref(value)
            ? true
            : 'The site only links addresses that start with https://, http:// or /'
        ).warning(),
    },
  ],
}

const lists = [
  { title: 'Bullet', value: 'bullet' },
  { title: 'Numbered', value: 'number' },
]

const normal = { title: 'Normal', value: 'normal' }
const heading2 = { title: 'Heading 2', value: 'h2' }
const heading3 = { title: 'Heading 3', value: 'h3' }
const heading4 = { title: 'Heading 4', value: 'h4' }
const quote = { title: 'Quote', value: 'blockquote' }

export const pageText = {
  type: 'block',
  styles: [normal, heading2, heading3, heading4, quote],
  lists,
  marks: { decorators, annotations: [link] },
}

export const sectionText = {
  type: 'block',
  styles: [normal, heading3, heading4, quote],
  lists,
  marks: { decorators, annotations: [link] },
}

export const shortText = {
  type: 'block',
  styles: [normal],
  lists: [],
  marks: { decorators, annotations: [link] },
}

export const cardText = {
  type: 'block',
  styles: [normal],
  lists: [],
  marks: { decorators, annotations: [] },
}

/** Length and "required" checks that count the words, not the formatting. */
export function richTextRule({ required = false, max }: { required?: boolean; max?: number }) {
  return (Rule: any) =>
    Rule.custom((value: unknown) => {
      const length = richTextToPlain(value).trim().length
      if (required && length === 0) return 'Required'
      if (max && length > max) return `Keep this to ${max} characters or fewer (now ${length})`
      return true
    })
}

/** Starting text for a new document. */
export const startingText = (text: string) => () => plainToRichText(text)
