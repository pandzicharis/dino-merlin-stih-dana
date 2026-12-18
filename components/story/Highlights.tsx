'use client'

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { BRAND } from '@/lib/brand'
import type { Concert } from '@/lib/concerts'
import { loadConcerts, upcoming } from '@/lib/concerts-live'
import { shownDay } from '@/lib/date'
import { haptic } from '@/lib/haptic'
import { SEEN_EVENT, quizToday } from '@/lib/quiz-day'
import { openRecap, recapYear } from '../RecapHost'
import { openStory } from './StoryHost'

/*
 * Krugovi na početnoj, ispod zaglavlja — kao priče: igra dana, godina u
 * stihovima (decembar, januar) i sljedeći koncert. Zlatni prsten dok nije
 * otvoreno (igra: dok nije odigrana danas).
 */

const GOLD = BRAND.gold
const SEEN = 'stihdana:krugovi-vidjeno'
const MJ = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

function readSeen(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? '{}') ?? {}
  } catch {
    return {}
  }
}
function markSeen(k: string, v: string) {
  try {
    localStorage.setItem(SEEN, JSON.stringify({ ...readSeen(), [k]: v }))
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(SEEN_EVENT))
}

const subscribe = (cb: () => void) => {
  window.addEventListener(SEEN_EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(SEEN_EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}

export function Highlights({ date }: { date: string }) {
  // telefon: igra dana i šta je već otvoreno ("" na serveru — krugovi tek na telefonu)
  const snap = useSyncExternalStore(
    subscribe,
    () => {
      const q = quizToday(date)
      const s = readSeen()
      return JSON.stringify([q.state, q.score, s.godina ?? '', s.koncert ?? ''])
    },
    () => '',
  )
  const [concert, setConcert] = useState<Concert | null>(null)
  useEffect(() => {
    let live = true
    loadConcerts().then((l) => live && setConcert(upcoming(l, date)[0] ?? null))
    return () => {
      live = false
    }
  }, [date])

  if (!snap) return <div className="h-[74px]" aria-hidden />
  const [state, score, seenYear, seenConcert] = JSON.parse(snap) as [string, number, string, string]
  const year = recapYear(shownDay(date))

  return (
    <motion.nav
      aria-label="Istaknuto"
      className="flex h-[74px] items-start justify-center gap-3"
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}
    >
      <Circle
        label="Pogodi"
        fresh={state !== 'done'}
        onClick={() => openStory('igra')}
      >
        {state === 'done' ? (
          <span className="tabular text-[15px] text-white" style={{ fontFamily: 'var(--font-serif), serif' }}>
            {score}
            <span className="text-[10px] text-white/45">/10</span>
          </span>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill={GOLD} aria-hidden>
            <path d="M4 17.5c0-4.2 1.9-7.6 5.6-10l1 1.4C8.4 10.6 7.5 12.3 7.4 14H10v5H4v-1.5Zm10 0c0-4.2 1.9-7.6 5.6-10l1 1.4c-2.2 1.7-3.1 3.4-3.2 5.1H20v5h-6v-1.5Z" />
          </svg>
        )}
      </Circle>

      {year && (
        <Circle
          label={`Moja ${year}`}
          fresh={seenYear !== year}
          onClick={() => {
            markSeen('godina', year)
            openRecap(year)
          }}
        >
          <span className="text-[14px] leading-none" style={{ fontFamily: 'var(--font-playfair), var(--font-serif), serif', fontStyle: 'italic', fontWeight: 700, color: '#D9C08F' }}>
            {year.slice(2)}
          </span>
        </Circle>
      )}

      {concert && (
        <Circle
          label={concert.city}
          fresh={seenConcert !== concert.date}
          onClick={() => {
            markSeen('koncert', concert.date)
            openStory('koncerti')
          }}
        >
          <span className="flex flex-col items-center leading-none">
            <span className="tabular text-[16px] text-white" style={{ fontFamily: 'var(--font-serif), serif' }}>
              {Number(concert.date.slice(8, 10))}
            </span>
            <span className="mt-[3px] text-[7.5px] font-semibold uppercase tracking-[0.18em]" style={{ color: GOLD }}>
              {MJ[Number(concert.date.slice(5, 7)) - 1]}
            </span>
          </span>
        </Circle>
      )}
    </motion.nav>
  )
}

function Circle({ label, fresh, onClick, children }: { label: string; fresh: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => {
        haptic(6)
        onClick()
      }}
      aria-label={label}
      className="flex w-[78px] flex-col items-center gap-1.5 transition-transform active:scale-95"
    >
      <span
        className="grid h-[52px] w-[52px] place-items-center rounded-full p-[2px]"
        style={{ background: fresh ? `conic-gradient(from 210deg, ${GOLD}, #f4ead4, ${GOLD}, #8a6d3b, ${GOLD})` : 'rgba(255,255,255,0.16)' }}
      >
        <span className="grid h-full w-full place-items-center rounded-full border-[2px] border-black bg-[#0d0d0f]">{children}</span>
      </span>
      <span className={`max-w-full truncate text-[9.5px] font-medium uppercase tracking-[0.16em] ${fresh ? 'text-white/85' : 'text-white/45'}`}>{label}</span>
    </button>
  )
}
