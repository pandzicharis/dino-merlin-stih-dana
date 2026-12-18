import type { Metadata } from 'next'
import { PageShell } from '@/components/PageShell'
import { GuessGame } from '@/components/quiz/GuessGame'
import { quizPool } from '@/lib/quiz'

export const metadata: Metadata = { title: 'Pogodi pjesmu', description: 'Dva reda iz pjesme Dine Merlina — pogodi koja je.' }

/** Pitanja su iz tekstova u repou — stranica je statična, s CDN-a; krug izvuče telefon. */
export const dynamic = 'force-static'

export default function PogodiPage() {
  return (
    <PageShell eyebrow="Igra" title="Pogodi pjesmu">
      <GuessGame pool={quizPool()} />
    </PageShell>
  )
}
