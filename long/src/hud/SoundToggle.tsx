const DUR = [0.8, 1.1, 0.9, 1.3, 1]

export function SoundToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onToggle} className="label pointer-events-auto -m-2 flex min-h-11 items-center gap-3 p-2">
      <span aria-hidden data-on={on} className="bars flex h-3 items-center gap-[3px]">
        {DUR.map((d, i) => (
          <i key={i} className="block h-full w-[1.5px] origin-center scale-y-25 bg-current" style={{ '--d': `${d}s`, animationDelay: `${i * -0.17}s` } as React.CSSProperties} />
        ))}
      </span>
      <span className="tabular-nums">Sound: {on ? 'On' : 'Off'}</span>
    </button>
  )
}
