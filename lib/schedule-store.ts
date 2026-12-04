/**
 * Raspored — SAMO SERVER. Gdje se čuva upisan dan (lib/schedule.ts):
 *   1. Supabase `verse_schedule` (supabase/schema.sql)
 *   2. `.data/schedule.json` — samo u razvoju, kao katalog
 * Javni sajt ga čita keširano, uz katalog (osvježi se na izmjenu iz admina).
 */

import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { unstable_cache, revalidatePath, revalidateTag } from 'next/cache'
import { CatalogError, readCatalog, writable } from './catalog'
import { addDays, verseDayInTz } from './date'
import { trimPlan, verseOfDay, type Plan } from './schedule'
import { supabase } from './supabase'

const TAG = 'schedule'
const FILE = join(process.cwd(), '.data', 'schedule.json')
const DEV = process.env.NODE_ENV !== 'production' || !process.env.VERCEL

const missing = (code?: string) => code === 'PGRST205' || code === '42P01' || code === '42703' || code === 'PGRST204'

type Row = { day: string; verse_id: string; manual: boolean | null }

async function readFile(): Promise<Plan> {
  if (!DEV) return {}
  try {
    return JSON.parse(await fs.readFile(FILE, 'utf8')) as Plan
  } catch {
    return {}
  }
}

/** Cijeli plan, bez keša (admin). */
export async function readPlan(): Promise<Plan> {
  const db = supabase()
  if (db) {
    const r = await db.from('verse_schedule').select('day,verse_id,manual').order('day').range(0, 9999)
    if (!r.error) {
      const plan: Plan = {}
      for (const x of r.data as Row[]) plan[x.day] = x.manual ? { id: x.verse_id, m: 1 } : { id: x.verse_id }
      if (Object.keys(plan).length || !DEV) return plan
    } else if (!missing(r.error.code)) {
      console.error('[schedule]', r.error.message)
      return {}
    }
  }
  return readFile()
}

/** Za javni sajt: keširano, samo dani koji trebaju za račun od juče naprijed. */
export const getPlan = unstable_cache(
  async () => trimPlan(await readPlan(), addDays(verseDayInTz(), -7)),
  ['schedule-v1'],
  { tags: [TAG], revalidate: 3600 },
)

/** Upiši dane: stih (`m` = admin ga izabrao) ili null — dan ide redom. */
export async function writePlan(days: Record<string, { id: string; m?: boolean } | null>): Promise<void> {
  const target = await writable()
  if (!target) throw new CatalogError('Baza nije postavljena — pokreni supabase/schema.sql u Supabase SQL Editoru.')
  if (target === 'file') {
    const plan = await readFile()
    for (const [d, v] of Object.entries(days)) {
      if (v) plan[d] = v.m ? { id: v.id, m: 1 } : { id: v.id }
      else delete plan[d]
    }
    await fs.mkdir(join(process.cwd(), '.data'), { recursive: true })
    await fs.writeFile(FILE, JSON.stringify(plan, null, 2))
  } else {
    const db = supabase()!
    const up = Object.entries(days).filter((e): e is [string, { id: string; m?: boolean }] => Boolean(e[1]))
    const del = Object.keys(days).filter((d) => !days[d])
    if (up.length) {
      const r = await db.from('verse_schedule').upsert(up.map(([day, v]) => ({ day, verse_id: v.id, manual: Boolean(v.m) })))
      if (r.error) throw new CatalogError(missing(r.error.code) ? 'Kalendar: pokreni supabase/schema.sql u Supabase SQL Editoru.' : r.error.message)
    }
    if (del.length) {
      const r = await db.from('verse_schedule').delete().in('day', del)
      if (r.error) throw new CatalogError(r.error.message)
    }
  }
  revalidateTag(TAG, { expire: 0 })
  revalidatePath('/')
}

/**
 * Prije izmjene kataloga: današnji stih se upiše kao sidro (ako dan već nije
 * upisan), pa novi ili arhiviran stih pomjeri krug tek od sutra. Ne uspije li — izmjena ide svejedno.
 */
export async function keepToday(): Promise<void> {
  try {
    const day = verseDayInTz()
    const plan = await readPlan()
    if (plan[day]) return
    const id = verseOfDay((await readCatalog()).verses, day, plan)
    if (id) await writePlan({ [day]: { id } })
  } catch (e) {
    console.error('[schedule]', (e as Error).message)
  }
}

/**
 * Nov stih ide prvi slobodan dan od sutra, kao izbor — umetnut, pa krug
 * poslije nastavi gdje je stao. Ne čeka da krug dođe do kraja kataloga. Ne uspije li — stih je svejedno dodan.
 */
export async function queueNew(id: string): Promise<void> {
  try {
    const plan = await readPlan()
    let day = addDays(verseDayInTz(), 1)
    while (plan[day]) day = addDays(day, 1)
    await writePlan({ [day]: { id, m: true } })
  } catch (e) {
    console.error('[schedule]', (e as Error).message)
  }
}
