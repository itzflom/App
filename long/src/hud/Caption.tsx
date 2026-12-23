import { useContext } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Calm } from './motion'
import { CAPTIONS, DISCLAIMER, SOCIALS, type Counts } from '../content'

const ease = [0.22, 1, 0.36, 1] as const

export function Caption({ act, counts, hidden }: { act: number; counts: Counts | null; hidden: boolean }) {
  const still = useContext(Calm)
  const c = CAPTIONS[act]
  const end = act === CAPTIONS.length - 1
  return (
    <AnimatePresence mode="wait">
      {hidden ? null : (
        <motion.section
          key={act}
          aria-live="polite"
          className="relative max-w-[24rem]"
          initial="hide"
          animate="show"
          exit={{ opacity: 0, transition: { duration: still ? 0.01 : 0.25 } }}
          transition={{ staggerChildren: still ? 0 : 0.06 }}
        >
          {end ? <Etymology still={still} /> : null}
          <h2 className={`font-display font-medium tracking-[-0.03em] text-balance ${end ? 'text-[44px] leading-[0.95] md:text-[64px]' : 'text-[26px] leading-[1.08] md:text-[32px]'}`}>
            {c.title.split(' ').map((w, i) => (
              <span key={i}>
                <span className="-mb-[0.18em] inline-block overflow-hidden pb-[0.18em] align-bottom">
                  <motion.span className="inline-block" variants={{ hide: still ? { opacity: 0 } : { y: '110%' }, show: { y: 0, opacity: 1, transition: { duration: still ? 0.01 : 0.8, ease } } }}>
                    {w}
                  </motion.span>
                </span>{' '}
              </span>
            ))}
          </h2>
          <motion.p variants={{ hide: { opacity: 0 }, show: { opacity: 1, transition: { duration: still ? 0.01 : 0.9 } } }} className="mt-3 text-[15px] leading-[1.55] text-pretty">
            {c.body(counts)}
          </motion.p>
          {end ? (
            <motion.footer variants={{ hide: { opacity: 0 }, show: { opacity: 1, transition: { duration: still ? 0.01 : 0.9 } } }} className="mt-3">
              <ul className="label -mx-2 flex flex-wrap">
                {SOCIALS.map((s) => (
                  <li key={s.label}>
                    <a href={s.href} target="_blank" rel="noreferrer" className="pointer-events-auto flex min-h-11 items-center px-2 hover:underline hover:underline-offset-4">{s.label}</a>
                  </li>
                ))}
              </ul>
              <p className="text-[13px] opacity-80">{DISCLAIMER}</p>
            </motion.footer>
          ) : null}
        </motion.section>
      )}
    </AnimatePresence>
  )
}

/** 月 moon and 龍 dragon slide together into 朧. On short screens it happens beside the title. */
function Etymology({ still }: { still: boolean }) {
  const d = still ? 0.01 : 1.1
  const at = still ? 0 : 1.3
  return (
    <div className="relative mb-4 h-[76px] short:absolute short:-top-1 short:left-[116px] short:mb-0 short:origin-top-left short:scale-[.66]" role="img" aria-label="朧, lóng: hazy moonlight. The character is moon plus dragon, and it sounds like 龍, dragon.">
      <div aria-hidden className="font-brush absolute inset-0 text-[68px] leading-none text-lamp">
        {['月', '龍'].map((g, i) => (
          <motion.span key={g} className="absolute top-0" style={{ left: i * 84 }} initial={{ opacity: 0 }} animate={still ? { opacity: 0 } : { opacity: [0, 1, 1, 0], x: [0, 0, i ? -46 : 16, i ? -62 : 22] }} transition={{ duration: 2.3, times: [0, 0.25, 0.75, 1], ease: 'easeInOut' }}>
            {g}
          </motion.span>
        ))}
        <motion.span className="absolute top-0 left-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: d, delay: at + (still ? 0 : 0.55) }}>朧</motion.span>
      </div>
      <motion.p aria-hidden className="label absolute top-4 left-[88px] whitespace-nowrap short:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: d, delay: at + (still ? 0 : 1) }}>
        Moon + dragon
        <br />
        Hazy moonlight
      </motion.p>
    </div>
  )
}
