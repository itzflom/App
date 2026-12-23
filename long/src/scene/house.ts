import * as THREE from 'three'
import { along, basis, KIND, makeBoxMesh, makeClayMesh, Parts, PART_VERT } from './parts'
import { ASSEMBLE, depthFor, enrich, U } from './shading'
import { range, rng } from './noise'
import plaqueUrl from '../assets/plaque.webp'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const C = (h: string) => new THREE.Color(h)
const UP = V(0, 1, 0)

const COL = {
  timber: C('#4a3022'), timberD: C('#2b1c16'), plank: C('#6a4a34'), pale: C('#6e4630'),
  plaster: C('#d9d2c4'), paper: C('#e9ddc5'), stone: C('#7d838a'), clay: C('#33434d'), clayD: C('#26333c'), brass: C('#c79a4b'),
  lacquer: C('#7e2620'), cinnabar: C('#6b2018'), beam: C('#2a4546'), gilt: C('#b98f4c'),
}

/** A concave tiled roof with upturned corners. `d` is distance in from the eave. */
class Roof {
  constructor(
    public ox: number, public oz: number, public ye: number, public rise: (d: number) => number,
    public hip: number, public dMax: number, public lift: number, public gx = 0,
  ) {}
  half(side: number, d: number) {
    const o = side < 2 ? this.ox : this.oz
    return d <= this.hip ? o - d : this.gx
  }
  at(side: number, a: number, d: number, out = V(0, 0, 0)) {
    const h = Math.max(0.01, (side < 2 ? this.ox : this.oz) - Math.min(d, this.hip))
    const t = Math.min(1, Math.abs(a) / h)
    const y = this.ye + this.rise(d) + this.lift * Math.pow(t, 5) * Math.pow(Math.max(0, 1 - d / this.hip), 1.6)
    if (side === 0) return out.set(a, y, this.oz - d)
    if (side === 1) return out.set(-a, y, -(this.oz - d))
    if (side === 2) return out.set(this.ox - d, y, -a)
    return out.set(-(this.ox - d), y, a)
  }
  frame(side: number, a: number, d: number) {
    const e = 0.02
    const p = this.at(side, a, d)
    const x = this.at(side, a + e, d).sub(this.at(side, a - e, d)).normalize()
    const z = this.at(side, a, d - e).sub(this.at(side, a, d + e)).normalize()
    const n = z.clone().cross(x).normalize()
    x.crossVectors(n, z).normalize()
    return { p, x, n, z }
  }
}

/** Flat pan plus a half-round cover on one side, the classic ribbed roof. */
function tileGeometry() {
  const w = 0.16
  const len = 0.36
  const prof: [number, number][] = []
  for (let i = 0; i <= 4; i++) {
    const t = i / 4
    prof.push([-w + t * (2 * w - 0.07), -0.012 * Math.sin(t * Math.PI)])
  }
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI - (i / 8) * Math.PI
    prof.push([w + Math.cos(a) * 0.07, 0.004 + Math.sin(a) * 0.075])
  }
  const pos: number[] = []
  const idx: number[] = []
  const n = prof.length
  const row = (z: number, dy: number) => prof.forEach(([x, y]) => pos.push(x, y + dy, z))
  row(-0.06, -0.012)
  row(len - 0.06, 0.02)
  row(len - 0.06, 0.02)
  row(len - 0.06, -0.022)
  const strip = (a: number, b: number) => {
    for (let i = 0; i < n - 1; i++) idx.push(a + i, b + i, a + i + 1, a + i + 1, b + i, b + i + 1)
  }
  strip(0, n)
  strip(2 * n, 3 * n)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Ridge-end finial: a curling cloud with a horn, the first hint of the dragon. */
function finialGeometry() {
  const s = new THREE.Shape()
  s.moveTo(-0.34, 0)
  s.lineTo(0.36, 0)
  s.bezierCurveTo(0.52, 0.12, 0.5, 0.34, 0.36, 0.42)
  s.bezierCurveTo(0.42, 0.58, 0.6, 0.66, 0.8, 0.98)
  s.bezierCurveTo(0.46, 0.94, 0.2, 0.86, 0.1, 0.62)
  s.bezierCurveTo(0.02, 0.78, -0.16, 0.78, -0.2, 0.6)
  s.bezierCurveTo(-0.4, 0.56, -0.46, 0.3, -0.34, 0)
  const hole = new THREE.Path()
  hole.absarc(0.18, 0.27, 0.085, 0, Math.PI * 2, true)
  s.holes.push(hole)
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 2, curveSegments: 8 })
  g.translate(0, 0, -0.08)
  g.deleteAttribute('uv')
  return g
}

function halfRound() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 12, 1, false, 0, Math.PI)
  g.rotateZ(Math.PI / 2)
  g.rotateX(-Math.PI / 2)
  g.deleteAttribute('uv')
  return g
}

/** A round silk lantern on sixteen ribs, gilt caps, and a tassel. y runs -0.5..0.5, tassel below. */
function lanternGeometry() {
  const pts: THREE.Vector2[] = []
  const P = (x: number, y: number) => pts.push(new THREE.Vector2(x, y))
  P(0.001, -1.02); P(0.05, -1.0); P(0.035, -0.62); P(0.012, -0.6); P(0.012, -0.5); P(0.2, -0.5); P(0.2, -0.43)
  for (let i = 0; i <= 14; i++) {
    const t = (i / 14) * 2 - 1
    P(0.2 + 0.3 * Math.pow(1 - Math.pow(Math.abs(t), 2.3), 0.62), t * 0.42)
  }
  P(0.2, 0.43); P(0.2, 0.5); P(0.001, 0.5)
  const g = new THREE.LatheGeometry(pts, 32)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = p.getY(i)
    if (Math.abs(y) > 0.425) continue
    const k = 1 - 0.055 * Math.abs(Math.sin(Math.atan2(z, x) * 8))
    p.setX(i, x * k); p.setZ(i, z * k)
  }
  g.computeVertexNormals()
  g.deleteAttribute('uv')
  return g
}

