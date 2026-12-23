import { forwardRef, useImperativeHandle, useRef } from 'react'
import type { Anchor, Frame } from '../scene/engine'
import type { Counts } from '../content'
import { KEEPERS } from '../content'

/** `tall` replaces `dy` on upright screens, where the usual spot has something bright behind it. */
interface Spec { id: Anchor; dx: number; dy: number; tall?: number; text: string; sub?: string; node?: 0 | 1; pet?: boolean }

const specs = (c: Counts | null): Spec[] => [
  { id: 'roof', dx: 92, dy: -58, text: 'Xieshan roof', sub: c ? `${c.tiles.toLocaleString('en')} tiles` : '' },
  { id: 'lantern', dx: 104, dy: 62, tall: 120, text: 'Paper lanterns', sub: c ? `${c.lanterns} lit at dusk` : '' },
  { id: 'tree', dx: -70, dy: -84, text: 'Winter plum', sub: c ? `${c.blossoms.toLocaleString('en')} blossoms` : '' },
  { id: 'ice', dx: 96, dy: -66, text: 'Frozen breath', sub: 'ior 1.31' },
  { id: 'node0', dx: -52, dy: -64, text: `01 // ${KEEPERS[0].name}`, sub: KEEPERS[0].gloss, node: 0 },
  { id: 'node1', dx: 52, dy: -64, text: `02 // ${KEEPERS[1].name}`, sub: KEEPERS[1].gloss, node: 1 },
  { id: 'dragon', dx: 104, dy: -46, tall: 78, text: 'Say hello', sub: 'It has no teeth', pet: true },
]

export interface AnnotationsHandle { update(f: Frame): void }

/** Labels pinned to 3D points. Positions are written straight to the DOM each frame. */
export const Annotations = forwardRef<AnnotationsHandle, { counts: Counts | null; onPick: (i: 0 | 1, from: HTMLElement) => void; onHover: (i: number | null) => void; onPet: () => void }>(
  function Annotations({ counts, onPick, onHover, onPet }, ref) {
    const list = specs(counts)
    const els = useRef<Record<string, HTMLElement | null>>({})
    const lines = useRef<Record<string, SVGGElement | null>>({})
    useImperativeHandle(ref, () => ({
      update(f) {
        const k = f.w < 640 ? 0.55 : 1
        for (const s of list) {
          const a = f.anchors[s.id]
          const el = els.current[s.id]
          const g = lines.current[s.id]
          if (!el || !g) continue
          const on = a.a > 0.02
          el.style.opacity = g.style.opacity = String(a.a)
          el.style.visibility = on ? 'visible' : 'hidden'
          if (!on) continue
          const flip = s.dx < 0
          const w = el.offsetWidth
          let ex = a.x + s.dx * k
          const dy = s.tall && f.w / f.h < 0.9 ? s.tall : s.dy * k
          // clear of the caption, which is taller in the last scene
          const ey = Math.min(f.h - (s.pet ? 226 : 196), Math.max(84, a.y + dy))
          ex = flip ? Math.max(ex, w + 16) : Math.min(ex, f.w - w - 16)
          el.style.transform = `translate(${(flip ? ex - w : ex).toFixed(1)}px, ${ey.toFixed(1)}px) translateY(-50%)`
          const elbow = ex + (flip ? 26 : -26) * k
          const [c, p] = g.children as unknown as [SVGCircleElement, SVGPolylineElement]
          c.setAttribute('transform', `translate(${a.x.toFixed(1)} ${a.y.toFixed(1)})`)
          // squeezed against the edge the label can sit right over its point: then drop a plain vertical
          const x0 = flip ? ex - w : ex
          if (a.x > x0 - 8 && a.x < x0 + w + 8) {
            const y = a.y > ey ? ey + el.offsetHeight / 2 : ey - el.offsetHeight / 2
            p.setAttribute('points', `${a.x.toFixed(1)},${a.y.toFixed(1)} ${a.x.toFixed(1)},${y.toFixed(1)}`)
          } else p.setAttribute('points', `${a.x.toFixed(1)},${a.y.toFixed(1)} ${elbow.toFixed(1)},${ey.toFixed(1)} ${(ex + (flip ? 6 : -6)).toFixed(1)},${ey.toFixed(1)}`)
        }
      },
    }))
    return (
      <>
        <svg aria-hidden className="absolute inset-0 size-full">
          {list.map((s) => (
            <g key={s.id} ref={(e) => { lines.current[s.id] = e }} style={{ opacity: 0 }} stroke="currentColor" fill="none" strokeWidth="1">
              <circle r="3" fill="currentColor" stroke="none" />
              <polyline opacity="0.7" />
            </g>
          ))}
        </svg>
        {list.map((s) => {
          const set = (e: HTMLElement | null) => { els.current[s.id] = e }
          const inner = (
            <>
              <span className="block">{s.text}</span>
              {s.sub ? <span className="block opacity-70">{s.sub}</span> : null}
            </>
          )
          const base = `label absolute top-0 left-0 whitespace-nowrap ${s.dx < 0 ? 'text-right' : 'text-left'}`
          return s.node !== undefined || s.pet ? (
            <button
              key={s.id}
              ref={set}
              type="button"
              style={{ opacity: 0, visibility: 'hidden' }}
              className={`${base} pointer-events-auto min-h-11 px-1 hover:underline hover:underline-offset-4`}
              onClick={(e) => (s.pet ? onPet() : onPick(s.node!, e.currentTarget))}
              onPointerEnter={() => s.node !== undefined && onHover(s.node)}
              onPointerLeave={() => s.node !== undefined && onHover(null)}
            >
              {inner}
            </button>
          ) : (
            <p key={s.id} ref={set} style={{ opacity: 0, visibility: 'hidden' }} className={`${base} px-1`}>
              {inner}
            </p>
          )
        })}
      </>
    )
  },
)
