/** Seeded randomness and value noise shared by every generator. */
export type Rng = () => number

export function rng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const range = (r: Rng, a: number, b: number) => a + (b - a) * r()
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

function hash2(x: number, y: number) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function noise2(x: number, y: number) {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10)
  return (
    lerp(
      lerp(hash2(xi, yi), hash2(xi + 1, yi), u),
      lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u),
      v,
    ) *
      2 -
    1
  )
}

export function fbm2(x: number, y: number, oct = 5) {
  let a = 0.5
  let s = 0
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x, y)
    const nx = x * 1.6 + y * 1.2
    y = y * 1.6 - x * 1.2
    x = nx + 7.3
    a *= 0.5
  }
  return s
}

export function ridged2(x: number, y: number, oct = 5) {
  let a = 0.5
  let s = 0
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(noise2(x, y))
    s += a * n * n
    const nx = x * 1.6 + y * 1.2
    y = y * 1.6 - x * 1.2
    x = nx + 3.1
    a *= 0.5
  }
  return s
}
