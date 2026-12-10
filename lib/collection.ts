'use client'

import { useEffect, useMemo, useState } from 'react'
import { useCollected, type ListVerse } from '@/lib/draw'
import { useFavorites } from '@/lib/client-store'
import { knownVerses, loadVerses } from '@/lib/verses-client'
import { ALBUMS, type Album } from '@/data/albums'
import { TRACKS, sameSong } from '@/data/tracklists'

/** stih koji je stigao i koliko puta (sačuvan, a nikad izvučen — jednom) */
export type Got = { verse: ListVerse; times: number }
/** pjesma albuma i svi stihovi iz nje koji su stigli */
export type Track = { song: string; got: Got[] }
export type Shelf = { album: Album; tracks: Track[]; have: number; total: number }

/**
 * Zbirka: stih koji ti je stigao (tombola) ili si ga sačuvao popuni svoju
 * pjesmu na albumu — album je pun kad iz svake pjesme ima bar jedan stih
 * (data/tracklists.ts). Isto za bedž u traci i za panel.
 */
export function useShelves(): { shelves: Shelf[]; have: number; total: number } {
  const [verses, setVerses] = useState<ListVerse[]>(() => knownVerses())
  const seen = useCollected()
  const favs = useFavorites()

  useEffect(() => {
    if (verses.length) return
    let alive = true
    void loadVerses().then((v) => alive && setVerses(v))
    return () => {
      alive = false
    }
  }, [verses.length])

  return useMemo(() => {
    const fav = new Set(favs)
    const got: Got[] = verses.filter((v) => seen[v.id] || fav.has(v.id)).map((verse) => ({ verse, times: seen[verse.id] || 1 }))
    const shelves = ALBUMS.map((album) => {
      // pjesma se popuni stihom iz nje, ma uz koji album stih stajao
      const tracks = (TRACKS[album.id] ?? []).map((song) => ({ song, got: got.filter((g) => sameSong(g.verse.song, song)) }))
      return { album, tracks, have: tracks.filter((t) => t.got.length).length, total: tracks.length }
    })
    return { shelves, have: shelves.reduce((s, x) => s + x.have, 0), total: shelves.reduce((s, x) => s + x.total, 0) }
  }, [verses, seen, favs])
}
