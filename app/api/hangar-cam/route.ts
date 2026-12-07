import { fetchHangarCamSnapshot } from '@/lib/hangar-cam'

export const dynamic = 'force-dynamic'

/**
 * GET /api/hangar-cam: the latest hangar camera snapshot as a JPEG.
 *
 * Vercel's CDN keeps each image for 60 seconds (`s-maxage`), so the camera's host sees
 * roughly one request a minute per region however many people are watching. Browsers
 * are told not to cache it, because the home page re-requests it every minute.
 * Failures return 503 so the page can show its "camera offline" state.
 */
export async function GET() {
  const bytes = await fetchHangarCamSnapshot()
  if (!bytes) {
    return new Response(null, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    })
  }
  return new Response(bytes, {
    headers: {
      'Content-Type': 'image/jpeg',
      'Content-Length': String(bytes.length),
      'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=30',
    },
  })
}
