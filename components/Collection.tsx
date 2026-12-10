'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { haptic } from '@/lib/haptic'
import { useShelves } from '@/lib/collection'
import { NavItem } from './NavBar'

const load = () => import('./CollectionPanel')
const CollectionPanel = dynamic(load, { ssr: false })

/**
 * Zbirka albuma — karte stihova koji su stigli, po albumima; broj pjesama u
 * zbirci na dugmetu. `nav`: stavka u donjoj traci na telefonu; inače dugme u zaglavlju.
 */
export function CollectionButton({ nav = false }: { nav?: boolean }) {
  const [open, setOpen] = useState(false)
  const [used, setUsed] = useState(false)
  const { have } = useShelves()
  useEffect(() => {
    const t = setTimeout(load, 4000)
    return () => clearTimeout(t)
  }, [])

  const press = () => {
    haptic(8)
    setUsed(true)
    setOpen(true)
  }
  return (
    <>
      {nav ? (
        <NavItem icon={<AlbumsIcon size={20} />} label="Zbirka" badge={have} onPointerEnter={load} onTouchStart={load} onClick={press} aria-label={`Zbirka (${have})`} />
      ) : (
        <button onPointerEnter={load} onTouchStart={load} onClick={press} aria-label={`Zbirka (${have})`} title="Zbirka" className={have ? 'hdr-btn gap-1.5 pl-2.5 pr-3' : 'hdr-btn w-[34px]'}>
          <AlbumsIcon size={16} />
          {/* broj pjesama u zbirci — kao kod plejera */}
          {have > 0 && <span className="tabular text-[12px] font-semibold leading-none">{have}</span>}
        </button>
      )}
      {used && <CollectionPanel open={open} onClose={() => setOpen(false)} />}
    </>
  )
}

/** Četiri omota — mreža albuma. */
export function AlbumsIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.6" />
    </svg>
  )
}
