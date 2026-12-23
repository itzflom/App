/** Moon, ridge beam, and a curl of tail: drawn on a 32 unit grid. */
export function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" aria-hidden>
      <path d="M27.6 20.2A12.4 12.4 0 1 1 28 13.4" />
      <path d="M3.4 17.6c5.2-.6 9-3.2 12.6-8.1 3.6 4.900 7.400 7.500 12.600 8.100" />
      <path d="M16 13.800a5.200 5.200 0 1 1-5.200 5.200 3.300 3.300 0 1 1 5.600 2.400" />
    </svg>
  )
}

export function Logo({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Lóng, back to the start" className="pointer-events-auto -m-2 flex min-h-11 items-center gap-3 p-2">
      <Mark />
      <span className="font-display text-[17px] font-semibold tracking-[-0.01em]">Lóng</span>
    </button>
  )
}
