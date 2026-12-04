'use client'

import { useMemo, useSyncExternalStore } from 'react'
import { MOOD_KEYS, type Mood } from '@/data/moods'
import { msUntilNextDay, readDevParams, verseDayInTz } from './date'

/**
 * URL i localStorage su vanjski store-ovi — čitaju se kroz useSyncExternalStore,
 * ne kroz useEffect + setState. Snapshot je uvijek string da referenca ostane
 * stabilna između rendera.
 */

function subscribeTo(events: string[]) {
  return (cb: () => void) => {
    events.forEach((e) => window.addEventListener(e, cb))
    return () => events.forEach((e) => window.removeEventListener(e, cb))
  }
}

/* ── današnji datum ─────────────────────────────────────────── */

/**
 * "Danas" je vanjski store, ne vrijednost sa servera.
 *
 * Stranica je ISR i servira se s CDN-a, pa poslije podneva HTML zna do sat
 * vremena nositi jučerašnji datum. Uz to aplikacija s početnog ekrana stoji
 * otvorena danima — bez ovoga bi joj stih ostao zamrznut na danu kad je
 * zadnji put učitana.
 *
 * Server i dalje daje prvi datum, pa hidratacija ne treperi; klijent ga
 * ispravi tek kad stvarno treba.
 */
function subscribeToday(cb: () => void) {
  let timer: ReturnType<typeof setTimeout>

  // Jedan tajmer do podneva (novi dan stiha) umjesto stalnog provjeravanja. Kad je aplikacija
  // u pozadini, tajmere zna prispavati sistem — zato uz njega idu i buđenja.
  const schedule = () => {
    timer = setTimeout(
      () => {
        cb()
        schedule()
      },
      Math.min(msUntilNextDay() + 1000, 2 ** 31 - 1),
    )
  }
  schedule()

  // stigla obavijest (service worker javi otvorenoj aplikaciji) — novi dan
  // je počeo i kad je tajmer prispavan; inače tombola izvuče jučerašnji stih
  const onMessage = (e: MessageEvent) => {
    if (e.data?.type === 'stihdana:izvuci') cb()
  }

  window.addEventListener('focus', cb)
  document.addEventListener('visibilitychange', cb)
  navigator.serviceWorker?.addEventListener('message', onMessage)
  return () => {
    clearTimeout(timer)
    window.removeEventListener('focus', cb)
    document.removeEventListener('visibilitychange', cb)
    navigator.serviceWorker?.removeEventListener('message', onMessage)
  }
}

/** Dan stiha koji aplikacija smatra današnjim — mijenja se u 11:55 u Sarajevu (obavijest u 12). */
export function useToday(serverDate: string): string {
  return useSyncExternalStore(subscribeToday, verseDayInTz, () => serverDate)
}

/* ── dev override (datum / stih / mood) ─────────────────────── */

const subscribeDev = subscribeTo(['devdatechange', 'popstate'])

function devSnapshot(): string {
  // van dev moda vraća prazno — osim u prezentaciji (lib/deck.ts)
  const p = readDevParams()
  return `${p.date ?? ''}|${p.verseId ?? ''}|${p.mood ?? ''}`
}

export function useDevParams(serverDate: string): {
  date: string
  verseId: string | null
  mood: Mood | undefined
} {
  const snap = useSyncExternalStore(subscribeDev, devSnapshot, () => '')
  const today = useToday(serverDate)

  return useMemo(() => {
    const [date, verseId, mood] = snap.split('|')
    return {
      // U produkciji je `date` uvijek prazan i ostaje stvarni današnji datum.
      date: date || today,
      verseId: verseId || null,
      mood: mood && (MOOD_KEYS as string[]).includes(mood) ? (mood as Mood) : undefined,
    }
  }, [snap, today])
}

/* ── obavijesti ─────────────────────────────────────────────── */

const NOTIFY = 'stihdana:notify'
const subscribeNotify = subscribeTo(['notifychange', 'storage'])

function notifySnapshot(): string {
  try {
    return localStorage.getItem(NOTIFY) ?? 'true'
  } catch {
    return 'true'
  }
}

