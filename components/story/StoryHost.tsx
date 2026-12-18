'use client'

import { lazy, Suspense, useEffect, useState } from 'react'
import { AnimatePresence } from 'motion/react'

/*
 * Igra (Pogodi pjesmu) i koncerti — priče preko početne, kao pregled mjeseca.
 * Otvaraju ih krugovi na početnoj (Highlights) i postavke; kod se učita tek
 * kad se otvore.
 */

const GuessGame = lazy(() => import('../quiz/GuessGame'))
const Concerts = lazy(() => import('./Concerts'))

const EVENT = 'stihdana:prica'
export type StoryKind = 'igra' | 'koncerti'

export const openStory = (kind: StoryKind) => window.dispatchEvent(new CustomEvent(EVENT, { detail: kind }))

export function StoryView({ kind, onClose }: { kind: StoryKind; onClose: () => void }) {
  return kind === 'igra' ? <GuessGame onClose={onClose} /> : <Concerts onClose={onClose} />
}

export function StoryHost() {
  const [open, setOpen] = useState<StoryKind | null>(null)
  useEffect(() => {
    const on = (e: Event) => setOpen((e as CustomEvent<StoryKind>).detail)
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  return (
    <Suspense fallback={null}>
      <AnimatePresence>{open && <StoryView key={open} kind={open} onClose={() => setOpen(null)} />}</AnimatePresence>
    </Suspense>
  )
}
