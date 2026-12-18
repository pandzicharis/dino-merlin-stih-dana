'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { BRAND } from '@/lib/brand'
import { haptic } from '@/lib/haptic'
import { BrandLockup } from '../BrandLockup'

/*
 * Okvir priče — isti kao pregled mjeseca i godine (components/MonthRecap.tsx):
 * crna pozadina preko cijelog ekrana, gore traka napretka i naslov (bijelo +
 * zlatno, kurziv), u sredini sadržaj, dolje potpis | Magaza. Bez dugmeta
 * nazad: povlačenje dolje ili Escape zatvori. Igra (components/quiz) i
 * koncerti (components/story/Concerts.tsx) žive u njemu.
 */

export const GOLD = BRAND.gold
export const ease = [0.22, 1, 0.36, 1] as const
export const serif = { fontFamily: 'var(--font-serif), serif' }
export const TITLE_FONT = { fontFamily: 'var(--font-playfair), var(--font-serif), serif', fontStyle: 'italic' as const, fontWeight: 700 }

export const glow = (a = '30') => `radial-gradient(90% 45% at 50% 32%, ${GOLD}${a} 0%, transparent 70%), #0b0b0d`

/** ulaz sadržaja — redom, malo zakašnjeno */
export const rise = (i: number) => ({
  initial: { opacity: 0, transform: 'translateY(12px)' },
  animate: { opacity: 1, transform: 'translateY(0px)' },
  transition: { duration: 0.6, delay: 0.15 + i * 0.1, ease },
})

/** zlatni natpis na vrhu sadržaja */
export function Label({ children }: { children: ReactNode }) {
  return (
    <motion.p className="text-center text-[13px] font-medium uppercase tracking-[0.3em]" style={{ color: GOLD }} {...rise(0)}>
      {children}
    </motion.p>
  )
}

/** "Pogodi pjesmu" — prva riječ bijelo, druga zlatno (kao "Moja 2026") */
export function StoryTitle({ a, b, size }: { a: string; b: string; size: number }) {
  useEffect(() => {
    const family = getComputedStyle(document.documentElement).getPropertyValue('--font-playfair').trim()
    if (family) void document.fonts.load(`italic 700 40px ${family}`, `${a} ${b}`).catch(() => {})
  }, [a, b])
  return (
    <p className="flex items-baseline justify-center leading-none" style={{ ...TITLE_FONT, fontSize: size, gap: '0.24em', letterSpacing: '-0.01em' }}>
      <span className="text-white">{a}</span>
      <span style={{ color: '#D9C08F' }}>{b}</span>
    </p>
  )
}

/** segment trake napretka: 'on' bijelo, 'ok' zlatno, 'bad' crveno, 'off' prazno */
export type Seg = 'on' | 'ok' | 'bad' | 'off'

export function Story({
  title,
  sub,
  segs,
  bg = glow(),
  label,
  onClose,
  children,
}: {
  title: [string, string]
  sub: string
  segs?: Seg[]
  bg?: string
  label: string
  onClose: () => void
  children: ReactNode
}) {
  const y = useMotionValue(0)
  const scale = useTransform(y, [0, 320], [1, 0.9])
  const [rounded, setRounded] = useState(false)
  const down = useRef<number | null>(null)
  const downAt = useRef(0)
  const topPad = 'calc(max(14px, var(--sat)) + 40px)'

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRounded(true)
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    // stranica ispod se ne pomjera
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  return (
    <motion.div
      className="fixed inset-0 z-[120]"
      style={{ transformOrigin: '50% 100%', willChange: 'transform, opacity' }}
      initial={{ opacity: 0, transform: 'translateY(48px) scale(1)' }}
      animate={{ opacity: 1, transform: 'translateY(0px) scale(1)' }}
      exit={{
        opacity: 0,
        transform: 'translateY(100%) scale(0.92)',
        transition: { transform: { duration: 0.55, ease: [0.4, 0, 0.2, 1] }, opacity: { duration: 0.55, ease: [0.7, 0, 1, 1] } },
      }}
      transition={{ duration: 0.45, ease }}
    >
      <motion.div
        role="dialog"
        aria-modal
        aria-label={label}
        className="absolute inset-0 touch-none select-none overflow-hidden bg-black"
        style={{ y, scale, transformOrigin: '50% 100%', borderRadius: rounded ? 34 : 0, background: bg }}
        onPointerDown={(e) => {
          // dugme pod prstom nije povlačenje
          if ((e.target as Element).closest('button, a')) return
          down.current = e.clientY
          downAt.current = performance.now()
        }}
        onPointerMove={(e) => {
          if (down.current == null) return
          const dy = e.clientY - down.current
          if (dy > 10) {
            setRounded(true)
            y.set(dy * 0.9)
          }
        }}
        onPointerUp={(e) => {
          const y0 = down.current
          down.current = null
          if (y0 == null) return
          const dy = e.clientY - y0
          if (dy > 90 || (dy > 36 && performance.now() - downAt.current < 260)) {
            haptic(6)
            onClose()
          } else if (y.get() > 0) animate(y, 0, { type: 'spring', stiffness: 420, damping: 36, onComplete: () => setRounded(false) })
        }}
        onPointerCancel={() => {
          down.current = null
          animate(y, 0, { type: 'spring', stiffness: 420, damping: 36, onComplete: () => setRounded(false) })
        }}
      >
        {/* sadržaj — između okvira gore i logotipa dolje */}
        <div
          className="absolute inset-0"
          style={{ paddingTop: `calc(${topPad} + 112px)`, paddingBottom: 'calc(max(22px, env(safe-area-inset-bottom)) + 64px)' }}
        >
          <div className="mx-auto flex min-h-full max-w-[440px] flex-col items-center justify-center px-6">{children}</div>
        </div>

        {/* okvir: napredak i naslov */}
        <div className="pointer-events-none absolute inset-x-0 top-0 mx-auto max-w-[440px] px-4" style={{ paddingTop: topPad }}>
          <div className="flex gap-1">
            {(segs ?? ['on']).map((s, i) => (
              <span
                key={i}
                className="block h-[3px] flex-1 rounded-full transition-colors duration-500"
                style={{ background: s === 'ok' ? GOLD : s === 'bad' ? '#E87979' : s === 'on' ? '#fff' : 'rgba(255,255,255,0.25)' }}
              />
            ))}
          </div>
          <div className="mt-9 text-center">
            <StoryTitle a={title[0]} b={title[1]} size={34} />
            <p className="tabular mt-3 text-[10px] uppercase tracking-[0.5em] text-white/50">{sub}</p>
          </div>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 mx-auto flex max-w-[440px] justify-center pb-[max(22px,env(safe-area-inset-bottom))]">
          <BrandLockup height={26} delay={0.15} />
        </div>
      </motion.div>
    </motion.div>
  )
}

/** Dugmad na kraju priče: zlatno glavno i "Zatvori". */
export function StoryButtons({ main, onMain, onClose }: { main?: ReactNode; onMain?: () => void; onClose: () => void }) {
  return (
    <motion.div className="mt-6 flex w-full gap-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5, delay: 0.7 }}>
      {main && (
        <button
          type="button"
          onClick={onMain}
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full text-[11px] font-semibold uppercase tracking-[0.2em]"
          style={{ background: GOLD, color: '#14100A' }}
        >
          {main}
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        className={`h-12 rounded-full border border-white/15 px-6 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/80 ${main ? '' : 'flex-1'}`}
      >
        Zatvori
      </button>
    </motion.div>
  )
}
