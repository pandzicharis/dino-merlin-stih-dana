'use client'

import { useSyncExternalStore } from 'react'
import { motion } from 'motion/react'
import { BRAND } from '@/lib/brand'
import { formatDayBs, getActiveDate, daysSinceEpoch } from '@/lib/date'
import { haptic } from '@/lib/haptic'
import type { Concert } from '@/lib/concerts'

/*
 * Koncerti (app/koncerti): sljedeći veliko — datum, mjesto, koliko je još
 * dana i ulaznice — a ostali ispod, u listi. Prošli otpadnu na telefonu
 * (stranica je keširana satima).
 */

const GOLD = BRAND.gold
const LIVE_URL = 'https://dinomerlin.com/live'
const ease = [0.22, 1, 0.36, 1] as const
const serif = { fontFamily: 'var(--font-serif), serif' }
const MJ = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']

const noop = () => () => {}

const until = (n: number) => (n === 0 ? 'Večeras' : n === 1 ? 'Sutra' : `Za ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'dan' : 'dana'}`)

export function ConcertList({ list }: { list: Concert[] }) {
  // danas tek na telefonu — server i telefon daju isti HTML
  const today = useSyncExternalStore(noop, getActiveDate, () => null)
  if (!today) return <div className="min-h-[50dvh]" />

  const next = list.filter((c) => c.date >= today)
  if (!next.length)
    return (
      <div className="mx-auto flex min-h-[55dvh] max-w-md flex-col items-center justify-center px-6 text-center">
        <p className="text-[1.3rem] text-white/90" style={serif}>
          Nema najavljenih koncerata
        </p>
        <a href={LIVE_URL} target="_blank" rel="noopener noreferrer" className="mt-4 text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: GOLD }}>
          dinomerlin.com/live
        </a>
      </div>
    )

  const [first, ...rest] = next
  const days = daysSinceEpoch(first.date) - daysSinceEpoch(today)
  return (
    <div className="mx-auto max-w-md px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5">
      {/* sljedeći */}
      <motion.article
        className="relative overflow-hidden rounded-[26px] border p-6"
        style={{ borderColor: `${GOLD}40`, background: `radial-gradient(120% 90% at 0% 0%, ${GOLD}26, transparent 60%), rgba(255,255,255,0.035)` }}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease }}
      >
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em]" style={{ color: GOLD }}>
          {until(days)}
        </p>
        <div className="mt-4 flex items-end gap-4">
          <p className="tabular leading-[0.85] text-white" style={{ ...serif, fontSize: 76 }}>
            {Number(first.date.slice(8, 10))}
          </p>
          <div className="pb-1.5">
            <p className="text-[13px] font-semibold uppercase tracking-[0.2em] text-white/90">
              {MJ[Number(first.date.slice(5, 7)) - 1]} {first.date.slice(0, 4)}
            </p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-white/45">{formatDayBs(first.date)}</p>
          </div>
        </div>
        <p className="mt-6 text-[1.6rem] leading-tight text-white/95" style={{ ...serif, fontVariationSettings: "'opsz' 72, 'SOFT' 50" }}>
          {first.city}
        </p>
        <p className="mt-1 text-[12.5px] text-white/55">
          {first.venue}
          {first.country && ` · ${first.country}`}
        </p>
        {first.url && (
          <a
            href={first.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => haptic(6)}
            className="mt-6 flex h-12 items-center justify-center rounded-full text-[11px] font-semibold uppercase tracking-[0.2em]"
            style={{ background: GOLD, color: '#14100A' }}
          >
            {first.tickets ? 'Ulaznice' : 'Više informacija'}
          </a>
        )}
      </motion.article>

      {/* ostali */}
      {rest.length > 0 && (
        <>
          <p className="mb-2 mt-9 px-1 text-[10px] font-medium uppercase tracking-[0.28em] text-white/40">Kasnije</p>
          <ul className="divide-y divide-white/[0.07] rounded-[22px] border border-white/[0.08] bg-white/[0.03]">
            {rest.map((c, i) => {
              const Row = c.url ? 'a' : 'div'
              return (
                <motion.li key={`${c.date}-${c.venue}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 + i * 0.04 }}>
                  <Row
                    {...(c.url ? { href: c.url, target: '_blank', rel: 'noopener noreferrer', onClick: () => haptic(5) } : {})}
                    className="flex items-center gap-4 px-4 py-3.5"
                  >
                    <span className="w-11 shrink-0 text-center">
                      <span className="tabular block text-[1.35rem] leading-none text-white/95" style={serif}>
                        {Number(c.date.slice(8, 10))}
                      </span>
                      <span className="mt-1 block text-[9.5px] font-semibold uppercase tracking-[0.2em]" style={{ color: GOLD }}>
                        {MJ[Number(c.date.slice(5, 7)) - 1]}
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium text-white/90">{c.city}</span>
                      <span className="mt-0.5 block truncate text-[12px] text-white/45">
                        {c.venue}
                        {c.country && ` · ${c.country}`}
                      </span>
                    </span>
                    {c.url && (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-white/35" aria-hidden>
                        <path d="m9.5 6 6 6-6 6" />
                      </svg>
                    )}
                  </Row>
                </motion.li>
              )
            })}
          </ul>
        </>
      )}

      <a href={LIVE_URL} target="_blank" rel="noopener noreferrer" className="mt-8 block text-center text-[10px] font-medium uppercase tracking-[0.24em] text-white/30">
        Izvor: dinomerlin.com/live
      </a>
    </div>
  )
}
