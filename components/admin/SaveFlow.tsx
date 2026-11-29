'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { BRAND } from '@/lib/brand'

/**
 * Čuvanje stiha korak po korak (admin → Sačuvaj): stih u bazu, pa tekst pjesme
 * i vremena redova (app/api/admin/lyrics/save), spremanje i objava. Izvori
 * vremena (LRCLIB, titlovi, preslušavanje, GitHub) su jedan korak — usklađivanje.
 * Na kraju provjera: ima li pjesma sve. Sakrij spušta modal u traku — posao ide dalje.
 */

type St = 'wait' | 'run' | 'ok' | 'none' | 'skip' | 'fail'
type Key = 'db' | 'video' | 'text' | 'sync' | 'store' | 'publish'

const ORDER: Key[] = ['db', 'video', 'text', 'sync', 'store', 'publish']
const LABEL: Record<Key, string> = {
  db: 'Stih',
  video: 'YouTube',
  text: 'Tekst pjesme',
  sync: 'Usklađivanje teksta',
  store: 'Spremanje',
  publish: 'Objava u aplikaciji',
}
/** kratak opis koraka po stanju — bilješka iz posla ima prednost */
const DESC: Record<Key, Partial<Record<St, string>>> = {
  db: { run: 'čuva se…', ok: 'sačuvan u bazi', fail: 'nije sačuvan' },
  video: { ok: 'link dodan' },
  text: { wait: 'traži se nakon čuvanja', run: 'traži se…', ok: 'pronađen', none: 'nije pronađen' },
  sync: { wait: 'redovi prate pjesmu', run: 'redovi se poravnavaju…', ok: 'redovi prate pjesmu', none: 'tekst bez vremena', fail: 'nije uspjelo' },
  store: { wait: 'nakon teksta', run: 'sprema se…', ok: 'spremljeno', fail: 'nije spremljeno' },
  publish: { wait: 'nakon spremanja', run: 'u toku…', ok: 'za ~2 min' },
}

type Out = { lyrics: 'synced' | 'plain' | null; lines: number; github?: number; published?: boolean }
type Lyr = 'synced' | 'plain' | 'missing' | 'loading' | undefined

export type SaveJob = {
  id: number
  song: string
  rows: Record<Key, St>
  notes: Partial<Record<Key, string>>
  start: number
  end: number | null
  /** null dok traje (ili stih nije sačuvan) */
  check: { youtube: boolean; text: boolean; synced: boolean; later: boolean } | null
}

