'use client'

/**
 * Kalendar — stih po danima. Stihovi idu redom (lib/schedule.ts), a admin
 * klikom na budući dan izabere stih za taj dan; "Redom" vrati dan u krug.
 * Današnji i prošli dani se ne mijenjaju — uređaji su ih već izvukli.
 */

import { useEffect, useMemo, useState } from 'react'
import type { Verse } from '@/data/verses'
import { albumOf, cardArtOf, thumbOf } from '@/data/albums'
import { BRAND } from '@/lib/brand'
import { addDays, formatFullDateBs, monthBs } from '@/lib/date'
import { inDeck } from '@/lib/deck'
import { pickable, poolOf, scheduledId, type Plan } from '@/lib/schedule'
import { paperText } from '@/lib/text'

type V = Verse & { active: boolean }
/** Izmjena dana: stih (`m` — admin ga izabrao, bez `m` sidro) ili null — dan ide redom. */
type Days = Record<string, { id: string; m?: boolean } | null>

const WEEK = ['Pon', 'Uto', 'Sri', 'Čet', 'Pet', 'Sub', 'Ned']

const monthOf = (iso: string) => iso.slice(0, 7)
function shiftMonth(m: string, n: number) {
  const [y, mo] = m.split('-').map(Number)
  const d = new Date(Date.UTC(y, mo - 1 + n, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
function daysIn(m: string) {
  const [y, mo] = m.split('-').map(Number)
  const n = new Date(Date.UTC(y, mo, 0)).getUTCDate()
  return Array.from({ length: n }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`)
}
/** ponedjeljak = 0 */
const weekday = (iso: string) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7

export function CalendarModule({ verses, flash }: { verses: V[]; flash: (t: string, bad?: boolean) => void }) {
  const [plan, setPlan] = useState<Plan | null>(null)
  const [today, setToday] = useState('')
  const [month, setMonth] = useState('')
  const [day, setDay] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/admin/schedule', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((b: { plan: Plan; today: string }) => {
        setPlan(b.plan)
        setToday(b.today)
        setMonth(monthOf(b.today))
      })
      .catch(() => flash('Kalendar se nije učitao', true))
  }, [flash])

  const byId = useMemo(() => new Map(verses.map((v) => [v.id, v])), [verses])
  const pool = useMemo(() => poolOf(verses), [verses])
  const allowed = useMemo(() => pickable(verses), [verses])

  const apply = async (days: Days, ok: string) => {
    if (!plan || busy) return false
    setBusy(true)
    try {
      if (inDeck()) {
        const next = { ...plan }
        for (const [d, v] of Object.entries(days)) {
          if (v) next[d] = v.m ? { id: v.id, m: 1 } : { id: v.id }
          else delete next[d]
        }
        setPlan(next)
      } else {
        const r = await fetch('/api/admin/schedule', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ days }),
        })
        const b = await r.json().catch(() => ({}))
        if (!r.ok) {
          flash(b.error ?? 'Izmjena nije uspjela', true)
          return false
        }
        setPlan(b.plan)
      }
      flash(ok)
      return true
    } catch {
      flash('Nema veze sa serverom', true)
      return false
    } finally {
      setBusy(false)
    }
  }

  const choose = async (d: string, id: string | null) => {
    if (await apply({ [d]: id ? { id, m: true } : null }, id ? 'Stih je zakazan' : 'Dan ide redom')) setDay(null)
  }

  /**
   * Prevlačenje: dva dana zamijene stihove. Dan poslije svakog se upiše kao
   * sidro (ako već nije), pa ostatak kalendara ostane isti.
   */
  const swap = (a: string, b: string) => {
    if (!plan || a === b) return
    const at = (d: string) => scheduledId(pool, allowed, d, plan)
    const va = at(a)
    const vb = at(b)
    if (!va || !vb || va === vb) return
    const days: Days = { [a]: { id: vb, m: true }, [b]: { id: va, m: true } }
    for (const d of [a, b]) {
      const n = addDays(d, 1)
      const id = at(n)
      if (id && !(n in days) && !plan[n]) days[n] = { id }
    }
    void apply(days, 'Dani su zamijenjeni')
  }

  const endDrag = () => {
    setDrag(null)
    setOver(null)
  }

  if (!plan || !month) return <div className="h-[420px] animate-pulse rounded-[18px] bg-white/[0.03]" />

  if (day) {
    const own = plan[day]?.m ? plan[day].id : undefined
    const rest = { ...plan }
    delete rest[day]
    const auto = scheduledId(pool, allowed, day, rest)
    return <Picker day={day} own={own} auto={auto ? byId.get(auto) : undefined} verses={verses} busy={busy} onBack={() => setDay(null)} onPick={(id) => choose(day, id)} />
  }

  const days = daysIn(month)
  const first = monthOf(today)
  const [y] = month.split('-')
  const name = monthBs(`${month}-01`)

  return (
    <div data-calendar>
      <div className="mb-4 flex items-center gap-2">
        <Nav label="Prethodni mjesec" disabled={month <= first} onClick={() => setMonth(shiftMonth(month, -1))} d="M15 6l-6 6 6 6" />
        <p className="min-w-0 flex-1 text-center text-[1.05rem] text-white/90" style={{ fontFamily: 'var(--font-serif), serif' }} data-calendar-month>
          {name[0].toUpperCase() + name.slice(1)} {y}.
        </p>
        <Nav label="Sljedeći mjesec" onClick={() => setMonth(shiftMonth(month, 1))} d="M9 6l6 6-6 6" />
      </div>

      <div className="grid grid-cols-1 gap-1.5 md:grid-cols-7 md:gap-2">
        {WEEK.map((w) => (
          <span key={w} className="hidden pb-1 text-center text-[10px] tracking-[0.14em] text-white/30 uppercase md:block">
            {w}
          </span>
        ))}
        {Array.from({ length: weekday(days[0]) }, (_, i) => (
          <span key={`e${i}`} className="hidden md:block" />
        ))}
        {days.map((d) => {
          const v = byId.get(scheduledId(pool, allowed, d, plan) ?? '')
          const own = Boolean(plan[d]?.m)
          const locked = d <= today
          const isToday = d === today
          const art = v && albumArt(v.album)
          const movable = !locked && !busy && Boolean(v)
          const target = over === d && drag !== d
          const ring = target
            ? { borderColor: BRAND.gold, boxShadow: `0 0 0 2px ${BRAND.gold}` }
            : isToday
              ? { borderColor: BRAND.gold, boxShadow: `0 0 0 1px ${BRAND.gold}66, 0 8px 28px -10px ${BRAND.gold}55` }
              : own
                ? { borderColor: `${BRAND.gold}99` }
                : undefined
          return (
            <button
              key={d}
              type="button"
              disabled={locked || busy}
              onClick={() => setDay(d)}
              data-day={d}
              data-own={own || undefined}
              draggable={movable}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', d)
                setDrag(d)
              }}
              onDragEnd={endDrag}
              onDragOver={(e) => {
                if (!drag || locked || drag === d) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                if (over !== d) setOver(d)
              }}
              onDragLeave={(e) => {
                if (over === d && !e.currentTarget.contains(e.relatedTarget as Node)) setOver(null)
              }}
              onDrop={(e) => {
                e.preventDefault()
                const from = drag
                endDrag()
                if (from && !locked) swap(from, d)
              }}
              className={`group relative isolate flex min-w-0 items-center gap-3 overflow-hidden rounded-[14px] border bg-white/[0.025] p-2.5 text-left transition-[border-color,box-shadow,opacity,transform] duration-200 md:aspect-[4/5] md:flex-col md:items-stretch md:justify-between md:gap-0 md:rounded-[16px] md:bg-black md:p-2 ${
                locked ? 'cursor-default' : 'md:cursor-grab md:active:cursor-grabbing'
              } ${d < today ? 'opacity-35' : ''} ${drag === d ? 'opacity-40' : ''} ${target ? 'md:scale-[1.03]' : ''} ${ring ? '' : 'border-white/[0.08] hover:border-white/25'}`}
              style={ring}
            >
              {art && (
                <>
                  <span
                    aria-hidden
                    className="absolute inset-0 -z-10 hidden bg-cover bg-center opacity-[0.5] transition-[transform,opacity] duration-700 ease-out group-hover:scale-[1.05] group-hover:opacity-[0.7] md:block"
                    style={{ backgroundImage: `url(${art.big})` }}
                  />
                  <span
                    aria-hidden
                    className="absolute inset-0 -z-10 hidden md:block"
                    style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 26%, rgba(0,0,0,0.6) 52%, rgba(0,0,0,0.9) 72%, #000 100%)' }}
                  />
                </>
              )}

              <span className="flex w-9 shrink-0 flex-col items-center md:w-auto md:flex-row md:items-center md:gap-1.5">
                <span className="tabular text-[15px] leading-none text-white/90 md:text-[14px] md:[text-shadow:0_1px_6px_rgba(0,0,0,0.6)]">{Number(d.slice(8))}</span>
                <span className="mt-1 text-[10px] text-white/35 md:hidden">{WEEK[weekday(d)]}</span>
                {isToday && (
                  <span
                    className="mt-1 text-[9px] font-semibold tracking-[0.14em] uppercase md:mt-0 md:ml-auto md:rounded-full md:bg-black/55 md:px-1.5 md:py-[3px] md:backdrop-blur-sm"
                    style={{ color: BRAND.gold }}
                  >
                    Danas
                  </span>
                )}
                {own && !isToday && (
                  <span
                    className="mt-1.5 h-1.5 w-1.5 rounded-full md:mt-0 md:ml-auto md:h-2 md:w-2 md:shadow-[0_0_0_2px_rgba(0,0,0,0.5)]"
                    style={{ background: BRAND.gold }}
                    aria-label="Izabran"
                  />
                )}
              </span>

              {art && (
                <span aria-hidden className="h-12 w-12 shrink-0 rounded-[10px] bg-white/[0.06] bg-cover bg-center opacity-75 md:hidden" style={{ backgroundImage: `url(${art.small})` }} />
              )}

              {v && (
                <span className="min-w-0 flex-1 md:flex-none">
                  <span
                    className="line-clamp-2 text-[12.5px] leading-snug text-white/80 md:line-clamp-3 md:text-[11.5px] md:text-white/90"
                    style={{ fontFamily: 'var(--font-serif), serif' }}
                  >
                    {paperText(v.text).replace(/\n/g, ' ')}
                  </span>
                  <span className="mt-1 block truncate text-[10px] text-white/40 md:text-white/55">{v.song}</span>
                </span>
              )}
            </button>
          )
        })}
      </div>

      <div className="mt-4 flex items-center gap-4 text-[11px] text-white/35">
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: BRAND.gold }} />
          Izabran
        </span>
        <span>Ostali redom</span>
      </div>
    </div>
  )
}

function Nav({ label, d, onClick, disabled }: { label: string; d: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/[0.14] text-white/70 transition-colors hover:bg-white/[0.06] disabled:opacity-25"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} />
      </svg>
    </button>
  )
}

/** Izbor stiha za dan: "Redom" (stih koji bi ionako došao) ili bilo koji aktivan. */
function Picker({
  day,
  own,
  auto,
  verses,
  busy,
  onBack,
  onPick,
}: {
  day: string
  own?: string
  auto?: V
  verses: V[]
  busy: boolean
  onBack: () => void
  onPick: (id: string | null) => void
}) {
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    const a = verses.filter((v) => v.active)
    return s ? a.filter((v) => `${v.text} ${v.song} ${v.album}`.toLowerCase().includes(s)) : a
  }, [q, verses])

  return (
    <div data-calendar-picker>
      <div className="mb-4 flex items-center gap-2">
        <Nav label="Nazad" onClick={onBack} d="M15 6l-6 6 6 6" />
        <p className="min-w-0 flex-1 truncate text-[1.05rem] text-white/90" style={{ fontFamily: 'var(--font-serif), serif' }}>
          {formatFullDateBs(day)}
        </p>
      </div>

      <Row on={!own} disabled={busy} onClick={() => onPick(null)} data-pick="auto">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-white/[0.12] text-white/60">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 7h13l-3-3M20 17H7l3 3" />
          </svg>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] text-white/85">Redom</span>
          {auto && <span className="block truncate text-[11px] text-white/40">{paperText(auto.text).replace(/\n/g, ' ')}</span>}
        </span>
      </Row>

      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Traži stih ili pjesmu…"
        className="my-3 h-11 w-full rounded-full border border-white/[0.18] bg-black/30 px-4 text-[13px] text-white outline-none placeholder:text-white/25 focus:border-[#BFA87F]/50"
      />

      <div className="flex max-h-[52vh] flex-col gap-1 overflow-y-auto pr-1">
        {list.map((v) => (
          <Row key={v.id} on={own === v.id} disabled={busy} onClick={() => onPick(v.id)} data-pick={v.id}>
            <Cover album={v.album} />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-[13px] leading-snug text-white/85" style={{ fontFamily: 'var(--font-serif), serif' }}>
                {paperText(v.text).replace(/\n/g, ' ')}
              </span>
              <span className="block truncate text-[11px] text-white/40">{v.song}</span>
            </span>
          </Row>
        ))}
        {!list.length && <p className="py-6 text-center text-[12px] text-white/35">Nema stiha</p>}
      </div>
    </div>
  )
}

function Row({ on, children, ...rest }: { on: boolean; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement> & { [k: `data-${string}`]: string }) {
  return (
    <button
      type="button"
      {...rest}
      className={`flex w-full items-center gap-3 rounded-[14px] border p-2.5 text-left transition-colors hover:bg-white/[0.06] disabled:opacity-60 ${on ? 'bg-white/[0.05]' : 'border-white/[0.08]'}`}
      style={on ? { borderColor: `${BRAND.gold}80` } : undefined}
    >
      {children}
      {on && (
        <svg className="shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={BRAND.gold} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      )}
    </button>
  )
}

/** Omot albuma: mali za listu (telefon), oštriji za karticu dana. */
function albumArt(album: string) {
  const cover = albumOf(album)?.cover
  const small = thumbOf(cover) ?? cover ?? '/icons/icon-192.png'
  return { small, big: cardArtOf(cover) ?? cover ?? small }
}

function Cover({ album }: { album: string }) {
  return (
    <span
      className="block h-10 w-10 shrink-0 rounded-[10px] bg-white/[0.06] bg-cover bg-center"
      style={{ backgroundImage: `url(${albumArt(album).small})` }}
      aria-hidden
    />
  )
}