/** Korisnikov prekidač za obavijesti. Sinhrono — zvono se ne smije čekati. */
export function useNotifyIntent(): boolean {
  return useSyncExternalStore(subscribeNotify, notifySnapshot, () => 'true') === 'true'
}

/** Je li klijent već hidratiran (za stvari koje ne smiju renderati na serveru). */
export function useMounted(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )
}

/**
 * Računar: širok ekran i miš. Telefon i tablet (i uski prozor) imaju isti
 * raspored — donju traku i ladice odozdo; računar dugmad u zaglavlju i ladice
 * kao panel na sredini. Isti uslov je u CSS-u kao `wide:` (app/globals.css),
 * pa se JS i stilovi ne mogu razići.
 */
export const WIDE_MEDIA = '(min-width: 1024px) and (pointer: fine)'
function subscribeWide(cb: () => void) {
  const mq = window.matchMedia(WIDE_MEDIA)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}
/**
 * Računar (`WIDE_MEDIA`): dugmad su gore u zaglavlju; na telefonu i tabletu
 * su u donjoj traci (components/NavBar.tsx). Na serveru i u prvom kadru — telefon.
 */
export function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE_MEDIA).matches, () => false)
}

/* ── favoriti i niz dana ────────────────────────────────────── */

const subscribeFavorites = subscribeTo(['favchange', 'storage'])

function favoritesSnapshot(): string {
  try {
    return localStorage.getItem('stihdana:favorites') ?? '[]'
  } catch {
    return '[]'
  }
}

const subscribeLoved = subscribeTo(['lovedchange', 'storage'])
const lovedSnapshot = () => {
  try {
    return `${localStorage.getItem('stihdana:omiljene') ?? '[]'}|${localStorage.getItem('stihdana:slusano') ?? '{}'}`
  } catch {
    return '[]|{}'
  }
}

const lovedIdsSnapshot = () => {
  try {
    return localStorage.getItem('stihdana:omiljene') ?? '[]'
  } catch {
    return '[]'
  }
}
/** omiljene kao skup — jedan za sve zvjezdice (parsira se jednom po promjeni) */
let lovedSetFor = ''
let lovedSet = new Set<string>()
function lovedHas(id: string): boolean {
  const snap = lovedIdsSnapshot()
  if (snap !== lovedSetFor) {
    lovedSetFor = snap
    try {
      const v: unknown = JSON.parse(snap)
      lovedSet = new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
    } catch {
      lovedSet = new Set()
    }
  }
  return lovedSet.has(id)
}
/** Je li pjesma `id` u omiljenim — iznova se crta samo zvjezdica koja se promijenila. */
export function useIsLoved(id: string): boolean {
  return useSyncExternalStore(subscribeLoved, () => lovedHas(id), () => false)
}

/** Samo omiljene (bez brojanja slušanja) — za zvjezdice: ne crtaju se iznova kad pjesma krene. */
export function useLovedIds(): string[] {
  const snap = useSyncExternalStore(subscribeLoved, lovedIdsSnapshot, () => '[]')
  return useMemo(() => {
    try {
      const v: unknown = JSON.parse(snap)
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  }, [snap])
}

/** Omiljene pjesme (id-evi stihova) i koliko je koja slušana. Na serveru prazno. */
export function useLoved(): { ids: string[]; plays: Record<string, number> } {
  const snap = useSyncExternalStore(subscribeLoved, lovedSnapshot, () => '[]|{}')
  return useMemo(() => {
    const [a, b] = snap.split('|')
    try {
      const ids: unknown = JSON.parse(a)
      const plays: unknown = JSON.parse(b)
      return {
        ids: Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : [],
        plays: plays && typeof plays === 'object' ? (plays as Record<string, number>) : {},
      }
    } catch {
      return { ids: [], plays: {} }
    }
  }, [snap])
}

/** Sačuvani stihovi, najnoviji prvi. Na serveru prazno. */
export function useFavorites(): string[] {
  const snap = useSyncExternalStore(subscribeFavorites, favoritesSnapshot, () => '[]')
  return useMemo(() => {
    try {
      const v = JSON.parse(snap)
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  }, [snap])
}
