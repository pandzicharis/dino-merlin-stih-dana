import { NextResponse } from 'next/server'
import { isAdmin } from '@/lib/admin-auth'
import { CAN_FETCH, readAlias, readDurations } from '@/lib/audio-files'
import { audioFile } from '@/lib/audio-name'
import { readCatalog } from '@/lib/catalog'
import { OWN_AUDIO } from '@/lib/flags'
import { readLyrics, setLyricsOffset, setLyricsOk, storeLyrics, type StoredLyrics } from '@/lib/lyrics-store'
import { albumSong, siteSongs, sitePicks } from '@/lib/dino-site'
import { coverOf, type LyricsSong } from '@/lib/song-lyrics'
import STORED from '@/data/lyrics.json'
import { GITHUB_TOKEN, dispatchAudio } from '@/lib/github'
import { audioSlug, youtubeId } from '@/lib/text'
import { lyricsDuration } from '@/lib/yt-duration'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Tekstovi svih pjesama sa dinomerlin.com (scripts/lyrics-all.ts) — prijedlozi
 * stiha u formi i lista pjesama (lib/song-lyrics.ts). `?song=<naziv>`: cio
 * zapis te pjesme, s vremenima redova.
 */
export async function GET(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Niste prijavljeni.' }, { status: 401 })
  const head = { 'Cache-Control': 'no-store' }
  const song = new URL(req.url).searchParams.get('song')?.trim().slice(0, 120)
  // lokalno svježe s diska (preslušavanje upravo upisuje), na produkciji iz objave
  const [stored, alias] = await Promise.all([CAN_FETCH ? readLyrics() : (STORED as Record<string, StoredLyrics>), readAlias()])
  if (song) return NextResponse.json({ lyrics: stored[audioFile(song, alias)] ?? null }, { headers: head })
  const [list, cat, durations] = await Promise.all([siteSongs().catch(() => []), readCatalog(), readDurations()])
  const count = new Map<string, number>()
  const video = new Map<string, string>()
  for (const v of cat.verses) {
    const k = audioFile(v.song, alias)
    count.set(k, (count.get(k) ?? 0) + 1)
    const id = youtubeId(v.youtube)
    if (id && !video.has(k)) video.set(k, id)
  }
  const seen = new Set<string>()
  const songs: LyricsSong[] = sitePicks(list, cat.verses.map((v) => v.song), (s) => audioFile(s, alias) in durations).map((p) => {
    const k = audioFile(p.song, alias)
    seen.add(k)
    const l = stored[k]
    return {
      song: p.song,
      title: p.title,
      album: p.album,
      ...(p.siteAlbum ? { siteAlbum: p.siteAlbum } : {}),
      ...(p.year ? { year: p.year } : {}),
      page: p.page,
      ...(l?.youtube || video.has(k) ? { youtube: l?.youtube ?? video.get(k) } : {}),
      lines: l?.lines ?? [],
      timed: l?.synced?.length ?? 0,
      cover: coverOf(l?.lines ?? [], l?.synced),
      verses: count.get(k) ?? 0,
      ...(typeof l?.ok === 'boolean' ? { ok: l.ok } : {}),
    }
  }).filter((s) => albumSong(s, s.verses > 0))
  // pjesme s tekstom kojih na sajtu (više) nema
  for (const [k, l] of Object.entries(stored)) {
    if (seen.has(k)) continue
    const v = cat.verses.find((x) => audioFile(x.song, alias) === k)
    songs.push({ song: v?.song ?? l.title, title: l.title, album: v?.album ?? '', ...(v?.year ? { year: v.year } : {}), ...(l.youtube ? { youtube: l.youtube } : {}), lines: l.lines, timed: l.synced?.length ?? 0, cover: coverOf(l.lines, l.synced), verses: count.get(k) ?? 0, ...(typeof l.ok === 'boolean' ? { ok: l.ok } : {}) })
  }
  return NextResponse.json({ songs }, { headers: head })
}

/**
 * Preuzmi tekst pjesme sada (admin → "Preuzmi tekst"), ili
 * sačuvaj pomak teksta (`offset`, kad LRC kasni ili žuri za pjesmom). Vremena
 * redova idu po trajanju YouTube videa (lib/yt-duration.ts); uz vlastite pjesme
 * (lib/flags.ts) po našem fajlu, pa tad pjesma mora biti preuzeta.
 * Lokalno odmah, u pozadini (stanje u /api/admin/audio); na produkciji GitHub
 * (`npm run audio`, LYRICS_RESYNC).
 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Niste prijavljeni.' }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { song?: string; offset?: number; ok?: boolean | null } | null
  const song = String(body?.song ?? '').trim().slice(0, 120)

  if (!song) return NextResponse.json({ error: 'Nedostaje naziv pjesme.' }, { status: 400 })

  // pregled pjesme (Pjesme): u redu / ne valja / nepregledano — samo lokalno, uz data/lyrics.json
  if (body && 'ok' in body) {
    if (!CAN_FETCH) return NextResponse.json({ error: 'Pregled ide lokalno.' }, { status: 409 })
    const ok = typeof body.ok === 'boolean' ? body.ok : undefined
    await setLyricsOk(audioFile(song, await readAlias()), ok)
    return NextResponse.json({ ok: ok ?? null })
  }

  // pomak teksta (sekunde, + = ranije) — lokalno odmah, na produkciji preko GitHuba
  if (body && 'offset' in body) {
    const offset = Math.round(Math.max(-10, Math.min(10, Number(body.offset) || 0)) * 100) / 100
    if (CAN_FETCH) {
      await setLyricsOffset(audioFile(song, await readAlias()), offset)
      return NextResponse.json({ offset })
    }
    const fail = await dispatchAudio('lyrics-offset', { song, offset: String(offset) })
    if (fail) return NextResponse.json({ error: fail }, { status: GITHUB_TOKEN ? 502 : 409 })
    return NextResponse.json({ offset, note: 'Pomak stiže uz sljedeću objavu (~3 min).' })
  }

  if (CAN_FETCH) {
    const [alias, secs, cat] = await Promise.all([readAlias(), readDurations(), readCatalog()])
    const file = audioFile(song, alias)
    if (OWN_AUDIO && !(file in secs)) return NextResponse.json({ error: 'Prvo pjesma — tekst ide uz nju.' }, { status: 409 })
    // link (vremena po videu, titlovi) i stih (pjesma po stihu) iz kataloga
    const of = cat.verses.filter((v) => audioSlug(v.song) === audioSlug(song))
    const youtube = of.find((v) => v.youtube)?.youtube
    lyricsDuration(file, youtube, secs)
      .then((d) => storeLyrics(file, song, d, true, { youtube, verse: of[0]?.text }))
      .catch(() => {})
    return NextResponse.json({ state: 'loading' })
  }
  const fail = await dispatchAudio('lyrics-sync', { song })
  if (fail) return NextResponse.json({ error: fail }, { status: GITHUB_TOKEN ? 502 : 409 })
  return NextResponse.json({ state: 'loading' })
}
