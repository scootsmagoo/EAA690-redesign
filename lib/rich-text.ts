import type { PortableTextBlock } from '@portabletext/types'

/**
 * Helpers for CMS text that editors can format in Sanity Studio.
 *
 * Formatted text is stored as Portable Text (an array of blocks). Several of these fields used to
 * be plain strings, so everything here accepts both shapes: content that hasn't been converted yet
 * keeps rendering exactly as before. Client-safe — no Sanity client, no React.
 */
export type RichTextBlocks = PortableTextBlock[]

type LooseBlock = {
  _type?: string
  listItem?: string
  children?: Array<{ text?: unknown }>
}

function isTextBlock(value: unknown): value is LooseBlock {
  return Boolean(value) && typeof value === 'object' && Array.isArray((value as LooseBlock).children)
}

/** Unformatted version, for page metadata, search, RSS, share text and other plain-text outputs. */
export function richTextToPlain(value: unknown): string {
  if (typeof value === 'string') return value
  if (!Array.isArray(value)) return ''
  let out = ''
  let previousWasListItem = false
  for (const block of value) {
    if (!isTextBlock(block)) continue
    const text = (block.children ?? [])
      .map((child) => (typeof child?.text === 'string' ? child.text : ''))
      .join('')
    if (!text.trim()) continue
    const isListItem = Boolean(block.listItem)
    if (out) out += isListItem && previousWasListItem ? '\n' : '\n\n'
    out += text
    previousWasListItem = isListItem
  }
  return out
}

/** The blocks when `value` is formatted text with something in it; otherwise undefined. */
export function toRichText(value: unknown): RichTextBlocks | undefined {
  return Array.isArray(value) && richTextToPlain(value).trim() ? (value as RichTextBlocks) : undefined
}

/**
 * Plain string → blocks. Blank lines start a new paragraph; single line breaks stay inside the
 * paragraph (the site renders them as <br>). Keys only have to be unique within the field.
 */
export function plainToRichText(text: string): RichTextBlocks {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n[^\S\n]*\n\s*/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph, i) => ({
      _type: 'block',
      _key: `p${i}`,
      style: 'normal',
      markDefs: [],
      children: [{ _type: 'span', _key: `p${i}s0`, text: paragraph, marks: [] }],
    })) as RichTextBlocks
}

/**
 * Used when a plain textarea (Admin → Site Settings) saves a field that may carry formatting made
 * in the Studio: unchanged wording keeps the formatting, new wording replaces it.
 */
export function keepFormattingIfUnchanged(
  stored: unknown,
  submitted: string,
  maxLength = Number.POSITIVE_INFINITY
): RichTextBlocks | undefined {
  const next = submitted.replace(/\r\n?/g, '\n').trim()
  if (!next) return undefined
  const rich = toRichText(stored)
  if (rich && richTextToPlain(rich).trim().slice(0, maxLength) === next) return rich
  return plainToRichText(next)
}

/**
 * For each named field that holds blocks: `field` becomes its plain text and the blocks move to
 * `fieldRich`. Strings are left alone. Callers that need plain text can therefore keep reading
 * `field`, and only the places that can show formatting read `fieldRich`.
 */
export function splitRichText<T>(row: T, fields: readonly string[]): T {
  if (!row || typeof row !== 'object') return row
  const out = { ...row } as Record<string, unknown>
  for (const field of fields) {
    const value = out[field]
    if (!Array.isArray(value)) continue
    out[field] = richTextToPlain(value)
    const rich = toRichText(value)
    if (rich) out[`${field}Rich`] = rich
  }
  return out as T
}

/** {@link splitRichText} for a list; anything that isn't a list is returned as is. */
export function splitRichTextRows<T>(rows: T, fields: readonly string[]): T {
  if (!Array.isArray(rows)) return rows
  return rows.map((row) => splitRichText(row, fields)) as T
}