export type SaveInput = {
  song: string
  youtube: string
  verse: string
  /** produkcija — tekst ide preko GitHuba */
  remote: boolean
  /** stanje teksta prije čuvanja */
  had: Lyr
  /** tekst je tu i prati baš ovaj video — ne traži se iznova */
  ready: boolean
  /** samo baza (prezentacija, vlastite pjesme, bez GitHuba) */
  dbOnly: boolean
  save: () => Promise<boolean>
  onSaved: () => void
  onDone: () => void
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`
const rows = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'red' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'reda' : 'redova'}`

export function useSaveFlow() {
  const [job, setJob] = useState<SaveJob | null>(null)
  const [shown, setShown] = useState(false)
  const last = useRef(0)

  const start = useCallback(async (inp: SaveInput) => {
    const id = ++last.current
    const live = () => last.current === id
    const set = (fn: (j: SaveJob) => SaveJob) => setJob((j) => (j && j.id === id ? fn(j) : j))
    const row = (k: Key, st: St, note?: string) =>
      set((j) => ({ ...j, rows: { ...j.rows, [k]: st }, notes: { ...j.notes, [k]: note } }))
    const finish = (c: NonNullable<SaveJob['check']>) => {
      set((j) => ({
        ...j,
        end: Date.now(),
        check: c,
        rows: Object.fromEntries(Object.entries(j.rows).map(([k, s]) => [k, s === 'wait' ? 'skip' : s === 'run' ? 'fail' : s])) as SaveJob['rows'],
      }))
      inp.onDone()
    }

    const yt = Boolean(inp.youtube.trim())
    const go = yt && !inp.dbOnly && !inp.ready
    const w = (on: boolean): St => (on ? 'wait' : 'skip')
    setJob({
      id,
      song: inp.song,
      start: Date.now(),
      end: null,
      check: null,
      notes: {},
      rows: {
        db: 'run',
        // link je tu — korak je gotov
        video: yt ? 'ok' : 'skip',
        text: w(go),
        sync: w(go),
        store: w(go),
        publish: w(go && inp.remote),
      },
    })
    setShown(true)

    if (!(await inp.save())) {
      row('db', 'fail')
      return set((j) => ({ ...j, end: Date.now() }))
    }
    row('db', 'ok')
    inp.onSaved()
    const had = { text: inp.had === 'synced' || inp.had === 'plain', synced: inp.had === 'synced' }
    if (!go) {
      if (inp.ready && !inp.dbOnly) {
        row('text', 'ok', 'već spremljen')
        row('sync', 'ok')
      }
      return finish({ youtube: yt, ...had, later: false })
    }

    // tekst i vremena — korak po korak
    let out: Out | null = null
    try {
      const r = await fetch('/api/admin/lyrics/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ song: inp.song, youtube: inp.youtube, verse: inp.verse }),
      })
      if (!r.ok || !r.body) throw new Error()
      const reader = r.body.getReader()
      const dec = new TextDecoder()
      let buf = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        let i: number
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim()
          buf = buf.slice(i + 1)
          if (!line) continue
          const e = JSON.parse(line) as { type: string; key?: string; state?: St; secs?: number } & Out
          if (e.type === 'done') out = e
          else if (e.type === 'error') throw new Error()
          else if (e.type === 'step') {
            const st = e.state!
            if (e.key === 'video') {
              if (st === 'ok' && e.secs) row('video', 'ok', `link dodan · ${clock(e.secs)}`)
            } else if (e.key === 'site' || e.key === 'verse') {
              if (st === 'run' || st === 'ok') row('text', st)
            } else if (e.key === 'lrclib' || e.key === 'captions' || e.key === 'listen') {
              // izvor vremena se ne prikazuje — jedan korak, ishod na kraju
              if (st === 'run') row('sync', 'run', e.key === 'listen' ? 'traje minut-dva…' : undefined)
              else if (st === 'ok') row('sync', 'ok')
            } else if (e.key === 'store') row('store', st)
          }
        }
      }
    } catch {
      out = null
    }
    if (!out) {
      row('store', 'fail')
      return finish({ youtube: true, ...had, later: false })
    }
    if (out.lyrics) row('text', 'ok', `pronađen · ${rows(out.lines)}`)
    else row('text', 'none')
    if (out.published) row('publish', 'ok')

    // produkcija bez vremena redova: usklađivanje ide u pozadini — prati se posao
    if (out.github) {
      row('sync', 'run', 'čeka na red…')
      row('store', 'wait')
      const t0 = Date.now()
      let got: string | null = null
      while (live() && Date.now() - t0 < 35 * 60_000) {
        await sleep(4000)
        const q = (await fetch(`/api/admin/sync?since=${out.github}&songs=${encodeURIComponent(inp.song)}`, { cache: 'no-store' })
          .then((x) => (x.ok ? x.json() : null))
          .catch(() => null)) as { job?: string; items?: { lyrics: string; error?: string }[] } | null
        if (!q?.job) continue
        if (q.job === 'wait') {
          if (Date.now() - t0 > 3 * 60_000) break
          continue
        }
        if (q.job === 'run') {
          row('sync', 'run', 'traje par minuta…')
          continue
        }
        got = q.job === 'ok' ? (q.items?.[0]?.lyrics ?? null) : 'fail'
        break
      }
      if (!live()) return
      if (!got || got === 'fail') {
        row('sync', 'fail', got ? 'nije uspjelo' : 'nije krenulo')
        return finish({ youtube: true, text: Boolean(out.lyrics) || had.text, synced: had.synced, later: false })
      }
      row('sync', got === 'synced' ? 'ok' : 'none')
      if (!out.lyrics && (got === 'synced' || got === 'plain')) row('text', 'ok')
      row('store', 'ok')
      row('publish', 'ok')
      return finish({ youtube: true, text: got === 'synced' || got === 'plain' || Boolean(out.lyrics), synced: got === 'synced', later: true })
    }
    const synced = out.lyrics === 'synced' || had.synced
    row('sync', synced ? 'ok' : 'none', synced || out.lyrics ? undefined : 'nema teksta')
    finish({ youtube: true, text: Boolean(out.lyrics) || had.text, synced, later: Boolean(out.published) })
  }, [])

  return {
    job,
    shown,
    start,
    /** spusti u traku — posao ide dalje */
    hide: useCallback(() => setShown(false), []),
    open: useCallback(() => setShown(true), []),
    /** gotov posao se zatvara skroz, onaj koji traje ide u traku */
    close: useCallback(() => {
      setShown(false)
      setJob((j) => (j && j.end !== null ? null : j))
    }, []),
  }
}

export const saveTitle = (j: SaveJob) => (j.end === null ? 'Čuvanje…' : j.check ? 'Sačuvano' : 'Nije sačuvano')

