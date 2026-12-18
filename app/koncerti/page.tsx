import type { Metadata } from 'next'
import { PageShell } from '@/components/PageShell'
import { ConcertList } from '@/components/ConcertList'
import { concerts } from '@/lib/concerts'

export const metadata: Metadata = { title: 'Koncerti', description: 'Najavljeni koncerti Dine Merlina — datumi, gradovi i ulaznice.' }

/** s dinomerlin.com/live, osvježi se najviše jednom u šest sati; prošle izbaci telefon */
export const revalidate = 21600

export default async function KoncertiPage() {
  return (
    <PageShell eyebrow="Dino Merlin" title="Koncerti">
      <ConcertList list={await concerts()} />
    </PageShell>
  )
}
