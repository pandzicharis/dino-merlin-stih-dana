import { NextResponse } from 'next/server'
import { isAdmin } from '@/lib/admin-auth'
import { CatalogError, readCatalog } from '@/lib/catalog'
import { isValidISODate, verseDayInTz } from '@/lib/date'
import { readPlan, writePlan } from '@/lib/schedule-store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const deny = () => NextResponse.json({ error: 'Niste prijavljeni.' }, { status: 401 })

/** Kalendar: upisani dani i današnji dan stiha (on i prošli se ne mijenjaju). */
export async function GET() {
  if (!(await isAdmin())) return deny()
  return NextResponse.json({ plan: await readPlan(), today: verseDayInTz() }, { headers: { 'Cache-Control': 'no-store' } })
}

type Days = Record<string, { id: string; m?: boolean } | null>

/**
 * `{ days: { [dan]: { id, m? } | null } }` — stih za dan (`m`: admin ga
 * izabrao, bez `m` sidro); null — dan ide redom. Prevlačenje šalje više dana odjednom.
 */
export async function PUT(req: Request) {
  if (!(await isAdmin())) return deny()
  const b = (await req.json().catch(() => null)) as { days?: Days } | null
  const today = verseDayInTz()
  const entries = b?.days && typeof b.days === 'object' ? Object.entries(b.days) : []
  if (!entries.length || entries.length > 8 || entries.some(([d]) => !isValidISODate(d))) {
    return NextResponse.json({ error: 'Neispravan dan.' }, { status: 400 })
  }
  if (entries.some(([d]) => d <= today)) return NextResponse.json({ error: 'Taj dan se više ne mijenja.' }, { status: 400 })
  const ids = entries.flatMap(([, v]) => (v ? [v.id] : []))
  if (ids.length) {
    const active = new Set((await readCatalog()).verses.filter((v) => v.active).map((v) => v.id))
    if (ids.some((id) => typeof id !== 'string' || !active.has(id))) return NextResponse.json({ error: 'Stih nije aktivan.' }, { status: 400 })
  }
  try {
    await writePlan(Object.fromEntries(entries.map(([d, v]) => [d, v ? { id: v.id, m: Boolean(v.m) } : null])))
  } catch (e) {
    const msg = e instanceof CatalogError ? e.message : 'Upis nije uspio.'
    return NextResponse.json({ error: msg }, { status: e instanceof CatalogError ? 400 : 500 })
  }
  return NextResponse.json({ plan: await readPlan(), today })
}
