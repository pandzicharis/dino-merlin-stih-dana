'use client'

import { memo, type CSSProperties } from 'react'
import type { Verse } from '@/data/verses'
import { OWN_AUDIO } from '@/lib/flags'
import { CARD_CUT, CARD_CUT_RATIO, CARD_RATIO, CardFace } from '../SavedCarousel'

/** preko YouTubea karta završi odmah ispod albuma (kao u sačuvanima); sa svojim pjesmama je puna */
const CUT = OWN_AUDIO ? undefined : CARD_CUT
const RATIO = OWN_AUDIO ? CARD_RATIO : CARD_CUT_RATIO
/** lice karte je u `em` od širine karte (`--cw`) — ovdje širina okvira u mreži */
const FACE: CSSProperties = { ['--cw' as string]: '100cqw' }

/**
 * Stih kao mala karta u sačuvanima (admin → lista → Karte) — isto lice
 * (components/SavedCarousel.tsx `CardFace`), samo za pogled: dodir na kartu
 * otvara uređivanje, bez srca i dugmadi. `day`: datum na karti (bez njega —
 * dan kad je stih stigao, kao u sačuvanima; i u Zbirci). `square`: kocka
 * veličine omota (Zbirka) — isto lice, raspored stane u kvadrat.
 */
export const VerseCard = memo(function VerseCard({ verse, day, square = false }: { verse: Verse; day?: string; square?: boolean }) {
  return (
    <div className="relative w-full" style={{ aspectRatio: square ? '1 / 1' : `1 / ${RATIO}`, containerType: 'inline-size' }}>
      <div className="pointer-events-none absolute inset-0" style={FACE} aria-hidden>
        <CardFace verse={verse} cut={square ? undefined : CUT} square={square} day={day} heart={false} />
      </div>
    </div>
  )
})
