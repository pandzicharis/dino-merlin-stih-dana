'use client'

import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { albumOf, thumbOf } from '@/data/albums'
import { findLines, indexLyrics, normLine, unitOf, type LineHit, type LyricsSong } from '@/lib/song-lyrics'

/* tekstovi svih pjesama — jednom po otvaranju admina */
let all: Promise<LyricsSong[] | null> | null = null
export const loadAllLyrics = () => {
  return (all ??= fetch('/api/admin/lyrics', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((b: { songs?: LyricsSong[] } | null) => b?.songs ?? null)
    .catch(() => null)
    .then((v) => {
      if (!v) all = null
      return v
    }))
}

export function useAllLyrics(): LyricsSong[] | null {
  const [list, setList] = useState<LyricsSong[] | null>(null)
  useEffect(() => {
    let on = true
    void loadAllLyrics().then((v) => on && setList(v))
    return () => {
      on = false
    }
  }, [])
  return list
}

/** Mali omot pjesme (ili nota kad albuma nema). */
export function SongThumb({ album, size = 20 }: { album: string; size?: number }) {
  const cover = thumbOf(albumOf(album)?.cover)
  return cover ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={cover} alt="" className="shrink-0 rounded-[5px] object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded-[5px] bg-white/[0.06] text-white/40" style={{ width: size, height: size }} aria-hidden>
      <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="currentColor">
        <path d="M9 18.5a3 3 0 1 1-2-2.83V5l12-2v12.5a3 3 0 1 1-2-2.83V7.3L9 8.6z" />
      </svg>
    </span>
  )
}

export type SuggestKeys = { current: ((e: React.KeyboardEvent<HTMLTextAreaElement>) => void) | null }

/**
 * Prijedlozi stiha ispod polja: red koji se kuca → redovi pjesama u kojima
 * ga ima (s pjesmom); izabran red se dopuni do logične cjeline (lib/song-lyrics.ts
 * `unitOf`, najčešće 2–3 reda) i popuni pjesmu. Tab uzme prvi, Esc skloni.
 */
export function VerseSuggest({
  text,
  caret,
  show,
  prefer,
  keysRef,
  onPick,
}: {
  text: string
  /** pozicija kursora u polju */
  caret: number
  /** polje je u fokusu */
  show: boolean
  /** pjesma stiha — njeni redovi prvi */
  prefer: string
  keysRef: SuggestKeys
  /** novi tekst stiha, pjesma reda i gdje kursor ide */
  onPick: (text: string, song: LyricsSong, caret: number) => void
}) {
  const songs = useAllLyrics()
  const index = useMemo(() => (songs ? indexLyrics(songs) : []), [songs])
  const [hidden, setHidden] = useState('')

  const rows = text.split('\n')
  const li = Math.min(rows.length - 1, text.slice(0, caret).split('\n').length - 1)
  const current = rows[li] ?? ''

  // red je već tačno red izabrane pjesme → bez prijedloga
  const own = prefer ? index.find((x) => normLine(x.song.song) === normLine(prefer)) : undefined
  const exact = Boolean(current.trim() && own?.n.includes(normLine(current)))
  const hits = exact ? [] : findLines(index, current, prefer, 4)
  // izabran red ide s cjelinom: s redom prije kad je prvi u stihu, do 4 reda ukupno; usred teksta samo red
  const after = rows.slice(li + 1).some((r) => r.trim())
  const first = !rows.slice(0, li).some((r) => r.trim())
  const room = Math.max(1, 4 - rows.filter((r, i) => i !== li && r.trim()).length)
  const unit = (h: LineHit): [number, number] => (after ? [h.at, h.at + 1] : unitOf(h.song.lines, h.at, first, room))

  const pickHit = (h: LineHit) => {
    const [a, b] = unit(h)
    const add = h.song.lines.slice(a, b)
    const r = [...rows]
    r.splice(li, 1, ...add)
    onPick(r.join('\n'), h.song, r.slice(0, li + add.length).join('\n').length)
  }

  const key = `${text}|${caret}`
  const open = show && songs && hidden !== key && hits.length > 0
  // Tab: prvi prijedlog; Esc: skloni do sljedeće izmjene
  useEffect(() => {
    keysRef.current = (e) => {
      if (!open) return
      if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault()
        pickHit(hits[0])
      } else if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setHidden(key)
      }
    }
  })

  const keep = (e: React.MouseEvent | React.PointerEvent) => e.preventDefault()

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="suggest"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
          className="mt-2 overflow-hidden rounded-xl border border-white/[0.08] bg-[#0f0e0c]/95"
          data-verse-suggest
        >
          {hits.map((h, i) => {
            const [a, b] = unit(h)
            const pre = h.song.lines.slice(a, h.at)
            const post = h.song.lines.slice(h.at + 1, b)
            return (
              <button
                key={`${h.song.song}-${h.at}`}
                type="button"
                onMouseDown={keep}
                onClick={() => pickHit(h)}
                className="flex w-full items-center gap-3 border-t border-white/[0.05] px-3.5 py-2.5 text-left transition-colors first:border-t-0 hover:bg-white/[0.05]"
              >
                <span className="min-w-0 flex-1 truncate text-[15px] text-white/85" style={{ fontFamily: 'var(--font-serif), serif' }}>
                  {pre.length > 0 && <span className="text-white/35">{pre.join(' / ')} / </span>}
                  {h.line}
                  {post.length > 0 && <span className="text-white/35"> / {post.join(' / ')}</span>}
                </span>
                <span className="flex max-w-[45%] shrink-0 items-center gap-2 text-[11px] text-white/45">
                  <SongThumb album={h.song.album} />
                  <span className="truncate">{h.song.song}</span>
                  {i === 0 && <kbd className="hidden rounded border border-white/10 px-1 text-[9.5px] text-white/35 md:inline">Tab</kbd>}
                </span>
              </button>
            )
          })}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