export function buildHouse() {
  const r = rng(1108)
  const box = new Parts(r)
  const tile = new Parts(r)
  const cap = new Parts(r)
  const disc = new Parts(r)
  const fin = new Parts(r)
  const lan = new Parts(r)
  const rod = new Parts(r)

  const bar = (a: THREE.Vector3, b: THREE.Vector3, h: number, w: number, k: number, c: THREE.Color, t: number, up = UP, lift = 5) => {
    const s = along(a, b, up)
    box.add(s.m, V(s.len, h, w), k, c, t, lift)
  }
  const block = (x: number, y: number, z: number, sx: number, sy: number, sz: number, k: number, c: THREE.Color, t: number, ry = 0, lift = 5) =>
    box.add(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z), V(sx, sy, sz), k, c, t, lift)

  const column = (x: number, z: number, y0: number, y1: number, d: number, t: number) => {
    const at = (y: number) => new THREE.Matrix4().setPosition(x, y, z)
    rod.add(at((y0 + y1) / 2), V(d, y1 - y0, d), KIND.wood, COL.cinnabar, t, 7)
    rod.add(at(y0 + 0.07), V(d * 1.75, 0.14, d * 1.75), KIND.stone, COL.stone, t - 0.04, 3)
    rod.add(at(y0 + 0.17), V(d * 1.38, 0.07, d * 1.38), KIND.stone, COL.stone, t - 0.03, 3)
  }
  /** Dougong: stepped arms and bearing blocks that carry the eave past the column. */
  const dougong = (x: number, y: number, z: number, nx: number, nz: number, t: number, k = 1) => {
    const ry = Math.atan2(nx, nz)
    const R = new THREE.Matrix4().makeRotationY(ry)
    const put3 = (a: number, h: number, o: number, sa: number, sy: number, so: number, c: THREE.Color, dt: number) =>
      box.add(R.clone().setPosition(x, y, z).multiply(new THREE.Matrix4().makeTranslation(a * k, h * k, o * k)), V(sa * k, sy * k, so * k), KIND.wood, c, t + dt, 4)
    put3(0, 0.06, 0, 0.24, 0.12, 0.24, COL.beam, 0)
    put3(0, 0.17, 0, 0.62, 0.1, 0.085, COL.beam, 0.01)
    put3(0, 0.17, 0.06, 0.085, 0.1, 0.6, COL.cinnabar, 0.012)
    for (const a of [-0.26, 0.26]) put3(a, 0.255, 0, 0.13, 0.075, 0.14, COL.gilt, 0.02)
    put3(0, 0.255, 0.29, 0.13, 0.075, 0.13, COL.gilt, 0.02)
    put3(0, 0.34, 0, 0.92, 0.1, 0.085, COL.beam, 0.03)
    put3(0, 0.34, 0.3, 0.6, 0.1, 0.085, COL.beam, 0.03)
    put3(0, 0.34, 0.12, 0.085, 0.1, 0.92, COL.cinnabar, 0.032)
    for (const a of [-0.4, 0.4]) put3(a, 0.425, 0, 0.12, 0.07, 0.13, COL.gilt, 0.04)
    for (const a of [-0.25, 0.25]) put3(a, 0.425, 0.3, 0.12, 0.07, 0.12, COL.gilt, 0.04)
  }
  /** A painted beam: blue-green field, gilt lines top and bottom. */
  const painted = (a: THREE.Vector3, b: THREE.Vector3, h: number, w: number, t: number) => {
    bar(a, b, h, w, KIND.wood, COL.beam, t)
    for (const s of [-1, 1]) bar(a.clone().add(V(0, s * h * 0.36, 0)), b.clone().add(V(0, s * h * 0.36, 0)), 0.018, w + 0.016, KIND.brass, COL.gilt, t + 0.02)
  }

  // ---------- plan ----------
  const hx = 6.3, hz = 4.5 // ground-floor walls
  const ex = 7.6, ez = 5.8 // veranda edge
  const f1 = 0.95, c1 = 3.75
  const ux = 4.5, uz = 2.7 // upper walls
  const f2 = 5.55, c2 = 7.95

  const lower = new Roof(8.9, 7.1, 3.72, (d) => { const t = d / 4.4; return 1.86 * t * (0.7 + 0.3 * t) }, 4.4, 4.4, 0.62)
  const upper = new Roof(6.5, 4.7, 7.86, (d) => { const t = d / 4.7; return 3.75 * t * (0.56 + 0.44 * t) }, 2.35, 4.7, 0.78, 4.35)

  // ---------- stone footing, paving, steps ----------
  for (let s = 0; s < 4; s++) {
    const L = s < 2 ? ex + 0.35 : ez + 0.35
    const O = s < 2 ? ez + 0.35 : ex + 0.35
    for (let row = 0; row < 2; row++) {
      let a = -L - 0.1 * row
      while (a < L) {
        const w = range(r, 0.55, 1.25)
        const m = Math.min(a + w / 2, L)
        const p = s === 0 ? [m, O] : s === 1 ? [m, -O] : s === 2 ? [O, m] : [-O, m]
        block(p[0], 0.02 + row * 0.33 + range(r, -0.03, 0.03), p[1], w * 0.97, 0.36 + r() * 0.07, 0.5 + r() * 0.16, KIND.stone, COL.stone, 0.02 + row * 0.05, (s < 2 ? 0 : Math.PI / 2) + (r() - 0.5) * 0.05, 3)
        a += w
      }
    }
  }
  for (let i = 0; i < 24; i++) block(-ex + ((i + 0.5) * ex * 2) / 24, 0.6, 0, (ex * 2) / 24, 0.16, ez * 2, KIND.black, COL.timberD, 0.1 + i * 0.002, 0, 2)
  for (let i = 0; i < 3; i++) block(0, 0.16 + i * 0.24, ez + 1.62 - i * 0.42, 3.1 - i * 0.24, 0.25, 0.62, KIND.stone, COL.stone, 0.08 + i * 0.02, 0, 3)
  for (let i = 0; i < 22; i++) {
    const z = ez + 2.5 + i * 0.86
    const w = Math.sin(i * 0.33) * 0.9
    block(w + range(r, -0.25, 0.25), 0.1, z, range(r, 1.0, 1.7), 0.16, range(r, 0.55, 0.72), KIND.stone, COL.stone, 0.05 + i * 0.012, (r() - 0.5) * 0.5, 2.4)
  }

  // ---------- floors ----------
  const planks = (x0: number, x1: number, z: number, y: number, t: number) => {
    let x = x0
    while (x < x1 - 0.05) {
      const w = Math.min(x1 - x, range(r, 1.6, 2.6))
      block(x + w / 2, y, z, w - 0.012, 0.055, 0.155, KIND.wood, COL.plank, t)
      x += w
    }
  }
  for (let i = 0; i < 9; i++) planks(-ex, ex, hz + 0.08 + i * 0.162, f1, 0.16 + i * 0.008)
  for (const s of [-1, 1])
    for (let i = 0; i < 8; i++) {
      const x = s * (hx + 0.08 + i * 0.162)
      for (let z = -ez; z < hz; z += 2.06) block(x, f1, z + 1.0, 0.155, 0.055, 2.04, KIND.wood, COL.plank, 0.18 + i * 0.008)
    }
  for (const s of [-1, 1]) {
    block(0, f1 - 0.12, s * (ez + 0.02), ex * 2 + 0.16, 0.2, 0.14, KIND.wood, COL.timber, 0.15)
    block(s * (ex + 0.02), f1 - 0.12, 0, 0.14, 0.2, ez * 2 + 0.1, KIND.wood, COL.timber, 0.15)
  }

  // ---------- posts and beams ----------
  const post = (x: number, z: number, y0: number, y1: number, w: number, t: number, c = COL.cinnabar) => {
    block(x, (y0 + y1) / 2, z, w, y1 - y0, w, KIND.wood, c, t, 0, 7)
  }
  const nx = 7, nz = 5
  const bx = (hx * 2) / nx, bz = (hz * 2) / nz
  for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) post(-hx + i * bx, s * hz, 0.62, c1 + 0.2, 0.2, 0.14 + i * 0.006)
  for (let i = 1; i < nz; i++) for (const s of [-1, 1]) post(s * hx, -hz + i * bz, 0.62, c1 + 0.2, 0.2, 0.17)
  for (let i = 0; i <= 8; i++) {
    const x = -ex + 0.12 + (i * (ex * 2 - 0.24)) / 8
    for (const s of [-1, 1]) {
      if (s > 0 && i === 4) continue
      column(x, s * (ez - 0.12), 0.98, 3.3, 0.25, 0.2)
      block(x, 3.17, s * (ez - 0.12), 0.86, 0.13, 0.09, KIND.wood, COL.beam, 0.27)
      block(x, 3.05, s * (ez - 0.12), 0.52, 0.11, 0.085, KIND.wood, COL.gilt, 0.26)
    }
  }
  for (let i = 1; i < 6; i++)
    for (const s of [-1, 1]) {
      const z = -ez + 0.12 + (i * (ez * 2 - 0.24)) / 6
      column(s * (ex - 0.12), z, 0.98, 3.3, 0.25, 0.21)
      block(s * (ex - 0.12), 3.17, z, 0.09, 0.13, 0.86, KIND.wood, COL.beam, 0.27)
    }
  for (const s of [-1, 1]) {
    painted(V(-ex - 0.3, 3.36, s * (ez - 0.12)), V(ex + 0.3, 3.36, s * (ez - 0.12)), 0.25, 0.17, 0.29)
    painted(V(s * (ex - 0.12), 3.36, -ez - 0.3), V(s * (ex - 0.12), 3.36, ez + 0.3), 0.25, 0.17, 0.29)
    for (let i = 0; i <= 16; i++) dougong(-ex + 0.12 + (i * (ex * 2 - 0.24)) / 16, 3.48, s * (ez - 0.12), 0, s, 0.31)
    for (let i = 1; i < 12; i++) dougong(s * (ex - 0.12), 3.48, -ez + 0.12 + (i * (ez * 2 - 0.24)) / 12, s, 0, 0.31)
    for (const [y, h] of [[c1 + 0.12, 0.26], [3.12, 0.13], [f1 + 0.06, 0.13]] as const) {
      bar(V(-hx - 0.12, y, s * hz), V(hx + 0.12, y, s * hz), h, 0.23, KIND.wood, COL.timber, 0.24 + y * 0.02)
      bar(V(s * hx, y, -hz - 0.12), V(s * hx, y, hz + 0.12), h, 0.23, KIND.wood, COL.timber, 0.24 + y * 0.02)
    }
  }

  // ---------- wall infill ----------
  type Wall = { o: THREE.Vector3; u: THREE.Vector3; n: THREE.Vector3 }
  const put = (w: Wall, a: number, y: number, out: number, sa: number, sy: number, st: number, k: number, c: THREE.Color, t: number, lift = 5) =>
    box.add(basis(w.o.clone().addScaledVector(w.u, a).addScaledVector(w.n, out).setY(y), w.u, UP, w.n), V(sa, sy, st), k, c, t, lift)

  const shoji = (w: Wall, a: number, y0: number, wd: number, h: number, t: number, out = 0) => {
    const kb = h > 1.6 ? 0.52 : 0.0
    put(w, a, y0 + kb + (h - kb) / 2, out, wd - 0.05, h - kb - 0.05, 0.012, KIND.paper, COL.paper, t)
    if (kb) { put(w, a, y0 + kb / 2, out, wd - 0.05, kb, 0.03, KIND.wood, COL.pale, t); put(w, a, y0 + kb / 2, out + 0.02, wd - 0.24, kb - 0.2, 0.022, KIND.wood, COL.cinnabar, t + 0.03, 3) }
    for (const s of [-1, 1]) put(w, a + s * (wd / 2 - 0.03), y0 + h / 2, out + 0.012, 0.055, h, 0.05, KIND.wood, COL.pale, t + 0.02)
    for (const y of [y0 + 0.03, y0 + kb, y0 + h - 0.03]) put(w, a, y, out + 0.012, wd - 0.1, 0.05, 0.048, KIND.wood, COL.pale, t + 0.02)
    // "Step by step" lattice: nested frames tied together with short bars.
    const W = wd - 0.11, H = h - kb - 0.08, cy = y0 + kb + (h - kb) / 2
    const hbar = (u0: number, u1: number, v: number) => put(w, a + ((u0 + u1) / 2 - 0.5) * W, cy + (v - 0.5) * H, out + 0.018, (u1 - u0) * W, 0.022, 0.024, KIND.wood, COL.pale, t + 0.05, 3)
    const vbar = (u: number, v0: number, v1: number) => put(w, a + (u - 0.5) * W, cy + ((v0 + v1) / 2 - 0.5) * H, out + 0.018, 0.022, (v1 - v0) * H, 0.024, KIND.wood, COL.pale, t + 0.04, 3)
    const cols = Math.max(1, Math.round(W / (H * 0.62)))
    for (let k = 0; k < cols; k++) {
      const U = (q: number) => (k + q) / cols
      vbar(U(0.2), 0, 1); vbar(U(0.8), 0, 1)
      for (const v of [0.1, 0.9]) hbar(U(0), U(1), v)
      for (const v of [0.26, 0.74]) hbar(U(0.2), U(0.8), v)
      for (const v of [0.38, 0.62]) { hbar(U(0), U(0.2), v); hbar(U(0.8), U(1), v) }
      vbar(U(0.38), 0.26, 0.74); vbar(U(0.62), 0.26, 0.74)
      for (const v of [0.42, 0.58]) hbar(U(0.38), U(0.62), v)
      vbar(U(0.5), 0.1, 0.26); vbar(U(0.5), 0.74, 0.9)
      if (k) vbar(U(0), 0, 1)
    }
  }
  const lattice = (w: Wall, a: number, y0: number, wd: number, h: number, t: number, step = 0.105) => {
    put(w, a, y0 + h / 2, -0.05, wd, h, 0.012, KIND.paper, COL.paper, t)
    const n = Math.round(wd / step)
    for (let i = 0; i <= n; i++) put(w, a - wd / 2 + (i * wd) / n, y0 + h / 2, 0.05, 0.042, h, 0.06, KIND.wood, COL.timber, t + 0.03, 3)
    for (const f of [0.02, 0.36, 0.66, 0.98]) put(w, a, y0 + h * f, 0.055, wd, 0.055, 0.035, KIND.wood, COL.timber, t + 0.04, 3)
  }
  const plaster = (w: Wall, a: number, y0: number, wd: number, h: number, t: number) => {
    put(w, a, y0 + h / 2, 0, wd, h, 0.1, KIND.plaster, COL.plaster, t)
    const n = Math.round(wd / 0.2)
    for (let i = 0; i < n; i++) put(w, a - wd / 2 + ((i + 0.5) * wd) / n, y0 + 0.46, 0.065, wd / n - 0.012, 0.92, 0.03, KIND.wood, COL.timberD, t + 0.02, 3)
    put(w, a, y0 + 0.94, 0.08, wd, 0.05, 0.06, KIND.wood, COL.timber, t + 0.03, 3)
  }

  const F: Wall = { o: V(0, 0, hz), u: V(1, 0, 0), n: V(0, 0, 1) }
  const B: Wall = { o: V(0, 0, -hz), u: V(-1, 0, 0), n: V(0, 0, -1) }
  const R: Wall = { o: V(hx, 0, 0), u: V(0, 0, -1), n: V(1, 0, 0) }
  const Lw: Wall = { o: V(-hx, 0, 0), u: V(0, 0, 1), n: V(-1, 0, 0) }
  const y0 = f1 + 0.12, hh = 3.06 - y0
  for (let i = 0; i < nx; i++) {
    const a = -hx + (i + 0.5) * bx
    const w = bx - 0.2
    const t = 0.32 + Math.abs(i - 3) * 0.02
    if (i === 0 || i === nx - 1) lattice(F, a, y0, w, hh, t)
    else if (i === 3) { shoji(F, a - w * 0.62, y0, w * 0.5, hh, t, -0.12); shoji(F, a + w * 0.62, y0, w * 0.5, hh, t, -0.12); shoji(F, a, y0, w * 1.5, hh, t, -1.5) }
    else { shoji(F, a - w / 4, y0, w / 2, hh, t, 0.03); shoji(F, a + w / 4, y0, w / 2, hh, t, -0.03) }
    // ranma above the lintel
    put(F, a, 3.43, -0.03, w, 0.46, 0.012, KIND.paper, COL.paper, t + 0.04)
    for (let k = 0; k <= 12; k++) put(F, a - w / 2 + (k * w) / 12, 3.43, 0.03, 0.02, 0.48, 0.03, KIND.wood, COL.pale, t + 0.05, 3)
    plaster(B, a, y0, w, 3.68 - y0, t)
  }
  for (const W of [R, Lw])
    for (let i = 0; i < nz; i++) {
      const a = -hz + (i + 0.5) * bz
      const w = bz - 0.2
      const t = 0.34 + i * 0.015
      const front = W === R ? nz - 1 - i : i
      const k = W === R ? i : nz - 1 - i
      if (k === 0 || k === 2) { shoji(W, a - w / 4, y0, w / 2, hh, t, 0.03); shoji(W, a + w / 4, y0, w / 2, hh, t, -0.03) }
      else if (k === 3) lattice(W, a, y0, w, hh, t)
      else plaster(W, a, y0, w, hh, t)
      put(W, a, 3.43, 0, w, 0.5, 0.08, KIND.plaster, COL.plaster, t + 0.04)
      void front
    }

  // ---------- upper storey ----------
  for (let i = 0; i < 20; i++) block(-5.2 + (i + 0.5) * 0.52, f2 - 0.12, 0, 0.52, 0.18, 6.8, KIND.wood, COL.timber, 0.5 + i * 0.002)
  const rx = 5.15, rz = 3.35
  for (const s of [-1, 1]) {
    for (const [y, h] of [[f2 + 0.78, 0.08], [f2 + 0.5, 0.045], [f2 + 0.1, 0.07]] as const) {
      bar(V(-rx - 0.22, y, s * rz), V(rx + 0.22, y, s * rz), h, 0.08, KIND.wood, COL.lacquer, 0.62)
      bar(V(s * rx, y, -rz - 0.22), V(s * rx, y, rz + 0.22), h, 0.08, KIND.wood, COL.lacquer, 0.62)
    }
    for (let i = 0; i <= 44; i++) block(-rx + (i * rx * 2) / 44, f2 + 0.3, s * rz, 0.028, 0.4, 0.028, KIND.wood, COL.lacquer, 0.63, 0, 3)
    for (let i = 0; i <= 28; i++) block(s * rx, f2 + 0.3, -rz + (i * rz * 2) / 28, 0.028, 0.4, 0.028, KIND.wood, COL.lacquer, 0.63, 0, 3)
    for (let i = 0; i <= 6; i++) { block(-rx + (i * rx * 2) / 6, f2 + 0.46, s * rz, 0.1, 0.94, 0.1, KIND.wood, COL.lacquer, 0.61); block(-rx + (i * rx * 2) / 6, f2 + 0.96, s * rz, 0.13, 0.07, 0.13, KIND.brass, COL.brass, 0.64) }
    for (let i = 1; i < 4; i++) block(s * rx, f2 + 0.46, -rz + (i * rz * 2) / 4, 0.1, 0.94, 0.1, KIND.wood, COL.lacquer, 0.61)
  }
  const mx = 5, mz = 3
  const ax = (ux * 2) / mx, az = (uz * 2) / mz
  for (let i = 0; i <= mx; i++) for (const s of [-1, 1]) post(-ux + i * ax, s * uz, f2, c2 + 0.12, 0.18, 0.52)
  for (let i = 1; i < mz; i++) for (const s of [-1, 1]) post(s * ux, -uz + i * az, f2, c2 + 0.12, 0.18, 0.53)
  for (const s of [-1, 1])
    for (const [y, h] of [[7.62, 0.12], [f2 + 0.05, 0.12]] as const) {
      bar(V(-ux - 0.3, y, s * uz), V(ux + 0.3, y, s * uz), h, 0.2, KIND.wood, COL.timber, 0.55)
      bar(V(s * ux, y, -uz - 0.3), V(s * ux, y, uz + 0.3), h, 0.2, KIND.wood, COL.timber, 0.55)
    }
  for (const s of [-1, 1]) {
    painted(V(-ux - 0.34, c2 + 0.04, s * uz), V(ux + 0.34, c2 + 0.04, s * uz), 0.27, 0.22, 0.55)
    painted(V(s * ux, c2 + 0.04, -uz - 0.34), V(s * ux, c2 + 0.04, uz + 0.34), 0.27, 0.22, 0.55)
    for (let i = 0; i <= 10; i++) dougong(-ux + (i * ux * 2) / 10, c2 + 0.17, s * uz, 0, s, 0.585, 1.25)
    for (let i = 1; i < 6; i++) dougong(s * ux, c2 + 0.17, -uz + (i * uz * 2) / 6, s, 0, 0.585, 1.25)
  }
  const UF: Wall[] = [
    { o: V(0, 0, uz), u: V(1, 0, 0), n: V(0, 0, 1) },
    { o: V(0, 0, -uz), u: V(-1, 0, 0), n: V(0, 0, -1) },
    { o: V(ux, 0, 0), u: V(0, 0, -1), n: V(1, 0, 0) },
    { o: V(-ux, 0, 0), u: V(0, 0, 1), n: V(-1, 0, 0) },
  ]
  UF.forEach((W, s) => {
    const n = s < 2 ? mx : mz
    const st = s < 2 ? ax : az
    const H = s < 2 ? ux : uz
    for (let i = 0; i < n; i++) {
      const a = -H + (i + 0.5) * st
      const w = st - 0.18
      if (s < 2 && (i === 0 || i === n - 1)) lattice(W, a, f2 + 0.1, w, 1.46, 0.56 + i * 0.01)
      else { shoji(W, a - w / 4, f2 + 0.1, w / 2, 1.46, 0.56, 0.03); shoji(W, a + w / 4, f2 + 0.1, w / 2, 1.46, 0.56, -0.03) }
      put(W, a, 7.33, 0, w, 0.48, 0.08, KIND.plaster, COL.plaster, 0.58)
    }
  })

  // ---------- roofs ----------
  const roof = (R: Roof, t0: number, t1: number, wallIn: number) => {
    const T = (d: number) => t0 + (t1 - t0) * (d / R.dMax)
    // sheathing boards
    for (let s = 0; s < 4; s++) {
      const top = s < 2 ? R.dMax : R.hip
      for (let d = 0.12; d < top; d += 0.27) {
        const H = R.half(s, d) - 0.04
        const n = Math.max(2, Math.round((H * 2) / 1.15))
        for (let i = 0; i < n; i++) {
          const a0 = -H + (i * 2 * H) / n
          const a1 = -H + ((i + 1) * 2 * H) / n
          const f = R.frame(s, (a0 + a1) / 2, d)
          bar(R.at(s, a0, d).addScaledVector(f.n, -0.075), R.at(s, a1, d).addScaledVector(f.n, -0.075), 0.035, 0.29, KIND.wood, COL.plank, T(d) - 0.05, f.n)
        }
      }
      // rafters
      const H = R.half(s, 0)
      const m = Math.round((H * 2) / 0.4)
      for (let i = 0; i <= m; i++) {
        const a = -H + 0.1 + (i * (2 * H - 0.2)) / m
        const dm = Math.min(wallIn, H - Math.abs(a) + 0.08)
        if (dm < 0.35) continue
        const fr = R.frame(s, a, dm * 0.4)
        bar(R.at(s, a, 0.07).addScaledVector(fr.n, -0.16), R.at(s, a, dm).addScaledVector(fr.n, -0.16), 0.1, 0.075, KIND.wood, COL.pale, T(0) - 0.08, fr.n)
      }
      // eave fascia, bent to the upturned corner
      const N = 22
      for (let i = 0; i < N; i++) {
        const k = (j: number) => { const u = (j / N) * 2 - 1; return Math.sign(u) * Math.pow(Math.abs(u), 0.75) * H }
        bar(R.at(s, k(i), 0.03).add(V(0, -0.09, 0)), R.at(s, k(i + 1), 0.03).add(V(0, -0.09, 0)), 0.15, 0.06, KIND.wood, COL.timber, T(0) - 0.02)
      }
      // tiles
      const top2 = s < 2 ? R.dMax - 0.02 : R.hip
      const col = 0.32
      for (let d = 0.02, j = 0; d < top2; j++) {
        const h2 = R.half(s, d)
        const nc = Math.floor((R.half(s, 0) * 2) / col / 2)
        for (let c = -nc; c <= nc; c++) {
          const a = c * col
          if (Math.abs(a) > h2 - 0.02) continue
          const f = R.frame(s, a, d)
          const z = f.z.clone().applyAxisAngle(f.x, 0.075)
          const n = z.clone().cross(f.x)
          tile.add(basis(f.p.clone().addScaledVector(f.n, 0.02), f.x, n, z), V(1, 1, 1), KIND.clay, r() < 0.06 ? COL.clayD : COL.clay, T(d) + r() * 0.03, 7)
          if (j === 0) {
            const p = f.p.clone().addScaledVector(f.x, 0.16).addScaledVector(f.n, 0.03).addScaledVector(f.z, 0.31)
            disc.add(basis(p, f.x, f.z, f.n.clone().negate()), V(0.095, 0.05, 0.095), KIND.clay, COL.clay, T(0) + 0.02)
          }
        }
        const f = R.frame(s, 0, d)
        d += 0.27 * Math.abs(f.z.y !== 0 ? Math.sqrt(1 - f.z.y * f.z.y) : 1)
      }
    }
    // hip ridges
    const hipTop = R.hip
    for (let s = 0; s < 4; s++) {
      const side = s < 2 ? 0 : 1
      const sg = s % 2 ? 1 : -1
      const N = Math.round((hipTop * 1.55) / 0.27)
      const P = (d: number) => R.at(side, sg * (R.ox - d), d)
      for (let i = 0; i < N; i++) {
        const d0 = -0.12 + ((hipTop + 0.12) * i) / N
        const d1 = -0.12 + ((hipTop + 0.12) * (i + 1.12)) / N
        const a = P(d0), b = P(d1)
        const t = T(d0) + 0.06
        bar(a.clone().add(V(0, 0.11, 0)), b.clone().add(V(0, 0.11, 0)), 0.12, 0.27, KIND.clay, COL.clayD, t)
        bar(a.clone().add(V(0, 0.2, 0)), b.clone().add(V(0, 0.2, 0)), 0.07, 0.33, KIND.clay, COL.clay, t)
        const m = along(a.clone().add(V(0, 0.23, 0)), b.clone().add(V(0, 0.25, 0)))
        cap.add(m.m, V(m.len, 0.115, 0.13), KIND.clay, COL.clay, t + 0.02)
      }
      const e = P(-0.1)
      const dir = V(e.x, 0, e.z).normalize()
      fin.add(basis(e.clone().add(V(0, 0.16, 0)).addScaledVector(dir, -0.05), dir, UP, dir.clone().cross(UP)), V(0.62, 0.62, 0.8), KIND.clay, COL.clay, t1 + 0.02)
    }
  }
  roof(lower, 0.4, 0.62, 2.6)
  roof(upper, 0.66, 0.93, 2.0)

  // gables
  for (const s of [-1, 1]) {
    const gx = 4.12
    const y1 = upper.ye + upper.rise(2.35)
    const yr = upper.ye + upper.rise(4.7)
    for (let i = -11; i <= 11; i++) {
      const z = i * 0.2
      const top = upper.ye + upper.rise(4.7 - Math.abs(z)) - 0.2
      if (top - y1 < 0.1) continue
      block(s * gx, (y1 + top) / 2 - 0.1, z, 0.06, top - y1 + 0.2, 0.205, KIND.plaster, COL.plaster, 0.86)
      block(s * (gx + 0.06), (y1 + top) / 2 - 0.05, z, 0.05, top - y1, 0.05, KIND.wood, COL.timber, 0.88)
    }
    for (let i = 1; i < 6; i++) {
      const y = y1 + i * 0.32
      const w = Math.max(0, 2.2 * (1 - (i * 0.32) / (yr - y1)))
      if (w > 0.2) block(s * (gx + 0.09), y, 0, 0.045, 0.05, w * 2, KIND.wood, COL.timber, 0.88)
    }
    for (const q of [-1, 1])
      for (let i = 0; i < 9; i++) {
        const d0 = 2.1 + (2.62 * i) / 9
        const d1 = 2.1 + (2.62 * (i + 1.05)) / 9
        const P = (d: number) => V(s * 4.52, upper.ye + upper.rise(Math.min(d, 4.7)) - 0.1, q * Math.max(0, 4.7 - d))
        bar(P(d0), P(d1), 0.3, 0.07, KIND.wood, COL.timber, 0.9)
        const m = along(P(d0).add(V(-s * 0.02, 0.27, 0)), P(d1).add(V(-s * 0.02, 0.27, 0)))
        cap.add(m.m, V(m.len, 0.12, 0.14), KIND.clay, COL.clay, 0.92)
      }
    block(s * 4.58, yr - 0.52, 0, 0.06, 0.52, 0.34, KIND.brass, COL.brass, 0.95)
  }
  // main ridge
  const yr = upper.ye + upper.rise(4.7)
  for (let i = 0; i < 30; i++) {
    const x = -4.5 + (i + 0.5) * 0.3
    const sag = 0.16 * Math.pow(Math.abs(x) / 4.5, 2.4)
    for (let l = 0; l < 4; l++) block(x, yr + 0.08 + l * 0.115 + sag, 0, 0.305, 0.1, 0.42 - (l % 2) * 0.09, KIND.clay, l % 2 ? COL.clayD : COL.clay, 0.93 + l * 0.01)
    const m = along(V(x - 0.16, yr + 0.51 + sag, 0), V(x + 0.16, yr + 0.51 + sag, 0))
    cap.add(m.m, V(m.len, 0.15, 0.17), KIND.clay, COL.clay, 0.97)
  }
  for (const s of [-1, 1]) fin.add(basis(V(s * 4.55, yr + 0.18, 0), V(s, 0, 0), UP, V(0, 0, s)), V(1.25, 1.35, 1.7), KIND.clay, COL.clay, 0.98)

  // ---------- lanterns ----------
  const lamp = (x: number, y: number, z: number, s: number, c: THREE.Color, t: number) => {
    lan.add(new THREE.Matrix4().makeRotationY(r() * 6).setPosition(x, y, z), V(s, s * 1.12, s), KIND.paper, c, t, 3)
    block(x, y + s * 0.56 + 0.2, z, 0.012, 0.42, 0.012, KIND.black, COL.timberD, t)
  }
  const red = C('#a82a1a')
  for (let i = 0; i < 8; i++) {
    const x = -ex + 0.95 + (i * (ex * 2 - 1.9)) / 7
    lamp(x, 2.55, ez + 0.36, 0.66, red, 0.94 + i * 0.006)
  }
  for (const s of [-1, 1]) for (const z of [-2.4, 1.2, 4.2]) lamp(s * (ex + 0.36), 2.55, z, 0.6, red, 0.95)
  for (let i = 0; i < 4; i++) lamp(-3.6 + i * 2.4, 7.1, rz + 0.3, 0.5, red, 0.96)

  // ---------- stone lanterns beside the path ----------
  for (const [x, z, s] of [[-3.3, 10.2, 1], [3.6, 12.6, 1.12]] as const) {
    const st = (y: number, w: number, h: number, ry = 0) => block(x, y * s, z, w * s, h * s, w * s, KIND.stone, COL.stone, 0.3 + y * 0.05, ry, 3)
    st(0.1, 0.95, 0.24); st(0.34, 0.66, 0.24); st(0.86, 0.32, 0.84); st(1.34, 0.6, 0.18); st(1.48, 0.76, 0.12)
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) block(x + dx * 0.23 * s, 1.76 * s, z + dz * 0.23 * s, 0.13 * s, 0.46 * s, 0.13 * s, KIND.stone, COL.stone, 0.38, 0, 3)
    block(x, 1.75 * s, z, 0.34 * s, 0.4 * s, 0.34 * s, KIND.paper, COL.paper, 0.4, 0, 3)
    st(2.05, 1.06, 0.14); st(2.17, 0.84, 0.14); st(2.29, 0.56, 0.13); st(2.44, 0.24, 0.22)
  }

  // ---------- low fence along the drop ----------
  for (let i = 0; i <= 26; i++) {
    const x = -23 + i * 1.77
    if (Math.abs(x) < 2.4) continue
    const z = 20.5 - Math.abs(x) * 0.07
    block(x, 0.42, z, 0.12, 1.15, 0.12, KIND.wood, COL.timber, 0.3 + r() * 0.1, 0, 3)
    if (i < 26 && Math.abs(x + 1.77) > 2.4)
      for (const y of [0.46, 0.82]) bar(V(x, y, z), V(x + 1.77, y, 20.5 - Math.abs(x + 1.77) * 0.07), 0.07, 0.05, KIND.wood, COL.timber, 0.36, UP, 3)
  }

  // ---------- meshes ----------
  const group = new THREE.Group()
  const lanE = {
    key: 'lantern',
    vHead: PART_VERT,
    vNormal: ASSEMBLE.normal,
    vBegin: `vTint=aTint; vSize=aSize; vKind=aKind; vLPos=position; transformed*=aSize; transformed.xz+=vec2(sin(uTime*.9+aKind.y*30.),cos(uTime*.7+aKind.y*20.))*.05*(.5-position.y); ${ASSEMBLE.begin}`,
    vWorld: ASSEMBLE.world,
    fHead: `varying vec3 vTint,vSize; varying vec2 vKind; uniform float uLamp;`,
    fColor: `float capm=step(.428,abs(vLPos.y)); float tas=step(vLPos.y,-.52); diffuseColor.rgb=mix(vTint,mix(vec3(.46,.29,.10),vec3(.36,.03,.02),tas),capm);`,
    fEmissive: /* glsl */ `
float rib=abs(sin(atan(vLPos.z,vLPos.x)*8.)); float glow=exp(-pow(vLPos.y*1.9+.1,2.)*1.5)*(.35+.65*pow(abs(dot(normal,normalize(vViewPosition))),1.6))*(1.-.45*smoothstep(.35,.0,rib));
float fl=1.+.05*sin(uTime*6.+vKind.y*50.)+.04*sin(uTime*11.+vKind.y*70.);
totalEmissiveRadiance+=mix(vec3(.62,.060,.018),vec3(1.7,.58,.17),glow*glow)*glow*fl*uLamp*(1.-capm)*1.9;`,
  }
  // Same order as scripts/dump-house.mjs, which is what the light was baked against.
  const at = (i: number) => box.count * 24 + [tile, cap, rod, disc, fin].slice(0, i).reduce((n, p) => n + p.count, 0)
  const meshes = {
    box: makeBoxMesh(box),
    tile: makeClayMesh(tileGeometry(), tile, at(0)),
    cap: makeClayMesh(halfRound(), cap, at(1)),
    rod: makeClayMesh(stripUv(new THREE.CylinderGeometry(0.5, 0.5, 1, 18)), rod, at(2)),
    disc: makeClayMesh(stripUv(new THREE.CylinderGeometry(1, 1, 1, 14)), disc, at(3)),
    fin: makeClayMesh(finialGeometry(), fin, at(4)),
    lan: lan.mesh(lanternGeometry(), enrich(new THREE.MeshStandardMaterial({ roughness: 0.8 }), lanE), depthFor({ ...lanE, key: 'lantern' })),
  }
  group.add(...Object.values(meshes))
  group.add(makePlaque())

  const counts = { timbers: box.count, tiles: tile.count + cap.count + disc.count + fin.count, lanterns: lan.count }
  return { group, meshes, counts, lanternGeometry }
}

