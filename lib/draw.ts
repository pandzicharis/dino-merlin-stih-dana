'use client'

import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Verse } from '@/data/verses'
import { addDays, shownDay } from './date'
import { isFirstVerse } from './text'
import { hasSong, pickable, poolOf, scheduledId, type Plan } from './schedule'

/**
 * STIH DANA — izvlačenje na uređaju.
 *
 * Kao papirić s pulta u Magazi. Server o tome ne zna ništa — stranica je
 * ista za sve i dolazi s CDN-a, nosi listu stihova i plan, a stih se
 * izvlači ovdje. 10 i 100.000 ljudi i dalje koštaju isto.
 *
 * ── Pravila ────────────────────────────────────────────────────────────
 *
 *   redom     stihovi idu redom, a admin za određeni dan može izabrati stih
 *             (kalendar) — lib/schedule.ts. Svi isti dan imaju isti stih.
 *   dan       izvučen stih se zapamti za taj datum — isti dan je uvijek isti
 *             stih, i izmjena u adminu ga ne dira.
 *   prvi      prvi stih na uređaju je dobrodošlica "Mir svim dobrim ljudima"
 *             (pjesma krene sama) — samo tad; u izvlačenju je inače nema.
 *   obavijest ne nosi stih nego poziv "Izvuci svoj stih" (lib/notify.ts) —
 *             stih se otkriva tek kad se izvuče, pa nema šta da se razilazi.
 *   niz       dani zaredom ("7. stih dana") — broji se iz same istorije: dan
 *             s izvučenim stihom, ili dan otvoren samo ujutro (`am`).
 *
 * Gdje se čuva: localStorage — čita se sinhrono, bez treptanja.
 */

export type ListVerse = Verse & { active?: boolean }

type Entry = {
  id: string
  /** krug špila (staro nasumično izvlačenje) */
  r?: number
  /** zavrćen u tomboli (papirić sletio). Do tad se stih ne pokazuje —
   *  svako otvaranje je tombola, i poslije ubijene aplikacije. */
  seen?: 1
  /** na ekranu i sutradan prije podneva (dan stiha se mijenja u podne, pa
   *  je tad još ovaj, s današnjim datumom) — taj dan ne prekida niz */
  am?: 1
  /** probni: prvi stih ikad (uvod poslije instalacije) — ne broji se za taj
   *  dan; obavijest istog dana ga zamijeni pravim izvlačenjem (`unseat`) */
  pre?: 1
}
type State = {
  days: Record<string, Entry>
  /** prvi stih je viđen (papirić sletio) — dobrodošlica se više nikad ne daje */
  welcomed?: 1
}

const KEY = 'stihdana:draw'
const EVENT = 'stihdana:draw'
/** Koliko dana istorije se pamti. */
const KEEP = 500

/* ── stanje ─────────────────────────────────────────────────── */

// Ako je localStorage zaključan (privatni prozor), stanje živi u memoriji:
// stih se i dalje izvuče i drži dok je stranica otvorena.
let current: string | null = null

function snapshot(): string {
  if (current == null) {
    try {
      current = localStorage.getItem(KEY) ?? ''
    } catch {
      current = ''
    }
  }
  return current
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return
    current = null
    cb()
  }
  window.addEventListener(EVENT, cb)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(EVENT, cb)
    window.removeEventListener('storage', onStorage)
  }
}

function parse(raw: string | null): State {
  if (!raw) return { days: {} }
  try {
    const s = JSON.parse(raw) as State
    return s && typeof s.days === 'object' && s.days ? s : { days: {} }
  } catch {
    return { days: {} }
  }
}

function save(s: State) {
  current = JSON.stringify(s)
  try {
    localStorage.setItem(KEY, current)
  } catch {
    /* privatni prozor ili pun storage — ostaje u memoriji */
  }
  window.dispatchEvent(new Event(EVENT))
}

/* ── izvlačenje ─────────────────────────────────────────────── */

/**
 * Sredi stanje za `today`: današnji stih ostaje kakav je, a ako ga nema —
 * izvuče se. Istorija starija od KEEP dana se zaboravi.
 */
function settle(s: State, today: string, verses: ListVerse[], plan: Plan, byId: Map<string, Verse>, avoid?: string, first?: string): State {
  const days: State['days'] = {}
  const oldest = addDays(today, -KEEP)
  for (const [d, e] of Object.entries(s.days)) {
    // budućnost se ne čuva (dev pomjeranje datuma), a današnji stih kojeg više
    // nema nigdje (druga baza, stari test) — dan se izvuče ponovo. Prošli dani
    // ostaju i bez svog stiha na listi (baza padne → kraća lista iz
    // data/verses.ts): to je istorija — niz, pregled mjeseca
    if (d < oldest || d > today || (d === today && !byId.has(e.id))) continue
    days[d] = e
  }
  if (!days[today]) {
    // prvi stih na ovom uređaju — uvod, probni: svima "Mir svim dobrim
    // ljudima" (ako ga ima u katalogu), samo dok nijedan stih nije viđen. U
    // browseru se stih izvuče i prije instalacije, a kapija ga ne pokaže —
    // dobrodošlica čeka prvo pravo otvaranje. Zamjena probnog (`avoid`) je
    // pravi stih — inače bi ga obavijest mijenjala u krug.
    const firstEver = !s.welcomed && !Object.values(s.days).some((e) => e.seen) && !avoid
    const id = firstEver && first ? first : (scheduledId(poolOf(verses), pickable(verses), today, plan) ?? verses[0]?.id)
    if (id) days[today] = firstEver && first ? { id, pre: 1 } : { id }
  }
  return { ...s, days }
}

