'use client'

import { useState } from 'react'
import { motion } from 'motion/react'
import { BRAND } from '@/lib/brand'
import { useShelves, type Got, type Shelf } from '@/lib/collection'
import { lockArtOf, thumbOf, type Album } from '@/data/albums'
import { PanelShell } from './PanelShell'
import { AlbumsIcon } from './Collection'
// prava karta stiha — isto lice kao u sačuvanima (components/SavedCarousel.tsx)
import { VerseCard } from './admin/VerseCard'

const EASE = [0.22, 1, 0.36, 1] as const
const SERIF = { fontFamily: 'var(--font-serif), serif' }
/** bosanska množina: 1 pjesma, 2 pjesme, 5 pjesama */
function plural(n: number, one: string, few: string, many: string) {
  const d = n % 10
  const t = n % 100
  if (d === 1 && t !== 11) return one
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many
}
const art = (a: Album) => lockArtOf(a.cover) ?? thumbOf(a.cover) ?? a.cover

/**
 * Zbirka albuma (lib/collection.ts): karta albuma s trakom skupljenih pjesama,
 * a u albumu prave karte stihova koji su stigli — samo pogled, bez pjesme.
 */
export default function CollectionPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [pick, setPick] = useState<string | null>(null)
  const { shelves, have, total } = useShelves()

  // vraća se na albume kad se panel zatvori
  const [wasOpen, setWasOpen] = useState(open)
  if (wasOpen !== open) {
    setWasOpen(open)
    if (!open) setPick(null)
  }

  const full = shelves.filter((x) => x.total > 0 && x.have >= x.total).length
  const shelf = shelves.find((x) => x.album.id === pick)

  return (
    <PanelShell
      open={open}
      onClose={onClose}
      icon={<AlbumsIcon size={17} />}
      eyebrow={shelf ? `Zbirka · ${shelf.album.year}` : 'Stih dana'}
      title={shelf ? shelf.album.title : 'Zbirka'}
      onBack={shelf ? () => setPick(null) : undefined}
      view={pick ?? 'albumi'}
    >
      {/* novi prikaz odmah, samo se uvede — bez praznog kadra (panel bi na tren spao i trepnuo) */}
      {shelf ? (
        <motion.div key={shelf.album.id} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.26, ease: EASE }}>
          <Detail shelf={shelf} />
        </motion.div>
      ) : (
        <motion.div key="albumi" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.26, ease: EASE }}>
          <div className="flex flex-col items-center pb-1 pt-2 text-center">
            <p className="tabular leading-none text-white" style={SERIF}>
              <span className="text-[3rem] font-medium">{have}</span>
              <span className="text-[1.4rem] text-white/35"> / {total}</span>
            </p>
            <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.3em]" style={{ color: BRAND.gold }}>
              {plural(have, 'pjesma', 'pjesme', 'pjesama')} u zbirci
              {full > 0 && ` · ${full} ${plural(full, 'album pun', 'albuma puna', 'albuma punih')}`}
            </p>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            {shelves.map((x, i) => (
              <AlbumCard key={x.album.id} shelf={x} i={i} onOpen={() => setPick(x.album.id)} />
            ))}
          </div>
        </motion.div>
      )}
    </PanelShell>
  )
}

/** Zlatna kvačica punog albuma. */
function Check({ size = 24 }: { size?: number }) {
  return (
    <span className="flex items-center justify-center rounded-full text-[#14100A] shadow-lg" style={{ width: size, height: size, background: BRAND.gold }} aria-hidden>
      <svg width={size / 2} height={size / 2} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  )
}

function Bar({ p, delay = 0 }: { p: number; delay?: number }) {
  return (
    <span className="block h-[3px] overflow-hidden rounded-full bg-white/10">
      <motion.span className="block h-full rounded-full" style={{ background: BRAND.gold }} initial={{ width: 0 }} animate={{ width: `${p * 100}%` }} transition={{ duration: 0.9, delay, ease: EASE }} />
    </span>
  )
}

