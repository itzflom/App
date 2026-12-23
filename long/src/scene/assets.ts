import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import headGlb from '../assets/dragon-head.glb?url'
import headC from '../assets/dragon-head-color.webp?url'
import headN from '../assets/dragon-head-normal.webp?url'
import headO from '../assets/dragon-head-orm.webp?url'
import legGlb from '../assets/dragon-leg.glb?url'
import legC from '../assets/dragon-leg-color.webp?url'
import legN from '../assets/dragon-leg-normal.webp?url'
import legO from '../assets/dragon-leg-orm.webp?url'
import pinesUrl from '../assets/pines.webp?url'
import rangeHouse from '../assets/range-house.webp?url'
import rangeLake from '../assets/range-lake.webp?url'
import houseLight from '../assets/house-light.bin?url'
import snowLight from '../assets/snow-light.webp?url'

/** One sculpt baked by blender/build_dragon.py. */
export interface Baked { geometry: THREE.BufferGeometry; color: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture }
export interface Assets {
  head: Baked; leg: Baked
  pines: THREE.Texture
  ranges: { house: THREE.Texture; lake: THREE.Texture }
  /** Path-traced lantern light and occlusion: one texel per timber corner or tile. */
  houseLight: THREE.DataTexture
  snowLight: THREE.Texture
}

/** The claude.ai build carries these files inside the script as data: URLs, which fetch may not be allowed to open there. */
const bytes = async (u: string): Promise<ArrayBuffer> => {
  if (u.startsWith('data:')) return Uint8Array.from(atob(u.slice(u.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer
  const r = await fetch(u)
  if (!r.ok) throw new Error(`${u} answered ${r.status}`)
  return r.arrayBuffer()
}

export async function loadAssets(aniso: number): Promise<Assets> {
  const tl = new THREE.TextureLoader(), gl = new GLTFLoader()
  const tex = async (u: string, srgb = false) => {
    const t = await tl.loadAsync(u)
    t.flipY = false
    t.anisotropy = aniso
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    return t
  }
  const mesh = async (u: string) => {
    let g: THREE.BufferGeometry | null = null
    ;(await gl.parseAsync(await bytes(u), '')).scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) g = (o as THREE.Mesh).geometry })
    if (!g) throw new Error('No mesh in the file')
    ;(g as THREE.BufferGeometry).computeVertexNormals()
    return g as THREE.BufferGeometry
  }
  const part = async (g: string, c: string, n: string, o: string): Promise<Baked> => {
    const [geometry, color, normal, orm] = await Promise.all([mesh(g), tex(c, true), tex(n), tex(o)])
    return { geometry, color, normal, orm }
  }
  const light = async () => {
    const raw = new Uint8Array(await bytes(houseLight))
    const w = 512, h = Math.ceil(raw.length / 2 / w), d = new Uint8Array(w * h * 2)
    d.set(raw)
    const t = new THREE.DataTexture(d, w, h, THREE.RGFormat, THREE.UnsignedByteType)
    t.needsUpdate = true
    return t
  }
  const [head, leg, pines, house, lake, hl, sl] = await Promise.all([
    part(headGlb, headC, headN, headO), part(legGlb, legC, legN, legO),
    tex(pinesUrl), tex(rangeHouse), tex(rangeLake), light(), tex(snowLight),
  ])
  for (const t of [house, lake]) { t.wrapS = THREE.ClampToEdgeWrapping; t.anisotropy = 2 }
  return { head, leg, pines, ranges: { house, lake }, houseLight: hl, snowLight: sl }
}
