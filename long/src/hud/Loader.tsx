import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { MOTION } from '../content'

/** A moon that fills as the scene is generated. If the device asks for less motion, it ends on a question. */
export function Loader({ k, note, ask, onPick }: { k: number; note: string; ask: boolean; onPick: (calm: boolean) => void }) {
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (ask) first.current?.focus({ preventScroll: true }) }, [ask])
  return (
    <motion.div data-loader exit={{ opacity: 0 }} transition={{ duration: 1.1, ease: 'easeInOut' }} className="absolute inset-0 z-30 grid place-items-center bg-[#dfe3dc] text-[#1a2830]">
      <div className="flex flex-col items-center gap-6 px-6">
        <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden>
          <defs>
            <mask id="phase">
              <rect width="64" height="64" fill="#fff" />
              <circle cx={32 + k * 62} cy="32" r="30" fill="#000" style={{ transition: 'cx .5s ease-out' }} />
            </mask>
          </defs>
          <circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" strokeOpacity=".3" />
          <circle cx="32" cy="32" r="29" fill="currentColor" mask="url(#phase)" />
        </svg>
        <AnimatePresence mode="wait" initial={false}>
          {ask ? (
            <motion.div key="ask" role="group" aria-labelledby="motion-q" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }} className="flex max-w-[22rem] flex-col items-center text-center">
              <h2 id="motion-q" className="font-display text-[26px] leading-[1.12] font-medium tracking-[-0.03em] text-balance">{MOTION.title}</h2>
              <p className="mt-3 text-[15px] leading-[1.55] text-pretty">{MOTION.body}</p>
              <div className="mt-6 flex w-full flex-col gap-2.5">
                <button ref={first} type="button" onClick={() => onPick(false)} className="label min-h-12 bg-[#1a2830] px-5 text-[#eef1f7] transition-opacity duration-200 hover:opacity-85">{MOTION.fly}</button>
                <button type="button" onClick={() => onPick(true)} className="label min-h-12 border border-current/35 px-5 transition-colors duration-200 hover:border-current">{MOTION.cut}</button>
              </div>
            </motion.div>
          ) : (
            <motion.p key="note" role="status" exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="label w-[26ch] text-center">{note}</motion.p>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}
