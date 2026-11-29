'use client'

import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react'
import { BRAND } from '@/lib/brand'
import { MOODS, type Mood } from '@/data/moods'
import { VERSE_FONTS, lookCss, normalize, parseFont, stringifyFont, styleCss, styleOf, verseWords, type VerseFont, type VerseLook, type WordStyle } from '@/lib/fonts'

/**
 * Stil stiha u tri izbora: dizajn (kartice — fontovi, veličine, razmak), boje
 * (gotove kombinacije slova i naglaska) i slova (kurziv, podebljano). Dizajn se
 * složi sam za ovaj stih: jedan red ima jedan stil za cijeli red, a u više
 * redova jedan red je naglašen (zadnji, ili prvi kod naslovnih).
 *
 * Zapis je obični tekst (lib/fonts.ts), isti onaj koji već nosi baza; izbor se
 * iz njega prepozna — svaka kombinacija daje svoj zapis.
 */

/** accent = boja naglaska iz kombinacije boja */
type Part = { font: VerseFont; bold?: true; italic?: true; upper?: true; size?: number; accent?: true }
type Preset = {
  id: string
  label: string
  /** ostali redovi — kurziv i podebljano bira korisnik */
  main: Part
  /** naglašeni red */
  hi: Part
  /** naglašen je prvi red (inače zadnji) */
  first?: true
  /** stih u jednom redu — inače font naglašenog reda */
  one?: Part
  look?: VerseLook
}

const PRESETS: Preset[] = [
  { id: 'cisto', label: 'Čisto', main: { font: 'fraunces' }, hi: { font: 'fraunces' } },
  { id: 'romantika', label: 'Romantika', main: { font: 'cormorant' }, hi: { font: 'greatvibes', size: 112, accent: true } },
  { id: 'elegancija', label: 'Elegancija', main: { font: 'bodoni' }, hi: { font: 'pinyon', size: 110, accent: true }, look: { lh: 128 } },
  { id: 'moderno', label: 'Moderno', main: { font: 'josefin' }, hi: { font: 'josefin', bold: true, accent: true }, look: { case: 'upper', ls: 8, size: 86, lh: 132 } },
  { id: 'kontrast', label: 'Kontrast', main: { font: 'cinzel', size: 80 }, hi: { font: 'alexbrush', size: 150, accent: true }, look: { ls: 6, lh: 124 } },
  { id: 'klasika', label: 'Klasika', main: { font: 'ebgaramond' }, hi: { font: 'ebgaramond', italic: true, accent: true }, look: { size: 106 } },
  { id: 'naslov', label: 'Naslov', main: { font: 'dmserif' }, hi: { font: 'dmserif', italic: true, accent: true }, first: true, look: { ls: -2, lh: 110 } },
  { id: 'rukopis', label: 'Rukopis', main: { font: 'caveat' }, hi: { font: 'caveat', bold: true, accent: true }, look: { size: 108 } },
  { id: 'pariz', label: 'Pariz', main: { font: 'playfair' }, hi: { font: 'parisienne', size: 115, accent: true } },
  { id: 'sevdah', label: 'Sevdah', main: { font: 'cormorant' }, hi: { font: 'allura', size: 125, accent: true } },
  { id: 'ploca', label: 'Ploča', main: { font: 'montserrat' }, hi: { font: 'montserrat', bold: true, accent: true }, look: { case: 'upper', ls: 12, size: 80, lh: 140 } },
  { id: 'noc', label: 'Noć', main: { font: 'instrument' }, hi: { font: 'instrument', italic: true, accent: true } },
  { id: 'zlato', label: 'Zlato', main: { font: 'cinzel' }, hi: { font: 'cinzel', bold: true, accent: true }, look: { ls: 10, size: 84, lh: 136 } },
  { id: 'pismo', label: 'Pismo', main: { font: 'ebgaramond' }, hi: { font: 'dancing', size: 110, accent: true } },
  { id: 'tisina', label: 'Tišina', main: { font: 'fraunces' }, hi: { font: 'fraunces', italic: true, accent: true } },
  { id: 'afis', label: 'Afiš', main: { font: 'bodoni' }, hi: { font: 'bodoni', bold: true, upper: true, accent: true }, first: true },
  { id: 'balada', label: 'Balada', main: { font: 'playfair' }, hi: { font: 'playfair', italic: true, accent: true } },
  { id: 'potpis', label: 'Potpis', main: { font: 'josefin' }, hi: { font: 'alexbrush', size: 140, accent: true } },
  { id: 'mostar', label: 'Mostar', main: { font: 'dmserif' }, hi: { font: 'greatvibes', size: 120, accent: true } },
  { id: 'vintage', label: 'Vintage', main: { font: 'cinzel', size: 85 }, hi: { font: 'ebgaramond', italic: true, size: 115, accent: true } },
  { id: 'akvarel', label: 'Akvarel', main: { font: 'parisienne' }, hi: { font: 'parisienne', accent: true } },
  { id: 'koncert', label: 'Koncert', main: { font: 'montserrat' }, hi: { font: 'montserrat', bold: true, upper: true, accent: true }, first: true },
  { id: 'pero', label: 'Pero', main: { font: 'instrument' }, hi: { font: 'pinyon', size: 120, accent: true } },
  { id: 'ljubav', label: 'Ljubav', main: { font: 'cormorant' }, hi: { font: 'cormorant', bold: true, italic: true, accent: true } },
]

