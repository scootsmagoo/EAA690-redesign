'use client'

import { useEffect, useRef, useState } from 'react'
import { HANGAR_CAM_PAGE_URL } from '@/lib/hangar-cam'

const REFRESH_MS = 60_000
/** Past this long without a fresh picture, stop showing the old one and say the camera is offline. */
const OFFLINE_AFTER_MS = 10 * 60_000

type CamState =
  | { kind: 'loading' }
  | { kind: 'live'; src: string; loadedAt: number; failing: boolean }
  | { kind: 'offline' }

function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/**
 * Home page section showing the hangar camera (see lib/hangar-cam.ts). Starts loading
 * when it scrolls near the viewport, refreshes every minute while the tab is visible,
 * and keeps the last good picture through short outages.
 */
export default function HangarCam() {
  const sectionRef = useRef<HTMLElement>(null)
  const [nearViewport, setNearViewport] = useState(false)
  const [state, setState] = useState<CamState>({ kind: 'loading' })

  useEffect(() => {
    const el = sectionRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNearViewport(true)
          observer.disconnect()
        }
      },
      { rootMargin: '300px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!nearViewport) return

    let cancelled = false
    let inFlight = false
    let currentUrl: string | null = null
    let lastSuccess = 0
    let lastAttempt = 0

    async function refresh() {
      if (inFlight || document.hidden) return
      inFlight = true
      lastAttempt = Date.now()
      try {
        // The browser skips its own cache; Vercel's CDN still answers from its 60-second copy.
        const res = await fetch('/api/hangar-cam', { cache: 'no-store' })
        if (!res.ok) throw new Error(`status ${res.status}`)
        const blob = await res.blob()
        if (cancelled) return
        const previous = currentUrl
        currentUrl = URL.createObjectURL(blob)
        lastSuccess = Date.now()
        setState({ kind: 'live', src: currentUrl, loadedAt: lastSuccess, failing: false })
        if (previous) URL.revokeObjectURL(previous)
      } catch {
        if (cancelled) return
        if (!currentUrl || Date.now() - lastSuccess > OFFLINE_AFTER_MS) {
          if (currentUrl) URL.revokeObjectURL(currentUrl)
          currentUrl = null
          setState({ kind: 'offline' })
        } else {
          setState((s) => (s.kind === 'live' ? { ...s, failing: true } : s))
        }
      } finally {
        inFlight = false
      }
    }

    function onVisibilityChange() {
      if (!document.hidden && Date.now() - lastAttempt >= REFRESH_MS) void refresh()
    }

    void refresh()
    const timer = window.setInterval(() => void refresh(), REFRESH_MS)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      if (currentUrl) URL.revokeObjectURL(currentUrl)
    }
  }, [nearViewport])

  let status: string
  if (state.kind === 'live' && state.failing) {
    status = `We can't reach the camera right now, so this picture is from ${formatTime(state.loadedAt)}.`
  } else if (state.kind === 'live') {
    status = 'The picture refreshes every minute. The time it was taken is along the bottom.'
  } else if (state.kind === 'offline') {
    status = 'The hangar camera is offline right now. Check back soon.'
  } else {
    status = 'Loading the latest picture…'
  }

  return (
    <section
      ref={sectionRef}
      aria-labelledby="hangar-cam-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12"
    >
      <div className="bg-white rounded-lg shadow-lg p-6 sm:p-8">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-4">
          <h2 id="hangar-cam-heading" className="text-2xl font-bold text-eaa-blue">
            Live from the hangar
          </h2>
          <p className="text-sm text-gray-600">Briscoe Field (KLZU), Lawrenceville, Georgia</p>
        </div>
        <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-gray-100">
          {state.kind === 'live' ? (
            // Blob URL from our own API route, refreshed every minute; next/image would add nothing here.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={state.src}
              alt="Current view of the Briscoe Field ramp and runway from the EAA 690 hangar"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center p-6 text-center text-gray-600">
              <span aria-hidden="true" className="mr-2 text-2xl">
                {state.kind === 'offline' ? '📷' : '⏳'}
              </span>
              <span>{state.kind === 'offline' ? 'Camera offline' : 'Loading…'}</span>
            </div>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <p
            role="status"
            className={
              state.kind === 'live' && state.failing
                ? 'text-sm font-medium text-amber-800'
                : 'text-sm text-gray-600'
            }
          >
            {status}
          </p>
          <a
            href={HANGAR_CAM_PAGE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-eaa-light-blue hover:text-eaa-blue hover:underline"
          >
            Bigger view and current KLZU weather<span className="sr-only"> (opens in a new tab)</span>{' '}
            <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </section>
  )
}
