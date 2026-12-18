/**
 * Koncerti na telefonu — s /api/koncerti (keširano šest sati na serveru),
 * jednom po otvaranju aplikacije. Prošli otpadnu ovdje.
 */
import type { Concert } from './concerts'

let loading: Promise<Concert[]> | null = null

export function loadConcerts(): Promise<Concert[]> {
  loading ??= fetch('/api/koncerti')
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => {
      loading = null
      return []
    })
  return loading
}

export const upcoming = (list: Concert[], today: string) => list.filter((c) => c.date >= today)
