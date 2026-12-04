'use client'

import { useEffect, useState } from 'react'
import { albumOf } from '@/data/albums'
import { MOODS, type Mood } from '@/data/moods'
import { BRAND } from '@/lib/brand'
import { paperText } from '@/lib/text'
import type { StatDay, StatDevices, StatRow } from '@/app/api/admin/stats/route'

type Totals = { opens: number; saves: number; shares: number }
type Snap =
  | { state: 'ok'; days: number; totals: Totals; rows: StatRow[]; daily?: StatDay[]; devices?: StatDevices }
  | { state: 'off'; days: number }
  | { state: 'setup'; days: number; message?: string }
  | { state: 'error'; days: number; message?: string }

/** SQL za Supabase SQL Editor — isto što je na kraju supabase/schema.sql. */
const SQL = `create table if not exists verse_stats (
  verse_id text not null,
  day      date not null default current_date,
  opens    integer not null default 0,
  saves    integer not null default 0,
  shares   integer not null default 0,
  primary key (verse_id, day)
);

create or replace function bump_verse_stat(vid text, kind text)
returns void
language sql
as $$
  insert into verse_stats (verse_id, day, opens, saves, shares)
  values (vid, current_date, (kind = 'open')::int, (kind = 'save')::int, (kind = 'share')::int)
  on conflict (verse_id, day) do update set
    opens  = verse_stats.opens  + excluded.opens,
    saves  = verse_stats.saves  + excluded.saves,
    shares = verse_stats.shares + excluded.shares;
$$;

alter table verse_stats enable row level security;`

/** uređaji (instalacije, dolasci) — kraj supabase/schema.sql */
const APP_SQL = `create table if not exists app_stats (
  day       date primary key default current_date,
  installs  integer not null default 0,
  app_opens integer not null default 0,
  web_opens integer not null default 0
);

create or replace function bump_app_stat(kind text)
returns void
language sql
as $$
  insert into app_stats (day, installs, app_opens, web_opens)
  values (current_date, (kind = 'install')::int, (kind = 'app')::int, (kind = 'web')::int)
  on conflict (day) do update set
    installs  = app_stats.installs  + excluded.installs,
    app_opens = app_stats.app_opens + excluded.app_opens,
    web_opens = app_stats.web_opens + excluded.web_opens;
$$;

alter table app_stats enable row level security;`

const PERIODS = [7, 30, 90] as const
const TILES: [keyof Totals, string][] = [
  ['opens', 'Otvaranja'],
  ['saves', 'Sačuvano'],
  ['shares', 'Podijeljeno'],
]
const LISTS: [keyof Totals, string][] = [
  ['saves', 'Najviše sačuvani'],
  ['shares', 'Najviše dijeljeni'],
  ['opens', 'Najviše otvarani'],
]

/**
 * Statistika (admin → modal): koliko je stihova otvoreno, sačuvano i
 * podijeljeno u zadnjih 7 / 30 / 90 dana, i koji su najjači. Bez ličnih
 * podataka — samo brojevi po stihu i danu (lib/stats-client.ts).
 */
