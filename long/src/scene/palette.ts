import * as THREE from 'three'
import { U } from './shading'
import { clamp } from './noise'

/**
 * Time of day is tied to scroll: dawn mist, dusk, under-ice teal, moonlit night.
 * `ink` is the HUD colour, flipped from dark to light when the sky goes dark.
 */
interface Key {
  p: number
  top: string
  mid: string
  low: string
  glow: string
  glowI: number
  fog: number
  key: string
  keyI: number
  dir: [number, number, number]
  hemiS: string
  hemiG: string
  hemiI: number
  snow: string
  env: number
  exposure: number
  ink: string
}

const KEYS: Key[] = [
  { p: 0.0, top: '#8f9b9d', mid: '#c4c9c8', low: '#dedfda', glow: '#fff0da', glowI: 0.2, fog: 0.0035, key: '#fff1de', keyI: 2.0, dir: [-0.5, 0.75, 0.45], hemiS: '#cfd9dd', hemiG: '#8c949a', hemiI: 1.5, snow: '#eceff0', env: 0.5, exposure: 1.0, ink: '#1a2226' },
  { p: 0.11, top: '#a3adaf', mid: '#c5cbc9', low: '#dcdedb', glow: '#fff0da', glowI: 0.22, fog: 0.022, key: '#fff1de', keyI: 1.9, dir: [-0.55, 0.65, 0.4], hemiS: '#cfd9dd', hemiG: '#8c949a', hemiI: 1.5, snow: '#eceff0', env: 0.5, exposure: 1.0, ink: '#1a2226' },
  { p: 0.2, top: '#5d727f', mid: '#a0abb0', low: '#cbcdcb', glow: '#ffe2c2', glowI: 0.3, fog: 0.0095, key: '#ffe9d0', keyI: 2.3, dir: [-0.72, 0.5, 0.26], hemiS: '#a9bcc8', hemiG: '#7a838a', hemiI: 1.2, snow: '#e4e9ec', env: 0.45, exposure: 1.0, ink: '#1a2226' },
  { p: 0.31, top: '#1c2e3c', mid: '#4d606d', low: '#938f88', glow: '#d9a87c', glowI: 0.3, fog: 0.0082, key: '#f3cfa9', keyI: 1.25, dir: [-0.82, 0.3, -0.12], hemiS: '#5f7a8e', hemiG: '#383f47', hemiI: 0.85, snow: '#cfd8df', env: 0.28, exposure: 1.04, ink: '#f2eee6' },
  { p: 0.42, top: '#0b1620', mid: '#243441', low: '#58626a', glow: '#b58d6c', glowI: 0.2, fog: 0.0095, key: '#9fb3c8', keyI: 0.8, dir: [-0.7, 0.5, -0.25], hemiS: '#40586c', hemiG: '#20262d', hemiI: 0.8, snow: '#b9c6d1', env: 0.25, exposure: 1.06, ink: '#f2eee6' },
  { p: 0.5, top: '#b4c3c9', mid: '#4d5d66', low: '#1a242a', glow: '#dcefee', glowI: 0.5, fog: 0.017, key: '#e2eaec', keyI: 2.6, dir: [-0.3, 0.9, 0.2], hemiS: '#6f838c', hemiG: '#11181c', hemiI: 0.9, snow: '#c4ced3', env: 1.3, exposure: 1.04, ink: '#eef4f3' },
  { p: 0.6, top: '#91a3ac', mid: '#35454f', low: '#131b21', glow: '#cfe4e8', glowI: 0.4, fog: 0.015, key: '#d6e0e5', keyI: 2.1, dir: [-0.2, 0.9, 0.1], hemiS: '#5f747f', hemiG: '#0e151a', hemiI: 0.85, snow: '#b6c2c9', env: 1.2, exposure: 1.04, ink: '#eef4f3' },
  { p: 0.7, top: '#0c151d', mid: '#22303a', low: '#46515a', glow: '#c8c2b4', glowI: 0.14, fog: 0.0062, key: '#cbd6e2', keyI: 1.7, dir: [-0.4, 0.6, -0.5], hemiS: '#51667a', hemiG: '#14191f', hemiI: 0.8, snow: '#b3bfc9', env: 0.7, exposure: 1.05, ink: '#f0ede6' },
  { p: 0.8, top: '#070c12', mid: '#17212a', low: '#38434c', glow: '#c9bfae', glowI: 0.13, fog: 0.0050, key: '#dcdfe2', keyI: 1.7, dir: [0.1, 0.5, 0.9], hemiS: '#43576a', hemiG: '#11161b', hemiI: 0.78, snow: '#a9b5c0', env: 0.7, exposure: 1.06, ink: '#f3efe6' },
  { p: 0.9, top: '#050a10', mid: '#121e28', low: '#303e49', glow: '#cdbfa8', glowI: 0.12, fog: 0.0043, key: '#ffeccb', keyI: 2.3, dir: [0.08, 0.42, 0.9], hemiS: '#465a6c', hemiG: '#14191e', hemiI: 0.85, snow: '#aab4bd', env: 0.6, exposure: 1.08, ink: '#f5f0e5' },
  { p: 1.0, top: '#04080d', mid: '#0f1a23', low: '#2c3a45', glow: '#cdbfa8', glowI: 0.12, fog: 0.0041, key: '#ffeccb', keyI: 2.4, dir: [0.05, 0.4, 0.9], hemiS: '#4a5e70', hemiG: '#161b20', hemiI: 0.9, snow: '#aab4bd', env: 0.6, exposure: 1.1, ink: '#f5f0e5' },
]

