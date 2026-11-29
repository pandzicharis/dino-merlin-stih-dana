import { DailyVerse } from '@/components/DailyVerse'
import { GiftHost } from '@/components/GiftArrival'
import { catalogVerses, findVerse } from '@/lib/catalog'
import { DECK_VERSE } from '@/lib/deck'
import { verseDayInTz } from '@/lib/date'
import { getPlan } from '@/lib/schedule-store'

/**
 * Stranica se regeneriše na sat vremena (i odmah kad admin nešto promijeni)
 * i servira se s CDN-a. Nema query-ja po korisniku — 500 i 500.000
 * korisnika koštaju isto.
 *
 * Stranica nosi listu i plan (redom, ili stih koji je admin izabrao za dan),
 * a stih izvlači uređaj (lib/draw.ts). Lista je ovdje, a ne na posebnom
 * zahtjevu — stih se izvuče i bez mreže, i odmah.
 */
export const revalidate = 3600

export default async function Page() {
  const [verses, plan, deck] = await Promise.all([catalogVerses(), getPlan(), findVerse(DECK_VERSE)])
  // stih prezentacije ide uz stranicu — telefon u prezentaciji ga ima odmah,
  // bez bljeska drugog stiha dok se ne dohvati
  return (
    <>
      <DailyVerse serverDate={verseDayInTz()} verses={verses} plan={plan} deckVerse={deck} />
      {/* stih poklon (`/?poklon=<id>`, components/GiftArrival.tsx) — iznad mog stiha dana */}
      <GiftHost verses={verses} />
    </>
  )
}
