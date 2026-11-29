'use client'

import { useEffect, useState, type CSSProperties } from 'react'
import { BRAND } from '@/lib/brand'
import { MOODS, type Mood } from '@/data/moods'
import { suggestColors, type Suggestion } from '@/lib/palette'
import { lookCss, normalize, parseFont, stringifyFont, styleCss, styleOf, verseWords, type VerseFont, type VerseLook, type WordStyle } from '@/lib/fonts'

/**
 * Gotovi stilovi stiha — font i boja odjednom. Svaki se složi sam za ovaj stih:
 * jedan red ima jedan stil za cijeli red, a u više redova jedan red je
 * naglašen (zadnji, ili prvi kod naslovnih). Boje su naglasak raspoloženja i
 * prijedlozi iz pozadine (raspoloženje + omot albuma), uvijek čitljivi na njoj.
 *
 * Zapis je obični tekst (lib/fonts.ts), isti onaj koji već nosi baza.
 */

/** a = naglasak raspoloženja, s1/s2 = prijedlozi iz pozadine */
type Tone = 'a' | 's1' | 's2'
type Part = { font: VerseFont; bold?: true; italic?: true; upper?: true; size?: number; tone?: Tone }
type Preset = {
  id: string
  label: string
  /** ostali redovi */
  main: Part
  /** naglašeni red */
  hi: Part
  /** naglašen je prvi red (inače zadnji) */
  first?: true
  /** stih u jednom redu — inače stil naglašenog reda */
  one?: Part
  look?: VerseLook
}

const PRESETS: Preset[] = [
  { id: 'cisto', label: 'Čisto', main: { font: 'fraunces' }, hi: { font: 'fraunces' } },
  { id: 'romantika', label: 'Romantika', main: { font: 'cormorant', italic: true }, hi: { font: 'greatvibes', size: 112, tone: 'a' } },
  { id: 'elegancija', label: 'Elegancija', main: { font: 'bodoni' }, hi: { font: 'pinyon', size: 110, tone: 'a' }, look: { lh: 128 } },
  { id: 'moderno', label: 'Moderno', main: { font: 'josefin' }, hi: { font: 'josefin', bold: true, tone: 'a' }, look: { case: 'upper', ls: 8, size: 86, lh: 132 } },
  { id: 'kontrast', label: 'Kontrast', main: { font: 'cinzel', size: 80 }, hi: { font: 'alexbrush', size: 150, tone: 'a' }, look: { ls: 6, lh: 124 } },
  { id: 'klasika', label: 'Klasika', main: { font: 'ebgaramond' }, hi: { font: 'ebgaramond', italic: true, tone: 'a' }, look: { size: 106 } },
  { id: 'naslov', label: 'Naslov', main: { font: 'dmserif' }, hi: { font: 'dmserif', italic: true, tone: 'a' }, first: true, look: { ls: -2, lh: 110 } },
  { id: 'rukopis', label: 'Rukopis', main: { font: 'caveat' }, hi: { font: 'caveat', bold: true, tone: 'a' }, look: { size: 108 } },
  { id: 'pariz', label: 'Pariz', main: { font: 'playfair', italic: true }, hi: { font: 'parisienne', size: 115, tone: 's1' } },
  { id: 'sevdah', label: 'Sevdah', main: { font: 'cormorant' }, hi: { font: 'allura', size: 125, tone: 'a' } },
  { id: 'ploca', label: 'Ploča', main: { font: 'montserrat' }, hi: { font: 'montserrat', bold: true, tone: 's1' }, look: { case: 'upper', ls: 12, size: 80, lh: 140 } },
  { id: 'noc', label: 'Noć', main: { font: 'instrument' }, hi: { font: 'instrument', italic: true, tone: 's2' } },
  { id: 'zlato', label: 'Zlato', main: { font: 'cinzel' }, hi: { font: 'cinzel', bold: true, tone: 'a' }, look: { ls: 10, size: 84, lh: 136 } },
  { id: 'pismo', label: 'Pismo', main: { font: 'ebgaramond', italic: true }, hi: { font: 'dancing', size: 110, tone: 'a' } },
  { id: 'tisina', label: 'Tišina', main: { font: 'fraunces' }, hi: { font: 'fraunces', italic: true, tone: 's1' } },
  { id: 'afis', label: 'Afiš', main: { font: 'bodoni', italic: true }, hi: { font: 'bodoni', bold: true, upper: true, tone: 'a' }, first: true },
  { id: 'balada', label: 'Balada', main: { font: 'playfair' }, hi: { font: 'playfair', italic: true, tone: 'a' } },
  { id: 'potpis', label: 'Potpis', main: { font: 'josefin' }, hi: { font: 'alexbrush', size: 140, tone: 'a' } },
  { id: 'mostar', label: 'Mostar', main: { font: 'dmserif' }, hi: { font: 'greatvibes', size: 120, tone: 's2' } },
  { id: 'vintage', label: 'Vintage', main: { font: 'cinzel', size: 85 }, hi: { font: 'ebgaramond', italic: true, size: 115, tone: 's1' } },
  { id: 'akvarel', label: 'Akvarel', main: { font: 'parisienne' }, hi: { font: 'parisienne', tone: 'a' } },
  { id: 'koncert', label: 'Koncert', main: { font: 'montserrat' }, hi: { font: 'montserrat', bold: true, upper: true, tone: 'a' }, first: true },
  { id: 'pero', label: 'Pero', main: { font: 'instrument' }, hi: { font: 'pinyon', size: 120, tone: 'a' } },
  { id: 'ljubav', label: 'Ljubav', main: { font: 'cormorant', italic: true }, hi: { font: 'cormorant', bold: true, italic: true, tone: 's1' } },
]

