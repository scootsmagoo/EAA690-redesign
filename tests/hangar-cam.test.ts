import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchHangarCamSnapshot,
  HANGAR_CAM_MAX_BYTES,
  HANGAR_CAM_SNAPSHOT_URL,
  looksLikeJpeg,
  withCacheBust,
} from '@/lib/hangar-cam'

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46])

function response(body: Uint8Array | string, init: { status?: number; type?: string; length?: string } = {}) {
  const headers = new Headers({ 'content-type': init.type ?? 'image/jpeg' })
  if (init.length) headers.set('content-length', init.length)
  return new Response(body as BodyInit, { status: init.status ?? 200, headers })
}

describe('withCacheBust', () => {
  it('adds the timestamp as ?t=', () => {
    expect(withCacheBust('https://example.com/cam.jpg', 123)).toBe('https://example.com/cam.jpg?t=123')
  })

  it('replaces an existing t parameter instead of appending another', () => {
    expect(withCacheBust('https://example.com/cam.jpg?t=1&x=2', 5)).toBe('https://example.com/cam.jpg?t=5&x=2')
  })
})

describe('looksLikeJpeg', () => {
  it('accepts the JPEG start-of-image marker', () => {
    expect(looksLikeJpeg(JPEG)).toBe(true)
  })

  it('rejects other content', () => {
    expect(looksLikeJpeg(new TextEncoder().encode('<html>'))).toBe(false)
    expect(looksLikeJpeg(new Uint8Array([0xff, 0xd8]))).toBe(false)
  })
})

describe('fetchHangarCamSnapshot', () => {
  afterEach(() => vi.restoreAllMocks())

  it('returns the bytes of a valid JPEG and busts the host CDN cache', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(JPEG))
    const bytes = await fetchHangarCamSnapshot(fetchImpl, 42)
    expect(bytes).toEqual(JPEG)
    expect(fetchImpl).toHaveBeenCalledWith(
      `${HANGAR_CAM_SNAPSHOT_URL}?t=42`,
      expect.objectContaining({ cache: 'no-store', redirect: 'error' })
    )
  })

  it.each([
    ['an error status', response(JPEG, { status: 404 })],
    ['a non-image content type', response('<html>not found</html>', { type: 'text/html' })],
    ['an image that is not a JPEG', response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))],
    ['a declared size over the limit', response(JPEG, { length: String(HANGAR_CAM_MAX_BYTES + 1) })],
  ])('returns null for %s', async (_label, res) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await fetchHangarCamSnapshot(vi.fn().mockResolvedValue(res))).toBeNull()
  })

  it('returns null when the body is over the limit without a content-length', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const big = new Uint8Array(HANGAR_CAM_MAX_BYTES + 1)
    big.set(JPEG)
    expect(await fetchHangarCamSnapshot(vi.fn().mockResolvedValue(response(big)))).toBeNull()
  })

  it('returns null when the host is unreachable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await fetchHangarCamSnapshot(vi.fn().mockRejectedValue(new TypeError('fetch failed')))).toBeNull()
  })
})