type Compiled = Omit<Key, 'top' | 'mid' | 'low' | 'glow' | 'key' | 'hemiS' | 'hemiG' | 'snow' | 'ink' | 'dir'> & {
  c: THREE.Color[]
  d: THREE.Vector3
}
const compiled: Compiled[] = KEYS.map((k) => ({
  ...k,
  c: [k.top, k.mid, k.low, k.glow, k.key, k.hemiS, k.hemiG, k.snow, k.ink].map((h) => new THREE.Color(h)),
  d: new THREE.Vector3(...k.dir).normalize(),
}))

export class Palette {
  key = new THREE.DirectionalLight('#fff', 1)
  hemi = new THREE.HemisphereLight('#fff', '#888', 1)
  ink = new THREE.Color()
  exposure = 1
  env = 1
  dir = new THREE.Vector3()

  update(p: number, fog: THREE.FogExp2) {
    let i = 0
    while (i < compiled.length - 2 && p > compiled[i + 1].p) i++
    const a = compiled[i]
    const b = compiled[i + 1]
    const x = clamp((p - a.p) / (b.p - a.p))
    const t = x * x * (3 - 2 * x)
    const num = (k: 'glowI' | 'fog' | 'keyI' | 'hemiI' | 'env' | 'exposure') => a[k] + (b[k] - a[k]) * t
    const col = (n: number, out: THREE.Color) => out.lerpColors(a.c[n], b.c[n], t)
    col(0, U.uSkyTop.value)
    col(1, U.uSkyMid.value)
    col(2, U.uSkyLow.value)
    col(3, U.uGlow.value).multiplyScalar(num('glowI'))
    col(4, this.key.color)
    col(5, this.hemi.color)
    col(6, this.hemi.groundColor)
    col(7, U.uSnowTint.value)
    // The HUD flips quickly, so it never sits at mid-grey on a mid-grey sky.
    this.ink.lerpColors(a.c[8], b.c[8], clamp((x - 0.42) / 0.16))
    this.key.intensity = num('keyI')
    this.hemi.intensity = num('hemiI')
    this.env = num('env')
    this.exposure = num('exposure')
    this.dir.lerpVectors(a.d, b.d, t).normalize()
    fog.density = num('fog')
    fog.color.copy(U.uSkyLow.value)
  }
}