/** Kombinacije boja — slova i naglasak (heks bez #); bez njih boje raspoloženja. Sve čitljive na tamnoj pozadini. */
type Colors = { id: string; label: string; text?: string; accent?: string }
const COLORS: Colors[] = [
  { id: 'mood', label: 'Raspoloženje' },
  { id: 'zlato', label: 'Zlato', text: 'f5efe6', accent: 'd9b46c' },
  { id: 'sampanjac', label: 'Šampanjac', text: 'f7f0e3', accent: 'e8cc98' },
  { id: 'ruza', label: 'Ruža', text: 'fbf2f3', accent: 'f0a3b4' },
  { id: 'malina', label: 'Malina', text: 'f8eef1', accent: 'e5799a' },
  { id: 'bakar', label: 'Bakar', text: 'f6ece4', accent: 'e3a072' },
  { id: 'lavanda', label: 'Lavanda', text: 'f3effa', accent: 'c3aeeb' },
  { id: 'led', label: 'Led', text: 'eef5fa', accent: '9fcbea' },
  { id: 'smaragd', label: 'Smaragd', text: 'eef6f1', accent: '8fd1ae' },
  { id: 'sumrak', label: 'Sumrak', text: 'f6eadf', accent: 'a9b8f0' },
  { id: 'srebro', label: 'Srebro', text: 'f2f3f5', accent: 'b9c0c9' },
  { id: 'bijela', label: 'Bijela', text: 'ffffff', accent: 'ffffff' },
]

/** Izbor: dizajn, boje, kurziv, podebljano. */
type Pick = { p: string; c: string; i: boolean; b: boolean }
const BASE: Pick = { p: PRESETS[0].id, c: COLORS[0].id, i: false, b: false }

/** Zapis stila za ovaj stih — jedan red: jedan stil; više redova: naglašen red (uz svoj naglasak i kurziv/podebljano). */
function build(k: Pick, rows: string[][]): string {
  const p = PRESETS.find((x) => x.id === k.p) ?? PRESETS[0]
  const c = COLORS.find((x) => x.id === k.c) ?? COLORS[0]
  const ws = ({ accent, ...x }: Part, size = true): WordStyle =>
    normalize({
      ...x,
      ...(size ? {} : { size: undefined }),
      italic: x.italic || k.i,
      bold: (x.bold || k.b) && VERSE_FONTS[x.font].bold,
      ...(accent ? (c.accent ? { color: c.accent } : { accent: true }) : c.text ? { color: c.text } : {}),
    })
  const look = p.look ?? {}
  // jedan red: kurziv i podebljano samo po izboru
  if (rows.length <= 1) return stringifyFont({ main: ws({ ...(p.one ?? p.hi), italic: undefined, bold: undefined }, false), words: {}, look }) ?? ''
  const hi = ws(p.hi)
  const li = p.first ? 0 : rows.length - 1
  const at = rows.slice(0, li).reduce((n, r) => n + r.length, 0)
  const words: Record<number, WordStyle> = {}
  rows[li].forEach((_, j) => (words[at + j] = hi))
  return stringifyFont({ main: ws(p.main), words, look }) ?? ''
}

/** Svi zapisi za ovaj stih → izbor (prvi ima prednost: bez kurziva i podebljanog). */
function table(rows: string[][]): Map<string, Pick> {
  const t = new Map<string, Pick>()
  for (const p of PRESETS)
    for (const c of COLORS)
      for (const i of [false, true])
        for (const b of [false, true]) {
          const k = { p: p.id, c: c.id, i, b }
          const f = build(k, rows)
          if (!t.has(f)) t.set(f, k)
        }
  return t
}

