import { PortableText } from '@portabletext/react'
import type { ReactNode } from 'react'
import { richTextComponents } from '@/components/rich-text-components'
import type { RichTextBlocks } from '@/lib/rich-text'

/** Colors come from the wrapper, so the same map works on white cards, hero photos and banners. */
const shortTextComponents = richTextComponents({
  normal: 'mt-3 first:mt-0',
  bullet: 'list-disc list-inside space-y-1 mt-3 first:mt-0',
  number: 'list-decimal list-inside space-y-1 mt-3 first:mt-0',
  link: 'font-semibold underline underline-offset-2 hover:opacity-80',
  brokenLink: '',
})

/** For cards that are themselves one big link: a link inside a link is invalid HTML. */
const shortTextInsideLinkComponents = {
  ...shortTextComponents,
  marks: {
    ...shortTextComponents.marks,
    link: ({ children }: { children?: ReactNode }) => <>{children}</>,
  },
}

type Props = {
  /** Formatted version, when the editor's text is stored as blocks. */
  rich?: RichTextBlocks | null
  /** Plain version or built-in default, shown when there is no formatted version. */
  text?: string | null
  className?: string
  id?: string
  insideLink?: boolean
}

/** Short CMS copy (summaries, intros, bios): one paragraph or a few, in the wrapper's style. */
export default function RichText({ rich, text, className, id, insideLink = false }: Props) {
  if (rich && rich.length > 0) {
    return (
      <div id={id} className={className}>
        <PortableText
          value={rich}
          components={insideLink ? shortTextInsideLinkComponents : shortTextComponents}
        />
      </div>
    )
  }
  if (!text) return null
  return (
    <p id={id} className={className}>
      {text}
    </p>
  )
}
