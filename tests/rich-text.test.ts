import { describe, expect, it } from 'vitest'
import {
  keepFormattingIfUnchanged,
  plainToRichText,
  richTextToPlain,
  splitRichText,
  toRichText,
} from '@/lib/rich-text'
import { richTextPatchFor } from '@/lib/rich-text-migration'
import { normalizeProgramForms } from '@/lib/program-availability'

const formatted = [
  {
    _type: 'block',
    _key: 'a',
    style: 'normal',
    markDefs: [],
    children: [
      { _type: 'span', _key: 'a0', text: 'Closed until ', marks: [] },
      { _type: 'span', _key: 'a1', text: 'January', marks: ['strong', 'underline'] },
    ],
  },
]

describe('plain text and blocks', () => {
  it('keeps the exact wording when converting there and back', () => {
    const text = 'First line\nsecond line\n\nNew paragraph — “quoted”.'
    const blocks = plainToRichText(text)
    expect(blocks).toHaveLength(2)
    expect(richTextToPlain(blocks)).toBe(text)
  })

  it('treats empty content as no text at all', () => {
    expect(plainToRichText('  \n ')).toEqual([])
    expect(toRichText([])).toBeUndefined()
    expect(toRichText(plainToRichText(''))).toBeUndefined()
    expect(richTextToPlain(null)).toBe('')
  })

  it('joins list items by line and skips images', () => {
    const item = (text: string) => ({ _type: 'block', listItem: 'bullet', children: [{ text }] })
    expect(richTextToPlain([item('One'), { _type: 'image' }, item('Two')])).toBe('One\nTwo')
  })
})

describe('splitRichText', () => {
  it('leaves text that has not been converted alone', () => {
    const row = { excerpt: 'Plain', title: 'T' }
    expect(splitRichText(row, ['excerpt'])).toEqual(row)
  })

  it('gives callers plain text plus the formatted version', () => {
    const row = splitRichText<Record<string, unknown>>({ excerpt: formatted }, ['excerpt'])
    expect(row.excerpt).toBe('Closed until January')
    expect(row.excerptRich).toBe(formatted)
  })

  it('passes missing documents through', () => {
    expect(splitRichText(null, ['excerpt'])).toBeNull()
  })
})

describe('keepFormattingIfUnchanged (Admin → Site Settings)', () => {
  it('keeps Studio formatting when the words are the same', () => {
    expect(keepFormattingIfUnchanged(formatted, 'Closed until January')).toBe(formatted)
  })

  it('replaces the text when the words change, and clears it when emptied', () => {
    expect(richTextToPlain(keepFormattingIfUnchanged(formatted, 'Open again'))).toBe('Open again')
    expect(keepFormattingIfUnchanged(formatted, '  ')).toBeUndefined()
  })

  it('converts text that is still stored as a string', () => {
    expect(keepFormattingIfUnchanged('Old', 'Old')).toEqual(plainToRichText('Old'))
  })
})

describe('closed messages', () => {
  it('exposes plain and formatted versions', () => {
    const { scholarship } = normalizeProgramForms({ scholarship: { closedMessage: formatted } })
    expect(scholarship.closedMessage).toBe('Closed until January')
    expect(scholarship.closedMessageRich).toBe(formatted)
  })
})

describe('richTextPatchFor', () => {
  it('converts strings, clears empty ones and is a no-op the second time', () => {
    const patch = richTextPatchFor({
      _id: 'siteSettings',
      _type: 'siteSettings',
      address: 'stays plain',
      siteAnnouncement: { message: '' },
      programForms: { youthAviation: { closedMessage: 'no longer accepting' } },
    })
    expect(patch?.unset).toEqual(['siteAnnouncement.message'])
    expect(patch?.set).toEqual({
      'programForms.youthAviation.closedMessage': plainToRichText('no longer accepting'),
    })
    expect(
      richTextPatchFor({ _id: 'k', _type: 'kudos', excerpt: plainToRichText('Done') })
    ).toBeNull()
  })

  it('reaches feature columns inside program pages by key', () => {
    const patch = richTextPatchFor({
      _id: 'p',
      _type: 'programPage',
      sections: [
        { _key: 's1', _type: 'programSectionRich', body: formatted },
        {
          _key: 's2',
          _type: 'programSectionFeatureColumns',
          columns: [{ _key: 'c1', title: 'Dream it', body: 'Text' }],
        },
      ],
    })
    expect(Object.keys(patch!.set)).toEqual(['sections[_key=="s2"].columns[_key=="c1"].body'])
  })

  it('ignores document types without converted fields', () => {
    expect(richTextPatchFor({ _id: 'e', _type: 'event', description: 'Plain' })).toBeNull()
  })
})