function stripUv(g: THREE.BufferGeometry) {
  g.deleteAttribute('uv')
  return g
}

/** Name board under the eave: 朧居, read right to left as it would be. */
function makePlaque() {
  const map = new THREE.TextureLoader().load(plaqueUrl)
  map.colorSpace = THREE.NoColorSpace
  map.anisotropy = 8
  const g = new THREE.BoxGeometry(1.62, 0.72, 0.07)
  const mat = enrich(new THREE.MeshStandardMaterial({ roughness: 0.55 }), {
    key: 'plaque',
    uniforms: { tMark: { value: map } },
    vHead: 'uniform float uBuild; varying vec2 vU;',
    vBegin: 'vU=uv; transformed*=smoothstep(.93,1.,uBuild);',
    fHead: 'varying vec2 vU; uniform sampler2D tMark; uniform float uLamp; float gilt;',
    fColor: /* glsl */ `
float face=step(.034,vLPos.z); vec2 e=min(vU,1.-vU)*vec2(1.62,.72); float d=min(e.x,e.y);
gilt=max(texture2D(tMark,vU).r,smoothstep(.012,.0,abs(d-.075)-.004)*face)*face; float rim=(1.-smoothstep(.045,.052,d))*face;
diffuseColor.rgb=mix(vec3(.012,.020,.032),vec3(.62,.40,.15),gilt); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.028,.018),max(rim,1.-face));`,
    fRough: 'roughnessFactor=mix(.5,.34,gilt);',
    fMetal: 'metalnessFactor=gilt*.7;',
    fEmissive: 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.52,.24)*uLamp*mix(.35,1.1,gilt)*mix(1.15,.6,vU.y);',
  })
  const m = new THREE.Mesh(g, mat)
  m.position.set(0, 2.98, 5.93)
  m.rotation.x = 0.2
  return m
}
void U