export function SaveSteps({ job, onHide, onClose }: { job: SaveJob; onHide: () => void; onClose: () => void }) {
  const done = job.end !== null
  return (
    <div className="pb-1" data-save-flow>
      {job.check && <Checklist check={job.check} />}
      <ol className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-1.5">
        {ORDER.filter((k) => job.rows[k] !== 'skip').map((k) => {
          const st = job.rows[k]
          const desc = job.notes[k] ?? DESC[k][st]
          return (
            <li key={k} className="flex items-center gap-3 rounded-xl px-2.5 py-2" data-step={k} data-state={st}>
              <Mark st={st} />
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[13px] ${st === 'wait' ? 'text-white/40' : 'text-white/85'}`}>{LABEL[k]}</span>
                {desc && <span className={`block truncate text-[11px] ${st === 'fail' ? 'text-rose-200/70' : 'text-white/40'}`}>{desc}</span>}
              </span>
            </li>
          )
        })}
      </ol>
      <div className="mt-4 flex items-center justify-between gap-3">
        <Elapsed from={job.start} to={job.end} />
        <button
          type="button"
          onClick={done ? onClose : onHide}
          data-save-close
          className="flex h-10 items-center rounded-full px-5 text-[13px] font-semibold text-black"
          style={done ? { background: `linear-gradient(180deg, #E2CFA6, ${BRAND.gold})` } : { background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.75)' }}
        >
          {done ? (job.check ? 'Gotovo' : 'Nazad') : 'Sakrij'}
        </button>
      </div>
    </div>
  )
}

/** Sakriveno čuvanje — traka dolje; klik vraća modal. */
export function SaveDock({ job, onOpen, onClose }: { job: SaveJob; onOpen: () => void; onClose: () => void }) {
  const done = job.end !== null
  const all = job.check && job.check.youtube && job.check.text && job.check.synced
  const st: St | 'warn' = !done ? 'run' : !job.check ? 'fail' : all ? 'ok' : 'warn'
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.22 }}
      className="fixed inset-x-0 z-50 mx-auto flex w-[min(360px,calc(100vw-32px))] items-center gap-1 rounded-full border border-white/10 bg-[#141210]/95 p-1 pl-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.6)] backdrop-blur-xl sm:left-auto sm:right-5 sm:mx-0"
      style={{ bottom: 'max(16px, env(safe-area-inset-bottom))' }}
      data-save-dock
    >
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-2 text-left" aria-label="Prikaži čuvanje">
        <Mark st={st} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] text-white/90">{job.song}</span>
          <span className="block text-[11px] text-white/45">
            {done ? (all ? 'Sve je spremno' : job.check ? 'Sačuvano, nešto fali' : 'Nije sačuvano') : 'Čuvanje…'}
          </span>
        </span>
        {!done && <Elapsed from={job.start} to={job.end} />}
      </button>
      {done && (
        <button type="button" onClick={onClose} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/45 hover:bg-white/[0.06] hover:text-white/80" aria-label="Zatvori">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      )}
    </motion.div>
  )
}

function Checklist({ check }: { check: NonNullable<SaveJob['check']> }) {
  const items: [string, string, boolean][] = [
    ['Stih', 'sačuvan', true],
    ['YouTube', check.youtube ? 'link dodan' : 'nema linka', check.youtube],
    ['Tekst pjesme', check.text ? 'pronađen' : 'nije pronađen', check.text],
    ['Usklađivanje', check.synced ? 'prati pjesmu' : 'bez vremena', check.synced],
  ]
  const all = items.every(([, , ok]) => ok)
  return (
    <div className="mb-4 rounded-2xl border p-4" style={{ borderColor: all ? `${BRAND.gold}40` : 'rgba(255,255,255,0.1)', background: all ? `${BRAND.gold}0d` : 'rgba(255,255,255,0.02)' }} data-save-check={all ? 'ok' : 'warn'}>
      <p className="text-[15px] text-white/90" style={{ fontFamily: 'var(--font-serif), serif' }}>
        {all ? 'Sve je spremno' : 'Sačuvano, ali nešto fali'}
      </p>
      {check.later && <p className="mt-0.5 text-[11px] text-white/45">U aplikaciji za ~2 min</p>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        {items.map(([label, desc, ok]) => (
          <span key={label} className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-black/20 px-2.5 py-2">
            <Mark st={ok ? 'ok' : 'warn'} />
            <span className="min-w-0">
              <span className="block truncate text-[12px] text-white/85">{label}</span>
              <span className="block truncate text-[10.5px] text-white/40">{desc}</span>
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}

function Mark({ st }: { st: St | 'warn' }) {
  const ring = 'flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full'
  if (st === 'run')
    return (
      <span className={ring} aria-label="radi">
        <svg width="20" height="20" viewBox="0 0 24 24" className="animate-spin" aria-hidden>
          <circle cx="12" cy="12" r="9" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="2" />
          <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke={BRAND.gold} strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
    )
  if (st === 'ok')
    return (
      <span className={ring} style={{ background: `${BRAND.gold}24` }} aria-label="gotovo">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={BRAND.gold} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </span>
    )
  if (st === 'fail')
    return (
      <span className={`${ring} bg-rose-300/10 text-rose-200`} aria-label="greška">
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </span>
    )
  if (st === 'warn')
    return (
      <span className={`${ring} bg-amber-200/10 text-[12px] font-bold text-amber-200/90`} aria-label="fali">
        !
      </span>
    )
  if (st === 'none')
    return (
      <span className={`${ring} border border-white/10 text-white/30`} aria-label="nema">
        <span className="h-px w-2 bg-current" />
      </span>
    )
  return <span className={`${ring} border border-white/15`} aria-label="čeka" />
}

function Elapsed({ from, to }: { from: number; to: number | null }) {
  const [now, setNow] = useState(from)
  useEffect(() => {
    if (to !== null) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [to])
  return <span className="tabular text-[12px] text-white/35">{clock(Math.max(0, ((to ?? now) - from) / 1000))}</span>
}
