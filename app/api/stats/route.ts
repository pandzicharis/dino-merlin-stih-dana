import { getCatalog } from '@/lib/catalog'
import { supabase } from '@/lib/supabase'

export const runtime = 'nodejs'

const KINDS = ['open', 'save', 'share'] as const
/** uređaj, bez stiha (lib/stats-client.ts trackVisit) */
const VISITS = ['install', 'app', 'web'] as const

/**
 * Statistika stiha (lib/stats-client.ts): `{ id, kind }` → +1 za taj stih i
 * današnji dan (supabase/schema.sql `bump_verse_stat`); `{ kind: install | app | web }`
 * → uređaji (`bump_app_stat`). Bez ličnih podataka.
 * Samo postojeći stihovi i samo s ovog sajta; bez baze (lokalno) ne radi ništa.
 */
/**
 * Koliko uređaja danas čita stih (`?id=`) — za pilulu "Danas ga čita" na
 * početnoj. CDN drži odgovor dvije minute, pa baza dobije par upita, ne
 * po jedan za svakog čitaoca.
 */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('id')?.slice(0, 120)
  const cache = { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' }
  const db = supabase()
  if (!id || !db) return Response.json({ n: 0 }, { headers: cache })
  const day = new Date().toISOString().slice(0, 10)
  const { data } = await db.from('verse_stats').select('opens').eq('verse_id', id).eq('day', day).maybeSingle()
  return Response.json({ n: data?.opens ?? 0 }, { headers: cache })
}

export async function POST(req: Request) {
  const origin = req.headers.get('origin')
  if (origin && new URL(origin).host !== new URL(req.url).host) return new Response(null, { status: 403 })
  const body = (await req.json().catch(() => null)) as { id?: unknown; kind?: unknown } | null
  const id = typeof body?.id === 'string' ? body.id.slice(0, 120) : ''
  const visit = VISITS.find((k) => k === body?.kind)
  const kind = KINDS.find((k) => k === body?.kind)
  if (!visit && (!id || !kind)) return new Response(null, { status: 400 })

  const db = supabase()
  if (!db) return new Response(null, { status: 204 })
  if (visit) {
    const { error } = await db.rpc('bump_app_stat', { kind: visit })
    if (error) console.warn('[statistika]', error.message)
    return new Response(null, { status: 204 })
  }
  if (!(await getCatalog()).verses.some((v) => v.id === id)) return new Response(null, { status: 204 })
  // tabele još nema (SQL nije pokrenut) — tiho, aplikacija ništa ne čeka
  const { error } = await db.rpc('bump_verse_stat', { vid: id, kind })
  if (error) console.warn('[statistika]', error.message)
  return new Response(null, { status: 204 })
}
