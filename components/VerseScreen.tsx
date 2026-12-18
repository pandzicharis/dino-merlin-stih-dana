'use client'

import { memo, useEffect, useLayoutEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { MOODS, FIGURE_SRC, type Mood } from '@/data/moods'
import type { Verse } from '@/data/verses'
import { OVERRIDE_ON, formatFullDateBs, shownDay } from '@/lib/date'
import { BRAND, MAGAZA_BESIDE, MAGAZA_DROP_CSS } from '@/lib/brand'
import { MoodBackground } from './MoodBackground'
import { albumOf } from '@/data/albums'
import { albumLine } from '@/lib/text'
import { SPLASH_ARRIVE, VerseText, verseTail } from './VerseText'
import { SongCredit } from './SongCredit'
import { NotifySync } from './Notify'
import { SettingsButton } from './Settings'
import { ShareButton } from './ShareSheet'
import { Signature } from './Signature'
import { FavoriteButton } from './FavoriteButton'
import { SavedLink } from './SavedLink'
import { QrButton } from './VerseQr'
import { MonthButton } from './RecapHost'
import { NavBar } from './NavBar'
import { useWide } from '@/lib/client-store'
import { MagazaLogo } from './MagazaLogo'
import { ReadersLine, StreakLine } from './Streak'
import { Highlights } from './story/Highlights'
import { CollectionButton } from './Collection'
import { OWN_AUDIO } from '@/lib/flags'
import { TubeSong } from './tube/TubeSong'
import { useSavedPlayerSelect } from '@/lib/player'

/**
 * Čista prezentacija — datum i stih dolaze izvana.
 *
 * NIJEDAN element se ne montira naknadno: sve je u DOM-u od prvog frejma,
 * a pojavljuje se kroz opacity. Inače ekran poskakuje dok se sadržaj slaže.
 */
export function VerseScreen({
  verse,
  date,
  mood,
  compact = false,
  replay = 0,
  instant = false,
  preview = false,
  streak = 0,
  month = false,
}: {
  verse: Verse
  date: string
  /** override palete (dev); default je mood samog stiha */
  mood?: Mood
  compact?: boolean
  /** promjena ponovo ispiše stih i podnožje — kad papirić iz splasha sleti */
  replay?: number
  /** pregled u adminu: stih je tu odmah, bez ispisa riječ po riječ */
  instant?: boolean
  /** pregled (admin, prezentacija): gramofon i za pjesmu koja još nije preuzeta */
  preview?: boolean
  /** dana zaredom (lib/draw.ts) — tiho iznad datuma, tek od drugog dana */
  streak?: number
  /** dugme "Moj mjesec" u zaglavlju — samo na početnoj (tamo je pregled mjeseca) */
  month?: boolean
}) {
  const m = MOODS[mood ?? verse.mood]
  // širi ekran: Moji stihovi, kalendar i postavke gore u zaglavlju; telefon: donja traka (NavBar)
  const wide = useWide()
  // mini plejer pjesama pluta na dnu — sadržaj se podigne iznad njega. Mjesto
  // stoji dok god je pjesma u plejeru (i dok je panel otvoren), pa se početna
  // ne preslaže usred otvaranja i zatvaranja panela. Sluša se samo to (ima li
  // pjesme) — spuštanje, podizanje i pauza ne crtaju početnu iznova
  const peek = useSavedPlayerSelect((s) => Boolean(s.id)) && !compact

  // mjesto za mini plejer se otvori/zatvori odmah, a stih i podnožje kliznu
  // za njim transformacijom (vidi `slide`)
  const mainRef = useRef<HTMLElement>(null)
  const midRef = useRef<HTMLDivElement>(null)
  const footRef = useRef<HTMLDivElement>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const slid = useRef<Animation[]>([])
  const wasPeek = useRef(peek)
  useLayoutEffect(() => {
    if (wasPeek.current === peek) return
    wasPeek.current = peek
    const main = mainRef.current
    const slot = slotRef.current
    const mid = midRef.current
    const foot = footRef.current
    const top = mid?.firstElementChild
    if (!main || !slot || !mid || !foot || !(top instanceof HTMLElement)) return
    slid.current = slide(main, slot, [mid, foot], [top, foot], peek, slid.current)
  }, [peek])

  // Sve na ekranu ide po JEDNOM rasporedu izvedenom iz dužine stiha.
  // Ranije se čekalo da zadnja riječ javi da je gotova, pa se osjećao zastoj
  // između stiha i potpisa; sada nota i podnožje ulaze dok stih još sjeda.
  // poslije splasha stih se ne ispisuje ponovo — pojavi se kad mu slova s
  // papira stignu na mjesto (pretope se), pa izgleda kao da su prenesena
  // dok sačuvani sviraju, novi stih ulazi cio, zajedno s mekanim pretapanjem
  // ekrana (DailyVerse) — bez ispisivanja koje bi kasnilo iza prelaza
  const arrive = instant ? 0 : replay > 0 ? SPLASH_ARRIVE : undefined
  // pregled (admin): dugmad i gramofon su odmah na mjestu, ne ulaze poslije stiha
  const settled = instant
  const tail = compact ? 0 : arrive != null ? arrive + 0.3 : verseTail(verse.text)

  // Statusna traka (Android, Chrome) preuzme gornju boju pozadine stiha,
  // pa se stopi s ekranom; odlaskom se vrati crna iz layouta.
  const top = m.gradient[0]
  useEffect(() => {
    if (compact) return
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!meta) return
    const prev = meta.content
    meta.content = top
    return () => {
      meta.content = prev
    }
  }, [top, compact])

  return (
    // `relative`: pozadina je uz ekran stiha (ne fiksirana) — povlačenje je pomjera zajedno sa sadržajem
    <div className={compact ? 'relative isolate overflow-hidden rounded-2xl' : 'relative min-h-[100dvh]'}>
      <div className={compact ? 'absolute inset-0 -z-10' : ''}>
        <MoodBackgroundSlot mood={mood ?? verse.mood} compact={compact} seed={verse.id} cover={albumOf(verse.album)?.cover} coverLift={albumOf(verse.album)?.lift} />
      </div>

      <main
        ref={mainRef}
        className={
          compact
            ? 'flex min-h-[260px] flex-col justify-between p-5'
            : `relative flex min-h-[100dvh] flex-col justify-between px-6 pt-[max(3rem,calc(var(--sat)+1.75rem))] ${
                // telefon: dno nosi donja traka (s razmakom za početni ekran iPhonea), do same ivice;
                // localhost: sve se digne za visinu razvojne trake (--dev-bar), inače kao na produkciji
                wide ? 'pb-[calc(max(2.5rem,calc(env(safe-area-inset-bottom)+0.5rem))+var(--dev-bar,0px))]' : 'pb-[var(--dev-bar,0px)]'
              }${OVERRIDE_ON ? ' dev-pad' : ''}`
        }
      >
        {/* zaglavlje — potpis i Magaza gore lijevo (bez crte između) */}
        <header className="relative z-10 flex items-center justify-between">
          {compact ? (
            <p className="meta" style={{ color: m.accent }}>
              {m.label}
            </p>
          ) : (
            // oba znaka ulaze zajedno, istim fade-om
            <motion.div
              className="flex items-center gap-3.5"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.15, ease: 'easeOut' }}
            >
              <Signature height={36} wipe={false} className="opacity-90" />
              <a href="https://magaza.com.ba" target="_blank" rel="noopener noreferrer" aria-label="Magaza" className="opacity-90">
                <MagazaLogo height={Math.round(36 * MAGAZA_BESIDE)} color="#FFFFFF" style={{ transform: MAGAZA_DROP_CSS }} />
              </a>
            </motion.div>
          )}
          {!compact && (
            <motion.div
              className="flex items-center gap-2"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.7, ease: 'easeOut' }}
            >
              {/* obavijesti rade u pozadini; prekidač je u postavkama */}
              <NotifySync />
              {/* QR kod stiha — tiho gore desno, i na telefonu */}
              <QrButton verse={verse} />
              {/* na telefonu su ova dugmad u donjoj traci */}
              {wide && (
                <>
                  <SavedLink />
                  {month && <MonthButton />}
                  {month && <CollectionButton />}
                  <SettingsButton />
                </>
              )}
            </motion.div>
          )}
        </header>

        {/* igra dana, godina, sljedeći koncert — krugovi kao priče (samo na početnoj) */}
        {month && !preview && !compact && <Highlights date={date} />}

        {/* datum → stih → nota */}
        <div
          ref={midRef}
          className={
            compact
              ? 'flex flex-col items-center gap-3 py-4'
              : // malo iznad sredine — više zraka ispod stiha, prema gramofonu; na telefonu
                // (donja traka) niže, dalje od logotipa
                `flex flex-1 flex-col items-center justify-center gap-8 ${wide ? 'pb-[min(10vh,80px)] pt-4' : 'pb-[min(4vh,32px)] pt-8'}`
          }
        >
          {!compact && (
            // niz dana iznad datuma, tiho — tek od drugog dana; više zraka do
            // stiha (i ispod njega), da stih dođe do izražaja
            <div className="flex flex-col items-center gap-3">
              {/* niz dana i koliko ga danas čita (samo na početnoj) */}
              {(streak > 1 || month) && (
                <div className="flex flex-wrap items-center justify-center gap-2 empty:hidden">
                  {streak > 1 && <StreakLine n={streak} accent={m.accent} />}
                  {month && !preview && <ReadersLine id={verse.id} />}
                </div>
              )}
              <motion.p
                data-tip="mine"
                className="tabular whitespace-nowrap text-[12px] font-bold uppercase tracking-[0.2em]"
                // čitljiv na svakoj pozadini (i preko svijetlog dijela omota): puna boja + tamni oreol
                style={{ color: m.accent, textShadow: '0 1px 2px rgba(0,0,0,0.85), 0 0 14px rgba(0,0,0,0.65)' }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.9, delay: 0.2, ease: 'easeOut' }}
              >
                {formatFullDateBs(shownDay(date))}
              </motion.p>
            </div>
          )}

          <VerseText key={`${verse.id}-${replay}`} text={verse.text} color={m.text} glow={m.accent} appearAt={arrive} font={verse.font} />

          {/* odmah ispod stiha — sačuvati se želi baš ono što se upravo pročitalo */}
          {!compact && (
            <motion.div
              className="mt-5"
              key={`s-${verse.id}-${replay}`}
              initial={settled ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: Math.max(0.15, tail - 0.5), ease: [0.22, 1, 0.36, 1] }}
            >
              {/* radnje stiha: sačuvaj i podijeli, jedno do drugog */}
              <div className="flex items-center gap-2.5">
                <FavoriteButton id={verse.id} accent={m.accent} />
                <ShareButton verse={verse} accent={m.accent} date={shownDay(date)} pill />
              </div>
            </motion.div>
          )}
        </div>

        {/* podnožje — uvijek prisutno, samo se stiša. Omotač klizne za mjestom
            mini plejera (slide), a podnožje u njemu ulazi svojim y — ne smetaju se */}
        <div ref={footRef}>
          <motion.footer
            key={`f-${verse.id}-${replay}`}
            className="flex flex-col items-center gap-6 text-center"
            initial={settled ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            // podnožje (gramofon, plejer) ne čeka da stih sjedne — ulazi dok se još ispisuje
            transition={{ duration: 0.75, delay: compact ? 0 : Math.max(0.3, tail - 0.3), ease: [0.22, 1, 0.36, 1] }}
          >
            {compact ? (
              <div>
                <p
                  className="text-[0.8rem] font-semibold uppercase tracking-[0.18em]"
                  style={{ color: BRAND.gold }}
                >
                  {verse.song}
                </p>
                <p className="mt-1.5 text-[10px] uppercase tracking-[0.22em] text-white/50">
                  {albumLine(verse)}
                </p>
              </div>
            ) : (
              <>
                {OWN_AUDIO ? <SongCredit verse={verse} preview={preview} /> : <TubeSong verse={verse} />}
                {/* crtica ispod gramofona — uvijek na mjestu (ne mijenja raspored),
                    samo se pretopi: dok pluta mini plejer, nje nema. Preko YouTubea je nema
                    (ispod kartice pjesme je donja traka) */}
                {OWN_AUDIO && (
                  <span
                    className="h-px w-16 shrink-0 transition-opacity duration-500"
                    style={{ background: `linear-gradient(to right, transparent, ${m.accent}59, transparent)`, opacity: peek ? 0 : 1 }}
                    aria-hidden
                  />
                )}
              </>
            )}
          </motion.footer>
        </div>
        {/* mjesto za spušten plejer na dnu — gramofon ostane odvojen od njega */}
        {/* mini plejer ode — gramofon se mekano spusti (klizne), ne skoči */}
        {!compact && <div ref={slotRef} aria-hidden className={`peek-slot shrink-0 ${peek ? 'peek-space' : 'h-0'}`} />}
        {/* telefon: donja traka — Player (s brojem), Kalendar, Zbirka (s brojem), Postavke */}
        {!compact && !wide && (
          <NavBar>
            <SavedLink nav />
            {month && <MonthButton nav />}
            {month && <CollectionButton nav />}
            <SettingsButton nav />
          </NavBar>
        )}
      </main>
    </div>
  )
}