export function StatsModule() {
  const [days, setDays] = useState<number>(30)
  const [snap, setSnap] = useState<Snap | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let on = true
    fetch(`/api/admin/stats?days=${days}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((b: Snap) => on && setSnap(b))
      .catch(() => on && setSnap({ state: 'error', days, message: 'Nema veze sa serverom.' }))
    return () => {
      on = false
    }
  }, [days])

  // odgovor za izabrani period (dok novi ne stigne — učitava se)
  const cur = snap && snap.days === days ? snap : null

  return (
    <div className="flex min-h-0 flex-col gap-4" data-stats>
      {/* period */}
      <div className="grid w-full max-w-[300px] grid-cols-3 rounded-full border border-white/10 bg-white/[0.04] p-0.5">
        {PERIODS.map((n) => (
          <button
            key={n}
            type="button"
            data-stats-days={n}
            onClick={() => setDays(n)}
            className="h-8 rounded-full text-[12px] font-medium transition-colors"
            style={days === n ? { background: `linear-gradient(180deg, #E2CFA6, ${BRAND.gold})`, color: '#14100A' } : { color: 'rgba(255,255,255,0.6)' }}
          >
            {n} dana
          </button>
        ))}
      </div>

      {!cur ? (
        <StatsSkeleton />
      ) : cur.state === 'off' ? (
        <p className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-[13px] leading-relaxed text-white/60">
          Statistika se broji u bazi, na produkciji. Lokalno (demo način) je nema.
        </p>
      ) : cur.state === 'setup' ? (
        <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-[13px] leading-relaxed text-white/70">
          <p>
            Statistika još nije uključena — u <b className="text-white/90">Supabase → SQL Editor</b> pokreni ovo (jednom). Brojanje kreće odmah poslije.
          </p>
          <pre className="max-h-56 overflow-auto rounded-xl bg-black/50 p-3 text-[11px] leading-relaxed text-white/75">{`${SQL}\n\n${APP_SQL}`}</pre>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(`${SQL}\n\n${APP_SQL}`).then(() => setCopied(true))
            }}
            className="h-9 rounded-full border px-4 text-[12px] transition-colors hover:bg-white/5"
            style={{ borderColor: `${BRAND.gold}66`, color: BRAND.gold }}
          >
            {copied ? 'Kopirano' : 'Kopiraj SQL'}
          </button>
        </div>
      ) : cur.state === 'error' ? (
        <p className="rounded-2xl border border-rose-300/20 bg-rose-300/5 p-4 text-[13px] text-rose-100/80">Statistika nije stigla{cur.message ? ` — ${cur.message}` : ''}.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            {TILES.map(([k, label]) => (
              <div key={k} className="rounded-2xl border border-white/[0.08] bg-white/[0.035] px-3 py-3" data-stats-total={k}>
                <p className="tabular text-[22px] leading-none text-white/95" style={{ fontFamily: 'var(--font-serif), serif' }}>
                  {cur.totals[k].toLocaleString('bs')}
                </p>
                <p className="mt-1.5 text-[10px] uppercase tracking-[0.16em] text-white/45">{label}</p>
              </div>
            ))}
          </div>

          {cur.devices && <Devices d={cur.devices} daily={cur.daily ?? []} />}
          {cur.daily && cur.daily.length > 1 && <Daily daily={cur.daily} />}

          {!cur.rows.length ? (
            <p className="py-6 text-center text-[13px] text-white/45">Još nema podataka za ovaj period.</p>
          ) : (
            <>
            <Albums rows={cur.rows} />
            <div className="grid gap-4 md:grid-cols-3">
              {LISTS.map(([k, label]) => {
                const top = [...cur.rows].filter((r) => r[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 8)
                return (
                  <section key={k} data-stats-top={k}>
                    <p className="mb-2 text-[10px] uppercase tracking-[0.18em] text-white/40">{label}</p>
                    {!top.length ? (
                      <p className="text-[12px] text-white/35">Ništa još.</p>
                    ) : (
                      <ol className="space-y-1">
                        {top.map((r, i) => (
                          <li key={r.id} className="flex items-center gap-2.5 rounded-xl bg-white/[0.03] py-1.5 pl-1.5 pr-2.5">
                            <span className="tabular w-4 shrink-0 text-center text-[11px] text-white/35">{i + 1}</span>
                            <Cover album={r.album} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[12.5px] text-white/90" style={{ fontFamily: 'var(--font-serif), serif' }}>
                                {paperText(r.text)}
                              </span>
                              <span className="flex items-center gap-1.5 truncate text-[9.5px] uppercase tracking-[0.14em]" style={{ color: BRAND.gold }}>
                                <i className="block h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: MOODS[r.mood as Mood]?.accent ?? BRAND.gold }} />
                                {r.song}
                              </span>
                            </span>
                            <span className="tabular shrink-0 text-[13px] text-white/85">{r[k]}</span>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                )
              })}
            </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

/** dok stiže: obris pločica, grafikona i lista, a natpis preko njih */
function StatsSkeleton() {
  const bar = 'rounded-2xl border border-white/[0.06] bg-white/[0.035]'
  return (
    <div className="relative" aria-busy="true" aria-label="Učitavam statistiku">
      <div className="flex animate-pulse flex-col gap-4" aria-hidden>
        <div className="grid grid-cols-3 gap-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className={`${bar} h-[68px]`} />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${bar} h-[78px]`} />
          ))}
        </div>
        <div className={`${bar} h-40`} />
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((c) => (
            <div key={c} className="space-y-1">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-11 rounded-xl bg-white/[0.03]" />
              ))}
            </div>
          ))}
        </div>
      </div>
      <p className="absolute inset-x-0 top-24 z-10 flex justify-center">
        <span className="flex items-center gap-2.5 rounded-full border border-white/10 bg-black/60 px-4 py-2 text-[12px] text-white/70 shadow-[0_12px_40px_-12px_rgba(0,0,0,0.8)] backdrop-blur-xl">
          <span className="block h-3.5 w-3.5 animate-spin rounded-full border-2" style={{ borderColor: BRAND.gold, borderTopColor: 'transparent' }} aria-hidden />
          Učitavam statistiku…
        </span>
      </p>
    </div>
  )
}

/** mali omot albuma stiha; bez albuma — ikonica aplikacije */
function Cover({ album }: { album: string }) {
  const id = albumOf(album)?.id
  return (
    <span
      className="block h-8 w-8 shrink-0 rounded-[9px] bg-white/[0.06] bg-cover bg-center"
      style={{ backgroundImage: `url(${id ? `/albumi/sm/${id}.webp` : '/icons/icon-192.png'})` }}
      aria-hidden
    />
  )
}

const Label = ({ children }: { children: React.ReactNode }) => <p className="mb-2 text-[10px] uppercase tracking-[0.18em] text-white/40">{children}</p>
const num = (n: number) => n.toLocaleString('bs')
const dayLabel = (d: string) => `${Number(d.slice(8, 10))}. ${Number(d.slice(5, 7))}.`

/** uređaji: instalirano, obavijesti, dnevni dolasci u aplikaciji i na webu */
function Devices({ d, daily }: { d: StatDevices; daily: StatDay[] }) {
  const [copied, setCopied] = useState(false)
  const avg = (k: 'app' | 'web') => Math.round(daily.reduce((t, x) => t + x[k], 0) / Math.max(1, daily.length))
  const tiles: [string, string, string | null][] = [
    ['Instalirano', d.app ? num(d.installs) : '—', d.app && d.fresh ? `+${num(d.fresh)} u periodu` : null],
    ['Obavijesti', d.push === null ? '—' : num(d.push), d.pushNew ? `+${num(d.pushNew)} novih` : null],
    ['U aplikaciji', d.app ? num(avg('app')) : '—', d.app ? 'uređaja dnevno' : null],
    ['Na webu', d.app ? num(avg('web')) : '—', d.app ? 'uređaja dnevno' : null],
  ]
  return (
    <section data-stats-devices>
      <Label>Uređaji</Label>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="rounded-2xl border border-white/[0.08] bg-white/[0.035] px-3 py-3">
            <p className="tabular text-[22px] leading-none text-white/95" style={{ fontFamily: 'var(--font-serif), serif' }}>
              {value}
            </p>
            <p className="mt-1.5 text-[10px] uppercase tracking-[0.16em] text-white/45">{label}</p>
            {sub && <p className="mt-0.5 text-[10.5px] text-white/35">{sub}</p>}
          </div>
        ))}
      </div>
      {!d.app && (
        <button
          type="button"
          onClick={() => void navigator.clipboard?.writeText(APP_SQL).then(() => setCopied(true))}
          className="mt-2 h-8 rounded-full border px-3.5 text-[11.5px] transition-colors hover:bg-white/5"
          style={{ borderColor: `${BRAND.gold}55`, color: BRAND.gold }}
          title="Supabase → SQL Editor"
        >
          {copied ? 'Kopirano' : 'Uređaji: kopiraj SQL'}
        </button>
      )}
    </section>
  )
}

