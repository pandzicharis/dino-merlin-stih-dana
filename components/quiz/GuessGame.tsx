'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ALBUMS, thumbOf } from '@/data/albums'
import { BRAND } from '@/lib/brand'
import { haptic } from '@/lib/haptic'
import type { QuizPool } from '@/lib/quiz'

/*
 * Pogodi pjesmu — krug od 10 pitanja: dva reda iz pjesme, četiri pjesme.
 * Bar jedna pogrešna je s istog albuma (da nije prelako). Poslije odgovora
 * se vidi omot i tačna pjesma; dalje ide samo. Na kraju rezultat, najbolji
 * rezultat (pamti telefon) i dijeljenje. Sve na telefonu, bez servera.
 */

const ROUND = 10
const BEST = 'stihdana:pogodi-najbolje'
const GOLD = BRAND.gold
const ease = [0.22, 1, 0.36, 1] as const
const serif = { fontFamily: 'var(--font-serif), serif' }

const album = (id: string) => ALBUMS.find((a) => a.id === id)

function shuffle<T>(a: T[]): T[] {
  const b = [...a]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
}

type Q = { lines: [string, string]; answer: number; options: number[] }

/** 10 pitanja iz različitih pjesama; ponuđeni: tačna, jedna s istog albuma, dvije bilo koje */
function makeRound(pool: QuizPool): Q[] {
  const used = new Set<number>()
  const out: Q[] = []
  for (const it of shuffle(pool.items)) {
    if (used.has(it.s)) continue
    used.add(it.s)
    const same = shuffle(pool.songs.map((_, i) => i).filter((i) => i !== it.s && pool.songs[i].album === pool.songs[it.s].album))
    const rest = shuffle(pool.songs.map((_, i) => i).filter((i) => i !== it.s && !same.slice(0, 1).includes(i)))
    const wrong = [...same.slice(0, 1), ...rest].slice(0, 3)
    out.push({ lines: it.l, answer: it.s, options: shuffle([it.s, ...wrong]) })
    if (out.length === ROUND) break
  }
  return out
}

function readBest(): number {
  try {
    return Number(localStorage.getItem(BEST)) || 0
  } catch {
    return 0
  }
}

export function GuessGame({ pool }: { pool: QuizPool }) {
  // krug se pravi tek na telefonu (nasumično) — server i telefon ne smiju dati različit HTML
  const [round, setRound] = useState<Q[] | null>(null)
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [run, setRun] = useState(0)
  const [best, setBest] = useState(0)
  const [newBest, setNewBest] = useState(false)

  const start = useCallback(() => {
    setRound(makeRound(pool))
    setAt(0)
    setPicked(null)
    setScore(0)
    setRun(0)
    setNewBest(false)
    setBest(readBest())
  }, [pool])
  useEffect(() => {
    const id = requestAnimationFrame(start)
    return () => cancelAnimationFrame(id)
  }, [start])

  const q = round?.[at]
  const done = round && at >= round.length

  const pick = (i: number) => {
    if (!q || picked !== null) return
    setPicked(i)
    const ok = i === q.answer
    haptic(ok ? 10 : [14, 50, 14])
    setScore((s) => s + (ok ? 1 : 0))
    setRun((r) => (ok ? r + 1 : 0))
  }

  // poslije odgovora dalje samo (malo duže kad je pogrešno — da se vidi tačna)
  useEffect(() => {
    if (picked === null || !q) return
    const t = setTimeout(() => {
      setPicked(null)
      setAt((x) => x + 1)
      // kraj kruga — najbolji rezultat
      if (round && at + 1 >= round.length && score > readBest()) {
        try {
          localStorage.setItem(BEST, String(score))
        } catch {}
        setNewBest(true)
        setBest(score)
      }
    }, picked === q.answer ? 1500 : 2300)
    return () => clearTimeout(t)
  }, [picked, q, round, at, score])

  if (!round) return <div className="min-h-[60dvh]" />
  if (done) return <Result score={score} total={round.length} best={best} newBest={newBest} onAgain={start} />
  if (!q) return null

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-140px)] max-w-md flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4">
      {/* napredak: 10 crtica, tačni zlatni */}
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1">
          {round.map((_, i) => (
            <span
              key={i}
              className="h-[3px] flex-1 rounded-full transition-colors duration-500"
              style={{ background: i < at ? `${GOLD}` : i === at ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.14)' }}
            />
          ))}
        </div>
        <span className="tabular text-[11px] font-medium tracking-[0.18em] text-white/55">
          {at + 1}/{round.length}
        </span>
      </div>

      {/* niz tačnih zaredom */}
      <div className="mt-3 flex h-5 items-center justify-between text-[10px] font-medium uppercase tracking-[0.24em]">
        <span style={{ color: GOLD }}>{score} tačno</span>
        <AnimatePresence>
          {run >= 2 && (
            <motion.span key={run} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="text-white/60">
              {run} zaredom
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      {/* stih */}
      <AnimatePresence mode="wait">
        <motion.div
          key={at}
          className="flex flex-1 flex-col justify-center py-8"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.45, ease }}
        >
          <p className="mb-5 text-center text-[10px] font-medium uppercase tracking-[0.32em] text-white/40">Iz koje je pjesme?</p>
          <blockquote className="text-center text-[1.55rem] leading-[1.35] text-white/95" style={{ ...serif, fontVariationSettings: "'opsz' 72, 'SOFT' 50" }}>
            {q.lines.map((l, i) => (
              <span key={i} className="block">
                {l}
              </span>
            ))}
          </blockquote>
          <Reveal q={q} picked={picked} pool={pool} />
        </motion.div>
      </AnimatePresence>

      {/* ponuđene pjesme */}
      <div className="grid grid-cols-1 gap-2.5">
        {q.options.map((i) => {
          const s = pool.songs[i]
          const isAnswer = i === q.answer
          const state = picked === null ? 'idle' : isAnswer ? 'right' : i === picked ? 'wrong' : 'dim'
          return (
            <motion.button
              key={`${at}-${i}`}
              type="button"
              onClick={() => pick(i)}
              disabled={picked !== null}
              whileTap={picked === null ? { scale: 0.98 } : undefined}
              className="flex min-h-[56px] items-center gap-3 rounded-[18px] border px-4 py-2.5 text-left transition-[background,border-color,opacity] duration-300"
              style={{
                borderColor: state === 'right' ? `${GOLD}cc` : state === 'wrong' ? 'rgba(232,121,121,0.7)' : 'rgba(255,255,255,0.1)',
                background: state === 'right' ? `${GOLD}24` : state === 'wrong' ? 'rgba(232,121,121,0.12)' : 'rgba(255,255,255,0.035)',
                opacity: state === 'dim' ? 0.4 : 1,
              }}
            >
              <span className="min-w-0 flex-1 text-[15px] font-medium leading-tight text-white/90">{s.title}</span>
              {state === 'right' && <Mark ok />}
              {state === 'wrong' && <Mark />}
            </motion.button>
          )
        })}
      </div>
    </div>
  )
}

