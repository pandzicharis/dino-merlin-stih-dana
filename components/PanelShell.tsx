'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { BRAND } from '@/lib/brand'
import { lockScroll } from '@/lib/scroll-lock'
import { DrawerHeader } from './DrawerIcon'
import { SheetBackdrop, SheetLayer, SheetSlide, useSheetDrag, useSheetOpen } from './Sheet'

/**
 * Donji panel kao postavke (components/SettingsPanel.tsx) — Zbirka: isto zaglavlje, povlačenje, Escape i mirna stranica ispod.
 */
export function PanelShell({
  open,
  onClose,
  icon,
  title,
  eyebrow = 'Stih dana',
  action,
  onBack,
  view,
  children,
}: {
  open: boolean
  onClose: () => void
  icon: ReactNode
  title: string
  eyebrow?: string
  action?: ReactNode
  /** korak nazad unutar panela — strelica u zaglavlju, Escape ide nazad */
  onBack?: () => void
  /** promjena prikaza vrati skrol na vrh */
  view?: string
  children: ReactNode
}) {
  useSheetOpen(open)
  const sheetDrag = useSheetDrag(onClose, open)

  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open) return lockScroll()
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (onBack ?? onClose)()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose, onBack])

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [view])

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open && (
        <SheetLayer className="fixed inset-0 z-[100] flex items-end justify-center wide:items-center">
          <SheetBackdrop onClose={onClose} />
          <SheetSlide>
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={title}
              className="os-sheet relative flex max-h-[88dvh] w-full wide:max-w-[440px] flex-col overflow-hidden rounded-t-[30px] border border-b-0 border-white/10 wide:border-b wide:rounded-[30px]"
              {...sheetDrag}
              style={{
                ...sheetDrag.style,
                background: `radial-gradient(120% 60% at 50% 0%, ${BRAND.gold}1a 0%, transparent 60%), linear-gradient(180deg, #121010 0%, #0a0909 100%)`,
              }}
            >
              <DrawerHeader icon={icon} eyebrow={eyebrow} title={title} onClose={onClose} action={action} back={onBack} />
              <div ref={scroller} className="overflow-y-auto overscroll-contain px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
            </motion.div>
          </SheetSlide>
        </SheetLayer>
      )}
    </AnimatePresence>,
    document.body,
  )
}
