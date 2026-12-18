import type { Metadata } from 'next'
import { StoryPage } from '@/components/story/StoryPage'

export const metadata: Metadata = { title: 'Pogodi pjesmu', description: 'Svaki dan deset stihova Dine Merlina — pogodi iz koje su pjesme.' }

export default function PogodiPage() {
  return <StoryPage kind="igra" />
}
