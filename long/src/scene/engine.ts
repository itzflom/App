import * as THREE from 'three'
import gsap from 'gsap'
import { U } from './shading'
import { Palette } from './palette'
import { makeMist, makeMountains, makeSky, makeSnow, MOON } from './sky'
import { makePines, makeTerrain, LAKE_Y } from './terrain'
import { BAKE } from './parts'
import { buildHouse } from './house'
import { makeTree } from './tree'
import { makeCrystals } from './crystals'
import { Lake } from './lake'
import { makeVentures, NODES } from './ventures'
import { Dragon } from './dragon/dragon'
import { loadAssets } from './assets'
import { Post } from './post'
import { actAt, pace, pose, unpace, WAYPOINTS } from './choreography'
import { clamp, smooth } from './noise'

export type Anchor = 'roof' | 'lantern' | 'tree' | 'ice' | 'node0' | 'node1' | 'dragon'
export interface AnchorState { x: number; y: number; a: number }
export interface Frame {
  p: number
  ink: string
  anchors: Record<Anchor, AnchorState>
  w: number
  h: number
}
export interface EngineEvents {
  progress(k: number, note: string): void
  ready(counts: { timbers: number; tiles: number; lanterns: number; blossoms: number }): void
  act(i: number): void
  frame(f: Frame): void
  hover(what: 'house' | 'node0' | 'node1' | 'dragon' | null): void
  chime(kind: 'waypoint' | 'shard' | 'dragon', n: number): void
  pick(node: number): void
  lost(): void
}

const breathe = () => new Promise<void>((r) => setTimeout(r, 0))

/** What the light box in makeEnvironment adds to level snow. Measured, so the snow on the lake matches the snow around it. */
const BOX = new THREE.Color(0.74, 0.78, 0.82)

export class Engine {
  gl: THREE.WebGLRenderer
  scene = new THREE.Scene()
  cam = new THREE.PerspectiveCamera(38, 1, 0.1, 900)
  stats = { calls: 0, tris: 0, fps: 60 }
  private pal = new Palette()
  private fog = new THREE.FogExp2('#dfe3dc', 0.01)
  private post!: Post
  private lake!: Lake
  private dragon!: Dragon
  private crystals!: ReturnType<typeof makeCrystals>
  private ventures!: ReturnType<typeof makeVentures>
  private house!: ReturnType<typeof buildHouse>
  private tree!: ReturnType<typeof makeTree>
  private pines!: ReturnType<typeof makePines>
  private mountains!: ReturnType<typeof makeMountains>
  private mist!: ReturnType<typeof makeMist>
  private snow!: ReturnType<typeof makeSnow>
  private face = new THREE.PointLight('#ffe0bd', 0, 60, 1.6)
  private raf = 0
  private alive = true
  private last = 0
  private time = 0
  // Scroll state. `s.p` is the position along the path and GSAP moves it.
  private home = 0
  private to = 0
  private way = 1
  private flight: gsap.core.Tween | null = null
  private idle: gsap.core.Tween | null = null
  /** Pixels scrolled since the last flight, and extra speed asked for during one. */
  private pull = 0
  private push = 0
  private rate = 1
  /** Progress per second, for handing a scroll over to a flight without a jerk. */
  private speed = 0
  private lastP = 0
  private lock = 0
  /** After landing, the last of a trackpad's momentum should not start the next flight. */
  private tail = false
  private wheelAt = 0
  private spent = false
  private s = { p: 0, focus: 0, burst: 0, veil: 0 }
  private prevP = 0
  private vel = 0
  private act = -1
  private focusNode = 0
  private mouse = new THREE.Vector2()
  private par = new THREE.Vector2()
  private hover: Parameters<EngineEvents['hover']>[0] = null
  private ray = new THREE.Raycaster()
  private pointer = new THREE.Vector2(9, 9)
  private houseHit = new THREE.Mesh(new THREE.BoxGeometry(17, 12, 14), new THREE.MeshBasicMaterial())
  private still: boolean
  private dpr = 1
  private slow = 0
  private tried: { fps: number; act: number; dpr: number } | null = null
  private misses = 0
  private low: boolean
  private shadowKey = ''
  private ready = false
  private eye = new THREE.Vector3()
  private tgt = new THREE.Vector3()
  private anchors: Record<Anchor, AnchorState> = {
    roof: { x: 0, y: 0, a: 0 }, lantern: { x: 0, y: 0, a: 0 }, tree: { x: 0, y: 0, a: 0 }, ice: { x: 0, y: 0, a: 0 },
    node0: { x: 0, y: 0, a: 0 }, node1: { x: 0, y: 0, a: 0 }, dragon: { x: 0, y: 0, a: 0 },
  }