/** Probni stih koji je upravo zamijenjen — pravo izvlačenje ga zaobiđe. */
let avoid: string | undefined

/**
 * Stih koji ovaj uređaj ima za `date`. `null` dok se ne zna (server, prvi
 * frejm). `fresh`: danas još nije zavrćen — tombola, stih se ne smije vidjeti.
 */
export function useDraw(date: string, verses: ListVerse[], plan: Plan, on = true): { verse: Verse; fresh: boolean } | null {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null)
  const byId = useMemo(() => new Map<string, Verse>(verses.map((v) => [v.id, v])), [verses])

  // prvi stih svakom novom korisniku (lib/text.ts) — i kad je arhiviran; samo s pjesmom
  const first = useMemo(() => verses.find((v) => isFirstVerse(v.text) && hasSong(v))?.id, [verses])

  const entry = raw == null ? undefined : parse(raw).days[date]
  const verse = entry ? byId.get(entry.id) : undefined
  const ready = raw != null
  const missing = ready && !verse

  // novi dan (i "izvuci ponovo" u dev traci): izvuci današnji
  useEffect(() => {
    if (!on || !missing) return
    save(settle(parse(snapshot()), date, verses, plan, byId, avoid, first))
  }, [on, missing, date, verses, plan, byId, first])

  if (!on || !verse || !entry) return null
  return { verse, fresh: !entry.seen }
}

/**
 * Papirić sletio — stih za `date` je izvučen. Tek od tad se otvara pravo na
 * stih; prikaz sam po sebi ne broji (ubiješ aplikaciju usred tombole —
 * sljedeće otvaranje je opet tombola).
 */
export function markSeen(date: string) {
  const s = parse(snapshot())
  const e = s.days[date]
  if (!e || e.seen) return
  s.days[date] = { ...e, seen: 1 }
  s.welcomed = 1
  save(s)
}

/**
 * Stih za `date` je na ekranu (izvučen). Prije podneva je to još jučerašnji
 * stih, s današnjim datumom — zapamti se da je i taj dan aplikacija otvorena
 * (`am`), pa niz ne pukne i kad se novi stih tog dana ne izvuče.
 */
export function markOpen(date: string) {
  if (shownDay(date) === date) return
  const s = parse(snapshot())
  const e = s.days[date]
  if (!e?.seen || e.am) return
  s.days[date] = { ...e, am: 1 }
  save(s)
}

/** Stih za `date` je probni (uvod poslije instalacije) — ne broji se kao današnji. */
export function isProbe(date: string): boolean {
  return Boolean(parse(snapshot()).days[date]?.pre)
}

/**
 * Stigla obavijest na dan instalacije: probni stih iz uvoda se ne broji —
 * dan se izvuče ispočetka (s tombolom). `false` ako stih za `date` nije probni.
 */
export function unseat(date: string, verses: ListVerse[], plan: Plan): boolean {
  const s = parse(snapshot())
  const e = s.days[date]
  if (!e?.pre) return false
  delete s.days[date]
  avoid = e.id
  // pravi stih odmah, u istom potezu — ekran ni na frejm ne ostane bez stiha
  save(settle(s, date, verses, plan, new Map(verses.map((v) => [v.id, v])), avoid))
  return true
}

/** Dev: zaboravi stih za `date` i dalje — izvuče se ponovo, s animacijom. */
export function redraw(date: string) {
  const s = parse(snapshot())
  for (const d of Object.keys(s.days)) if (d >= date) delete s.days[d]
  save(s)
}

/**
 * Niz: koliko dana zaredom, do `date` (dok današnji stih nije izvučen, do
 * jučer). Dan se broji kad je njegov stih izvučen — ili kad je aplikacija tog
 * dana otvorena samo ujutro (`am` na danu prije: na ekranu je još jučerašnji
 * stih, pa se novi ni ne izvuče). Na serveru i u prvom frejmu 0 — nikad iz
 * keširanog datuma.
 */
export function useStreak(date: string): number {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null)
  if (!raw) return 0
  const { days } = parse(raw)
  const kept = (d: string) => days[d]?.seen || days[addDays(d, -1)]?.am
  let d = days[date]?.seen ? date : addDays(date, -1)
  let n = 0
  for (; kept(d); d = addDays(d, -1)) n++
  return n
}
