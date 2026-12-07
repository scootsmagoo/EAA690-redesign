/**
 * Live hangar camera: a Reolink camera on the EAA 690 hangar uploads a snapshot by FTP
 * once a minute to a member's website, overwriting the same file. We fetch it server-side
 * (see app/api/hangar-cam/route.ts) so visitors never load anything from that site and
 * traffic spikes here don't land on its hosting.
 *
 * The host's CDN marks the file cacheable for 7 days and sends no Last-Modified header,
 * so every fetch needs a fresh query string, and we can't tell the picture's age from
 * headers. The camera burns the date and time into the bottom of each frame instead.
 */
export const HANGAR_CAM_SNAPSHOT_URL = 'https://cam.drewsflys.com/webcam/current_view.jpg'

/** Bigger view plus current KLZU weather, on the camera owner's page. */
export const HANGAR_CAM_PAGE_URL = 'https://cam.drewsflys.com/'

/** Snapshots are about 350 KB at 1600×900; anything far larger is not a snapshot. */
export const HANGAR_CAM_MAX_BYTES = 5 * 1024 * 1024

const FETCH_TIMEOUT_MS = 5000

export function withCacheBust(url: string, now: number = Date.now()): string {
  const u = new URL(url)
  u.searchParams.set('t', String(now))
  return u.toString()
}

/** JPEG files start with the SOI marker FF D8 followed by another marker (FF). */
export function looksLikeJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
}

/**
 * Returns the current snapshot's bytes, or null when the camera's host is unreachable,
 * slow, or returns anything other than a reasonably sized JPEG.
 */
export async function fetchHangarCamSnapshot(
  fetchImpl: typeof fetch = fetch,
  now: number = Date.now()
): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    const res = await fetchImpl(withCacheBust(HANGAR_CAM_SNAPSHOT_URL, now), {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!res.ok) {
      console.error('hangar-cam: snapshot fetch failed with status', res.status)
      return null
    }
    const type = res.headers.get('content-type') ?? ''
    if (!type.toLowerCase().startsWith('image/jpeg')) {
      console.error('hangar-cam: unexpected content type', type)
      return null
    }
    const declared = Number(res.headers.get('content-length'))
    if (Number.isFinite(declared) && declared > HANGAR_CAM_MAX_BYTES) {
      console.error('hangar-cam: snapshot too large', declared)
      return null
    }
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.length > HANGAR_CAM_MAX_BYTES || !looksLikeJpeg(bytes)) {
      console.error('hangar-cam: response is not a usable JPEG')
      return null
    }
    return bytes
  } catch (err) {
    console.error('hangar-cam: snapshot fetch error:', err instanceof Error ? err.message : err)
    return null
  }
}
