'use client'

import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ALBUMS, thumbOf } from '@/data/albums'
import { getActiveDate, monthBs, shownDay } from '@/lib/date'
import { haptic } from '@/lib/haptic'
import type { QuizPool } from '@/lib/quiz'
import { ROUND, dayAnswers, dayRound, quizStats, saveAnswer, type Answer, type Q } from '@/lib/quiz-day'
import { GOLD, Label, Story, StoryButtons, ease, rise, serif, type Seg } from '../story/Story'
import { Icon, TOAST_OK, toast } from '../Toast'

/*
 * Pogodi pjesmu — dnevna igra u okviru priče (kao pregled mjeseca). Dva reda
 * iz pjesme, četiri pjesme; poslije odgovora omot i tačna pjesma, dalje samo.
 * Krug je isti za sve tog dana i igra se jednom (lib/quiz-day.ts); kad je
 * gotov — sažetak dana: rezultat, deset omota, niz dana i najbolji rezultat.
 * Pitanja stižu s /api/pogodi (statično, s CDN-a) tek kad se igra otvori.
 */

const ICON = '/icons/icon-192.png?v=2'
const album = (id: string) => ALBUMS.find((a) => a.id === id)
const cover = (id: string) => {
  const a = album(id)
  return a ? (thumbOf(a.cover) ?? a.cover) : ICON
}

let cached: QuizPool | null = null

