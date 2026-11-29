/**
 * Vremena redova preslušavanjem pjesme — SAMO SERVER, gdje ima yt-dlp-a i
 * Pythona sa stable-ts (GitHub, .github/workflows/audio.yml; računar ako je
 * instaliran). Zadnji izvor: tekst postoji, a vremena nema ni na LRCLIB-u ni
 * na titlu. Zvuk videa koji aplikacija pušta se preuzme, Whisper zapiše šta
 * se pjeva i naš tekst se poravna sa zapisom (scripts/align-lyrics.py) — riječi
 * ostaju naše, iz zapisa je samo kad koji red počne; refren koji se ponovi
 * ponovi se i u tekstu. Nesigurno otpadne. Zvuk se odmah obriše — YouTube je izvor.
 */

import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { SyncedLine } from './lrclib'
import { youtubeId } from './text'
import { run, watch, ytdlp } from './ytdlp'

const SCRIPT = path.join(process.cwd(), 'scripts', 'align-lyrics.py')

/* jedna pjesma se presluša jednom po procesu (skripte ponavljaju krug kad LRCLIB ne odgovori) */
const g = globalThis as typeof globalThis & { __stihAlign?: Map<string, Promise<SyncedLine[] | null>> }
const memo = (g.__stihAlign ??= new Map())

/** Redovi `lines` (prazan red = nova strofa) s vremenom po zvuku videa `link`; null kad ne ide (nema alata, nesigurno, preko kraja). */
export function alignedOf(link: string | undefined, lines: string[], duration = 0): Promise<SyncedLine[] | null> {
  const id = youtubeId(link)
  const rows = lines.map((l) => l.trim())
  if (!id || process.env.VERCEL || rows.filter(Boolean).length < 4) return Promise.resolve(null)
  const key = `${id}|${rows.join('\n')}`
  let job = memo.get(key)
  if (!job) memo.set(key, (job = align(id, rows, duration)))
  return job
}

async function align(id: string, rows: string[], duration: number): Promise<SyncedLine[] | null> {
  const tmp = await mkdtemp(path.join(tmpdir(), 'stih-sluh-'))
  try {
    // najmanji m4a (Whisperu je dovoljan, a afconvert bez ffmpeg-a čita samo m4a) — brže preuzimanje
    await ytdlp(['-f', 'ba[ext=m4a][abr<100]/ba[ext=m4a]/ba', '--no-playlist', '-q', '-N', '4', '-o', path.join(tmp, 'zvuk.%(ext)s'), watch(id)])
    const audio = (await readdir(tmp)).find((f) => f.startsWith('zvuk.'))
    if (!audio) return miss(id, 'zvuk se nije preuzeo')
    const list = path.join(tmp, 'redovi.json')
    await writeFile(list, JSON.stringify(rows))
    const out = JSON.parse(await run(process.env.ALIGN_PYTHON || 'python3', [SCRIPT, path.join(tmp, audio), list])) as { lines: SyncedLine[] }
    const got = out.lines
    if (got.length < 4 || got.some((r, i) => i > 0 && r.t <= got[i - 1].t) || (duration && got[got.length - 1].t > duration)) return miss(id, 'vremena ne sjedaju')
    return got
  } catch (e) {
    return miss(id, (e as Error).message)
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => {})
  }
}

/** Zašto nije išlo — na GitHubu kao upozorenje posla (vidi se i bez prava na log). */
function miss(id: string, why: string): null {
  // istekla prijava (YT_COOKIES) je pravi razlog — ispred "not a bot" koji slijedi
  const lines = why.trim().split('\n')
  const last = (lines.find((l) => l.includes('no longer valid')) ?? lines.pop())?.slice(0, 300) ?? ''
  console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : ''}Preslušavanje ${id}: ${last}`)
  return null
}
