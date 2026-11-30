/**
 * Tekstovi pjesama kod nas — SAMO SERVER (i skripte).
 *
 *   data/lyrics.json   { ime-fajla: { title, lines, url?, synced? } }
 *
 * Kao pjesma (public/audio) i trajanje (data/audio.json): kad se pjesma
 * preuzme — admin lokalno, `npm run audio`, GitHub (.github/workflows/audio.yml)
 * — uz nju se jednom spremi i tekst: s dinomerlin.com (lib/dino-site.ts) i s
 * vremenom redova po njenom videu (titl, preslušavanje); rezerva je LRCLIB (lib/lrclib.ts).
 * Spremljen tekst /api/lyrics daje odmah, bez ijednog sajta.
 *
 * Spremi se samo kad su oba izvora odgovorila — inače drugi put. Novi pokušaj
 * za spremljenu pjesmu (npr. LRCLIB je dobio zapis): obriši njen ključ, pa
 * `npm run audio -- --lyrics`.
 */

import { readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { altTitles, lyricsOf } from './dino-site'
import { lrcOf, type SyncedLine } from './lrclib'
import { captionsOf } from './yt-captions'
import { alignedOf } from './yt-align'

/**
 * `offset`: pomak teksta u sekundama (+ = redovi svijetle ranije) — admin ga podesi kad LRC kasni ili žuri.
 * `duration`: svoje trajanje pjesme — video za koji vrijede vremena redova (plejer ga poredi s videom);
 * spremi se i uz tekst bez vremena, pa sljedeće usklađivanje ne zavisi od YouTubea.
 * `youtube`: ID videa po kojem su vremena (scripts/lyrics-all.ts) — admin ga ponudi uz stih.
 * `ok`: admin preslušao (Pjesme): true u redu, false ne valja — novi tekst ga briše.
 */
export type StoredLyrics = { title: string; lines: string[]; url?: string; synced?: SyncedLine[]; duration?: number; offset?: number; youtube?: string; ok?: boolean }

/** Ocjena pregleda (undefined = nepregledano). */
export function setLyricsOk(file: string, ok: boolean | undefined): Promise<void> {
  return updateLyrics((d) => {
    if (!d[file]) return
    if (ok === undefined) delete d[file].ok
    else d[file].ok = ok
  })
}

/**
 * Šta se zna o pjesmi osim naziva: `youtube` link (titlovi njenog videa) i
 * `verse` stih iz kataloga — po njemu se pjesma nađe kad je po nazivu nema, a
 * zapis pod drugim nazivom se prepozna po redovima. `listen`: kad vremena nema
 * nigdje, presluša se pjesma (lib/yt-align.ts) — traje minut-dva, samo u pozadini.
 * `lines`: već spremljen tekst — uz njega se sluša kad ga sajt nema.
 */
export type LyricsHint = { youtube?: string; verse?: string; listen?: boolean; lines?: string[] }

const FILE = path.join(process.cwd(), 'data', 'lyrics.json')

export async function readLyrics(): Promise<Record<string, StoredLyrics>> {
  try {
    return JSON.parse(await readFile(FILE, 'utf8')) as Record<string, StoredLyrics>
  } catch {
    return {}
  }
}

/**
 * Korak traženja teksta — admin ga pokazuje dok traje (app/api/admin/lyrics/find):
 * `site` tekst na dinomerlin.com po nazivu, `verse` pa po stihu, `lrclib`
 * vremena redova, `captions` titlovi na videu, `listen` preslušavanje pjesme.
 * `skip`: korak se ovdje ne radi (titlovi na Vercelu — tamo nema yt-dlp-a,
 * provjeri ih GitHub; preslušavanje uvijek poslije čuvanja).
 */
export type LyricsStep = { key: 'site' | 'verse' | 'lrclib' | 'captions' | 'listen'; state: 'run' | 'ok' | 'none' | 'skip' | 'fail' }

/**
 * Tekst iz svih izvora, redom — kad jedan nema, ide se na sljedeći:
 *   tekst     dinomerlin.com po nazivu, pa po stihu; inače LRCLIB
 *   vremena   svoja, po videu pjesme: titlovi na videu (gdje ima yt-dlp-a), pa
 *             preslušavanje pjesme (`hint.listen`) — tekst se uskladi sa zvukom;
 *             tek kad svojih nema, LRCLIB (zapis istog trajanja, redovi u snimku)
 * `duration`: trajanje snimka koji se pušta (lib/yt-duration.ts); `fresh`: LRCLIB iznova;
 * `step`: javlja svaki korak dok traje.
 * null (pokuša se opet) kad LRCLIB ne odgovori, a vremena nema ni na titlu;
 * ne odgovori li sajt, redovi su s LRCLIB-a (ako ih ima).
 */
export async function fetchLyrics(
  song: string,
  duration: number,
  fresh = false,
  hint: LyricsHint = {},
  step: (s: LyricsStep) => void = () => {},
): Promise<StoredLyrics | null> {
  // undefined: sajt nije odgovorio; null: pjesme na sajtu nema
  step({ key: 'site', state: 'run' })
  let page = await lyricsOf(song).catch(() => undefined)
  step({ key: 'site', state: page ? 'ok' : page === null ? 'none' : 'fail' })
  if (page === null && hint.verse) {
    step({ key: 'verse', state: 'run' })
    page = await lyricsOf(song, hint.verse).catch(() => undefined)
    step({ key: 'verse', state: page ? 'ok' : page === null ? 'none' : 'fail' })
  }
  const verse = hint.verse?.split('\n').filter(Boolean) ?? []
  const ours = page?.lines.length ? page.lines : verse
  step({ key: 'lrclib', state: 'run' })
  const lrc = await lrcOf(song, duration, fresh, { titles: page ? [page.title, ...altTitles(page.title)] : [], album: page?.album, lines: ours }).catch(() => null)
  step({ key: 'lrclib', state: !lrc ? 'fail' : lrc.synced ? 'ok' : 'none' })
  // tekst pjesme: sa sajta, pa već spremljen, pa LRCLIB
  const text = page?.lines.length ? page.lines : hint.lines?.some(Boolean) ? hint.lines : (lrc?.plain ?? [])
  const check = text.length ? text : verse
  // svoja vremena — po videu pjesme: titl (provjeren po tekstu), pa preslušavanje; LRCLIB tek kad svojih nema
  let synced: SyncedLine[] | null = null
  if (hint.youtube) {
    if (process.env.VERCEL) step({ key: 'captions', state: 'skip' })
    else {
      step({ key: 'captions', state: 'run' })
      synced = await captionsOf(hint.youtube, check, duration)
      step({ key: 'captions', state: synced ? 'ok' : 'none' })
    }
  }
  if (!synced && hint.youtube && text.length) {
    if (!hint.listen) step({ key: 'listen', state: 'skip' })
    else {
      step({ key: 'listen', state: 'run' })
      synced = await alignedOf(hint.youtube, text, duration)
      step({ key: 'listen', state: synced ? 'ok' : 'none' })
    }
  }
  synced ??= lrc?.synced ?? null
  if (!lrc && !synced) return null
  if (page === undefined && !synced && !lrc?.plain?.length) return null
  return {
    title: page?.title ?? song,
    lines: text,
    ...(page ? { url: page.url } : {}),
    ...(synced ? { synced } : {}),
    // svoje trajanje pjesme — ostaje i uz tekst bez vremena, za sljedeće usklađivanje
    ...(duration ? { duration: Math.round(duration * 10) / 10 } : {}),
  }
}

/* upisi jedan za drugim — dvije pjesme odjednom ne pregaze jedna drugu */
let queue: Promise<unknown> = Promise.resolve()

/** data/lyrics.json kao tekst: ključevi po abecedi, pjesma u jednom redu (i kad ga upiše GitHub API, lib/github.ts). */
export function formatLyrics(d: Record<string, StoredLyrics>): string {
  const body = Object.keys(d)
    .sort()
    .map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(d[k])}`)
    .join(',\n')
  return body ? `{\n${body}\n}\n` : '{}\n'
}

/** Izmijeni data/lyrics.json (atomski). */
export function updateLyrics(fn: (d: Record<string, StoredLyrics>) => void): Promise<void> {
  const job = queue.then(async () => {
    const d = await readLyrics()
    fn(d)
    const tmp = `${FILE}.${process.pid}.tmp`
    await writeFile(tmp, formatLyrics(d))
    await rename(tmp, FILE)
  })
  queue = job.catch(() => {})
  return job
}

/** Pomak teksta pjesme (0 = bez pomaka). */
export function setLyricsOffset(file: string, offset: number): Promise<void> {
  return updateLyrics((d) => {
    if (!d[file]) return
    if (offset) d[file].offset = offset
    else delete d[file].offset
  })
}

/* tekstovi koji se upravo preuzimaju (admin pokazuje "preuzimam tekst…") */
const g = globalThis as typeof globalThis & { __stihLyrics?: Set<string> }
const pending = (g.__stihLyrics ??= new Set())
export const lyricsLoading = (file: string) => pending.has(file)

/** Stanje teksta pjesme za admina. */
export type LyricsState = 'synced' | 'plain' | 'missing' | 'loading'
export function lyricsState(file: string, stored: Record<string, StoredLyrics>): LyricsState {
  if (pending.has(file)) return 'loading'
  const l = stored[file]
  return !l ? 'missing' : l.synced ? 'synced' : 'plain'
}

/** Upiši nađen tekst pjesme `file` u `d`. */
export function mergeLyrics(d: Record<string, StoredLyrics>, file: string, l: StoredLyrics) {
  // tekst koji prati pjesmu ne zamijeni slabiji (LRCLIB zna vratiti manje kad je pretrpan)
  if (d[file]?.synced && !l.synced) return
  // podešen pomak ostaje i kad se tekst preuzme iznova
  d[file] = d[file]?.offset ? { ...l, offset: d[file].offset } : l
}

/** Spremi nađen tekst pjesme `file` (data/lyrics.json). */
export function keepLyrics(file: string, l: StoredLyrics): Promise<void> {
  return updateLyrics((d) => mergeLyrics(d, file, l))
}

/** Preuzmi i spremi tekst pjesme `file` (ime fajla). false = izvor nije odgovorio. `fresh`: LRCLIB iznova; `hint`: link i stih. */
export async function storeLyrics(file: string, song: string, duration: number, fresh = false, hint: LyricsHint = {}): Promise<boolean> {
  pending.add(file)
  try {
    const l = await fetchLyrics(song, duration, fresh, { listen: true, lines: (await readLyrics())[file]?.lines, ...hint })
    if (!l) return false
    await keepLyrics(file, l)
    return true
  } finally {
    pending.delete(file)
  }
}