export function VerseDesigner({
  value,
  text,
  mood,
  onChange,
}: {
  value: string
  text: string
  /** raspoloženje — pozadina uzoraka i boje prve kombinacije */
  mood: Mood
  onChange: (font: string) => void
}) {
  const m = MOODS[mood]
  const rows = useMemo(() => verseWords(text), [text])
  const known = useMemo(() => table(rows), [rows])
  const cur = known.get(value) ?? null
  const base = cur ?? BASE
  const now = build(base, rows)
  const pick = (x: Partial<Pick>) => onChange(build({ ...base, ...x }, rows))
  const can = (x: Partial<Pick>) => build({ ...base, ...x }, rows) !== now

  // promijeni se tekst stiha — isti izbor se složi za nove redove (naglašen red ostaje svoj)
  const prev = useRef({ rows, pick: cur })
  useEffect(() => {
    const was = prev.current
    prev.current = { rows, pick: known.get(value) ?? null }
    if (was.rows !== rows && was.pick && !known.has(value) && build(was.pick, was.rows) === value) onChange(build(was.pick, rows))
  })

  const bg = `linear-gradient(160deg, ${m.gradient[0]}, ${m.gradient[1]} 60%, ${m.gradient[2]})`
  const head = 'text-[10.5px] font-semibold uppercase tracking-[0.18em]'

  return (
    <div data-designer className="overflow-hidden rounded-2xl border border-white/[0.07] bg-black/25">
      <div className="flex items-center gap-2 px-3 pb-2 pt-2.5">
        <span className={`flex-1 ${head}`} style={{ color: BRAND.gold }}>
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

      {/* dizajni — uzorci s izabranim bojama i slovima */}
      <div className="grid max-h-[288px] grid-cols-3 gap-1.5 overflow-y-auto px-2 pb-2.5 sm:grid-cols-4 [scrollbar-width:thin]">
        {PRESETS.map((p) => {
          const on = cur?.p === p.id
          return (
            <button
              type="button"
              key={p.id}
              data-edit-preset={p.id}
              onClick={() => pick({ p: p.id })}
              aria-pressed={on}
              aria-label={p.label}
              className="group flex flex-col gap-1 rounded-[11px] border p-[3px] text-left transition-colors"
              style={{ borderColor: on ? BRAND.gold : 'rgba(255,255,255,0.07)', background: on ? `${BRAND.gold}1a` : 'transparent' }}
            >
              <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-[8px] [container-type:inline-size]" style={{ background: bg }}>
                <Sample text={rows} font={build({ ...base, p: p.id }, rows)} color={m.text} accent={m.accent} />
              </span>
              <span className={`truncate px-1 pb-0.5 text-[10.5px] ${on ? 'text-white' : 'text-white/55 group-hover:text-white/85'}`}>{p.label}</span>
            </button>
          )
        })}
      </div>

      {/* boje — gotove kombinacije: slova / naglasak */}
      <div className="border-t border-white/[0.06] px-3 py-2.5">
        <div className="mb-2 flex items-baseline gap-2">
          <span className={head} style={{ color: BRAND.gold }}>
            Boje
          </span>
          <span className="text-[11px] text-white/45">{COLORS.find((c) => c.id === cur?.c)?.label}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {COLORS.map((c) => {
            const on = cur?.c === c.id
            const t = c.text ? `#${c.text}` : m.text
            const a = c.accent ? `#${c.accent}` : m.accent
            return (
              <button
                type="button"
                key={c.id}
                data-edit-colors={c.id}
                onClick={() => pick({ c: c.id })}
                aria-pressed={on}
                aria-label={c.label}
                title={c.label}
                className="h-7 w-7 rounded-full transition-transform active:scale-90"
                style={{
                  background: `linear-gradient(135deg, ${t} 50%, ${a} 50%)`,
                  boxShadow: on ? `0 0 0 2px #0d0d0f, 0 0 0 3.5px ${BRAND.gold}` : 'inset 0 0 0 1px rgba(255,255,255,0.14)',
                }}
              />
            )
          })}
        </div>
      </div>

      {/* slova — kurziv i podebljano (gdje font to ima) */}
      <div className="flex items-center gap-2 border-t border-white/[0.06] px-3 py-2.5">
        <span className={`flex-1 ${head}`} style={{ color: BRAND.gold }}>
          Slova
        </span>
        <Toggle on={base.i} can={base.i || can({ i: true })} label="Kurziv" onClick={() => pick({ i: !base.i })}>
          <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic' }}>I</span>
        </Toggle>
        <Toggle on={base.b} can={base.b || can({ b: true })} label="Podebljano" onClick={() => pick({ b: !base.b })}>
          <span style={{ fontWeight: 800 }}>B</span>
        </Toggle>
      </div>
    </div>
  )
}

function Toggle({ on, can, label, onClick, children }: { on: boolean; can: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!can}
      aria-pressed={on}
      data-edit-toggle={label}
      className="flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11.5px] transition-colors disabled:opacity-30"
      style={{ borderColor: on ? BRAND.gold : 'rgba(255,255,255,0.1)', background: on ? `${BRAND.gold}1f` : 'transparent', color: on ? '#fff' : 'rgba(255,255,255,0.6)' }}
    >
      <span className="text-[14px] leading-none" style={{ color: on ? BRAND.gold : undefined }}>
        {children}
      </span>
      {label}
    </button>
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
    fontSize: `min(${(13 * scale).toFixed(1)}px, ${((150 / longest) * scale).toFixed(2)}cqw)`,
    textShadow: '0 1px 8px rgba(0,0,0,0.45)',
  }
  let n = 0
  return (
    <span className="verse absolute inset-0 flex flex-col items-center justify-center px-1.5" style={style}>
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
