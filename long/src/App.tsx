import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import gsap from 'gsap'
import { Engine, type Frame } from './scene/engine'
import { Sound } from './audio/sound'
import { Logo } from './hud/Logo'
import { SoundToggle } from './hud/SoundToggle'
import { Rail } from './hud/Rail'
import { Annotations, type AnnotationsHandle } from './hud/Annotations'
import { Drawer } from './hud/Drawer'
import { Caption } from './hud/Caption'
import { Loader } from './hud/Loader'
import { Fallback } from './hud/Fallback'
import { asksForLess, Calm, saveCalm, savedCalm } from './hud/motion'
import type { Counts } from './content'

const debug = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug')

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<Engine | null>(null)
  const sound = useRef<Sound | null>(null)
  const notes = useRef<AnnotationsHandle>(null)
  const fill = useRef<HTMLDivElement>(null)
  const dot = useRef<HTMLSpanElement>(null)
  const dash = useRef<HTMLDivElement>(null)
  const hud = useRef<HTMLDivElement>(null)
  const stat = useRef<HTMLPreElement>(null)
  const from = useRef<HTMLElement | null>(null)
  const [failed, setFailed] = useState<false | 'webgl' | 'load'>(false)
  const [less] = useState(asksForLess)
  const [calm, setCalm] = useState(() => less && (savedCalm() ?? true))
  const [ask, setAsk] = useState(false)
  const [load, setLoad] = useState<{ k: number; note: string } | null>({ k: 0, note: 'Surveying the ridge' })
  const [counts, setCounts] = useState<Counts | null>(null)
  const [act, setAct] = useState(0)
  const [open, setOpen] = useState<0 | 1 | null>(null)
  const [audio, setAudio] = useState(false)

  const pick = useCallback((i: 0 | 1, el?: HTMLElement) => {
    from.current = el ?? null
    setOpen(i)
    engine.current?.focus(i)
  }, [])
  const close = useCallback(() => {
    setOpen(null)
    engine.current?.focus(null)
    const el = from.current
    from.current = null
    if (el) setTimeout(() => el.focus({ preventScroll: true }), 700)
  }, [])

  const move = useCallback((c: boolean) => {
    saveCalm(c)
    setCalm(c)
    engine.current?.calm(c)
    setAsk(false)
    setLoad(null)
  }, [])
  useEffect(() => { document.documentElement.toggleAttribute('data-calm', calm) }, [calm])

  useEffect(() => {
    if (!canvas.current) return
    const reduced = asksForLess() && (savedCalm() ?? true)
    const s = (sound.current = new Sound())
    let last = -1
    let e: Engine
    const root = document.documentElement
    try {
      e = new Engine(
        canvas.current,
        {
          progress: (k, note) => setLoad({ k, note }),
          ready: (c) => {
            setCounts(c)
            if (asksForLess() && savedCalm() === null) setAsk(true)
            else setTimeout(() => setLoad(null), 350)
          },
          act: setAct,
          hover: () => {},
          chime: (k, n) => s.chime(k, n),
          pick: (i) => pick(i as 0 | 1),
          lost: () => setFailed('webgl'),
          frame: (f: Frame) => {
            root.style.setProperty('--ink', f.ink)
            const pc = f.p * 100
            if (fill.current) fill.current.style.clipPath = `inset(0 ${(100 - pc).toFixed(2)}% 0 0)`
            if (dot.current) dot.current.style.left = `${pc.toFixed(2)}%`
            if (dash.current) dash.current.dataset.run = String(Math.abs(f.p - last) > 0.00015)
            last = f.p
            notes.current?.update(f)
            if (stat.current) stat.current.textContent = `p ${f.p.toFixed(3)}\ndraw calls ${e.stats.calls}\ntriangles ${(e.stats.tris / 1000).toFixed(0)}k\nfps ${e.stats.fps.toFixed(0)}`
          },
        },
        reduced,
      )
    } catch (err) {
      console.warn('WebGL could not start', err)
      setFailed('webgl')
      return
    }
    engine.current = e
    if (debug) {
      gsap.ticker.lagSmoothing(0)
      ;(window as unknown as { scene: Engine }).scene = e
    }
    e.build().catch((err: Error) => {
      if (err.message === 'disposed') return
      console.error(err)
      setFailed('load')
    })
    return () => { e.dispose(); engine.current = null }
  }, [pick])

  if (failed) return <Fallback why={failed} />
  return (
    <Calm value={calm}>
    <main className="relative h-dvh w-screen touch-none overflow-hidden select-none">
      <h1 className="sr-only">Lóng: old houses, kept lit</h1>
      <canvas ref={canvas} className="absolute inset-0 size-full" aria-label="A scroll-driven 3D walk: a snowy ridge, an old timber house, frozen crystals, two lit ice floes on a lake, and a friendly dragon under the moon." role="img" />
      <div ref={hud} inert={load !== null} className="pointer-events-none absolute inset-0 z-10 text-ink">
        <Annotations ref={notes} counts={counts} onPick={pick} onHover={(i) => engine.current?.setPointerOn(i)} onPet={() => engine.current?.pet()} />
        <div inert={open !== null} className="absolute inset-0 flex flex-col justify-between px-5 pt-[max(20px,env(safe-area-inset-top))] pb-[max(10px,env(safe-area-inset-bottom))] md:px-9 md:pt-7 md:pb-4">
          <header className="flex items-start justify-between">
            <Logo onClick={() => engine.current?.goTo(0)} />
            <div className={`flex gap-5 transition-[opacity,visibility] duration-300 ${open !== null ? 'invisible opacity-0' : ''}`}>
              {less ? (
                <button type="button" aria-pressed={!calm} onClick={() => move(!calm)} className="label pointer-events-auto -m-2 min-h-11 p-2">Motion: {calm ? 'Off' : 'On'}</button>
              ) : null}
              <SoundToggle on={audio} onToggle={() => { const n = !audio; setAudio(n); void sound.current?.toggle(n) }} />
            </div>
          </header>
          <div className="flex flex-col gap-5 md:gap-6">
            <Caption act={act} counts={counts} hidden={open !== null || load !== null} />
            <Rail act={act} onGo={(i) => engine.current?.goTo(i)} fill={fill} dot={dot} dash={dash} />
          </div>
        </div>
        <Drawer open={open} onClose={close} onSwitch={() => pick(open === 0 ? 1 : 0, from.current ?? undefined)} />
      </div>
      <AnimatePresence>{load ? <Loader key="load" {...load} ask={ask} onPick={move} /> : null}</AnimatePresence>
      {debug ? <pre ref={stat} className="pointer-events-none absolute top-20 left-5 z-40 bg-black/50 p-2 font-mono text-[11px] text-white" /> : null}
    </main>
    </Calm>
  )
}