  constructor(private canvas: HTMLCanvasElement, private on: EngineEvents, reduced: boolean) {
    this.still = reduced
    // A slow frame should pause a flight for a moment, never skip part of it.
    gsap.ticker.lagSmoothing(180, 34)
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false })
    this.gl.toneMapping = THREE.NoToneMapping
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace
    this.gl.shadowMap.enabled = true
    this.gl.shadowMap.type = THREE.PCFShadowMap
    this.gl.shadowMap.autoUpdate = false
    this.gl.transmissionResolutionScale = matchMedia('(pointer: coarse)').matches ? 0.6 : 0.9
    this.gl.info.autoReset = false
    this.low = matchMedia('(pointer: coarse)').matches || innerWidth < 700
    this.scene.fog = this.fog
    this.houseHit.position.set(0, 5.5, 0)
    this.houseHit.updateMatrixWorld()
    this.resize()
  }

  async build() {
    const say = async (k: number, note: string) => {
      this.on.progress(k, note)
      await breathe()
      if (!this.alive) throw new Error('disposed')
    }
    const { scene } = this
    const loading = loadAssets(Math.min(8, this.gl.capabilities.getMaxAnisotropy()))
    loading.catch(() => {})
    await say(0.04, 'Surveying the ridge')
    this.post = new Post(this.gl, this.low ? 2 : 4)
    scene.add(makeSky(), this.pal.hemi, this.pal.key, this.pal.key.target)
    await say(0.12, 'Unpacking the sculpture')
    const assets = await loading
    BAKE.tLit.value = assets.houseLight
    this.mountains = makeMountains(assets.ranges)
    scene.add(this.mountains.group)
    await say(0.22, 'Raising the ground')
    scene.add(makeTerrain(assets.snowLight))
    await say(0.34, 'Planting pines')
    this.pines = makePines(assets.pines)
    this.mist = makeMist(this.low ? 26 : 42)
    this.snow = makeSnow(this.low ? 1400 : 3600)
    scene.add(this.pines, this.mist, this.snow)
    await say(0.42, 'Cutting timber')
    this.house = buildHouse()
    scene.add(this.house.group)
    await say(0.6, 'Grafting the plum tree')
    this.tree = makeTree()
    this.tree.group.position.set(-11.6, 0.1, 8.6)
    this.tree.group.rotation.y = 0.35
    scene.add(this.tree.group)
    await say(0.68, 'Freezing breath')
    this.crystals = makeCrystals(this.low ? 54 : 84, this.tree.blossomGeometry)
    this.lake = new Lake(this.low ? 512 : 1024)
    this.ventures = makeVentures(this.house.lanternGeometry())
    scene.add(this.crystals.group, this.lake.mesh, this.ventures.group)
    await say(0.78, 'Waking the dragon')
    this.dragon = new Dragon(assets, this.low)
    scene.add(this.dragon.group)

    // lights
    const k = this.pal.key
    k.castShadow = true
    k.shadow.mapSize.set(this.low ? 1024 : 2048, this.low ? 1024 : 2048)
    Object.assign(k.shadow.camera, { left: -17, right: 17, top: 17, bottom: -13, near: 1, far: 90 })
    k.shadow.bias = -0.0006
    k.shadow.normalBias = 0.035
    k.shadow.radius = 3
    scene.add(this.face)
    await say(0.86, 'Waking the dragon')
    this.makeEnvironment()
    this.resize()
    this.bind()
    this.apply(0)
    // Visit every scene once behind the loader, so nothing has to compile or upload in the middle of a flight.
    const stops = [0.09, 0.14, 0.3, 0.355, 0.44, 0.52, 0.6, 0.64, 0.745, 0.88, 0.96, 1, 0]
    for (const [i, p] of stops.entries()) {
      await say(0.9 + (0.09 * i) / stops.length, i < 4 ? 'Lighting lanterns' : i < 8 ? 'Polishing the ice' : 'Hanging the moon')
      this.jump(p)
      if (p === 1) this.dragon.mood.puff = 0.5
      this.render(0.016)
    }
    this.on.progress(1, 'Ready')
    this.ready = true
    this.on.ready({ ...this.house.counts, blossoms: this.tree.tips })
    this.loop(performance.now())
  }

  /** A little light-box scene, prefiltered, in place of an HDRI. */
  private makeEnvironment() {
    const s = new THREE.Scene()
    s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; void main(){ vec3 n=normalize(d); float h=n.y; vec3 c=mix(vec3(.10,.13,.16),vec3(.46,.55,.62),smoothstep(-.3,.25,h)); c=mix(c,vec3(.07,.10,.14),smoothstep(.2,.95,h)); c+=vec3(.9,.80,.68)*exp(-pow((h-.04)*7.,2.))*.4*(.6+.4*n.z); gl_FragColor=vec4(c,1.); }`,
    })))
    const box = (x: number, y: number, z: number, w: number, h: number, c: string, i: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }))
      m.position.set(x, y, z)
      m.lookAt(0, 0, 0)
      s.add(m)
    }
    box(-18, 16, 8, 9, 22, '#ffffff', 7)
    box(20, 10, -10, 5, 26, '#d6e4ee', 6)
    box(4, 26, 4, 22, 5, '#ffffff', 5)
    box(-6, 3, -26, 34, 2.2, '#ffd9b4', 4)
    box(10, -4, 24, 26, 2, '#c4d8e4', 2.5)
    const g = new THREE.PMREMGenerator(this.gl)
    this.scene.environment = g.fromScene(s, 0.012).texture
    g.dispose()
  }

  // ---------- input ----------
  private off: (() => void)[] = []
  private listen<T extends EventTarget>(t: T, e: string, f: (ev: never) => void, o?: AddEventListenerOptions) {
    t.addEventListener(e, f as EventListener, o)
    this.off.push(() => t.removeEventListener(e, f as EventListener, o))
  }
  private bind() {
    const inUi = (e: Event) => (e.target as Element | null)?.closest?.('[data-scrollable]')
    this.listen(window, 'resize', () => this.resize())
    this.listen(window, 'wheel', (e: WheelEvent) => {
      if (inUi(e)) return
      e.preventDefault()
      const d = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1)
      const now = performance.now()
      if (now - this.wheelAt > 120 || Math.abs(d) >= 30) this.tail = this.spent = false
      this.wheelAt = now
      if (!this.tail) this.scroll(clamp(d, -160, 160), false)
    }, { passive: false })
    let ty = 0
    this.listen(window, 'touchstart', (e: TouchEvent) => { ty = e.touches[0].clientY; this.pull = 0; this.spent = false }, { passive: true })
    this.listen(window, 'touchmove', (e: TouchEvent) => {
      if (inUi(e)) return
      e.preventDefault()
      const y = e.touches[0].clientY
      this.scroll(ty - y, true)
      ty = y
    }, { passive: false })
    for (const up of ['touchend', 'touchcancel']) this.listen(window, up, () => this.drop())
    this.listen(window, 'keydown', (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input,textarea,[role=dialog]')) return
      const k = e.key
      if (k === ' ' && (e.target as Element).closest?.('button,a')) return
      const dir = k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey) ? 1 : k === 'ArrowUp' || k === 'PageUp' || k === ' ' ? -1 : 0
      if (dir) this.step(dir)
      else if (k === 'Home') this.goTo(0)
      else if (k === 'End') this.goTo(WAYPOINTS.length - 1)
      else return
      e.preventDefault()
    })
    this.listen(window, 'pointermove', (e: PointerEvent) => {
      this.pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
      if (e.pointerType === 'mouse') this.mouse.copy(this.pointer)
      if (e.target !== this.canvas) this.pointer.set(9, 9)
    }, { passive: true })
    let dx = 0, dy = 0
    this.listen(this.canvas, 'pointerdown', (e: PointerEvent) => { dx = e.clientX; dy = e.clientY })
    this.listen(this.canvas, 'click', (e: MouseEvent) => {
      if (Math.hypot(e.clientX - dx, e.clientY - dy) > 8) return
      this.pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
      const h = this.probe()
      if (h === 'node0' || h === 'node1') this.on.pick(h === 'node0' ? 0 : 1)
      else if (h === 'dragon') this.pet()
    })
    this.listen(this.canvas, 'webglcontextlost', (e: Event) => { e.preventDefault(); this.on.lost() })
    this.listen(document, 'visibilitychange', () => { this.last = performance.now() })
  }

  /** The next waypoint on that side of the camera, or -1. */
  private beyond(dir: number) {
    const p = this.s.p, slack = this.flight ? 1e-4 : 0.004
    return dir > 0 ? WAYPOINTS.findIndex((w) => w.at > p + slack) : WAYPOINTS.findLastIndex((w) => w.at < p - slack)
  }
  /**
   * One scroll gesture, one scene. The first few pixels only lean the camera. Past that it flies the rest
   * of the way by itself. More scrolling hurries the flight, and scrolling back turns it round.
   */
  private scroll(px: number, finger: boolean) {
    if (this.s.focus > 0.01 || !px || this.spent || performance.now() < this.lock) return
    const dir = Math.sign(px)
    if (this.flight && dir === this.way) {
      this.pull = 0
      this.push = Math.min(1.5, this.push + Math.abs(px) * 0.0022)
      return
    }
    this.pull = this.pull * dir < 0 ? px : this.pull + px
    const next = this.beyond(dir)
    if (next < 0) return
    if (Math.abs(this.pull) > (finger ? 70 : 24)) { this.spent = finger && this.still; this.goTo(next); return }
    if (this.flight || this.still) return
    gsap.to(this.s, { p: clamp(WAYPOINTS[this.home].at + this.pull / 9000), duration: 0.5, ease: 'power3.out', overwrite: 'auto' })
    this.idle?.kill()
    if (!finger) this.idle = gsap.delayedCall(0.25, () => this.rest())
  }
  /** The finger lifts: a real swipe carries on, a wobble drifts back. */
  private drop() {
    const dir = Math.sign(this.pull)
    const next = Math.abs(this.pull) > 24 && !(this.flight && dir === this.way) ? this.beyond(dir) : -1
    if (next >= 0) this.goTo(next)
    else this.rest()
  }
  private rest() {
    this.pull = 0
    if (!this.flight && !this.still) gsap.to(this.s, { p: WAYPOINTS[this.home].at, duration: 0.9, ease: 'power2.inOut', overwrite: 'auto' })
  }
  /** Keyboard: one scene on or back. */
  private step(dir: number) {
    if (this.s.focus > 0.01 || performance.now() < this.lock) return
    if (this.flight && dir === this.way) { this.push = Math.min(1.5, this.push + 0.5); return }
    const next = this.beyond(dir)
    if (next >= 0) this.goTo(next)
  }
  /** Fly along the path to a waypoint, picking up from whatever speed the camera already has. */
  goTo(i: number) {
    const at = WAYPOINTS[i].at
    this.idle?.kill()
    this.pull = 0
    this.home = this.to = i
    if (this.still) {
      // Reduced motion: no flight, a short fade instead.
      this.lock = performance.now() + 800
      this.tail = true
      gsap.timeline().to(this.s, { veil: 1, duration: 0.18 }).set(this.s, { p: at }).to(this.s, { veil: 0, duration: 0.3 })
      return
    }
    // The lean must not get one last step in on top of the first step of the flight.
    gsap.killTweensOf(this.s, 'p')
    const from = this.s.p, gap = at - from
    if (Math.abs(gap) < 1e-5) return
    this.way = Math.sign(gap)
    const a0 = pace(from), a1 = pace(at), far = Math.abs(a1 - a0)
    const speed = this.speed * this.way * ((pace(from + 0.002) - pace(from - 0.002)) / 0.004)
    let T = Math.min(2 + far * 9.5, 7)
    if (speed > 0) T = Math.min(T, (3 * far) / speed)
    // A cubic that leaves at the current speed and lands with none. From rest, `rate` winds it up over a third of a second.
    const m = clamp(speed ? (speed * T) / far : 0, -2, 3), a = m >= 0 ? Math.max(m, 0.6) : m
    const ease = (t: number) => t * (a + t * (3 - 2 * a + t * (a - 2)))
    this.rate = a > 0 ? clamp(m / a, 0.15, 1) : 1
    this.flight = gsap.to(this.s, {
      p: at, duration: T, overwrite: 'auto',
      ease: (t: number) => (t >= 1 ? 1 : (unpace(a0 + (a1 - a0) * ease(t)) - from) / gap),
      onComplete: () => { this.flight = null; this.pull = this.push = 0; this.tail = true },
    }).timeScale(this.rate)
  }
  /** Debug and tests: jump without easing. */
  jump(p: number) {
    gsap.killTweensOf(this.s, 'p')
    this.flight = null
    this.pull = this.push = this.speed = 0
    this.s.p = this.prevP = this.lastP = clamp(p)
    this.home = this.to = WAYPOINTS.reduce((b, w, i) => (Math.abs(w.at - p) < Math.abs(WAYPOINTS[b].at - p) ? i : b), 0)
  }
  /** Reduced motion on or off. */
  calm(on: boolean) {
    if (on === this.still) return
    this.still = on
    this.vel = this.s.burst = 0
    if (on && this.flight) { this.flight.kill(); this.flight = null; this.goTo(this.to) }
  }
  focus(i: number | null) {
    if (i !== null) this.focusNode = i
    gsap.to(this.s, { focus: i === null ? 0 : 1, duration: this.still ? 0.01 : 1.5, ease: 'power3.inOut', overwrite: 'auto' })
    if (i !== null && (this.flight ? this.to !== 3 : Math.abs(this.s.p - WAYPOINTS[3].at) > 0.001)) this.goTo(3)
  }
  pet() {
    this.dragon.greet()
    this.on.chime('dragon', 0)
  }
  setPointerOn(node: number | null) {
    this.setHover(node === null ? null : node === 0 ? 'node0' : 'node1')
  }

  private probe(): Parameters<EngineEvents['hover']>[0] {
    if (Math.abs(this.pointer.x) > 1.01) return null
    this.ray.setFromCamera(this.pointer, this.cam)
    const p = this.s.p
    if (p > 0.66 && p < 0.86) {
      const h = this.ray.intersectObjects(this.ventures.hits, false)[0]
      if (h) return h.object.userData.index === 0 ? 'node0' : 'node1'
    }
    if (p > 0.92 && this.ray.intersectObject(this.dragon.hit, false).length) return 'dragon'
    if (p > 0.22 && p < 0.42 && this.ray.intersectObject(this.houseHit, false).length) return 'house'
    return null
  }
  private setHover(h: Parameters<EngineEvents['hover']>[0]) {
    if (h === this.hover) return
    this.hover = h
    this.on.hover(h)
    this.canvas.style.cursor = h && h !== 'house' ? 'pointer' : ''
    if (h === 'node0' || h === 'node1') this.on.chime('shard', h === 'node0' ? 0 : 1)
  }

  // ---------- frame ----------
  resize() {
    const w = innerWidth, h = innerHeight
    if (!this.dpr || this.slow === 0) this.dpr = Math.min(devicePixelRatio || 1, this.low ? 1.5 : 1.75)
    this.gl.setPixelRatio(this.dpr)
    this.gl.setSize(w, h, false)
    this.cam.aspect = w / h
    if (!this.post) return
    this.post.resize(Math.round(w * this.dpr), Math.round(h * this.dpr))
    const px = h * this.dpr
    this.snow.material.uniforms.uPx.value = px * 1.35
    this.dragon.setPixel(px * 1.2)
  }

  private apply(dt: number) {
    const p = this.s.p
    this.pal.update(p, this.fog)
    U.uTime.value = this.time
    U.uReveal.value = this.still && p < 0.1 ? smooth(0, 0.1, p) : smooth(0.03, 0.2, p)
    U.uSnowCover.value = 0.45 + 0.55 * smooth(0.2, 0.42, p)
    U.uBuild.value = smooth(0.1, 0.3, p) * 0.35 + clamp((p - 0.125) / 0.165) * 0.65
    U.uLamp.value = smooth(0.265, 0.33, p)
    const deep = smooth(0.42, 0.5, p)
    U.uFogBase.value = -1 + deep * (LAKE_Y + 1)
    U.uFogFall.value = 0.035
    U.uFogMin.value = 0.4 + 0.35 * smooth(0.44, 0.52, p) * (1 - smooth(0.66, 0.8, p))
    U.uInk.value.set('#22343d')

    // A flight at its own pace keeps the joints tight. Scrolling harder shakes them, and so does hovering.
    const v = Math.abs(p - this.prevP) / Math.max(dt, 0.001)
    this.prevP = p
    this.vel += (clamp((v - 0.11) * 8) - this.vel) * Math.min(1, dt * 5)
    const want = (this.hover === 'house' ? 0.62 : 0) + this.vel * 0.9
    this.s.burst += (want - this.s.burst) * Math.min(1, dt * 4)
    U.uBurst.value = this.still ? 0 : this.s.burst * smooth(0.24, 0.3, p)

    MOON.uMoonOn.value = smooth(0.7, 0.8, p)
    MOON.uStars.value = smooth(0.66, 0.84, p)
    const rise = smooth(0.7, 0.93, p)
    MOON.uMoonDir.value.set(-0.02, 0.05 + 0.125 * rise, 1).normalize()
    MOON.uMoonSize.value = 0.25
    U.uGlowDir.value.lerpVectors(new THREE.Vector3(-0.55, 0.06, -0.83), new THREE.Vector3(0.1, 0.9, 0.35), smooth(0.42, 0.48, p))
    if (p > 0.6) U.uGlowDir.value.lerp(MOON.uMoonDir.value, smooth(0.62, 0.74, p))
    U.uGlowDir.value.normalize()

    // ---------- camera ----------
    let fov = pose(p, this.eye, this.tgt)
    // Tall screens get their own blocking: step back, and centre what the desktop frame sets to one side.
    const tall = clamp((1.05 - this.cam.aspect) / 0.5)
    if (tall > 0) {
      const at = (a: number, b: number, c: number, d: number) => tall * smooth(a, b, p) * (1 - smooth(c, d, p))
      const h = at(0.24, 0.34, 0.38, 0.43), n = at(0.64, 0.72, 0.78, 0.85), e = at(0.88, 0.97, 2, 3)
      this.eye.z += h * 7 - n * 10.5 - e * 5
      this.eye.y += h * 0.8
      this.tgt.x += h * 2.6 - e * 4.4
      this.tgt.y -= h * 2 + n * 2.2 + e * 5
    }
    if (this.s.focus > 0) {
      const n = NODES[this.focusNode].pos
      const portrait = this.cam.aspect < 0.9
      const side = this.focusNode === 0 ? 1 : -1
      const e = n.clone().add(new THREE.Vector3(side * 3.2, 0.7, portrait ? -21 : -15.5))
      const t = n.clone().add(portrait ? new THREE.Vector3(0, -7.4, 0) : new THREE.Vector3(-4.0, 0, 0))
      this.eye.lerp(e, this.s.focus)
      this.tgt.lerp(t, this.s.focus)
      fov += (36 - fov) * this.s.focus
    }
    // Hold the horizontal framing on tall screens.
    const a = this.cam.aspect
    if (a < 1.5) {
      const hf = 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (a < 1 ? 1.02 : 1.5 / 1.12))
      fov = Math.min(76, (2 * Math.atan(Math.tan(hf / 2) / a) * 180) / Math.PI * (a < 1 ? 0.86 : 0.92))
    }
    this.par.lerp(this.mouse, Math.min(1, dt * 2.5))
    const amt = this.still ? 0 : 1
    this.cam.position.copy(this.eye)
    this.cam.up.set(0, 1, 0)
    this.cam.lookAt(this.tgt)
    const reach = this.eye.distanceTo(this.tgt) * 0.02 * amt
    this.cam.translateX(this.par.x * reach)
    this.cam.translateY(this.par.y * reach * 0.6 + Math.sin(this.time * 0.35) * 0.05 * amt)
    this.cam.lookAt(this.tgt)
    if (this.cam.position.y < LAKE_Y + 1.2) this.cam.position.y = LAKE_Y + 1.2
    this.cam.fov = fov
    this.cam.updateProjectionMatrix()
    this.cam.updateMatrixWorld()

    // ---------- light ----------
    const k = this.pal.key
    const c = p < 0.44 ? new THREE.Vector3(0, 3, 2) : this.tgt
    k.target.position.copy(c)
    k.target.updateMatrixWorld()
    k.position.copy(c).addScaledVector(this.pal.dir, 42)
    this.scene.environmentIntensity = this.pal.env
    for (const u of [this.mountains.uniforms, this.pines.uniforms]) {
      u.uKey.value.copy(this.pal.dir)
      u.uKeyC.value.copy(k.color).multiplyScalar(k.intensity / Math.PI)
      u.uAmb.value.copy(this.pal.hemi.color).lerp(this.pal.hemi.groundColor, 0.25).multiplyScalar(this.pal.hemi.intensity / Math.PI + this.pal.env * 0.25)
      u.uDens.value = this.fog.density
    }

    // ---------- what is on stage ----------
    const top = p < 0.432
    this.house.group.visible = this.tree.group.visible = top && p > 0.1
    this.pines.visible = p > 0.03 && (top || p > 0.6)
    this.mountains.shown.house.value = smooth(0.06, 0.12, p) * (1 - smooth(0.42, 0.46, p))
    this.mountains.shown.lake.value = smooth(0.61, 0.69, p)
    for (const m of this.mountains.group.children) m.visible = m.userData.back ? top : p > 0.61
    this.crystals.group.visible = p >= 0.432 && p < 0.7
    this.ventures.group.visible = p > 0.6 && p < 0.9
    // The lake comes on under its snow while the camera is still facing the house, so nobody sees it happen.
    this.lake.mesh.visible = p > 0.405
    const ice = this.lake.mesh.material.uniforms, up = this.pal.hemi
    ice.uOpen.value = smooth(0.545, 0.665, p)
    const lit = (ice.uLit.value as THREE.Color).copy(BOX).multiplyScalar(this.pal.env)
    for (const [c, n] of [[k.color, k.intensity * Math.max(0, this.pal.dir.y)], [up.color, up.intensity]] as const) {
      lit.r += (c.r * n) / Math.PI; lit.g += (c.g * n) / Math.PI; lit.b += (c.b * n) / Math.PI
    }
    this.snow.material.uniforms.uPetal.value = Math.max(smooth(0.26, 0.33, p) * (1 - smooth(0.44, 0.5, p)), smooth(0.9, 0.96, p))
    this.snow.material.uniforms.uAmt.value = smooth(0.06, 0.14, p) * (this.still ? 0.75 : 1)
    this.mist.material.uniforms.uAmt.value = smooth(0.015, 0.1, p)

    if (this.crystals.group.visible) this.crystals.update(this.time, p, this.still)
    if (this.ventures.group.visible) this.ventures.update(this.time, this.hover === 'node1' ? 1 : this.hover === 'node0' ? 0 : -1)
    this.dragon.update(p, this.time, this.cam, this.mouse, this.still)
    const fin = smooth(0.86, 0.96, p)
    this.face.intensity = fin * 70
    this.face.position.copy(this.cam.position).add(new THREE.Vector3(-5, 4.5, 6))

    // shadows only redraw while something is moving into place
    const cast = p < 0.475 && p > 0.1
    k.castShadow = true
    const sk = cast ? `${U.uBuild.value.toFixed(3)}|${this.pal.dir.x.toFixed(3)}|${U.uBurst.value.toFixed(2)}` : 'off'
    if (sk !== this.shadowKey) { this.gl.shadowMap.needsUpdate = true; this.shadowKey = sk }
  }

  private project(name: Anchor, v: THREE.Vector3, a: number) {
    const s = this.anchors[name]
    const q = v.clone().project(this.cam)
    s.x = (q.x * 0.5 + 0.5) * innerWidth
    s.y = (-q.y * 0.5 + 0.5) * innerHeight
    s.a = q.z < 1 && Math.abs(q.x) < 1.05 && Math.abs(q.y) < 1.05 ? a : 0
  }

  private render(dt: number) {
    const { gl } = this
    gl.info.reset()
    this.apply(dt)
    const lake = this.lake.mesh.material.uniforms
    lake.uDens.value = this.fog.density
    // no mirror to draw while the ice is still covered
    if (this.lake.mesh.visible && lake.uOpen.value > 0) {
      this.ventures.mirror(true)
      const was = this.crystals.group.visible
      const flying = this.dragon.group.visible
      this.crystals.group.visible = false
      // a speck on the horizon does not need a reflection
      if (this.s.p < 0.84) this.dragon.group.visible = false
      if (this.low) this.dragon.plain(true)
      this.snow.visible = this.mist.visible = false
      this.lake.render(gl, this.scene, this.cam)
      this.snow.visible = this.mist.visible = true
      this.crystals.group.visible = was
      this.dragon.group.visible = flying
      this.dragon.plain(false)
      this.ventures.mirror(false)
    }
    gl.setRenderTarget(this.post.rt)
    gl.clear()
    gl.render(this.scene, this.cam)
    this.stats.calls = gl.info.render.calls
    this.stats.tris = gl.info.render.triangles
    const f = this.post.final.uniforms
    f.uExp.value = this.pal.exposure
    f.uTime.value = this.time
    f.uVel.value = this.still ? 0 : this.vel
    // Light ink needs a darker corner under the caption.
    // Dark ink over the snow gets a little mist behind it instead.
    f.uPaper.value = smooth(0.13, 0.17, this.s.p) * (1 - smooth(0.236, 0.256, this.s.p)) * 0.62
    f.uShade.value = smooth(0.24, 0.27, this.s.p) * (1 - this.s.focus) * (0.6 + 0.14 * smooth(0.86, 0.94, this.s.p))
    f.uVeil.value = this.s.veil
    f.uVeilC.value.copy(U.uSkyLow.value)
    this.post.render()
  }

  private loop = (now: number) => {
    if (!this.alive) return
    this.raf = requestAnimationFrame(this.loop)
    if (document.hidden) return
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016)
    const raw = now - this.last
    this.last = now
    this.time += this.still ? 0 : dt
    this.speed += ((this.s.p - this.lastP) / Math.max(raw / 1000, 0.004) - this.speed) * 0.5
    this.lastP = this.s.p
    this.push *= Math.exp(-dt / 0.7)
    this.rate += (1 + this.push - this.rate) * Math.min(1, dt * 6)
    this.flight?.timeScale(this.rate)
    if (this.ready) this.setHover(this.s.focus > 0.05 ? this.hover : this.probe() ?? (this.pointer.x > 2 && (this.hover === 'node0' || this.hover === 'node1') ? this.hover : null))
    this.render(dt)
    this.adapt(raw)

    const p = this.s.p
    const act = actAt(p)
    if (act !== this.act) {
      const first = this.act === -1
      this.act = act
      this.on.act(act)
      if (!first) this.on.chime('waypoint', act)
    }
    const w = (a: number, b: number, c: number, d: number) => smooth(a, b, p) * (1 - smooth(c, d, p))
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    this.project('roof', V(2.4, 11.2, 0.6), w(0.3, 0.325, 0.385, 0.41))
    this.project('lantern', V(5.7, 2.9, 6.1), w(0.315, 0.34, 0.385, 0.41))
    this.project('tree', V(-10.2, 5.4, 9.4), w(0.285, 0.31, 0.35, 0.375))
    const big = this.crystals.shards.find((s) => s.s.y > 3.4 && s.p.y < -19 && s.p.y > -27 && Math.abs(s.p.x) < 7)
    this.project('ice', big ? big.p : V(3, -23, 62), w(0.505, 0.525, 0.575, 0.6))
    const nf = w(0.68, 0.715, 0.8, 0.83)
    this.project('node0', NODES[0].pos.clone().add(V(0.6, 4.4, 0)), nf * (1 - this.s.focus))
    this.project('node1', NODES[1].pos.clone().add(V(-0.6, 4.6, 0)), nf * (1 - this.s.focus))
    this.project('dragon', this.dragon.anchor(V(0, 0, 0), this.cam.aspect < 0.9), this.dragon.group.visible ? smooth(0.955, 0.975, p) : 0)
    this.on.frame({ p, ink: '#' + this.pal.ink.getHexString(), anchors: this.anchors, w: innerWidth, h: innerHeight })
  }

  /**
   * Drop resolution on machines that cannot hold frame rate, one step at a time and never below 0.75.
   * A step that does not make things faster is undone: battery savers and iframes on iPhones hold pages
   * at 30 frames a second whatever is drawn, and then a softer picture would buy nothing.
   */
  private adapt(ms: number) {
    if (!this.ready || this.misses > 1 || ms > 400) return
    this.stats.fps += (1000 / Math.max(ms, 1) - this.stats.fps) * 0.05
    this.slow = this.stats.fps < 38 ? this.slow + 1 : Math.max(0, this.slow - 2)
    if (this.slow <= 70) return
    const { fps } = this.stats, t = this.tried
    this.slow = 1
    if (t && (t.act !== this.act || fps < t.fps * 1.08)) {
      // Different scenes cannot be compared, so that one only starts over.
      if (t.act === this.act) this.misses++
      this.dpr = t.dpr
      this.tried = null
    } else if (this.dpr > 0.8) {
      this.tried = { fps, act: this.act, dpr: this.dpr }
      this.dpr = Math.max(0.75, this.dpr * 0.82)
    } else return
    this.resize()
  }

  dispose() {
    this.alive = false
    cancelAnimationFrame(this.raf)
    this.off.forEach((f) => f())
    gsap.killTweensOf(this.s)
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose?.()
      const mt = m.material as THREE.Material | THREE.Material[] | undefined
      ;(Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((x) => x.dispose())
    })
    this.post?.dispose()
    this.lake?.rt.dispose()
    this.gl.dispose()
  }
}
