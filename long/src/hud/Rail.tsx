import type { Ref } from 'react'
import { WAYPOINTS } from '../scene/choreography'

/** Waypoint breadcrumb with a progress hairline. The engine moves the marker directly. */
export function Rail({ act, onGo, fill, dot, dash }: { act: number; onGo: (i: number) => void; fill: Ref<HTMLDivElement>; dot: Ref<HTMLSpanElement>; dash: Ref<HTMLDivElement> }) {
  return (
    <nav aria-label="Waypoints" className="pointer-events-auto">
      <div className="relative h-2.5" aria-hidden>
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-current opacity-25" />
        <div ref={fill} className="absolute top-1/2 left-0 h-[1.5px] w-full origin-left -translate-y-1/2 overflow-hidden" style={{ clipPath: 'inset(0 100% 0 0)' }}>
          <div ref={dash} data-run="false" className="dashes size-full" />
        </div>
        <span ref={dot} className="absolute top-1/2 left-0 size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-current" />
      </div>
      <ol className="relative mt-1 h-11">
        {WAYPOINTS.map((w, i) => {
          const last = i === WAYPOINTS.length - 1
          return (
            <li key={w.id} className="absolute top-0" style={last ? { right: 0 } : { left: `${w.at * 100}%` }}>
              <button
                type="button"
                onClick={() => onGo(i)}
                aria-current={act === i ? 'step' : undefined}
                className={`label -ml-2 flex min-h-11 items-start gap-2 px-2 pt-1.5 transition-opacity duration-300 hover:opacity-100 ${i === 0 ? '' : last ? '-mr-2 ml-0' : '-translate-x-1/2'} ${act === i ? 'opacity-100' : 'opacity-60'}`}
              >
                <span className="tabular-nums">{String(i).padStart(2, '0')}</span>
                <span className={act === i ? '' : 'max-md:sr-only'}>{w.label}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