/** mjesto se otvara kad panel ode (s mini plejerom), ne dok se spušta */
// 240 ms + LAG (SavedPanel, 120 ms) — kad panel prođe
const SLOT_IN: KeyframeAnimationOptions = { duration: 450, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', delay: 240, fill: 'backwards' }
const SLOT_OUT: KeyframeAnimationOptions = { duration: 700, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }

/**
 * Mjesto za mini plejer (`peek-slot`) je već promijenilo visinu; stih (`move[0]`)
 * i podnožje krenu sa starog mjesta i kliznu na novo — transform na grafičkom
 * procesoru, isto kretanje kao kad se visina pretapala, ali bez slaganja
 * rasporeda u svakom kadru. `probe`: po čemu se mjeri (sadržaj srednjeg bloka
 * se pomjeri, ne sam blok). Prekinuta kretnja nastavlja odakle je stala.
 */
function slide(main: HTMLElement, slot: HTMLElement, move: HTMLElement[], probe: HTMLElement[], open: boolean, running: Animation[]): Animation[] {
  const at = () => {
    const top = main.getBoundingClientRect().top
    return probe.map((p) => p.getBoundingClientRect().top - top)
  }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    running.forEach((a) => a.cancel())
    return []
  }
  // gdje se vide sad (novi raspored + kretnja koja još traje), novi i stari raspored
  const seen = at()
  running.forEach((a) => a.cancel())
  const last = at()
  slot.classList.toggle('peek-space')
  slot.classList.toggle('h-0')
  const first = at()
  slot.classList.toggle('peek-space')
  slot.classList.toggle('h-0')
  return move.flatMap((el, i) => {
    const d = first[i] + seen[i] - 2 * last[i]
    if (Math.abs(d) < 0.5) return []
    return [el.animate([{ transform: `translateY(${d}px)` }, { transform: 'translateY(0px)' }], open ? SLOT_IN : SLOT_OUT)]
  })
}

