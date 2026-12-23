import { useContext, useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Calm } from './motion'
import { KEEPERS } from '../content'

const ease = [0.22, 1, 0.36, 1] as const

export function Drawer({ open, onClose, onSwitch }: { open: 0 | 1 | null; onClose: () => void; onSwitch: () => void }) {
  const still = useContext(Calm)
  const box = useRef<HTMLDivElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (open === null) return
    close.current?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
      if (e.key !== 'Tab' || !box.current) return
      const f = [...box.current.querySelectorAll<HTMLElement>('button,a[href]')]
      const i = f.indexOf(document.activeElement as HTMLElement)
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus() }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open, onClose])

  const k = open === null ? null : KEEPERS[open]
  const other = open === null ? null : KEEPERS[open === 0 ? 1 : 0]
  const item = { hide: still ? { opacity: 0 } : { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: still ? 0.01 : 0.6, ease } } }
  return (
    <AnimatePresence>
      {k && other ? (
        <motion.div
          key="drawer"
          ref={box}
          role="dialog"
          aria-modal="true"
          aria-labelledby="drawer-title"
          className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex max-h-[62dvh] flex-col border-t border-white/25 bg-night/65 text-snow backdrop-blur-[12px] md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-[420px] md:border-t-0 md:border-l"
          initial={still ? { opacity: 0 } : { opacity: 0, x: 48 }}
          animate={{ opacity: 1, x: 0 }}
          exit={still ? { opacity: 0 } : { opacity: 0, x: 48 }}
          transition={{ duration: still ? 0.01 : 0.75, ease }}
        >
          <div className="flex items-center justify-between px-6 pt-5 md:px-9 md:pt-8">
            <p className="label">{k.no} // {k.gloss}</p>
            <button ref={close} type="button" onClick={onClose} className="label -mr-2 flex min-h-11 items-center gap-2 px-2 hover:underline hover:underline-offset-4">
              Close
              <svg width="11" height="11" viewBox="0 0 11 11" stroke="currentColor" strokeWidth="1.4" aria-hidden><path d="M1 1l9 9M10 1l-9 9" /></svg>
            </button>
          </div>
          <motion.div key={k.name} data-scrollable className="flex-1 overflow-y-auto overscroll-contain px-6 pt-3 pb-8 md:flex md:flex-col md:px-9 md:pb-9" initial="hide" animate="show" transition={{ staggerChildren: still ? 0 : 0.07, delayChildren: still ? 0 : 0.18 }}>
            <motion.div variants={item} className="flex items-end justify-between gap-4 md:mt-auto">
              <h2 id="drawer-title" className="font-display text-[40px] leading-none font-medium tracking-[-0.035em] md:text-[52px]">{k.name}</h2>
              <span aria-hidden className="font-brush text-[52px] leading-[0.9] text-lamp md:text-[84px]">{k.kanji}</span>
            </motion.div>
            <motion.p variants={item} className="mt-5 max-w-[38ch] text-[16px] leading-[1.6] text-snow/90">{k.summary}</motion.p>
            <motion.dl variants={item} className="mt-7">
              {k.facts.map(([a, b]) => (
                <div key={a} className="grid grid-cols-[116px_minmax(0,1fr)] gap-4 border-t border-white/20 py-3.5">
                  <dt className="label pt-0.5 text-snow/75">{a}</dt>
                  <dd className="text-[15px] leading-[1.5]">{b}</dd>
                </div>
              ))}
            </motion.dl>
            <motion.div variants={item} className="border-t border-white/20 pt-3">
              <button type="button" onClick={onSwitch} className="label -mx-2 flex min-h-11 items-center gap-3 px-2 hover:underline hover:underline-offset-4">
                Next: {other.name}
                <svg width="18" height="9" viewBox="0 0 18 9" stroke="currentColor" fill="none" strokeWidth="1.300" aria-hidden><path d="M0 4.500h16.500M13 1l3.500 3.500L13 8" /></svg>
              </button>
            </motion.div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
