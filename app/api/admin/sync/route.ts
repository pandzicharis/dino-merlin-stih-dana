import { NextResponse } from 'next/server'
import { isAdmin } from '@/lib/admin-auth'
import { readCatalog } from '@/lib/catalog'
import { CAN_FETCH } from '@/lib/audio-files'
import { audioFile } from '@/lib/audio-name'
import type { StoredLyrics } from '@/lib/lyrics-store'
import { startSync, syncState, type SyncItem } from '@/lib/song-sync'
import { GITHUB_TOKEN, dispatchAudio, gh } from '@/lib/github'
import { audioSlug } from '@/lib/text'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const denied = () => NextResponse.json({ error: 'Niste prijavljeni.' }, { status: 401 })

/**
 * Napredak sinhronizacije — rezultat svake pjesme. Lokalno iz posla u
 * pozadini; na produkciji (?since=…&songs=…) stanje GitHub posla pokrenutog
 * tada, a kad uspije, tekst izabranih pjesama iz onoga što je spremio.
 */
export async function GET(req: Request) {
  if (!(await isAdmin())) return denied()
  const q = new URL(req.url).searchParams
  const since = Number(q.get('since'))
  const body = !CAN_FETCH && since ? await remote(since, q.getAll('songs')) : { mode: CAN_FETCH ? 'local' : GITHUB_TOKEN ? 'github' : 'off', ...syncState() }
  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } })
}

type Run = { status: string; conclusion: string | null; html_url: string; created_at: string; head_branch: string; display_title: string }

/** GitHub posao pokrenut od `since` (prvi poslije): čeka se / radi / gotovo (uz tekst pjesama) / pao. */
async function remote(since: number, songs: string[]): Promise<{ job: 'wait' | 'run' | 'ok' | 'fail'; url?: string; items?: SyncItem[] }> {
  const r = await gh('/actions/workflows/audio.yml/runs?event=repository_dispatch&per_page=10').catch(() => null)
  if (!r?.ok) return { job: 'wait' }
  const runs = ((await r.json()) as { workflow_runs?: Run[] }).workflow_runs ?? []
  // sat Vercela i GitHuba se malo razlikuju
  const run = runs.filter((x) => x.display_title === 'sync' && Date.parse(x.created_at) >= since - 30_000).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))[0]
  if (!run) return { job: 'wait' }
  if (run.status !== 'completed') return { job: 'run', url: run.html_url }
  const fail = (error: string) => ({ job: 'fail' as const, url: run.html_url, items: songs.map((song): SyncItem => ({ song, audio: 'ok', lyrics: 'fail', error })) })
  if (run.conclusion !== 'success') return fail('GitHub posao nije uspio')
  // posao je commitovao tekstove na svoju granu
  const f = await gh(`/contents/data/lyrics.json?ref=${encodeURIComponent(run.head_branch)}`, { headers: { Accept: 'application/vnd.github.raw+json' } }).catch(() => null)
  const stored = f?.ok ? ((await f.json().catch(() => null)) as Record<string, StoredLyrics> | null) : null
  if (!stored) return fail('Tekst se nije mogao pročitati')
  return {
    job: 'ok',
    url: run.html_url,
    items: songs.map((song) => {
      const l = stored[audioFile(song)]
      return { song, audio: 'ok', lyrics: !l ? 'none' : l.synced ? 'synced' : l.lines.length ? 'plain' : 'none' }
    }),
  }
}

/**
 * Sinhronizuj izabrane pjesme (admin → Sinhronizacija): tekst s vremenima
 * redova (uz vlastite pjesme, lib/flags.ts, i zvuk koji fali). Lokalno odmah,
 * u pozadini (napredak u GET). Na produkciji spremi GitHub (SYNC_SONGS →
 * scripts/audio-sync.ts) — `at` je trenutak slanja, po njemu GET prati posao.
 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return denied()
  const body = (await req.json().catch(() => null)) as { songs?: unknown } | null
  const names = Array.isArray(body?.songs) ? body.songs.map((s) => String(s).trim().slice(0, 120)).filter(Boolean).slice(0, 60) : []
  if (!names.length) return NextResponse.json({ error: 'Nije izabrana nijedna pjesma.' }, { status: 400 })

  // link pjesme iz baze (vremena redova po videu, titlovi, zvuk) i njen stih (pjesma po stihu)
  const cat = await readCatalog()
  const list = names.map((song) => {
    const of = cat.verses.filter((v) => audioSlug(v.song) === audioSlug(song))
    return { song, youtube: of.find((v) => v.youtube)?.youtube, verse: of[0]?.text }
  })

  if (CAN_FETCH) {
    if (!startSync(list)) return NextResponse.json({ error: 'Sinhronizacija već radi.' }, { status: 409 })
    return NextResponse.json({ state: 'started' })
  }

  const at = Date.now()
  const fail = await dispatchAudio('sync', { songs: names.join('\n') })
  if (fail) return NextResponse.json({ error: fail }, { status: GITHUB_TOKEN ? 502 : 409 })
  return NextResponse.json({ state: 'github', at })
}
