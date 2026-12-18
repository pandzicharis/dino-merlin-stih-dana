/**
 * Koncerti s dinomerlin.com/live — SAMO SERVER. Stranica /koncerti ih pita
 * najviše jednom u šest sati (keš u Next-u); sajt ne odgovori — prazna lista.
 *
 * Na sajtu je tabela: mjesto (dvorana, trg), datum (`<time datetime>`), grad
 * i država (engleski) i link za ulaznice ili informacije.
 */
import { SITE } from './dino-site'

export type Concert = {
  venue: string
  /** YYYY-MM-DD */
  date: string
  city: string
  country: string
  /** ulaznice ili više informacija */
  url?: string
  /** link vodi na prodaju ulaznica */
  tickets: boolean
}

export const LIVE_URL = `${SITE}/live`

const COUNTRY: Record<string, string> = {
  'bosnia and herzegovina': 'BiH',
  bosnia: 'BiH',
  croatia: 'Hrvatska',
  serbia: 'Srbija',
  montenegro: 'Crna Gora',
  slovenia: 'Slovenija',
  'north macedonia': 'Sj. Makedonija',
  macedonia: 'Makedonija',
  germany: 'Njemačka',
  austria: 'Austrija',
  switzerland: 'Švicarska',
  sweden: 'Švedska',
  norway: 'Norveška',
  denmark: 'Danska',
  netherlands: 'Nizozemska',
  belgium: 'Belgija',
  france: 'Francuska',
  italy: 'Italija',
  'united kingdom': 'Velika Britanija',
  turkey: 'Turska',
  'united states': 'SAD',
  usa: 'SAD',
  canada: 'Kanada',
  australia: 'Australija',
  luxembourg: 'Luksemburg',
}

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export function parseConcerts(html: string): Concert[] {
  const out: Concert[] = []
  for (const block of html.split('class="table-item"').slice(1)) {
    const venue = decode(block.match(/<h4[^>]*>([\s\S]*?)<\/h4>/)?.[1] ?? '')
    const date = block.match(/datetime="(\d{4}-\d{2}-\d{2})/)?.[1]
    const place = decode(block.match(/table-item-location[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '')
    if (!date || !place) continue
    const parts = place.split(',').map((x) => x.trim())
    const en = parts.length > 1 ? parts.pop()! : ''
    // samo unutar ćelije za ulaznice — poslije zadnjeg koncerta su linkovi prodavnice
    const cell = block.match(/table-item-tickets[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? ''
    const a = cell.match(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/)
    out.push({
      venue,
      date,
      city: parts.join(', '),
      country: COUNTRY[en.toLowerCase()] ?? en,
      url: a?.[1]?.startsWith('http') ? a[1] : undefined,
      tickets: Boolean(a && /ulaznic|ticket|kupi/i.test(decode(a[2]))),
    })
  }
  return out.sort((x, y) => x.date.localeCompare(y.date))
}

export async function concerts(): Promise<Concert[]> {
  try {
    const r = await fetch(LIVE_URL, { next: { revalidate: 21600 }, headers: { 'User-Agent': 'Mozilla/5.0 (StihDana)' } })
    if (!r.ok) return []
    return parseConcerts(await r.text())
  } catch {
    return []
  }
}
