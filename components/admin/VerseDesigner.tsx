'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { BRAND } from '@/lib/brand'
import { MOODS, type Mood } from '@/data/moods'
import { VERSE_FONTS, normalize, stringifyFont, styleCss, verseWords, type VerseFont, type VerseLook, type WordStyle } from '@/lib/fonts'

/**
 * Stil stiha u dva izbora: dizajn (pločice kao za font — riječ u fontu stila) i boje
 * (gotove kombinacije slova i naglaska). Dizajn se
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
  /** ostali redovi */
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

/** Izbor: dizajn i boje. */
type Pick = { p: string; c: string }
const BASE: Pick = { p: PRESETS[0].id, c: COLORS[0].id }

/** Zapis stila za ovaj stih — jedan red: jedan stil; više redova: naglašen red (uz svoj naglasak). */
function build(k: Pick, rows: string[][]): string {
  const p = PRESETS.find((x) => x.id === k.p) ?? PRESETS[0]
  const c = COLORS.find((x) => x.id === k.c) ?? COLORS[0]
  const ws = ({ accent, ...x }: Part, size = true): WordStyle =>
    normalize({
      ...x,
      ...(size ? {} : { size: undefined }),
      bold: x.bold && VERSE_FONTS[x.font].bold,
      ...(accent ? (c.accent ? { color: c.accent } : { accent: true }) : c.text ? { color: c.text } : {}),
    })
  const look = p.look ?? {}
  if (rows.length <= 1) return stringifyFont({ main: ws(p.one ?? p.hi, false), words: {}, look }) ?? ''
  const hi = ws(p.hi)
  const li = p.first ? 0 : rows.length - 1
  const at = rows.slice(0, li).reduce((n, r) => n + r.length, 0)
  const words: Record<number, WordStyle> = {}
  rows[li].forEach((_, j) => (words[at + j] = hi))
  return stringifyFont({ main: ws(p.main), words, look }) ?? ''
}

/** Svi zapisi za ovaj stih → izbor (prvi ima prednost). */
function table(rows: string[][]): Map<string, Pick> {
  const t = new Map<string, Pick>()
  for (const p of PRESETS)
    for (const c of COLORS) {
      const k = { p: p.id, c: c.id }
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
  const pick = (x: Partial<Pick>) => onChange(build({ ...base, ...x }, rows))

  // promijeni se tekst stiha — isti izbor se složi za nove redove (naglašen red ostaje svoj)
  const prev = useRef({ rows, pick: cur })
  useEffect(() => {
    const was = prev.current
    prev.current = { rows, pick: known.get(value) ?? null }
    if (was.rows !== rows && was.pick && !known.has(value) && build(was.pick, was.rows) === value) onChange(build(was.pick, rows))
  })

  // uzorak na pločicama: prva riječ stiha (kratka), inače "Aa"
  const first = rows.flat()[0]?.replace(/[.,!?…:;]+$/, '')
  const sample = first && first.length <= 9 ? first : 'Aa'
  // riječ u stilu naglašenog reda, u izabranim bojama
  const c = COLORS.find((x) => x.id === base.c) ?? COLORS[0]
  const face = ({ accent, ...x }: Part): CSSProperties => ({
    fontFamily: 'var(--font-serif), ui-serif, Georgia, serif',
    fontVariationSettings: "'wght' 400, 'opsz' 144, 'SOFT' 30, 'WONK' 0",
    ...styleCss(normalize({ ...x, size: undefined, bold: x.bold && VERSE_FONTS[x.font].bold })),
    color: accent ? (c.accent ? `#${c.accent}` : m.accent) : c.text ? `#${c.text}` : m.text,
  })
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

      {/* dizajni — pločice kao za font: riječ u fontu naglašenog reda, s izabranim bojama i slovima */}
      <div className="grid grid-cols-3 gap-1 px-2 pb-2.5 sm:grid-cols-4">
        {PRESETS.map((p) => {
          const on = cur?.p === p.id
          return (
            <button
              type="button"
              key={p.id}
              data-edit-preset={p.id}
              onClick={() => pick({ p: p.id })}
              aria-pressed={on}
              title={p.label}
              className="flex h-[52px] min-w-0 flex-col items-center overflow-hidden rounded-lg border px-1.5 pb-1 pt-0.5 transition-colors"
              style={{
                borderColor: on ? BRAND.gold : 'rgba(255,255,255,0.08)',
                background: on ? `${BRAND.gold}26` : 'rgba(0,0,0,0.3)',
              }}
            >
              <Fit k={`${p.id}-${base.c}`} style={{ ...face(p.hi), ...(p.look?.case === 'upper' ? { textTransform: 'uppercase' } : {}), paddingInline: undefined }}>
                {sample}
              </Fit>
              <span className={`text-[8.5px] uppercase tracking-[0.1em] ${on ? 'text-white' : 'text-white/40'}`}>{p.label}</span>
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

    </div>
  )
}

/**
 * Riječ najveća koja stane u svoj okvir — po stvarnom obrisu slova (canvas
 * measureText), ne po kutiji fonta: i pisana slova s dugim potezima stanu, a
 * kratka riječ ispuni okvir. Obris se i centrira. Iznova kad se font učita.
 */
function Fit({ k, style, children }: { k: string; style: CSSProperties; children: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const txt = useRef<HTMLSpanElement>(null)
  const [fit, setFit] = useState<{ size: number; dx: number; dy: number } | null>(null)
  useLayoutEffect(() => {
    const b = box.current
    const t = txt.current
    const ctx = document.createElement('canvas').getContext('2d')
    if (!b || !t || !ctx) return
    const run = () => {
      const cs = getComputedStyle(t)
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} 100px ${cs.fontFamily}`
      const m = ctx.measureText(cs.textTransform === 'uppercase' ? children.toUpperCase() : children)
      const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
      const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
      if (!w || !h || !b.clientWidth) return
      const z = Math.min((b.clientWidth * 0.9) / w, (b.clientHeight * 0.84) / h)
      // red visine 1em: osnovna linija je gdje je browser stavi, pa se obris pomjeri na sredinu
      const base = (100 - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent
      const dy = 50 - base - (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2
      const dx = m.width / 2 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2
      setFit({ size: Math.floor(z * 1000) / 10, dx: dx * z, dy: dy * z })
    }
    run()
    const ro = new ResizeObserver(run)
    ro.observe(b)
    document.fonts?.addEventListener('loadingdone', run)
    void document.fonts?.ready.then(run)
    return () => {
      ro.disconnect()
      document.fonts?.removeEventListener('loadingdone', run)
    }
  }, [k, children])
  return (
    <span ref={box} className="flex min-h-0 w-full flex-1 items-center justify-center">
      <span
        ref={txt}
        className="inline-block whitespace-nowrap"
        style={{
          ...style,
          lineHeight: 1,
          fontSize: fit ? `${fit.size}px` : undefined,
          transform: fit ? `translate(${fit.dx.toFixed(1)}px, ${fit.dy.toFixed(1)}px)` : undefined,
          visibility: fit ? undefined : 'hidden',
        }}
      >
        {children}
      </span>
    </span>
  )
}
