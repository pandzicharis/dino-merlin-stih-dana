import type { Metadata } from 'next'
import { StoryPage } from '@/components/story/StoryPage'

export const metadata: Metadata = { title: 'Koncerti', description: 'Najavljeni koncerti Dine Merlina — datumi, gradovi i ulaznice.' }

export default function KoncertiPage() {
  return <StoryPage kind="koncerti" />
}
