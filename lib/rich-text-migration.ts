import { plainToRichText, type RichTextBlocks } from './rich-text'

/**
 * One-time conversion of fields that changed from plain text to formatted text.
 * Pure: returns what to set/unset; `scripts/migrate-rich-text.ts` applies it.
 */
export const CONVERTED_FIELDS: Record<string, readonly string[]> = {
  boardMember: ['bio'],
  homePage: ['programsSectionSubtitle'],
  kudos: ['excerpt'],
  kudosPage: ['intro'],
  mediaGallery: ['videoSubtitle'],
  mediaPage: ['pageDescription'],
  newsArticle: ['excerpt'],
  newsletterIssue: ['excerpt'],
  newsletterPage: ['intro', 'subscribeBlurb'],
  newsletterSection: ['description'],
  programPage: ['shortDescription'],
  siteSettings: [
    'missionStatement',
    'siteAnnouncement.message',
    'programForms.youthAviation.closedMessage',
    'programForms.scholarship.closedMessage',
    'programForms.summerCamp.closedMessage',
    'programForms.vmcImc.closedMessage',
    'programForms.outreach.closedMessage',
  ],
}

export type SanityDoc = { _id: string; _type: string; _rev?: string } & Record<string, unknown>

export type RichTextPatch = { set: Record<string, RichTextBlocks>; unset: string[] }

function readPath(doc: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (value, key) =>
        value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined,
      doc
    )
}

type Keyed = { _key?: string; _type?: string } & Record<string, unknown>

function keyedItems(value: unknown): Keyed[] {
  return Array.isArray(value)
    ? value.filter((v): v is Keyed => Boolean(v) && typeof v === 'object' && typeof v._key === 'string')
    : []
}

/** Null when nothing in the document still holds plain text (so re-running is harmless). */
export function richTextPatchFor(doc: SanityDoc): RichTextPatch | null {
  const patch: RichTextPatch = { set: {}, unset: [] }
  const convert = (path: string, value: unknown) => {
    if (typeof value !== 'string') return
    const blocks = plainToRichText(value)
    if (blocks.length > 0) patch.set[path] = blocks
    else patch.unset.push(path)
  }

  for (const path of CONVERTED_FIELDS[doc._type] ?? []) convert(path, readPath(doc, path))

  if (doc._type === 'homePage') {
    for (const card of keyedItems(doc.programCards)) {
      convert(`programCards[_key=="${card._key}"].description`, card.description)
    }
  }
  if (doc._type === 'newsletterIssue') {
    for (const item of keyedItems(doc.tableOfContents)) {
      convert(`tableOfContents[_key=="${item._key}"].summary`, item.summary)
    }
  }
  if (doc._type === 'programPage') {
    for (const section of keyedItems(doc.sections)) {
      if (section._type !== 'programSectionFeatureColumns') continue
      for (const column of keyedItems(section.columns)) {
        convert(
          `sections[_key=="${section._key}"].columns[_key=="${column._key}"].body`,
          column.body
        )
      }
    }
  }

  return Object.keys(patch.set).length > 0 || patch.unset.length > 0 ? patch : null
}
