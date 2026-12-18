'use client'

import { Suspense, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { StoryView, type StoryKind } from './StoryHost'

const noop = () => () => {}

/** /pogodi i /koncerti — ista priča preko cijelog ekrana; zatvori vodi na početnu. */
export function StoryPage({ kind }: { kind: StoryKind }) {
  const router = useRouter()
  // igra čita telefon (odgovori dana) — tek na telefonu
  const client = useSyncExternalStore(noop, () => true, () => false)
  return (
    <main className="min-h-dvh bg-black">
      {client && (
        <Suspense fallback={null}>
          <StoryView kind={kind} onClose={() => router.push('/')} />
        </Suspense>
      )}
    </main>
  )
}
