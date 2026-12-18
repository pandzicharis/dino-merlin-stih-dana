'use client'

import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import type { Concert } from '@/lib/concerts'
import { loadConcerts, upcoming } from '@/lib/concerts-live'
import { daysSinceEpoch, formatDayBs, getActiveDate } from '@/lib/date'
import { haptic } from '@/lib/haptic'
import { GOLD, Label, Story, StoryButtons, ease, rise, serif } from './Story'

/*
 * Koncerti u okviru priče (kao pregled mjeseca): sljedeći koncert veliko —
 * grad, koliko je još dana, datum i dvorana, ulaznice — a ostali ispod.
 * Podaci s dinomerlin.com/live preko /api/koncerti.
 */

const LIVE_URL = 'https://dinomerlin.com/live'
const MJ = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec']
const dana = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'dan' : 'dana')

export default function Concerts({ onClose }: { onClose: () => void }) {
  const today = useMemo(() => getActiveDate(), [])
  const [list, setList] = useState<Concert[] | null>(null)
  useEffect(() => {
    let live = true
    loadConcerts().then((l) => live && setList(upcoming(l, today)))
    return () => {
      live = false
    }
  }, [today])

  const first = list?.[0]
  const rest = list?.slice(1, 4) ?? []
  const days = first ? daysSinceEpoch(first.date) - daysSinceEpoch(today) : 0
  const sub = first ? `${list!.length} ${list!.length === 1 ? 'koncert' : list!.length < 5 ? 'koncerta' : 'koncerata'}` : 'dinomerlin.com/live'

  return (
    <Story title={['Dino', 'uživo']} sub={sub} label="Koncerti" onClose={onClose}>
      {!list ? (
        <div className="h-[40vh]" />
      ) : !first ? (
        <div className="flex flex-col items-center text-center">
          <Label>Koncerti</Label>
          <motion.p {...rise(1)} className="mt-5 text-[1.4rem] text-white/90" style={serif}>
            Nema najavljenih koncerata
          </motion.p>
          <StoryButtons main="dinomerlin.com" onMain={() => window.open(LIVE_URL, '_blank', 'noopener')} onClose={onClose} />
        </div>
      ) : (
        <div className="flex w-full flex-col items-center">
          <Label>Sljedeći koncert</Label>

          {/* odbrojavanje */}
          <motion.p
            {...rise(1)}
            className="tabular mt-5 leading-[0.9]"
            style={{ ...serif, fontSize: days > 0 ? 92 : 64, backgroundImage: `linear-gradient(180deg, #fff 0%, #f4ead4 42%, ${GOLD} 100%)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}
          >
            {days === 0 ? 'Večeras' : days === 1 ? 'Sutra' : days}
          </motion.p>
          {days > 1 && (
            <motion.p {...rise(2)} className="mt-2 text-[11px] uppercase tracking-[0.3em] text-white/55">
              {dana(days)} do koncerta
            </motion.p>
          )}

          {/* koncert */}
          <motion.div
            className="mt-8 w-full rounded-[26px] border p-5 text-left"
            style={{ borderColor: `${GOLD}40`, background: `radial-gradient(120% 90% at 0% 0%, ${GOLD}22, transparent 60%), rgba(255,255,255,0.035)` }}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.4, ease }}
          >
            <div className="flex items-center gap-4">
              <span className="w-14 shrink-0 rounded-[16px] border border-white/10 bg-black/30 py-2 text-center">
                <span className="tabular block text-[1.7rem] leading-none text-white" style={serif}>
                  {Number(first.date.slice(8, 10))}
                </span>
                <span className="mt-1 block text-[9.5px] font-semibold uppercase tracking-[0.2em]" style={{ color: GOLD }}>
                  {MJ[Number(first.date.slice(5, 7)) - 1]}
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[1.45rem] leading-tight text-white/95" style={{ ...serif, fontVariationSettings: "'opsz' 72, 'SOFT' 50" }}>
                  {first.city}
                </span>
                <span className="mt-1 block truncate text-[12px] text-white/55">
                  {first.venue}
                  {first.country && ` · ${first.country}`}
                </span>
                <span className="mt-0.5 block text-[10px] uppercase tracking-[0.2em] text-white/35">{formatDayBs(first.date)}</span>
              </span>
            </div>
          </motion.div>

          {/* ostali */}
          {rest.length > 0 && (
            <motion.ul className="mt-3 w-full divide-y divide-white/[0.07] rounded-[22px] border border-white/[0.08] bg-white/[0.03]" {...rise(5)}>
              {rest.map((c) => (
                <li key={`${c.date}-${c.venue}`} className="flex items-center gap-4 px-4 py-3">
                  <span className="tabular w-14 shrink-0 text-[11px] font-semibold uppercase tracking-[0.16em]" style={{ color: GOLD }}>
                    {Number(c.date.slice(8, 10))}. {MJ[Number(c.date.slice(5, 7)) - 1]}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[14px] text-white/85">{c.city}</span>
                  <span className="shrink-0 text-[11px] text-white/40">{c.country}</span>
                </li>
              ))}
            </motion.ul>
          )}

          <StoryButtons
            main={first.url ? (first.tickets ? 'Ulaznice' : 'Više') : 'Svi koncerti'}
            onMain={() => {
              haptic(6)
              window.open(first.url ?? LIVE_URL, '_blank', 'noopener')
            }}
            onClose={onClose}
          />
        </div>
      )}
    </Story>
  )
}