/** otvaranja stiha po danu — stubić po danu, prelaz pokaže dan */
function Daily({ daily }: { daily: StatDay[] }) {
  const [at, setAt] = useState<number | null>(null)
  const max = Math.max(1, ...daily.map((d) => d.opens))
  const sel = at === null ? null : daily[at]
  return (
    <section data-stats-daily>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <Label>Otvaranja po danu</Label>
        <p className="tabular -mt-2 truncate text-[11px] text-white/55">
          {sel ? (
            <>
              <span className="text-white/85">{dayLabel(sel.day)}</span> · {num(sel.opens)} otvaranja · {num(sel.app)} u aplikaciji · {num(sel.web)} na webu
            </>
          ) : (
            <>najviše {num(max)}</>
          )}
        </p>
      </div>
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] px-3 pb-2 pt-3">
        <div className="flex h-24 items-end" style={{ gap: daily.length > 40 ? 1 : 2 }} onMouseLeave={() => setAt(null)}>
          {daily.map((d, i) => (
            <div
              key={d.day}
              className="flex h-full min-w-0 flex-1 items-end"
              onMouseEnter={() => setAt(i)}
              onTouchStart={() => setAt(i)}
              aria-label={`${dayLabel(d.day)}: ${d.opens}`}
            >
              <span
                className="block w-full rounded-t-[4px] transition-opacity"
                style={{
                  height: d.opens ? `${Math.max(4, (d.opens / max) * 100)}%` : 2,
                  background: d.opens ? BRAND.gold : 'rgba(255,255,255,0.08)',
                  opacity: at === null || at === i ? 1 : 0.45,
                }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between border-t border-white/[0.06] pt-1.5 text-[10px] text-white/35">
          <span>{dayLabel(daily[0].day)}</span>
          <span>danas</span>
        </div>
      </div>
    </section>
  )
}

/** albumi po ukupnom (otvaranja + čuvanja + dijeljenja) */
function Albums({ rows }: { rows: StatRow[] }) {
  const by = new Map<string, number>()
  for (const r of rows) {
    const k = albumOf(r.album)?.title ?? (r.album || 'Bez albuma')
    by.set(k, (by.get(k) ?? 0) + r.opens + r.saves + r.shares)
  }
  const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 6)
  if (top.length < 2) return null
  const max = top[0][1] || 1
  return (
    <section data-stats-albums>
      <Label>Albumi</Label>
      <ol className="space-y-1.5">
        {top.map(([title, n]) => (
          <li key={title} className="flex items-center gap-2.5 text-[12px]">
            <Cover album={title} />
            <span className="w-32 shrink-0 truncate text-white/80 sm:w-44">{title}</span>
            <span className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
              <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(n / max) * 100}%`, background: BRAND.gold }} />
            </span>
            <span className="tabular w-10 shrink-0 text-right text-white/70">{num(n)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