/**
 * U compact modu pozadina se ne smije fiksirati preko cijelog ekrana.
 * Memo: početna se crta iznova (mini plejer došao/otišao), a pozadina ostaje.
 */
const MoodBackgroundSlot = memo(function MoodBackgroundSlot({
  mood,
  compact,
  seed,
  cover,
  coverLift,
}: {
  mood: Mood
  compact: boolean
  seed: string
  cover?: string
  coverLift?: number
}) {
  const m = MOODS[mood]
  if (!compact) return <MoodBackground mood={mood} seed={seed} cover={cover} coverLift={coverLift} scroll />
  return (
    <div
      className="relative h-full w-full"
      style={{
        background: `radial-gradient(circle at 25% 15%, ${m.gradient[2]} 0%, transparent 60%), radial-gradient(circle at 80% 80%, ${m.gradient[1]} 0%, transparent 60%), ${m.gradient[0]}`,
      }}
    >
      <div
        className="absolute inset-0 bg-no-repeat"
        style={{
          backgroundImage: `url(${FIGURE_SRC})`,
          backgroundSize: 'auto 95%',
          backgroundPosition: m.focus,
          mixBlendMode: m.blend,
          opacity: m.figure,
          maskImage: 'radial-gradient(ellipse 72% 60% at 50% 26%, black 30%, transparent 82%)',
          WebkitMaskImage: 'radial-gradient(ellipse 72% 60% at 50% 26%, black 30%, transparent 82%)',
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at center, transparent 30%, rgba(0,0,0,${m.vignette}) 100%)`,
        }}
      />
    </div>
  )
})
