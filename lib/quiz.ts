/**
 * Pogodi pjesmu (app/pogodi) — pitanja iz tekstova pjesama (data/lyrics.json):
 * dva reda zaredom iz pjesme, a odgovor je pjesma. Samo pjesme sa albuma
 * (data/tracklists.ts), da uz odgovor stoji omot. Bez redova u kojima je
 * naziv pjesme (to bi odalo odgovor) i bez refrena koji se ponavlja u drugoj
 * pjesmi. Pravi se na serveru, jednom; telefon dobije samo pitanja.
 */
import LYRICS from '@/data/lyrics.json'
import { ALBUMS } from '@/data/albums'
import { TRACKS, sameSong } from '@/data/tracklists'
import { audioSlug } from './text'

export type QuizSong = { title: string; album: string }
/** `s` — indeks pjesme u `songs`, `l` — dva reda teksta */
export type QuizItem = { s: number; l: [string, string] }
export type QuizPool = { songs: QuizSong[]; items: QuizItem[] }

/** pitanja po pjesmi (iz različitih dijelova pjesme) */
const PER_SONG = 3

const norm = (s: string) => audioSlug(s.replace(/[ðÐ]/g, 'đ'))

/** red odaje pjesmu: u njemu je naziv (ili njegova glavna riječ) */
function gives(line: string, title: string): boolean {
  const l = `-${norm(line)}-`
  const t = norm(title.replace(/\(.*?\)/g, ''))
  if (t && l.includes(`-${t}-`)) return true
  // jednorječni naziv ("Burek", "Halima") ili duga riječ iz naziva
  return t
    .split('-')
    .filter((w) => w.length >= 5)
    .some((w) => l.includes(`-${w}-`))
}

export function quizPool(): QuizPool {
  const lyrics = LYRICS as Record<string, { title: string; lines: string[] }>
  const songs: QuizSong[] = []
  const items: QuizItem[] = []
  // par redova → koliko pjesama ga ima (refren posuđen, isti stih u dvije verzije)
  const seen = new Map<string, number>()
  const cand: { s: number; l: [string, string] }[] = []

  for (const { title, lines } of Object.values(lyrics)) {
    const album = ALBUMS.find((a) => TRACKS[a.id]?.some((t) => sameSong(t, title)))
    if (!album || songs.some((x) => sameSong(x.title, title))) continue
    const s = songs.push({ title: TRACKS[album.id].find((t) => sameSong(t, title)) ?? title, album: album.id }) - 1
    const pairs: [string, string][] = []
    for (let i = 0; i + 1 < lines.length; i++) {
      const a = lines[i].trim()
      const b = lines[i + 1].trim()
      if (!a || !b) continue
      const len = a.length + b.length
      if (len < 28 || len > 96) continue
      if (gives(a, title) || gives(b, title)) continue
      // bez "la la", "oj", ponavljanja istog reda
      if (norm(a) === norm(b) || norm(a).replace(/-/g, '').length < 8 || norm(b).replace(/-/g, '').length < 8) continue
      pairs.push([a, b])
    }
    // jednom po paru (refren se ponavlja u pjesmi)
    const own = [...new Map(pairs.map((p) => [norm(p.join(' ')), p])).values()]
    for (const p of own) seen.set(norm(p.join(' ')), (seen.get(norm(p.join(' '))) ?? 0) + 1)
    // ravnomjerno kroz pjesmu: početak, sredina, kraj
    const step = own.length / PER_SONG
    for (let k = 0; k < Math.min(PER_SONG, own.length); k++) cand.push({ s, l: own[Math.floor(k * step)] })
  }
  for (const c of cand) if (seen.get(norm(c.l.join(' '))) === 1) items.push(c)
  return { songs, items }
}
