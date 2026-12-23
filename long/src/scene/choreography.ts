import * as THREE from 'three'
import { clamp } from './noise'

export interface Waypoint { id: string; label: string; at: number; from: number }
/** `at` is where a breadcrumb click lands, `from` is where the act begins. */
export const WAYPOINTS: Waypoint[] = [
  { id: 'mist', label: 'Mist', at: 0, from: 0 },
  { id: 'house', label: 'House', at: 0.355, from: 0.15 },
  { id: 'ice', label: 'Breath', at: 0.545, from: 0.445 },
  { id: 'keepers', label: 'Keepers', at: 0.745, from: 0.66 },
  { id: 'long', label: 'Lóng', at: 1, from: 0.84 },
]

type K = { p: number; e: [number, number, number]; t: [number, number, number]; f: number }
const KEYS: K[] = [
  { p: 0.0, e: [30, 78, 92], t: [-2, 0, -4], f: 36 },
  { p: 0.07, e: [22, 48, 72], t: [-1, 2, 0], f: 37 },
  { p: 0.13, e: [8, 21, 52], t: [0, 4, 0], f: 38 },
  { p: 0.19, e: [-7, 6.5, 33], t: [0, 4.2, 0], f: 38 },
  { p: 0.26, e: [-17, 3.6, 21.5], t: [-0.6, 4.3, 0], f: 38 },
  { p: 0.31, e: [-10, 2.7, 27], t: [-0.8, 5.0, 0], f: 39 },
  { p: 0.365, e: [4.2, 2.5, 31], t: [-3.4, 6.2, 0], f: 39 },
  { p: 0.41, e: [14.5, 6.6, 31], t: [-0.6, 3.6, 5], f: 41 },
  { p: 0.445, e: [9, 5.5, 41], t: [1, -9, 45], f: 44 },
  { p: 0.48, e: [1.5, -9, 47], t: [0, -21, 62], f: 46 },
  { p: 0.52, e: [-2.2, -17, 47], t: [0.6, -21.5, 64], f: 45 },
  { p: 0.57, e: [2.2, -25, 48.5], t: [0, -28, 68], f: 44 },
  { p: 0.62, e: [0.6, -34, 55], t: [0, -36.5, 78], f: 43 },
  { p: 0.68, e: [-0.4, -40.8, 66], t: [0, -39.6, 100], f: 41 },
  { p: 0.75, e: [0.2, -42.2, 73.5], t: [0.1, -38.6, 104], f: 40 },
  { p: 0.8, e: [0.2, -42.6, 86], t: [0.3, -37.0, 118], f: 40 },
  { p: 0.86, e: [0.3, -42.8, 106], t: [0.6, -32.5, 150], f: 41 },
  { p: 0.93, e: [0.8, -40.2, 115], t: [1.0, -31.8, 158], f: 40 },
  { p: 1.0, e: [1.4, -37.6, 119.5], t: [2.6, -34.4, 158], f: 38 },
]

/** Monotone-in-time cubic Hermite, so camera speed never jumps at a key. */
function track(p: number, get: (k: K) => number) {
  let i = 0
  while (i < KEYS.length - 2 && p > KEYS[i + 1].p) i++
  const k0 = KEYS[Math.max(0, i - 1)], k1 = KEYS[i], k2 = KEYS[i + 1], k3 = KEYS[Math.min(KEYS.length - 1, i + 2)]
  const h = k2.p - k1.p
  const t = clamp((p - k1.p) / h)
  const y1 = get(k1), y2 = get(k2)
  const m1 = i === 0 ? 0 : ((y2 - get(k0)) / (k2.p - k0.p)) * h
  const m2 = i >= KEYS.length - 2 ? 0 : ((get(k3) - y1) / (k3.p - k1.p)) * h
  const t2 = t * t, t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * y1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * y2 + (t3 - t2) * m2
}

export function pose(p: number, eye: THREE.Vector3, target: THREE.Vector3) {
  eye.set(track(p, (k) => k.e[0]), track(p, (k) => k.e[1]), track(p, (k) => k.e[2]))
  target.set(track(p, (k) => k.t[0]), track(p, (k) => k.t[1]), track(p, (k) => k.t[2]))
  return track(p, (k) => k.f)
}

/**
 * Flights keep an even pace to the eye. Where the camera turns hard, like over the cliff edge, the same stretch
 * of path counts for more, so it takes longer. `pace` measures a position that way and `unpace` turns it back.
 */
const STEPS = 1000
const PACE = (() => {
  const e = new THREE.Vector3(), t = new THREE.Vector3(), e0 = new THREE.Vector3(), t0 = new THREE.Vector3()
  const cost: number[] = [], sum = [0]
  for (let i = 0; i <= STEPS; i++) {
    pose(i / STEPS, e, t)
    const far = e.distanceTo(t)
    t.sub(e).normalize()
    if (i) cost.push(Math.max(1, ((t.angleTo(t0) + (0.4 * e.distanceTo(e0)) / far) * STEPS) / 14))
    t0.copy(t)
    e0.copy(e)
  }
  for (let i = 0; i < STEPS; i++) {
    const near = cost.slice(Math.max(0, i - 14), i + 15)
    sum.push(sum[i] + near.reduce((a, b) => a + b, 0) / near.length / STEPS)
  }
  return sum
})()
export const pace = (p: number) => {
  const x = clamp(p) * STEPS, i = Math.min(STEPS - 1, Math.floor(x))
  return PACE[i] + (PACE[i + 1] - PACE[i]) * (x - i)
}
export const unpace = (s: number) => {
  let a = 0, b = STEPS
  while (b - a > 1) { const m = (a + b) >> 1; if (PACE[m] <= s) a = m; else b = m }
  return clamp((a + (s - PACE[a]) / (PACE[b] - PACE[a])) / STEPS)
}

export const actAt = (p: number) => {
  let a = 0
  WAYPOINTS.forEach((w, i) => { if (p >= w.from) a = i })
  return a
}
