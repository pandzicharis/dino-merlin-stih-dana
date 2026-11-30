'use client'

import { useEffect, useRef, useState } from 'react'
import { BRAND } from '@/lib/brand'
import { resetSongClock, setSongClock } from './song-clock'

/** Pregled YouTube videa u formi stiha — pravi plejer odmah (da se vidi da je link prava pjesma). `bare`: samo plejer (link je drugdje). */
export function YouTubePreview({ id, bare = false }: { id: string; bare?: boolean }) {
  // plejer se učitava — pulsira dok ne stigne
  const [loaded, setLoaded] = useState(false)
  const frame = useRef<HTMLIFrameElement>(null)

  // vrijeme videa tekstu pjesme ispod (song-clock) — YouTube ga javlja porukama (enablejsapi), bez njegove skripte
  useEffect(() => {
    if (!loaded) return
    const win = frame.current?.contentWindow
    if (!win) return
    const send = (m: object) => win.postMessage(JSON.stringify(m), 'https://www.youtube.com')
    let heard = false
    let tries = 0
    const hello = window.setInterval(() => {
      if (heard || ++tries > 40) return clearInterval(hello)
      send({ event: 'listening', id: 1, channel: 'widget' })
    }, 250)
    const onMessage = (e: MessageEvent) => {
      if (e.source !== win || typeof e.data !== 'string') return
      let m: { event?: string; info?: { currentTime?: number; duration?: number; playerState?: number } | null }
      try {
        m = JSON.parse(e.data)
      } catch {
        return
      }
      if (!m.info) return
      heard = true
      const { currentTime: t, duration: d, playerState: s } = m.info
      setSongClock({
        ...(typeof t === 'number' ? { t } : {}),
        ...(typeof d === 'number' && d > 0 ? { d } : {}),
        // 1 svira, 3 učitava (vrijeme stoji)
        ...(typeof s === 'number' ? { playing: s === 1 } : {}),
        seek: (at) => {
          send({ event: 'command', func: 'seekTo', args: [at, true] })
          send({ event: 'command', func: 'playVideo', args: [] })
        },
      })
    }
    window.addEventListener('message', onMessage)
    return () => {
      clearInterval(hello)
      window.removeEventListener('message', onMessage)
      resetSongClock()
    }
  }, [loaded])

  return (
    <div className={`overflow-hidden border border-white/[0.08] bg-black/40 ${bare ? 'rounded-2xl' : 'col-span-2 -mt-1 rounded-xl'}`} data-yt-preview>
      <div className="relative aspect-video w-full">
        {!loaded && (
          <span className="absolute inset-0 flex items-center justify-center bg-white/[0.04]" aria-hidden>
            <span className="absolute inset-0 animate-pulse bg-white/[0.03]" />
            <span className="block h-6 w-6 animate-spin rounded-full border-2 border-t-transparent" style={{ borderColor: BRAND.gold, borderTopColor: 'transparent' }} />
          </span>
        )}
        {/* YouTube traži referrer za ugrađen plejer */}
        <iframe
          ref={frame}
          src={`https://www.youtube.com/embed/${id}?rel=0&modestbranding=1&enablejsapi=1`}
          title="YouTube video pjesme"
          referrerPolicy="strict-origin-when-cross-origin"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          onLoad={() => setLoaded(true)}
          className={`absolute inset-0 h-full w-full border-0 transition-opacity duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      </div>
      {/* neki video se ne da ugraditi (vlasnik ili zemlja) — tad bar link */}
      {!bare && (
      <a
        href={`https://www.youtube.com/watch?v=${id}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-end gap-1 px-3 py-1.5 text-[11px] text-white/45 transition-colors hover:text-white"
      >
        Otvori na YouTubeu
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M7 17 17 7M9 7h8v8" />
        </svg>
      </a>
      )}
    </div>
  )
}
