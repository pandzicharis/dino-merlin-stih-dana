'use client'

import { lazy, Suspense, useEffect, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import type { Verse } from '@/data/verses'
import { BRAND } from '@/lib/brand'
import { whenCalm } from '@/lib/calm'
import { addDays, getActiveDate, monthBs, shownDay } from '@/lib/date'
import { haptic } from '@/lib/haptic'
import { NavItem } from './NavBar'
import { dismissToast, toast } from './Toast'

/*
 * Mjesečni pregled ("Tvoj oktobar") — otvara se:
 *   · sam se ponudi jednom, prvih 7 dana novog mjeseca (poruka "Pogledaj"),
 *     kad stih sleti — pregled prošlog mjeseca
 *   · dugmetom "Moj mjesec" u zaglavlju početne — uvijek tekući mjesec
 * Godišnji pregled ("Moja 2026") — isti pregled za cijelu godinu: sam se
 * ponudi jednom od 15. decembra do 10. januara, i u postavkama (decembar, januar).
 * Kod pregleda se učita tek kad se otvori.
 */

const MonthRecap = lazy(() => import('./MonthRecap'))

const EVENT = 'stihdana:pregled'
/** mjesec čiji je pregled već ponuđen ("2026-10") */
const OFFERED = 'stihdana:pregled-ponuden'

/** godina čiji je pregled već ponuđen ("2026") */
const OFFERED_YEAR = 'stihdana:pregled-godine'

/** Godina za koju je sad vrijeme godišnjeg pregleda: decembar → ova, januar → prošla. */
export function recapYear(date: string, from = 1, to = 31): string | null {
  const m = Number(date.slice(5, 7))
  const d = Number(date.slice(8, 10))
  if (m === 12 && d >= from) return date.slice(0, 4)
  if (m === 1 && d <= to) return String(Number(date.slice(0, 4)) - 1)
  return null
}

/** Otvori pregled mjeseca u kojem je `date` — ili cijele godine, kad je `date` samo godina ("2026"). */
export function openRecap(date: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: date }))
}

/** Je li u mjesecu `ym` (ili godini) bio bar jedan stih na ovom telefonu. */
function hadDays(ym: string): boolean {
  try {
    const days = JSON.parse(localStorage.getItem('stihdana:draw') ?? '{}')?.days ?? {}
    return Object.keys(days).some((d) => d.startsWith(ym))
  } catch {
    return false
  }
}

export function CalendarIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
      <circle cx="12" cy="15" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  )
}

/**
 * "Moj mjesec" — dugme u zaglavlju početne, desno od plejera. `nav`: stavka
 * "Kalendar" u donjoj traci na telefonu (components/NavBar.tsx).
 */
export function MonthButton({ nav = false }: { nav?: boolean }) {
  const press = () => {
    haptic(8)
    openRecap(shownDay(getActiveDate()))
  }
  if (nav) return <NavItem icon={<CalendarIcon size={20} />} label="Kalendar" onClick={press} aria-label="Kalendar" />
  return (
    <button onClick={press} aria-label="Moj mjesec" title="Moj mjesec" className="hdr-btn w-[34px]">
      <CalendarIcon size={16} />
    </button>
  )
}

export function RecapHost({ verses, date }: { verses: Verse[]; date: string }) {
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => {
    const on = (e: Event) => setOpen((e as CustomEvent<string>).detail)
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])

  // kraj godine (15. 12. – 10. 1.) — jednom ponudi "Moja 2026"; inače novi mjesec —
  // jednom ponudi pregled prošlog. Kad stih sleti i ništa nije otvoreno, jedno od dvoje.
  useEffect(() => {
    const y = recapYear(date, 15, 10)
    let key = OFFERED
    let value: string
    let title: string
    let sub: string
    let open: string
    try {
      if (y && localStorage.getItem(OFFERED_YEAR) !== y && hadDays(y)) {
        key = OFFERED_YEAR
        value = open = y
        title = `Tvoja ${y}`
        sub = 'Godina u stihovima'
      } else {
        if (Number(date.slice(8, 10)) > 7) return
        const prev = addDays(`${date.slice(0, 7)}-01`, -1)
        value = prev.slice(0, 7)
        if (localStorage.getItem(OFFERED) === value || !hadDays(value)) return
        open = prev
        title = `Tvoj ${monthBs(prev)}`
        sub = 'Mjesec u brojevima'
      }
    } catch {
      return
    }
    return whenCalm(
      () => {
        try {
          localStorage.setItem(key, value)
        } catch {
          /* ignore */
        }
        toast(
          {
            id: 'recap',
            title,
            sub,
            color: BRAND.gold,
            icon: <CalendarIcon />,
            action: {
              label: 'Pogledaj',
              onClick: () => {
                dismissToast('recap')
                openRecap(open)
              },
            },
          },
          9000,
        )
      },
      2500,
      () => !document.querySelector('[role="dialog"][aria-modal="true"]'),
    )
  }, [date])

  return (
    <Suspense fallback={null}>
      <AnimatePresence>{open && <MonthRecap key={open} verses={verses} date={open} onClose={() => setOpen(null)} />}</AnimatePresence>
    </Suspense>
  )
}