export default function GuessGame({ onClose }: { onClose: () => void }) {
  // dan igre = dan stiha (nova pitanja u podne, sa novim stihom)
  const day = useMemo(() => getActiveDate(), [])
  const [pool, setPool] = useState<QuizPool | null>(cached)
  const [answers, setAnswers] = useState<Answer[]>(() => dayAnswers(day))
  const [picked, setPicked] = useState<number | null>(null)

  useEffect(() => {
    if (cached) return
    let live = true
    fetch('/api/pogodi')
      .then((r) => r.json())
      .then((p: QuizPool) => {
        cached = p
        if (live) setPool(p)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  const round = useMemo(() => (pool ? dayRound(pool, day) : null), [pool, day])
  const at = answers.length
  const q = round?.[at]
  const done = at >= ROUND

  const pick = (i: number) => {
    if (!q || !pool || picked !== null) return
    const ok = i === q.answer
    const s = pool.songs[q.answer]
    // zapamti odmah — izlazak usred odgovora ne daje novi pokušaj
    saveAnswer(day, { t: s.title, a: s.album, ok })
    setPicked(i)
    haptic(ok ? 10 : [14, 50, 14])
  }

  // poslije odgovora dalje samo (malo duže kad je pogrešno — da se vidi tačna)
  useEffect(() => {
    if (picked === null || !q) return
    const t = setTimeout(
      () => {
        setPicked(null)
        setAnswers(dayAnswers(day))
      },
      picked === q.answer ? 1400 : 2200,
    )
    return () => clearTimeout(t)
  }, [picked, q, day])

  const segs: Seg[] = Array.from({ length: ROUND }, (_, i) => {
    const a = answers[i]
    if (a) return a.ok ? 'ok' : 'bad'
    if (i === at && picked !== null && q) return picked === q.answer ? 'ok' : 'bad'
    return i === at ? 'on' : 'off'
  })
  const shown = shownDay(day)
  const sub = `${Number(shown.slice(8, 10))}. ${monthBs(shown)}`

  return (
    <Story title={['Pogodi', 'pjesmu']} sub={sub} segs={segs} label="Pogodi pjesmu" onClose={onClose}>
      {done ? (
        <Summary day={day} answers={answers} onClose={onClose} />
      ) : !q || !pool ? (
        <div className="h-[40vh]" />
      ) : (
        <Question key={at} q={q} pool={pool} picked={picked} onPick={pick} n={at + 1} right={answers.filter((a) => a.ok).length} />
      )}
    </Story>
  )
}

function Question({ q, pool, picked, onPick, n, right }: { q: Q; pool: QuizPool; picked: number | null; onPick: (i: number) => void; n: number; right: number }) {
  const a = album(pool.songs[q.answer].album)
  return (
    <div className="flex w-full flex-col items-center">
      <Label>Iz koje je pjesme?</Label>
      <motion.p {...rise(0)} className="tabular mt-2 text-[10px] uppercase tracking-[0.28em] text-white/40">
        {n} / {ROUND} · {right} tačno
      </motion.p>
      <motion.blockquote
        {...rise(1)}
        className="mt-7 text-center text-[1.5rem] leading-[1.35] text-white/95"
        style={{ ...serif, fontVariationSettings: "'opsz' 72, 'SOFT' 50" }}
      >
        {q.lines.map((l, i) => (
          <span key={i} className="block">
            {l}
          </span>
        ))}
      </motion.blockquote>

      {/* poslije odgovora: omot i album */}
      <div className="mt-5 flex h-[48px] items-center justify-center">
        <AnimatePresence>
          {picked !== null && a && (
            <motion.div className="flex items-center gap-3" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbOf(a.cover) ?? a.cover} alt="" className="h-[48px] w-[48px] rounded-[10px] object-cover" style={{ boxShadow: `0 8px 22px rgba(0,0,0,0.5), inset 0 0 0 1px ${GOLD}33` }} />
              <span className="text-left">
                <span className="block text-[12.5px] font-semibold uppercase tracking-[0.14em] text-white/90">{pool.songs[q.answer].title}</span>
                <span className="mt-0.5 block text-[10px] uppercase tracking-[0.18em] text-white/45">
                  {a.title} · {a.year}
                </span>
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-5 grid w-full grid-cols-1 gap-2">
        {q.options.map((i, k) => {
          const isAnswer = i === q.answer
          const state = picked === null ? 'idle' : isAnswer ? 'right' : i === picked ? 'wrong' : 'dim'
          return (
            <motion.button
              key={i}
              type="button"
              onClick={() => onPick(i)}
              disabled={picked !== null}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: state === 'dim' ? 0.4 : 1, y: 0 }}
              transition={{ duration: 0.45, delay: picked === null ? 0.35 + k * 0.06 : 0, ease }}
              whileTap={picked === null ? { scale: 0.98 } : undefined}
              className="flex min-h-[54px] items-center gap-3 rounded-[18px] border px-4 py-2.5 text-left transition-[background,border-color] duration-300"
              style={{
                borderColor: state === 'right' ? `${GOLD}cc` : state === 'wrong' ? 'rgba(232,121,121,0.7)' : 'rgba(255,255,255,0.09)',
                background: state === 'right' ? `${GOLD}24` : state === 'wrong' ? 'rgba(232,121,121,0.12)' : 'linear-gradient(180deg, rgba(255,255,255,0.06), rgba(255,255,255,0.02))',
              }}
            >
              <span className="min-w-0 flex-1 text-[15px] font-medium leading-tight text-white/90">{pool.songs[i].title}</span>
              {state === 'right' && <Mark ok />}
              {state === 'wrong' && <Mark />}
            </motion.button>
          )
        })}
      </div>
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

const VERDICT = (n: number) => (n === ROUND ? 'Znaš ih sve napamet' : n >= 8 ? 'Pravi poznavalac' : n >= 5 ? 'Dobro je' : n > 0 ? 'Ima još za slušati' : 'Vrijeme je za ploče')

/** sažetak dana: rezultat, deset omota (pogođene zlatne), niz, najbolji, odigrano */
function Summary({ day, answers, onClose }: { day: string; answers: Answer[]; onClose: () => void }) {
  const score = answers.filter((a) => a.ok).length
  const s = useMemo(() => quizStats(day), [day])
  const share = async () => {
    haptic(6)
    const url = `${location.origin}/pogodi`
    const text = `Pogodi pjesmu · ${Number(shownDay(day).slice(8, 10))}. ${monthBs(shownDay(day))}\n${score}/${ROUND} ${answers.map((a) => (a.ok ? '🟨' : '⬛')).join('')}`
    try {
      if (navigator.share) await navigator.share({ title: 'Pogodi pjesmu', text, url })
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`)
        toast({ id: 'pogodi', title: 'Kopirano', color: TOAST_OK, icon: <Icon.ok /> })
      }
    } catch {
      /* odustao */
    }
  }
  const stats = [
    { n: s.run, unit: s.run === 1 ? 'dan' : 'dana', sub: 'zaredom' },
    { n: s.best, unit: `/${ROUND}`, sub: 'najbolje' },
    { n: s.played, unit: s.played === 1 ? 'dan' : 'dana', sub: 'odigrano' },
  ]
  return (
    <div className="flex w-full flex-col items-center">
      <Label>Današnji rezultat</Label>
      <motion.p
        {...rise(1)}
        className="tabular mt-4 leading-none"
        style={{ ...serif, fontSize: 84, backgroundImage: `linear-gradient(180deg, #fff 0%, #f4ead4 42%, ${GOLD} 100%)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}
      >
        {score}
        <span className="text-[34px]" style={{ WebkitTextFillColor: 'rgba(255,255,255,0.35)' }}>
          /{ROUND}
        </span>
      </motion.p>
      <motion.p {...rise(2)} className="mt-3 text-[1.15rem] text-white/85" style={serif}>
        {VERDICT(score)}
      </motion.p>

      {/* deset omota — pogođene u punoj boji, promašene prigušene */}
      <div className="mt-7 grid w-full grid-cols-5 gap-2">
        {answers.map((a, i) => (
          <motion.span
            key={i}
            className="relative block aspect-square overflow-hidden rounded-[10px] bg-cover bg-center"
            style={{
              backgroundImage: `url(${cover(a.a)})`,
              boxShadow: a.ok ? `0 6px 16px rgba(0,0,0,0.5), inset 0 0 0 1.5px ${GOLD}` : 'inset 0 0 0 1px rgba(255,255,255,0.08)',
              filter: a.ok ? undefined : 'grayscale(1) brightness(0.45)',
            }}
            title={a.t}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.45, delay: 0.35 + i * 0.05, ease }}
          />
        ))}
      </div>

      <div className="mt-4 grid w-full grid-cols-3 gap-2">
        {stats.map((t, i) => (
          <motion.div
            key={t.sub}
            className="rounded-[18px] border border-white/[0.09] px-2 py-3 text-center"
            style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.06), rgba(255,255,255,0.02))' }}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.7 + i * 0.08, ease }}
          >
            <p className="tabular leading-none text-white" style={{ ...serif, fontSize: 28 }}>
              {t.n}
              <span className="ml-1 text-[11px] text-white/45">{t.unit}</span>
            </p>
            <p className="mt-1.5 text-[9.5px] uppercase tracking-[0.22em] text-white/45">{t.sub}</p>
          </motion.div>
        ))}
      </div>

      <motion.p {...rise(8)} className="mt-5 text-[10px] uppercase tracking-[0.28em] text-white/40">
        Nova pitanja sutra
      </motion.p>
      <StoryButtons main="Podijeli" onMain={share} onClose={onClose} />
    </div>
  )
}
