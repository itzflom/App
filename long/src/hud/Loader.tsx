import { motion } from 'framer-motion'

/** A moon that fills as the scene is generated. */
export function Loader({ k, note }: { k: number; note: string }) {
  return (
    <motion.div exit={{ opacity: 0 }} transition={{ duration: 1.1, ease: 'easeInOut' }} className="absolute inset-0 z-30 grid place-items-center bg-[#dfe3dc] text-[#1a2830]" role="status">
      <div className="flex flex-col items-center gap-6">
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
        <p className="label w-[26ch] text-center">{note}</p>
      </div>
    </motion.div>
  )
}
