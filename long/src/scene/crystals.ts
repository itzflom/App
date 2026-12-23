import * as THREE from 'three'
import { enrich, U } from './shading'
import { blossomMaterial } from './tree'
import { clamp, range, rng, smooth } from './noise'

/** A crystal: uneven hexagonal column with off-axis points at both ends. */
export function crystalGeometry(seed: number, sides = 6, waist = 0.36, topLen = 0.42) {
  const r = rng(seed)
  const rings: THREE.Vector3[][] = []
  const at = (y: number, rad: number, tw: number, jy: number) =>
    Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2 + tw
      const k = rad * range(r, 0.8, 1.15)
      return new THREE.Vector3(Math.cos(a) * k, y + range(r, -jy, jy), Math.sin(a) * k)
    })
  rings.push(at(-0.5, waist * 0.92, 0, 0.09), at(0.5 - topLen * 0.4, waist, 0.06, 0.13))
  const tip = new THREE.Vector3(range(r, -0.1, 0.1), 0.5 + topLen, range(r, -0.1, 0.1))
  const tail = new THREE.Vector3(range(r, -0.14, 0.14), -0.5 - topLen * range(r, 0.3, 0.75), range(r, -0.14, 0.14))
  const pos: number[] = []
  const tri = (...v: THREE.Vector3[]) => v.forEach((p) => pos.push(p.x, p.y, p.z))
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    const a = rings[0][i], b = rings[0][j], c = rings[1][i], d = rings[1][j]
    tri(a, c, b); tri(b, c, d)
    tri(c, tip, d)
    tri(a, b, tail)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

export function iceMaterial(o: Partial<THREE.MeshPhysicalMaterialParameters> & { key: string; glow?: number; frost?: number }) {
  const { key, glow = 0.12, frost = 0.6, ...p } = o
  return enrich(
    new THREE.MeshPhysicalMaterial({
      color: '#f5fafb',
      transmission: 1,
      roughness: 0.045,
      metalness: 0,
      ior: 1.31,
      thickness: 1.6,
      attenuationColor: new THREE.Color('#a8ccd2'),
      attenuationDistance: 8,
      dispersion: 2.5,
      side: THREE.DoubleSide,
      iridescence: 0.45,
      iridescenceIOR: 1.35,
      iridescenceThicknessMinimum: 120,
      iridescenceThicknessMaximum: 480,
      envMapIntensity: 1.8,
      specularIntensity: 1,
      clearcoat: 0.6,
      clearcoatRoughness: 0.1,
      flatShading: true,
      ...p,
    }),
    {
      key,
      fHead: 'float gFr;',
      fRough: `float frost=smoothstep(.52,.78,vn3(vLPos*vec3(4.,2.4,4.)+3.)); roughnessFactor=mix(roughnessFactor,.42,frost*${frost.toFixed(2)});`,
      fNormal: `normal=bump(normal,vn3(vLPos*vec3(5.,2.,5.))*.045,1.);`,
      fEmissive: /* glsl */ `
gFr=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.6);
float vein=smoothstep(.035,.0,abs(vn3(vLPos*3.1+1.7)-.5));
totalEmissiveRadiance+=mix(uSkyMid,uSnowTint,.5)*(gFr*.5+vein*.10+frost*.06)*${glow.toFixed(3)}*4.;`,
    },
  )
}

interface Shard { p: THREE.Vector3; s: THREE.Vector3; q: THREE.Quaternion; ax: THREE.Vector3; w: number; ph: number; fall: number; g: number }

