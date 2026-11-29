import { isAdmin } from '@/lib/admin-auth'
import { CAN_FETCH, readAlias, readDurations } from '@/lib/audio-files'
import { audioFile } from '@/lib/audio-name'
import { fetchLyrics, keepLyrics, readLyrics, type StoredLyrics } from '@/lib/lyrics-store'
import { GITHUB_TOKEN, commitLyrics, dispatchAudio } from '@/lib/github'
import { lyricsDuration } from '@/lib/yt-duration'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Tekst pjesme kad se stih sačuva (admin → modal čuvanja), korak po korak —
 * red JSON-a po događaju: `step` (video, site, verse, lrclib, captions, listen,
 * store), pa `done`.
 *
 * Lokalno sve odmah: i preslušavanje pjesme kad vremena nema nigdje, pa upis u
 * data/lyrics.json. Na produkciji: tekst koji već prati pjesmu (LRCLIB) ide
 * pravo u repo (GitHub API, par sekundi); bez vremena redova titl i
 * preslušavanje radi GitHub posao — `done.github` je trenutak slanja, po njemu
 * admin prati posao (/api/admin/sync).
 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return Response.json({ error: 'Niste prijavljeni.' }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { song?: string; youtube?: string; verse?: string } | null
  const song = String(body?.song ?? '').trim().slice(0, 120)
  const youtube = String(body?.youtube ?? '').trim().slice(0, 200) || undefined
  const verse = String(body?.verse ?? '').trim().slice(0, 400) || undefined
  if (!song) return Response.json({ error: 'Nedostaje naziv pjesme.' }, { status: 400 })

  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
      const done = (l: StoredLyrics | null, extra: object = {}) =>
        send({ type: 'done', lyrics: !l ? null : l.synced ? 'synced' : l.lines.some(Boolean) ? 'plain' : null, lines: l?.lines.filter(Boolean).length ?? 0, ...extra })
      try {
        send({ type: 'step', key: 'video', state: 'run' })
        const [alias, secs, stored] = await Promise.all([readAlias(), readDurations(), readLyrics()])
        const file = audioFile(song, alias)
        const duration = await lyricsDuration(file, youtube, secs)
        send({ type: 'step', key: 'video', state: duration ? 'ok' : 'none', secs: Math.round(duration) })

        const l = await fetchLyrics(song, duration, true, { youtube, verse, lines: stored[file]?.lines, listen: CAN_FETCH }, (s) => send({ type: 'step', ...s }))

        if (CAN_FETCH) {
          send({ type: 'step', key: 'store', state: 'run' })
          if (l) await keepLyrics(file, l)
          send({ type: 'step', key: 'store', state: l ? 'ok' : 'fail' })
          return done(l)
        }

        // produkcija: svoja vremena (titl, preslušavanje) pravi GitHub — uz izmjereno trajanje, ako mu YouTube ne da stranicu
        if (youtube && GITHUB_TOKEN) {
          const at = Date.now()
          const fail = await dispatchAudio('sync', { songs: song, song, youtube, ...(duration ? { duration: String(Math.round(duration * 10) / 10) } : {}) })
          if (!fail) return done(l, { github: at })
          send({ type: 'step', key: 'store', state: 'fail', error: fail })
        }
        // bez GitHuba (ili videa): šta je nađeno, pravo u repo
        if (l) {
          send({ type: 'step', key: 'store', state: 'run' })
          const fail = await commitLyrics(file, l, song)
          send({ type: 'step', key: 'store', state: fail ? 'fail' : 'ok', ...(fail ? { error: fail } : {}) })
          return done(l, { published: !fail })
        }
        done(l)
      } catch (e) {
        send({ type: 'error', message: (e as Error).message })
      } finally {
        controller.close()
      }
    },
  })
  return new Response(stream, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}
