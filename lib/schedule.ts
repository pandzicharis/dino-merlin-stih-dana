/**
 * Raspored stihova po danima — isti račun na serveru (admin, kalendar) i na
 * uređaju (lib/draw.ts), bez ijednog upita po posjetiocu.
 *
 *   redom     stihovi idu redom kataloga, krug za krugom — svaki dan sljedeći
 *   izbor     admin za određeni dan izabere stih (kalendar) — taj dan je on, a
 *             dani poslije nastavljaju od njega
 *   danas     izmjena kataloga (novi, arhiviran stih) pomjeri krug tek od
 *             sutra: prije izmjene se današnji stih upiše kao sidro (`keepToday`)
 *
 * Plan nosi samo dane koje je neko upisao (izbor admina i sidra); ostalo je račun.
 */

import type { Verse } from '@/data/verses'
import AUDIO from '@/data/audio.json'
import { audioFile } from './audio-name'
import { daysSinceEpoch } from './date'
import { OWN_AUDIO } from './flags'
import { isFirstVerse, youtubeId } from './text'

/** Upisan dan: stih i je li ga admin sam izabrao (`m`); bez `m` — sidro (današnji stih prije izmjene kataloga). */
export type PlanDay = { id: string; m?: 1 }
export type Plan = Record<string, PlanDay>

type ListVerse = Verse & { active?: boolean }

const DURATIONS: Record<string, number> = AUDIO

/** Ima li stih pjesmu: vlastiti fajl (lib/flags.ts), inače video na YouTubeu. */
export const hasSong = (v: Verse) =>
  OWN_AUDIO ? audioFile(v.song) in DURATIONS || process.env.NODE_ENV === 'development' : Boolean(youtubeId(v.youtube))

/**
 * Krug: aktivni stihovi s pjesmom, redom kataloga — bez pjesme bi plejer ispod
 * stiha bio nijem. Nijedan nema pjesmu (ili su svi arhivirani) → svi, da krug
 * nikad nije prazan. Dobrodošlice ("Mir svim dobrim ljudima") nema — ona je samo prvi stih.
 */
export function poolOf(verses: ListVerse[]): string[] {
  const rest = verses.filter((v) => !isFirstVerse(v.text))
  const list = rest.length ? rest : verses
  const a = list.filter((v) => v.active !== false)
  const base = a.length ? a : list
  const ready = base.filter(hasSong)
  return (ready.length ? ready : base).map((v) => v.id)
}

/** Koje stihove admin smije izabrati za dan: svi aktivni. */
export const pickable = (verses: ListVerse[]) => new Set(verses.filter((v) => v.active !== false).map((v) => v.id))

/**
 * Stih dana `day`: izbor za taj dan (ako je stih još aktivan); inače nastavak
 * od zadnjeg upisanog dana prije njega; bez ičeg — redom od početka.
 */
export function scheduledId(pool: string[], allowed: Set<string>, day: string, plan: Plan): string | undefined {
  const own = plan[day]?.id
  if (own && allowed.has(own)) return own
  const n = pool.length
  if (!n) return undefined
  const at = daysSinceEpoch(day)
  for (const k of Object.keys(plan)
    .filter((d) => d < day)
    .sort()
    .reverse()) {
    const j = pool.indexOf(plan[k].id)
    if (j >= 0) return pool[(j + at - daysSinceEpoch(k)) % n]
  }
  return pool[((at % n) + n) % n]
}

/** Stih dana za cijelu listu stihova (kalendar, sidro). */
export function verseOfDay(verses: ListVerse[], day: string, plan: Plan): string | undefined {
  return scheduledId(poolOf(verses), pickable(verses), day, plan)
}

/** Plan koji ide uz stranicu: dani od `from` naprijed i zadnji upisan prije — dovoljno za račun. */
export function trimPlan(plan: Plan, from: string): Plan {
  const out: Plan = {}
  let before: string | undefined
  for (const d of Object.keys(plan)) {
    if (d >= from) out[d] = plan[d]
    else if (!before || d > before) before = d
  }
  if (before) out[before] = plan[before]
  return out
}