/** Karta albuma: omot u boji, a ispod njega naziv i traka skupljenih pjesama. */
function AlbumCard({ shelf, i, onOpen }: { shelf: Shelf; i: number; onOpen: () => void }) {
  const { album, have, total } = shelf
  const p = total ? have / total : 0
  const done = total > 0 && have >= total
  return (
    <motion.button
      type="button"
      onClick={onOpen}
      className="relative block aspect-[4/5] min-w-0 overflow-hidden rounded-[18px] bg-[#0f0d0c] text-left active:scale-[0.98]"
      style={{
        boxShadow: done
          ? `0 0 0 1px ${BRAND.gold}, 0 14px 32px -14px ${BRAND.gold}88`
          : '0 0 0 1px rgba(255,255,255,0.09), 0 14px 30px -18px rgba(0,0,0,0.9)',
      }}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: Math.min(i, 8) * 0.035, ease: EASE }}
    >
      <img src={art(album)} alt="" loading="lazy" decoding="async" draggable={false} className="absolute inset-x-0 top-0 aspect-square w-full object-cover" />
      <span className="absolute inset-0 bg-gradient-to-b from-transparent from-45% via-[#0f0d0c]/85 via-[72%] to-[#0f0d0c]" aria-hidden />
      {done && (
        <span className="absolute right-2.5 top-2.5">
          <Check />
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 flex flex-col gap-2 px-3 pb-3">
        <span className="line-clamp-2 text-[15px] leading-[1.15] text-white" style={SERIF}>
          {album.title}
        </span>
        <span className="tabular flex items-center justify-between text-[9.5px] font-medium uppercase tracking-[0.18em] text-white/50">
          <span>{album.year}</span>
          <span style={done ? { color: BRAND.gold } : undefined}>
            {have}/{total}
          </span>
        </span>
        <Bar p={p} delay={0.15 + i * 0.04} />
      </span>
    </motion.button>
  )
}

function Detail({ shelf }: { shelf: Shelf }) {
  const { album, tracks, have, total } = shelf
  const done = total > 0 && have >= total
  return (
    <div>
      <div className="flex items-center gap-4 pt-1">
        <span className="relative h-[92px] w-[92px] shrink-0 overflow-hidden rounded-[14px]" style={{ boxShadow: done ? `0 0 0 1.5px ${BRAND.gold}` : '0 0 0 1px rgba(255,255,255,0.1)' }}>
          <img src={art(album)} alt="" decoding="async" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
          {done && (
            <span className="absolute right-1.5 top-1.5">
              <Check size={20} />
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="tabular leading-none text-white" style={SERIF}>
            <span className="text-[2.2rem] font-medium">{have}</span>
            <span className="text-[1.1rem] text-white/35"> / {total}</span>
          </p>
          <p className="mb-3 mt-1.5 text-[10px] font-semibold uppercase tracking-[0.26em]" style={{ color: BRAND.gold }}>
            {done ? 'Album pun' : plural(total, 'pjesma', 'pjesme', 'pjesama')}
          </p>
          <Bar p={total ? have / total : 0} delay={0.1} />
        </div>
      </div>

      {/* svaki stih koji je stigao (i više iz iste pjesme); pjesma bez stiha — prazno mjesto */}
      <div className="mt-6 grid grid-cols-2 gap-2.5">
        {tracks
          .flatMap<{ key: string; g?: Got; song?: string }>((t) => (t.got.length ? t.got.map((g) => ({ key: g.verse.id, g })) : [{ key: `-${t.song}`, song: t.song }]))
          .map((x, i) => (
            <motion.div
              key={x.key}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.05 + Math.min(i, 12) * 0.03, ease: EASE }}
            >
              {x.g ? <GotCard g={x.g} /> : <EmptyCard song={x.song ?? ''} />}
            </motion.div>
          ))}
      </div>
    </div>
  )
}

/** Prava karta stiha, kocka veličine omota; stigao više puta — broj u uglu. */
function GotCard({ g }: { g: Got }) {
  return (
    <div className="relative">
      <VerseCard verse={g.verse} square />
      {/* rub cijele kocke — i dno */}
      <span className="pointer-events-none absolute inset-0 rounded-[26px] border border-white/20" aria-hidden />
      {g.times > 1 && (
        <span
          className="tabular absolute right-2 top-2 rounded-full px-2 text-[10px] font-semibold leading-[18px] text-[#14100A] shadow-lg"
          style={{ background: BRAND.gold }}
          aria-label={`Stigao ${g.times} puta`}
        >
          {g.times}×
        </span>
      )}
    </div>
  )
}

/** Pjesma iz koje stih još nije stigao — samo naziv. */
function EmptyCard({ song }: { song: string }) {
  return (
    <div style={{ aspectRatio: '1 / 1' }} className="flex flex-col items-center justify-center gap-2.5 rounded-[26px] border border-dashed border-white/[0.1] bg-white/[0.02] px-3 text-center">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-white/20" aria-hidden>
        <path d="M9 18V5l12-2v13" />
        <circle cx="6" cy="18" r="3" />
        <circle cx="18" cy="16" r="3" />
      </svg>
      <p className="line-clamp-3 text-[12px] leading-snug text-white/35">{song}</p>
    </div>
  )
}