export function makeCrystals(count: number, blossoms: THREE.BufferGeometry) {
  const r = rng(314)
  const geos = [crystalGeometry(3, 6, 0.3, 0.42), crystalGeometry(8, 5, 0.4, 0.3), crystalGeometry(21, 7, 0.22, 0.6)]
  const shards: Shard[] = []
  let guard = 0
  while (shards.length < count && guard++ < 4000) {
    const p = new THREE.Vector3(range(r, -17, 17), range(r, -37, -11), range(r, 46, 82))
    // Leave a corridor for the camera.
    const cx = Math.sin(p.y * 0.12) * 1.5
    if (Math.hypot(p.x - cx, (p.z - 59) * 0.55) < 3.1) continue
    const big = r() < 0.2
    const h = big ? range(r, 3.2, 5.4) : range(r, 0.7, 2.3)
    if (shards.some((o) => o.p.distanceTo(p) < (o.s.y + h) * 0.62)) continue
    const w = h * range(r, 0.62, 0.95)
    shards.push({
      p, s: new THREE.Vector3(w, h, w),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(range(r, -0.9, 0.9), r() * 6.28, range(r, -0.9, 0.9))),
      ax: new THREE.Vector3(range(r, -1, 1), range(r, -0.4, 1), range(r, -1, 1)).normalize(),
      w: range(r, 0.05, 0.22) * (r() < 0.5 ? -1 : 1) * (big ? 0.45 : 1),
      ph: r() * 6.28, fall: range(r, 3, 11), g: Math.floor(r() * 3),
    })
  }
  const mat = iceMaterial({ key: 'ice-shard', thickness: 1.7, glow: 0.2 })
  const meshes = geos.map((g, gi) => {
    const m = new THREE.InstancedMesh(g, mat, shards.filter((s) => s.g === gi).length)
    m.frustumCulled = false
    return m
  })
  // Plum blossoms caught in the ice, opaque so the transmission pass can bend them.
  const held = shards.flatMap((s, i) => (s.s.y > 1.5 ? Array.from({ length: s.s.y > 3 ? 7 : 3 }, () => ({ i, o: new THREE.Vector3(range(r, -0.13, 0.13), range(r, -0.34, 0.34), range(r, -0.13, 0.13)), e: new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6)), k: range(r, 0.05, 0.085) })) : []))
  const petals = new THREE.InstancedMesh(blossoms, blossomMaterial('blossom-ice'), held.length)
  petals.frustumCulled = false

  const group = new THREE.Group()
  group.add(...meshes, petals)
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3()
  const cur = shards.map(() => new THREE.Matrix4())
  const rot = shards.map(() => new THREE.Quaternion())
  const loc = shards.map(() => new THREE.Vector3())

  return {
    group,
    shards,
    update(time: number, p: number, still: boolean) {
      const n = [0, 0, 0]
      const t = still ? 0 : time
      shards.forEach((s, i) => {
        // They drift down and settle as the scroll passes through.
        const k = smooth(0.4, 0.58, p + (s.ph - 3.14) * 0.008)
        P.copy(s.p)
        P.y += (1 - k) * s.fall + Math.sin(t * 0.4 + s.ph) * 0.18
        P.x += Math.sin(t * 0.23 + s.ph * 2) * 0.12
        Q.setFromAxisAngle(s.ax, s.w * t + (1 - k) * 2.4 + s.ph * 0.2).multiply(s.q)
        const a = clamp((p - 0.432) / 0.02)
        S.copy(s.s).multiplyScalar(0.001 + 0.999 * a)
        M.compose(P, Q, S)
        cur[i].copy(M); rot[i].copy(Q); loc[i].copy(P)
        meshes[s.g].setMatrixAt(n[s.g]++, M)
      })
      meshes.forEach((m) => (m.instanceMatrix.needsUpdate = true))
      held.forEach((h, i) => {
        const s = shards[h.i]
        P.copy(h.o).multiply(s.s).applyQuaternion(rot[h.i]).add(loc[h.i])
        const k = h.k * s.s.y * 0.55
        M.compose(P, Q.copy(rot[h.i]).multiply(h.e), S.set(k, k, k))
        petals.setMatrixAt(i, M)
      })
      petals.instanceMatrix.needsUpdate = true
    },
  }
}
void U
