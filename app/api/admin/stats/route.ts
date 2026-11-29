import { NextResponse } from 'next/server'
import { isAdmin } from '@/lib/admin-auth'
import { readCatalog } from '@/lib/catalog'
import { supabase } from '@/lib/supabase'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/** stih sa zbirom za period */
export type StatRow = { id: string; text: string; song: string; album: string; mood: string; opens: number; saves: number; shares: number }
/** dan perioda: otvoreni stihovi i dolasci uređaja */
export type StatDay = { day: string; opens: number; app: number; web: number }
/** uređaji: instalacije (od početka brojanja i u periodu), obavijesti (sve i nove) */
export type StatDevices = { installs: number; fresh: number; push: number | null; pushNew: number; app: boolean }

/**
 * Statistika za admina (admin → Statistika): zbir otvaranja, čuvanja i
 * dijeljenja po stihu za zadnjih `days` dana (supabase/schema.sql `verse_stats`).
 * Uz to po danu, i uređaji: instalacije (`app_stats`) i obavijesti (`push_subscriptions`).
 * `state`: ok, off (nema baze — lokalno), setup (tabela još nije napravljena).
 */
export async function GET(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Niste prijavljeni.' }, { status: 401 })
  const days = Math.max(1, Math.min(365, Math.round(Number(new URL(req.url).searchParams.get('days')) || 30)))
  const db = supabase()
  if (!db) return NextResponse.json({ state: 'off', days })

  const from = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10)
  const [{ data, error }, app, push] = await Promise.all([
    db.from('verse_stats').select('verse_id, day, opens, saves, shares').gte('day', from).limit(50_000),
    db.from('app_stats').select('day, installs, app_opens, web_opens').limit(5_000),
    db.from('push_subscriptions').select('created_at').limit(100_000),
  ])
  if (error) {
    const setup = ['PGRST205', '42P01', 'PGRST202', '42883'].includes(error.code ?? '')
    return NextResponse.json({ state: setup ? 'setup' : 'error', days, message: error.message })
  }

  // svaki dan perioda, i oni bez ijednog broja
  const daily = new Map<string, StatDay>()
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10)
    daily.set(day, { day, opens: 0, app: 0, web: 0 })
  }
  const sum = new Map<string, { opens: number; saves: number; shares: number }>()
  for (const r of (data ?? []) as { verse_id: string; day: string; opens: number; saves: number; shares: number }[]) {
    const d = daily.get(r.day)
    if (d) d.opens += r.opens
    const s = sum.get(r.verse_id) ?? { opens: 0, saves: 0, shares: 0 }
    s.opens += r.opens
    s.saves += r.saves
    s.shares += r.shares
    sum.set(r.verse_id, s)
  }
  const cat = await readCatalog()
  const rows: StatRow[] = cat.verses
    .filter((v) => sum.has(v.id))
    .map((v) => ({ id: v.id, text: v.text, song: v.song, album: v.album, mood: v.mood, ...sum.get(v.id)! }))
  const totals = rows.reduce((t, r) => ({ opens: t.opens + r.opens, saves: t.saves + r.saves, shares: t.shares + r.shares }), { opens: 0, saves: 0, shares: 0 })
  const devices: StatDevices = { installs: 0, fresh: 0, push: push.error ? null : (push.data?.length ?? 0), pushNew: 0, app: !app.error }
  for (const r of (app.data ?? []) as { day: string; installs: number; app_opens: number; web_opens: number }[]) {
    devices.installs += r.installs
    const d = daily.get(r.day)
    if (!d) continue
    devices.fresh += r.installs
    d.app += r.app_opens
    d.web += r.web_opens
  }
  for (const r of (push.data ?? []) as { created_at: string }[]) if (r.created_at.slice(0, 10) >= from) devices.pushNew++
  return NextResponse.json({ state: 'ok', days, totals, rows, daily: [...daily.values()], devices }, { headers: { 'Cache-Control': 'no-store' } })
}
