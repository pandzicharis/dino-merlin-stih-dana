'use client'

import { useSyncExternalStore } from 'react'

/**
 * Vrijeme pjesme koja svira u formi stiha (YouTube pregled, ili naš fajl) —
 * tekst pjesme ispod je prati (LyricsRow). Vrijeme stiže par puta u sekundi,
 * između se broji ovdje.
 */
type Clock = { t: number; d: number; playing: boolean; at: number; seek: ((t: number) => void) | null }

let clock: Clock = { t: 0, d: 0, playing: false, at: 0, seek: null }
const subs = new Set<() => void>()

export function setSongClock(next: Partial<Omit<Clock, 'at'>>) {
  clock = { ...clock, ...next, at: performance.now() }
  subs.forEach((f) => f())
}

/** pjesma više ne svira u formi (plejer zatvoren) */
export const resetSongClock = () => setSongClock({ t: 0, d: 0, playing: false, seek: null })

export function songTime(): number {
  const t = clock.t + (clock.playing ? (performance.now() - clock.at) / 1000 : 0)
  return clock.d ? Math.min(t, clock.d) : t
}

export const seekSong = (t: number) => clock.seek?.(t)

const subscribe = (f: () => void) => {
  subs.add(f)
  return () => subs.delete(f)
}

/** 'playing' svira, 'paused' krenula pa stala, null nije puštena */
export function useSongState(): 'playing' | 'paused' | null {
  return useSyncExternalStore(
    subscribe,
    () => (clock.playing ? 'playing' : clock.t > 0 ? 'paused' : null),
    () => null,
  )
}