/** Zapis stila za ovaj stih — jedan red: jedan stil; više redova: naglašen red. */
function build(p: Preset, rows: string[][], tone: (t?: Tone) => Partial<WordStyle>): string {
  const ws = ({ tone: t, ...x }: Part, size = true): WordStyle => normalize({ ...x, ...(size ? {} : { size: undefined }), ...tone(t) })
  const look = p.look ?? {}
  if (rows.length <= 1) return stringifyFont({ main: ws(p.one ?? p.hi, false), words: {}, look }) ?? ''
  const hi = ws(p.hi)
  const li = p.first ? 0 : rows.length - 1
  const at = rows.slice(0, li).reduce((n, r) => n + r.length, 0)
  const words: Record<number, WordStyle> = {}
  rows[li].forEach((_, j) => (words[at + j] = hi))
  return stringifyFont({ main: ws(p.main), words, look }) ?? ''
}

export function VerseDesigner({
  value,
  text,
  mood,
  cover,
  onChange,
}: {
  value: string
  text: string
  /** raspoloženje — boja naglaska i pozadina za prijedloge boje */
  mood: Mood
  /** omot albuma u pozadini ekrana stiha — i iz njega idu prijedlozi */
  cover?: string
  onChange: (font: string) => void
}) {
  const m = MOODS[mood]
  const rows = verseWords(text)

  // prijedlozi boje iz pozadine — računaju se kad se promijeni raspoloženje ili album
  const [suggested, setSuggested] = useState<Suggestion[]>([])
  useEffect(() => {
    let off = false
    suggestColors(mood, cover).then((s) => !off && setSuggested(s))
    return () => {
      off = true
    }
  }, [mood, cover])

  const tone = (t?: Tone): Partial<WordStyle> => {
    if (!t) return {}
    const hex = t === 's1' ? suggested[0]?.hex : t === 's2' ? (suggested[1] ?? suggested[0])?.hex : undefined
    return hex ? { color: hex } : { accent: true }
  }
  const styles = PRESETS.map((p) => ({ ...p, font: build(p, rows, tone) }))
  const bg = `linear-gradient(160deg, ${m.gradient[0]}, ${m.gradient[1]} 60%, ${m.gradient[2]})`

  return (
    <div data-designer className="overflow-hidden rounded-2xl border border-white/[0.07] bg-black/25">
      <div className="flex items-center gap-2 px-3 pb-2 pt-2.5">
        <span className="flex-1 text-[10.5px] font-semibold uppercase tracking-[0.18em]" style={{ color: BRAND.gold }}>
          Stil
        </span>
        <button
          type="button"
          onClick={() => onChange('')}
          disabled={!value}
          className="text-[11px] text-white/40 transition-colors hover:text-white disabled:opacity-30"
        >
          Vrati osnovno
        </button>
      </div>
      <div className="grid max-h-[460px] grid-cols-2 gap-2 overflow-y-auto px-2 pb-2 sm:grid-cols-3 [scrollbar-width:thin]">
        {styles.map((p) => {
          const on = p.font === value
          return (
            <button
              type="button"
              key={p.id}
              data-edit-preset={p.id}
              onClick={() => onChange(p.font)}
              aria-pressed={on}
              aria-label={p.label}
              className="group flex flex-col gap-1.5 rounded-xl border p-1 text-left transition-colors"
              style={{ borderColor: on ? BRAND.gold : 'rgba(255,255,255,0.07)', background: on ? `${BRAND.gold}1a` : 'transparent' }}
            >
              <span className="relative block aspect-[16/10] w-full overflow-hidden rounded-[9px] [container-type:inline-size]" style={{ background: bg }}>
                <Sample text={rows} font={p.font} color={m.text} accent={m.accent} />
              </span>
              <span className={`px-1 pb-0.5 text-[11.5px] ${on ? 'text-white' : 'text-white/60 group-hover:text-white/85'}`}>{p.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Stih u malom — isti fontovi i boje kao na ekranu, svaki red u jednom redu. */
function Sample({ text, font, color, accent }: { text: string[][]; font: string; color: string; accent: string }) {
  const map = parseFont(font)
  const rows = text.length ? text : [['Stih']]
  const longest = Math.max(...rows.map((r) => r.join(' ').length), 4)
  const scale = (map.look.size ?? 100) / 100
  const style: CSSProperties = {
    ...lookCss(map.look, accent),
    color,
    width: '100%',
    fontSize: `min(${(15 * scale).toFixed(1)}px, ${((150 / longest) * scale).toFixed(2)}cqw)`,
    textShadow: '0 1px 8px rgba(0,0,0,0.45)',
  }
  let n = 0
  return (
    <span className="verse absolute inset-0 flex flex-col items-center justify-center px-2" style={style}>
      {rows.slice(0, 4).map((r, li) => (
        <span key={li} className="block max-w-full overflow-hidden whitespace-nowrap">
          {r.map((w, j) => {
            const i = n++
            return (
              <span key={j}>
                <span style={styleCss(styleOf(map, i))}>{w}</span>
                {j < r.length - 1 ? ' ' : ''}
              </span>
            )
          })}
        </span>
      ))}
    </span>
  )
}