/** poslije odgovora: omot i album ispod stiha */
function Reveal({ q, picked, pool }: { q: Q; picked: number | null; pool: QuizPool }) {
  const a = album(pool.songs[q.answer].album)
  return (
    <div className="mt-6 flex h-[52px] items-center justify-center">
      <AnimatePresence>
        {picked !== null && a && (
          <motion.div className="flex items-center gap-3" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbOf(a.cover) ?? a.cover} alt="" className="h-[52px] w-[52px] rounded-[10px] object-cover" style={{ boxShadow: `0 8px 22px rgba(0,0,0,0.5), inset 0 0 0 1px ${GOLD}33` }} />
            <span className="text-left">
              <span className="block text-[13px] font-semibold uppercase tracking-[0.14em] text-white/90">{pool.songs[q.answer].title}</span>
              <span className="mt-0.5 block text-[10.5px] uppercase tracking-[0.18em] text-white/45">
                {a.title} · {a.year}
              </span>
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Mark({ ok = false }: { ok?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={ok ? GOLD : '#E87979'} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-label={ok ? 'Tačno' : 'Netačno'}>
      {ok ? <path d="m5 12.5 4.5 4.5L19 7.5" /> : <path d="M6 6l12 12M18 6 6 18" />}
    </svg>
  )
}

const VERDICT = (n: number, t: number) =>
  n === t ? 'Znaš ih sve napamet' : n >= t * 0.8 ? 'Pravi poznavalac' : n >= t * 0.5 ? 'Dobro je' : n > 0 ? 'Ima još za slušati' : 'Vrijeme je za ploče'

function Result({ score, total, best, newBest, onAgain }: { score: number; total: number; best: number; newBest: boolean; onAgain: () => void }) {
  const share = useMemo(
    () => async () => {
      haptic(6)
      const url = `${location.origin}/pogodi`
      const text = `Pogodio sam ${score}/${total} pjesama Dine Merlina po stihu. Probaj i ti:`
      try {
        if (navigator.share) await navigator.share({ title: 'Pogodi pjesmu', text, url })
        else await navigator.clipboard.writeText(`${text} ${url}`)
      } catch {}
    },
    [score, total],
  )
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-140px)] max-w-md flex-col items-center justify-center px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center">
      <motion.p className="text-[11px] font-medium uppercase tracking-[0.32em]" style={{ color: GOLD }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        Rezultat
      </motion.p>
      <motion.p
        className="tabular mt-5 leading-none"
        style={{ ...serif, fontSize: 96, backgroundImage: `linear-gradient(180deg, #fff 0%, #f4ead4 42%, ${GOLD} 100%)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.6, ease }}
      >
        {score}
        <span className="text-[40px] text-white/35">/{total}</span>
      </motion.p>
      <motion.p className="mt-5 text-[1.25rem] text-white/90" style={serif} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25, duration: 0.5, ease }}>
        {VERDICT(score, total)}
      </motion.p>
      <motion.p className="mt-2 text-[11px] uppercase tracking-[0.22em] text-white/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }}>
        {newBest ? 'Novi najbolji rezultat' : `Najbolje: ${best}/${total}`}
      </motion.p>
      <motion.div className="mt-10 flex w-full gap-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
        <button
          type="button"
          onClick={() => {
            haptic(8)
            onAgain()
          }}
          className="h-12 flex-1 rounded-full text-[11px] font-semibold uppercase tracking-[0.2em]"
          style={{ background: GOLD, color: '#14100A' }}
        >
          Igraj opet
        </button>
        <button type="button" onClick={share} className="h-12 rounded-full border border-white/15 px-6 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/80">
          Podijeli
        </button>
      </motion.div>
    </div>
  )
}
