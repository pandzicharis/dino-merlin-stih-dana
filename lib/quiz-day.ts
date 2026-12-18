/**
 * Pogodi pjesmu — dnevna igra. Svaki dan isti krug od 10 pitanja za sve
 * (izvučen iz datuma), igra se jednom. Odgovori se pamte na telefonu odmah
 * (`stihdana:pogodi`), pa izlazak usred kruga ne daje novi pokušaj — igra
 * nastavi gdje je stala, a kad je gotova, otvara se sažetak dana.
 */
import type { QuizPool } from './quiz'
import { addDays } from './date'

export const ROUND = 10
const KEY = 'stihdana:pogodi'

/** jedan odgovor: naziv pjesme, album (id) i je li pogođena */
export type Answer = { t: string; a: string; ok: boolean }
export type Q = { lines: [string, string]; answer: number; options: number[] }

/** mali generator iz broja — isti datum, isti krug */
function rng(seed: string) {
  let h = 2166136261
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return () => {
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle<T>(a: T[], r: () => number): T[] {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

/** krug dana: 10 pitanja iz različitih pjesama; ponuđeni: tačna, jedna s istog albuma, dvije bilo koje */
export function dayRound(pool: QuizPool, day: string): Q[] {
  const r = rng(`pogodi-${day}`)
  const used = new Set<number>()
  const out: Q[] = []
  const all = pool.songs.map((_, i) => i)
  for (const it of shuffle(pool.items, r)) {
    if (used.has(it.s)) continue
    used.add(it.s)
    const same = shuffle(
      all.filter((i) => i !== it.s && pool.songs[i].album === pool.songs[it.s].album),
      r,
    ).slice(0, 1)
    const rest = shuffle(
      all.filter((i) => i !== it.s && !same.includes(i)),
      r,
    )
    out.push({ lines: it.l, answer: it.s, options: shuffle([it.s, ...same, ...rest].slice(0, 4), r) })
    if (out.length === ROUND) break
  }
  return out
}

function readAll(): Record<string, Answer[]> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

export function dayAnswers(day: string): Answer[] {
  return readAll()[day] ?? []
}

export function saveAnswer(day: string, a: Answer) {
  const all = readAll()
  all[day] = [...(all[day] ?? []), a].slice(0, ROUND)
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(SEEN_EVENT))
}

/** krugovi na početnoj (components/story/Highlights.tsx) se osvježe */
export const SEEN_EVENT = 'stihdana:krugovi'

const score = (a: Answer[]) => a.filter((x) => x.ok).length

/** sažetak svih dana: niz dana zaredom (do danas), najbolji, broj odigranih i prosjek */
export function quizStats(day: string) {
  const all = readAll()
  const done = Object.entries(all).filter(([, a]) => a.length >= ROUND)
  const has = (d: string) => (all[d]?.length ?? 0) >= ROUND
  let run = 0
  let d = has(day) ? day : addDays(day, -1)
  while (has(d)) {
    run++
    d = addDays(d, -1)
  }
  const scores = done.map(([, a]) => score(a))
  return {
    run,
    best: scores.length ? Math.max(...scores) : 0,
    played: done.length,
  }
}

/** igra danas: nova, započeta ili gotova (s rezultatom) — za početnu */
export function quizToday(day: string): { state: 'new' | 'started' | 'done'; score: number } {
  const a = dayAnswers(day)
  return { state: a.length >= ROUND ? 'done' : a.length ? 'started' : 'new', score: score(a) }
}
