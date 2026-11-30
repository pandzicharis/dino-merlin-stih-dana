/**
 * Tekstovi svih pjesama za admina (app/api/admin/lyrics GET): prijedlozi
 * stiha dok se kuca u formi i lista pjesama. Bez vremena — njih detalj
 * pjesme traži posebno (`?song=`).
 */
import { audioSlug } from './text'

export type LyricsSong = {
  /** naziv kao u katalogu (lib/dino-site.ts `sitePicks`) */
  song: string
  /** naziv na dinomerlin.com */
  title: string
  /** album s naše liste ('' kad ga nema) */
  album: string
  siteAlbum?: string
  year?: number
  page?: string
  /** ID videa po kojem su vremena */
  youtube?: string
  lines: string[]
  /** redova s vremenom (0 = bez vremena) */
  timed: number
  /** koliko teksta prati pjesmu, % (`coverOf`) */
  cover?: number
  /** stihova u katalogu */
  verses: number
  /** pregledano u adminu: true u redu, false ne valja (iznova: npm run lyrics:all -- --bad) */
  ok?: boolean
}

/** za poređenje: bez kvačica i velikih slova, Ð (islandsko) kao Đ */
export const normLine = (s: string) => audioSlug(s.replace(/[ðÐ]/g, 'đ'))

/** koliko teksta prati pjesmu: udio riječi teksta koje imaju vrijeme, 0–100 (redovi s vremenom mogu biti drukčije prelomljeni) */
export function coverOf(lines: string[], synced: { l: string }[] | undefined): number {
  if (!synced?.length) return 0
  const words = (l: string) => normLine(l).split('-').filter((w) => w.length > 2)
  const all = new Set(lines.flatMap(words))
  if (!all.size) return 0
  const got = new Set(synced.flatMap((x) => words(x.l)))
  let n = 0
  for (const w of all) if (got.has(w)) n++
  return Math.round((100 * n) / all.size)
}

export type LineHit = { song: LyricsSong; line: string; at: number }

type Indexed = { song: LyricsSong; n: string[] }
export const indexLyrics = (songs: LyricsSong[]): Indexed[] => songs.map((song) => ({ song, n: song.lines.map(normLine) }))

/**
 * Redovi pjesama u kojima je `typed` (red koji se kuca), najbolji prvi:
 * red koji tako počinje, pa riječ koja tako počinje, pa bilo gdje.
 * Pjesma `prefer` (već izabrana) ide prije ostalih; ponovljen refren jednom.
 */
export function findLines(index: Indexed[], typed: string, prefer = '', max = 5): LineHit[] {
  const q = normLine(typed)
  if (q.length < 3) return []
  const want = audioSlug(prefer)
  const hits: (LineHit & { score: number })[] = []
  for (const { song, n } of index) {
    const seen = new Set<string>()
    const own = want && audioSlug(song.song) === want ? -3 : 0
    n.forEach((line, at) => {
      if (!line || seen.has(line)) return
      const i = line.indexOf(q)
      if (i < 0) return
      seen.add(line)
      hits.push({ song, line: song.lines[at], at, score: own + (i === 0 ? 0 : line[i - 1] === '-' ? 1 : 2) + line.length / 1000 })
    })
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, max)
}

/**
 * Pjesma iz koje su upisani redovi (redom, isti kao u pjesmi) i redovi koji
 * slijede — "nastavi iz pjesme". `prefer`: izabrana pjesma ima prednost.
 */
export function nextLines(index: Indexed[], typed: string[], prefer = '', max = 2): { song: LyricsSong; lines: string[] } | null {
  const t = typed.map(normLine).filter(Boolean)
  if (!t.length) return null
  const want = audioSlug(prefer)
  let best: { song: LyricsSong; lines: string[]; own: boolean } | null = null
  for (const { song, n } of index) {
    const own = Boolean(want) && audioSlug(song.song) === want
    if (best && (best.own || !own)) continue
    // zadnji upisani red u pjesmi, s redovima prije njega
    for (let at = 0; at < n.length; at++) {
      if (n[at] !== t[t.length - 1]) continue
      let ok = true
      for (let k = 1, j = at - 1; k < t.length && ok; k++, j--) {
        while (j >= 0 && !n[j]) j--
        ok = j >= 0 && n[j] === t[t.length - 1 - k]
      }
      if (!ok) continue
      const lines = song.lines.slice(at + 1).filter((l) => l.trim()).slice(0, max)
      if (lines.length) best = { song, lines, own }
      break
    }
  }
  return best && { song: best.song, lines: best.lines }
}

/* veznici i riječi koje nastavljaju misao iz prethodnog reda */
const GOES_ON = /^(i|a|pa|da|ni|nit|niti|ili|il'|što|sto|kad|kada|ko|kao|jer|ali|al'|nego|već|dok|gdje|kako|čim|te|samo|još)(?=[\s,]|$)/i
const ENDS = /[.!?…]["”»’']?$/

/**
 * Logična cjelina oko reda `at` (najčešće 2–3 reda): misao se dovrši do
 * tačke, kraja strofe ili 4 reda. Treći i četvrti red samo kad nastavljaju
 * (zarez na kraju, veznik ili malo slovo na početku) i kad je kratko.
 * `back`: i red prije, kad je ovaj njegov nastavak (prethodni završi zarezom)
 * ili kad je ovaj zadnji u strofi / iza njega se refren ponavlja ispočetka.
 * Vrati [od, do) — indekse u `lines`.
 */
export function unitOf(lines: string[], at: number, back = false, max = 4): [number, number] {
  const t = (i: number) => (lines[i] ?? '').trim()
  let from = at
  const prev = t(at - 1)
  if (back && max > 1 && at > 0 && prev && (/[,;:–-]$/.test(prev) || (!ENDS.test(prev) && (!t(at + 1) || normLine(t(at + 1)) === normLine(prev)))))
    from = at - 1
  let to = at + 1
  while (to < lines.length && t(to) && to - from < max) {
    const last = t(to - 1)
    if (ENDS.test(last)) break
    const next = t(to)
    const goes = /[,;:–-]$/.test(last) || GOES_ON.test(next) || /^[a-zčćšđž]/.test(next)
    const chars = lines.slice(from, to).join(' ').length
    if (to - from >= 2 && (!goes || chars + next.length > 70)) break
    to++
  }
  return [from, to]
}
