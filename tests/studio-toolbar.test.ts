import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PortableText } from '@portabletext/react'
import { describe, expect, it, vi } from 'vitest'
import RichText from '@/components/RichText'
import { richTextComponents, SUPPORTED_RICH_TEXT } from '@/components/rich-text-components'

// A React upload widget for the Studio; irrelevant here and heavy to load.
vi.mock('@/sanity/components/MediaGalleryImagesInput', () => ({ MediaGalleryImagesInput: () => null }))

const { schemaTypes } = await import('@/sanity/schemas')

type Named = { value?: string; name?: string }
type BlockType = {
  styles?: Named[]
  lists?: Named[]
  marks?: { decorators?: Named[]; annotations?: Named[] }
}

function findBlocks(node: unknown, path: string, out: Array<[string, BlockType]>) {
  if (Array.isArray(node)) {
    node.forEach((child) => findBlocks(child, path, out))
  } else if (node && typeof node === 'object') {
    const n = node as Record<string, unknown>
    const here = typeof n.name === 'string' ? `${path}/${n.name}` : path
    if (n.type === 'block') out.push([here, n as BlockType])
    else for (const key of ['fields', 'of']) findBlocks(n[key], here, out)
  }
}

const editors: Array<[string, BlockType]> = []
findBlocks(schemaTypes, '', editors)

describe('Studio formatting toolbars', () => {
  it('finds the editors', () => {
    expect(editors.length).toBeGreaterThan(30)
  })

  it.each(editors)('%s offers the basics, and nothing the site cannot show', (_path, block) => {
    const values = (list: Named[] | undefined) => (list ?? []).map((x) => x.value ?? x.name)
    // Undefined would mean Sanity's defaults, which include formats the site doesn't style.
    expect(block.styles && block.lists && block.marks?.annotations).toBeTruthy()
    expect(values(block.marks?.decorators)).toEqual([...SUPPORTED_RICH_TEXT.decorators])
    expect(SUPPORTED_RICH_TEXT.styles).toEqual(expect.arrayContaining(values(block.styles)))
    expect(SUPPORTED_RICH_TEXT.lists).toEqual(expect.arrayContaining(values(block.lists)))
    expect(SUPPORTED_RICH_TEXT.annotations).toEqual(
      expect.arrayContaining(values(block.marks?.annotations))
    )
  })
})

const span = (text: string, marks: string[] = []) => ({ _type: 'span', _key: text, text, marks })
const block = (children: unknown[], extra: object = {}) => ({
  _type: 'block',
  _key: JSON.stringify(children),
  style: 'normal',
  markDefs: [
    { _key: 'ok', _type: 'link', href: 'https://eaa.org/' },
    { _key: 'bad', _type: 'link', href: 'javascript:alert(1)' },
  ],
  children,
  ...extra,
})

describe('site rendering', () => {
  it('has a renderer for everything on the toolbar', () => {
    const c = richTextComponents() as Record<string, Record<string, unknown>>
    for (const style of SUPPORTED_RICH_TEXT.styles) expect(c.block[style]).toBeTypeOf('function')
    for (const list of SUPPORTED_RICH_TEXT.lists) expect(c.list[list]).toBeTypeOf('function')
    for (const mark of [...SUPPORTED_RICH_TEXT.decorators, ...SUPPORTED_RICH_TEXT.annotations]) {
      expect(c.marks[mark]).toBeTypeOf('function')
    }
  })

  it('renders headings, lists, text styles and safe links', () => {
    const value = [
      block([span('Head')], { style: 'h3' }),
      block([
        span('b', ['strong']),
        span('i', ['em']),
        span('u', ['underline']),
        span('s', ['strike-through']),
        span('go', ['ok']),
        span('nope', ['bad']),
      ]),
      block([span('item')], { listItem: 'bullet', level: 1 }),
    ]
    const html = renderToStaticMarkup(
      createElement(PortableText, { value: value as never, components: richTextComponents() })
    )
    expect(html).toMatch(/<h3[^>]*>Head<\/h3>/)
    expect(html).toMatch(/<strong[^>]*>b<\/strong><em>i<\/em><u>u<\/u><s>s<\/s>/)
    expect(html).toMatch(/<ul class="list-disc[^>]*><li>item<\/li><\/ul>/)
    expect(html).toContain('href="https://eaa.org/"')
    expect(html).not.toContain('javascript:')
  })

  it('shows unconverted text exactly as before', () => {
    const html = renderToStaticMarkup(createElement(RichText, { text: 'Plain', className: 'x' }))
    expect(html).toBe('<p class="x">Plain</p>')
    expect(renderToStaticMarkup(createElement(RichText, { text: '' }))).toBe('')
  })

  it('drops links, but not words, inside cards that are links themselves', () => {
    const html = renderToStaticMarkup(
      createElement(RichText, { rich: [block([span('go', ['ok'])])] as never, insideLink: true })
    )
    expect(html).toContain('go')
    expect(html).not.toContain('<a')
  })
})
