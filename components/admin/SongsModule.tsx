'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { BRAND } from '@/lib/brand'
import type { StoredLyrics } from '@/lib/lyrics-store'
import { coverOf, normLine, type LyricsSong } from '@/lib/song-lyrics'
import { seekSong, songTime, useSongState } from './song-clock'
import { SongThumb, useAllLyrics } from './VerseSuggest'
import { YouTubePreview } from './YouTubePreview'

const BAD = '#e48a78'
/** ispod ovoga tekst samo djelimično prati pjesmu */
const PART = 85
const cover = (s: LyricsSong) => s.cover ?? (s.timed ? 100 : 0)

type Filter = 'all' | 'todo' | 'ok' | 'bad' | 'part' | 'plain'
const FILTERS: [Filter, string, (s: LyricsSong) => boolean][] = [
  ['all', 'Sve', () => true],
  ['todo', 'Za pregled', (s) => s.ok === undefined],
  ['ok', 'U redu', (s) => s.ok === true],
  ['bad', 'Ne valja', (s) => s.ok === false],
  ['part', 'Djelimično', (s) => s.timed > 0 && cover(s) < PART],
  ['plain', 'Bez vremena', (s) => !s.timed],
]

const CHECK = (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
)
const CROSS = (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
)
const chevron = (d: string, size = 14) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
)
const LEFT = 'm15 6-6 6 6 6'
const RIGHT = 'm9 6 6 6-6 6'
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const serif = { fontFamily: 'var(--font-serif), serif' }
/** donji razmak lista (AdminPanel `Sheet`) */
const SHEET_PAD = 'max(1.25rem, env(safe-area-inset-bottom))'
const plural = (n: number, one: string, few: string, many: string) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many}`

/** Koliko teksta prati pjesmu: tanka traka i postotak (ispod PART toplije). */
function Meter({ v, wide = false }: { v: number; wide?: boolean }) {
  const low = v < PART
  return (
    <span className={`flex shrink-0 items-center gap-2 ${wide ? 'w-[120px]' : 'w-[76px]'}`} title={`${v}% teksta s vremenom`}>
      <span className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/[0.08]">
        <span className="block h-full rounded-full" style={{ width: `${v}%`, background: low ? BAD : BRAND.gold }} />
      </span>
      <span className="w-8 text-right text-[10.5px] tabular" style={{ color: low ? BAD : 'rgba(255,255,255,0.42)' }}>
        {v}%
      </span>
    </span>
  )
}

/** Ocjena pjesme: zlatna kvačica / krst / prazan krug. */
function Mark({ ok }: { ok: boolean | undefined }) {
  return (
    <span
      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border"
      style={
        ok === true
          ? { borderColor: `${BRAND.gold}66`, background: `${BRAND.gold}1f`, color: BRAND.gold }
          : ok === false
            ? { borderColor: `${BAD}66`, background: `${BAD}1a`, color: BAD }
            : { borderColor: 'rgba(255,255,255,0.1)' }
      }
      aria-label={ok === true ? 'U redu' : ok === false ? 'Ne valja' : 'Nepregledano'}
    >
      {ok === true ? CHECK : ok === false ? CROSS : null}
    </span>
  )
}

/**
 * Sve pjesme s albuma: tekst, video i vremena redova. Pjesma se otvori s
 * videom, a tekst ga prati (klik na red = taj trenutak). Pregled jedna po
 * jedna: U redu / Ne valja (lokalno, data/lyrics.json) i odmah sljedeća.
 */
export function SongsModule() {
  const loaded = useAllLyrics(true)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  // ocjene iz ove sesije (null = vraćeno na nepregledano)
  const [marks, setMarks] = useState<Record<string, boolean | null>>({})
  const songs = useMemo(
    () => loaded?.map((s) => (s.song in marks ? { ...s, ok: marks[s.song] ?? undefined } : s)) ?? null,
    [loaded, marks],
  )
  // pjesme kojima se ide naprijed-nazad: lista kakva je bila kad je pjesma otvorena
  const [queue, setQueue] = useState<LyricsSong[]>([])
  const [at, setAt] = useState(-1)
  const open = at >= 0 ? queue[at] : null

  const count = useMemo(() => {
    const list = songs ?? []
    const c = Object.fromEntries(FILTERS.map(([k, , f]) => [k, list.filter(f).length])) as Record<Filter, number>
    return {
      ...c,
      video: list.filter((s) => s.youtube).length,
      cover: list.length ? Math.round(list.reduce((n, s) => n + cover(s), 0) / list.length) : 0,
      done: c.ok + c.bad,
    }
  }, [songs])
  // po albumima, redom kao na sajtu; pretraga po nazivu, albumu i tekstu
  const groups = useMemo(() => {
    const n = normLine(q)
    const pass = FILTERS.find(([k]) => k === filter)?.[2] ?? (() => true)
    const list = (songs ?? []).filter(
      (s) =>
        pass(s) &&
        (!n || normLine(`${s.song} ${s.title} ${s.album} ${s.siteAlbum ?? ''}`).includes(n) || s.lines.some((l) => normLine(l).includes(n))),
    )
    const m = new Map<string, LyricsSong[]>()
    for (const s of list) {
      const a = s.album || s.siteAlbum || 'Ostalo'
      m.set(a, [...(m.get(a) ?? []), s])
    }
    return [...m]
  }, [songs, q, filter])

  const mark = useCallback(
    async (song: string, ok: boolean | undefined) => {
      const r = await fetch('/api/admin/lyrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ song, ok: ok ?? null }),
      }).catch(() => null)
      if (!r?.ok) return ((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Nije sačuvano.'
      setMarks((m) => ({ ...m, [song]: ok ?? null }))
      // ocijenjena → sljedeća
      if (ok !== undefined) setAt((i) => (i < queue.length - 1 ? i + 1 : i))
      return null
    },
    [queue.length],
  )

  if (open)
    return (
      <SongDetail
        key={open.song}
        song={open}
        ok={open.song in marks ? (marks[open.song] ?? undefined) : open.ok}
        pos={[at + 1, queue.length]}
        onPrev={at > 0 ? () => setAt(at - 1) : undefined}
        onNext={at < queue.length - 1 ? () => setAt(at + 1) : undefined}
        onMark={(ok) => mark(open.song, ok)}
        onBack={() => setAt(-1)}
      />
    )
  const flat = groups.flatMap(([, list]) => list)
  const all = songs?.length ?? 0

  return (
    <div className="flex min-h-0 flex-col gap-4" data-songs-module>
      {/* stanje svih pjesama */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] px-4 py-4" data-songs-summary>
        <div className="grid grid-cols-3 gap-3">
          {(
            [
              [String(all), 'pjesama'],
              [count.video === all ? 'Sve' : `${count.video}/${all}`, 's videom'],
              [`${count.cover}%`, 'teksta prati'],
            ] as const
          ).map(([v, label]) => (
            <div key={label} className="min-w-0">
              <p className="text-[1.6rem] leading-none text-white tabular" style={serif}>
                {songs ? v : '·'}
              </p>
              <p className="mt-1.5 truncate text-[10px] uppercase tracking-[0.16em] text-white/40">{label}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center gap-3">
          <span className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/[0.07]">
            <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${all ? (100 * count.done) / all : 0}%`, background: BRAND.gold }} />
          </span>
          <span className="shrink-0 text-[11px] tabular text-white/45">
            Pregledano {count.done}/{all}
          </span>
        </div>
      </div>

      {/* pretraga i filteri — ostaju gore dok se lista skrola */}
      <div className="sticky top-0 z-10 -mx-5 flex flex-col gap-2.5 bg-[#0d0c0b]/90 px-5 pb-3 pt-1 backdrop-blur-md">
        <span className="relative">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Pjesma, album ili stih"
            className="h-10 w-full rounded-full border border-white/10 bg-black/40 pl-10 pr-4 text-[13px] text-white outline-none placeholder:text-white/30 focus:border-[#BFA87F]/60"
            data-songs-search
          />
        </span>
        <div className="-mx-5 overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex w-max gap-1.5">
            {FILTERS.filter(([k]) => k === 'all' || k === filter || count[k] > 0).map(([k, label]) => {
              const on = filter === k
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  className="flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[12px] transition-colors"
                  style={on ? { borderColor: `${BRAND.gold}70`, background: `${BRAND.gold}1c`, color: '#fff' } : { borderColor: 'rgba(255,255,255,0.09)', color: 'rgba(255,255,255,0.55)' }}
                  data-songs-filter={k}
                >
                  {label}
                  <span className="tabular" style={{ color: on ? BRAND.gold : 'rgba(255,255,255,0.3)' }}>
                    {songs ? count[k] : '·'}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {!songs ? (
        <div className="flex flex-col gap-2" aria-hidden>
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className="h-11 animate-pulse rounded-xl bg-white/[0.04]" />
          ))}
        </div>
      ) : !groups.length ? (
        <p className="py-14 text-center text-[13px] text-white/40">Nema pjesme</p>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map(([album, list]) => (
            <section key={album} className="overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.015]">
              <header className="flex items-center gap-3 px-3.5 py-3">
                <SongThumb album={list[0].album} size={36} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-white/90" style={serif}>
                    {album}
                  </span>
                  <span className="block text-[10px] uppercase tracking-[0.16em] text-white/35">
                    {list[0].year ? `${list[0].year} · ` : ''}
                    {plural(list.length, 'pjesma', 'pjesme', 'pjesama')}
                  </span>
                </span>
              </header>
              <div className="border-t border-white/[0.05] p-1">
                {list.map((s) => (
                  <button
                    key={s.song}
                    type="button"
                    onClick={() => {
                      setQueue(flat)
                      setAt(flat.indexOf(s))
                    }}
                    className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-white/[0.04]"
                    data-song-row={s.song}
                  >
                    <Mark ok={s.ok} />
                    <span className="min-w-0 flex-1 truncate text-[14px] text-white/85 transition-colors group-hover:text-white">{s.song}</span>
                    {s.verses > 0 && (
                      <span className="hidden shrink-0 text-[10.5px] tabular sm:inline" style={{ color: `${BRAND.gold}b0` }} title="stihova u katalogu">
                        {plural(s.verses, 'stih', 'stiha', 'stihova')}
                      </span>
                    )}
                    {!s.youtube && (
                      <span className="shrink-0 text-[10.5px]" style={{ color: BAD }}>
                        bez videa
                      </span>
                    )}
                    {s.timed ? <Meter v={cover(s)} /> : <span className="w-[76px] shrink-0 text-right text-[10.5px] text-white/30">bez vremena</span>}
                    <span className="shrink-0 text-white/20 transition-colors group-hover:text-white/50">{chevron(RIGHT, 12)}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

type Row = { l: string; t: number | null }

/**
 * Pjesma: video i tekst koji ga prati (red bez vremena je bljeđi, klik na red =
 * taj trenutak). Dole stalno: pomak teksta i U redu / Ne valja; ← → prethodna / sljedeća.
 */
function SongDetail({
  song,
  ok,
  pos,
  onPrev,
  onNext,
  onMark,
  onBack,
}: {
  song: LyricsSong
  ok: boolean | undefined
  pos: [number, number]
  onPrev?: () => void
  onNext?: () => void
  /** greška ili null */
  onMark: (ok: boolean | undefined) => Promise<string | null>
  onBack: () => void
}) {
  const [l, setL] = useState<StoredLyrics | null | undefined>(undefined)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const review = async (v: boolean) => {
    setBusy(true)
    setNote((await onMark(ok === v ? undefined : v)) ?? '')
    setBusy(false)
  }
  // pomak teksta (+ = redovi ranije), odmah u data/lyrics.json
  const shift = async (by: number) => {
    if (!l) return
    const next = Math.round(((l.offset ?? 0) + by) * 100) / 100
    setL({ ...l, offset: next || undefined })
    const r = await fetch('/api/admin/lyrics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ song: song.song, offset: next }),
    }).catch(() => null)
    setNote(r?.ok ? '' : 'Pomak nije sačuvan.')
  }

  // ← → kroz listu (ne dok se kuca)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, [contenteditable="true"]') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft' && onPrev) onPrev()
      else if (e.key === 'ArrowRight' && onNext) onNext()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onPrev, onNext])
  useEffect(() => {
    let on = true
    fetch(`/api/admin/lyrics?song=${encodeURIComponent(song.song)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { lyrics?: StoredLyrics | null } | null) => on && setL(b?.lyrics ?? null))
      .catch(() => on && setL(null))
    return () => {
      on = false
    }
  }, [song.song])

  const offset = l?.offset ?? 0
  // redovi teksta s vremenom tamo gdje je nađeno (preslušavanje preskoči nesigurne)
  const rows = useMemo<Row[]>(() => {
    if (!l) return []
    const synced = l.synced ?? []
    if (!synced.length) return l.lines.map((x) => ({ l: x, t: null }))
    const out: Row[] = []
    let j = 0
    for (const x of l.lines) {
      if (j < synced.length && x.trim() && normLine(synced[j].l) === normLine(x)) out.push({ l: x, t: Math.max(0, synced[j++].t - offset) })
      else out.push({ l: x, t: null })
    }
    // vremena po drugom tekstu (LRCLIB) — onda samo ona
    return j < synced.length ? synced.map((s) => ({ l: s.l, t: Math.max(0, s.t - offset) })) : out
  }, [l, offset])
  const pct = l ? coverOf(l.lines, l.synced) : cover(song)
  const timed = rows.some((r) => r.t !== null)

  // video svira — tekst ga prati
  const playback = useSongState()
  const [now, setNow] = useState(-1)
  useEffect(() => {
    if (!playback) return
    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const t = songTime() + 0.35
      let at = -1
      rows.forEach((r, i) => {
        if (r.t !== null && r.t <= t) at = i
      })
      setNow(at)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playback, rows])
  const active = playback ? now : -1
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    const row = el?.querySelector<HTMLElement>(`[data-row="${active}"]`)
    if (el && row) el.scrollTo({ top: row.offsetTop - el.clientHeight * 0.4, behavior: 'smooth' })
  }, [active])

  const round =
    'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 text-white/65 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-25'

  return (
    <motion.div initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.22 }} className="flex flex-col gap-5" data-song-detail>
      {/* nazad · prethodna / sljedeća */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] pl-2.5 pr-3.5 text-[12px] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          data-song-back
        >
          {chevron(LEFT)}
          Pjesme
        </button>
        <span className="flex items-center gap-1">
          <button type="button" onClick={onPrev} disabled={!onPrev} aria-label="Prethodna" title="Prethodna (←)" className={round}>
            {chevron(LEFT)}
          </button>
          <span className="min-w-[60px] text-center text-[11.5px] tabular text-white/40" data-song-pos>
            {pos[0]} / {pos[1]}
          </span>
          <button type="button" onClick={onNext} disabled={!onNext} aria-label="Sljedeća" title="Sljedeća (→)" className={round}>
            {chevron(RIGHT)}
          </button>
        </span>
      </div>

      {/* pjesma */}
      <div className="flex items-center gap-4">
        <span className="shrink-0 overflow-hidden rounded-lg shadow-[0_8px_30px_rgba(0,0,0,0.5)]">
          <SongThumb album={song.album} size={60} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[1.55rem] leading-tight text-white" style={serif}>
            {song.song}
          </span>
          <span className="mt-1 block truncate text-[12px] text-white/45">
            {[song.album || song.siteAlbum, song.year, l?.duration ? clock(l.duration) : null].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {song.youtube && (
            <a href={`https://www.youtube.com/watch?v=${song.youtube}`} target="_blank" rel="noopener noreferrer" aria-label="YouTube" title="YouTube" className={round} data-song-youtube>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4a2.5 2.5 0 0 0-1.8 1.8A26 26 0 0 0 2 12c0 1.6.1 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8c1.6.4 7.8.4 7.8.4s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.3-1.6.4-3.2.4-4.8s-.1-3.2-.4-4.8ZM10 15V9l5.2 3L10 15Z" />
              </svg>
            </a>
          )}
          {l?.url && (
            <a href={l.url} target="_blank" rel="noopener noreferrer" aria-label="dinomerlin.com" title="dinomerlin.com" className={round}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
              </svg>
            </a>
          )}
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:items-start">
        <div className="md:sticky md:top-0">
          {song.youtube ? (
            <YouTubePreview key={song.youtube} id={song.youtube} bare />
          ) : (
            <p className="flex aspect-video items-center justify-center rounded-2xl border border-white/[0.08] text-[13px] text-white/40">Bez videa</p>
          )}
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-black/30">
          <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-3">
            <span className="flex-1 text-[10px] uppercase tracking-[0.18em] text-white/40">Tekst</span>
            {l === undefined ? null : l && timed ? <Meter v={pct} wide /> : <span className="text-[11px] text-white/35">{l ? 'bez vremena' : 'nema'}</span>}
          </div>
          <div ref={box} className="relative max-h-[44vh] overflow-y-auto overscroll-contain px-2 py-3 md:max-h-[58vh]" data-song-lines>
            {l === undefined ? (
              <div className="flex flex-col gap-2.5 p-2" aria-hidden>
                {Array.from({ length: 10 }, (_, i) => (
                  <span key={i} className="h-5 animate-pulse rounded bg-white/[0.04]" style={{ width: `${55 + ((i * 37) % 40)}%` }} />
                ))}
              </div>
            ) : (
              rows.map((r, i) =>
                r.l.trim() ? (
                  <button
                    key={i}
                    type="button"
                    data-row={i}
                    disabled={r.t === null}
                    onClick={() => r.t !== null && seekSong(r.t)}
                    className="relative flex w-full items-baseline gap-3 rounded-lg py-1.5 pl-3 pr-2 text-left transition-colors enabled:hover:bg-white/[0.04]"
                  >
                    <span
                      className="absolute bottom-1.5 left-0 top-1.5 w-[2px] rounded-full transition-opacity duration-300"
                      style={{ background: BRAND.gold, opacity: i === active ? 1 : 0 }}
                      aria-hidden
                    />
                    <span
                      className="w-9 shrink-0 text-right text-[10.5px] tabular"
                      style={{ color: i === active ? BRAND.gold : r.t === null ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.32)' }}
                    >
                      {r.t === null ? '·' : clock(r.t)}
                    </span>
                    <span
                      className="min-w-0 flex-1 text-[15.5px] leading-snug transition-colors duration-300"
                      style={{ ...serif, color: i === active ? BRAND.gold : r.t === null ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.85)' }}
                    >
                      {r.l}
                    </span>
                  </button>
                ) : (
                  i > 0 && rows[i - 1].l.trim() && <div key={i} className="h-3" aria-hidden />
                ),
              )
            )}
          </div>
        </div>
      </div>

      {/* pregled — stalno dole */}
      {/* do samog dna lista (preko donjeg razmaka lista) */}
      <div
        className="sticky z-10 -mx-5 border-t border-white/[0.06] bg-[#0b0a0a]/95 px-5 pt-3 backdrop-blur-md"
        style={{ bottom: `calc(-1 * ${SHEET_PAD})`, marginBottom: `calc(-1 * ${SHEET_PAD})`, paddingBottom: `calc(0.75rem + ${SHEET_PAD})` }}
      >
        <div className="flex items-center gap-2">
          {timed && (
            <span className="flex h-10 items-center rounded-full border border-white/10 text-[11.5px] tabular text-white/55" data-song-offset title="Pomak teksta">
              <button type="button" onClick={() => shift(-0.25)} aria-label="Tekst kasnije" title="Tekst kasnije" className="h-full rounded-l-full px-3 transition-colors hover:bg-white/5 hover:text-white">
                −
              </button>
              <span className="min-w-[44px] text-center">
                {offset > 0 ? '+' : ''}
                {offset}s
              </span>
              <button type="button" onClick={() => shift(0.25)} aria-label="Tekst ranije" title="Tekst ranije" className="h-full rounded-r-full px-3 transition-colors hover:bg-white/5 hover:text-white">
                +
              </button>
            </span>
          )}
          <span className="min-w-0 flex-1 truncate text-right text-[11.5px]" style={{ color: BAD }}>
            {note}
          </span>
          {(
            [
              [false, 'Ne valja', CROSS, BAD],
              [true, 'U redu', CHECK, BRAND.gold],
            ] as const
          ).map(([v, label, icon, color]) => (
            <button
              key={label}
              type="button"
              disabled={busy || !l}
              onClick={() => review(v)}
              aria-pressed={ok === v}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[12.5px] font-medium transition-colors disabled:opacity-50"
              style={
                ok === v
                  ? { borderColor: color, background: color, color: '#0b0a0a' }
                  : v
                    ? { borderColor: `${color}80`, background: `${color}1a`, color }
                    : { borderColor: 'rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.7)' }
              }
              data-song-review={v ? 'ok' : 'bad'}
            >
              {icon} {label}
            </button>
          ))}
        </div>
      </div>
    </motion.div>
  )
}
