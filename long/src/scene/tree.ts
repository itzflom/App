import * as THREE from 'three'
import { depthFor, enrich } from './shading'
import { range, rng, type Rng } from './noise'

interface Seg { a: THREE.Vector3; b: THREE.Vector3; ra: number; rb: number }

/** Recursive old-plum growth: crooked, angular, thick base to thin whips. */
export function growBranches(r: Rng, origin: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, depth: number, segs: Seg[], tips: THREE.Vector3[], up = 0.1) {
  let p = origin.clone()
  let d = dir.clone().normalize()
  let rr = rad
  const steps = 4
  for (let i = 0; i < steps; i++) {
    d.add(new THREE.Vector3(range(r, -0.42, 0.42), range(r, -0.24, 0.3) + up, range(r, -0.42, 0.42))).normalize()
    const q = p.clone().addScaledVector(d, (len / steps) * range(r, 0.8, 1.2))
    const rn = rr * (i === steps - 1 ? 0.7 : 0.88)
    segs.push({ a: p, b: q, ra: rr, rb: rn })
    if (depth <= 2) for (let k = 0; k < (depth === 0 ? 3 : 2); k++) tips.push(p.clone().lerp(q, r()).add(new THREE.Vector3(range(r, -1, 1), range(r, -0.6, 1), range(r, -1, 1)).normalize().multiplyScalar(rn + 0.05)))
    if (depth > 0 && i > 0) {
      const side = new THREE.Vector3(range(r, -1, 1), range(r, -0.1, 0.9), range(r, -1, 1)).normalize()
      growBranches(r, q, d.clone().multiplyScalar(0.5).add(side), len * range(r, 0.52, 0.72), rn * 0.6, depth - 1, segs, tips, up)
    }
    p = q
    rr = rn
  }
}

export function tubeFrom(segs: Seg[], sides = 6) {
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const x = new THREE.Vector3(), y = new THREE.Vector3(), d = new THREE.Vector3()
  for (const s of segs) {
    d.subVectors(s.b, s.a).normalize()
    x.set(0.31, 0.2, 0.93).cross(d).normalize()
    y.crossVectors(d, x)
    const base = pos.length / 3
    const n = s.ra > 0.08 ? sides + 3 : s.ra > 0.025 ? sides : 4
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2
      const nx = x.x * Math.cos(a) + y.x * Math.sin(a)
      const ny = x.y * Math.cos(a) + y.y * Math.sin(a)
      const nz = x.z * Math.cos(a) + y.z * Math.sin(a)
      const e = 0.06 * s.ra
      pos.push(s.a.x + nx * s.ra - d.x * e, s.a.y + ny * s.ra - d.y * e, s.a.z + nz * s.ra - d.z * e)
      pos.push(s.b.x + nx * s.rb + d.x * e, s.b.y + ny * s.rb + d.y * e, s.b.z + nz * s.rb + d.z * e)
      nor.push(nx, ny, nz, nx, ny, nz)
    }
    for (let i = 0; i < n; i++) {
      const a = base + i * 2
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

/** Five-petal plum blossom. `aC` runs from the centre (0) to the petal rim (1). */
export function blossomGeometry() {
  const pos: number[] = []
  const c: number[] = []
  const idx: number[] = []
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2
    const base = pos.length / 3
    pos.push(0, 0, 0); c.push(0)
    const K = 7
    for (let i = 0; i <= K; i++) {
      const t = (i / K) * 2 - 1
      const w = t * 0.72
      const rad = 0.98 * Math.cos(t * 1.15) + 0.04
      pos.push(Math.cos(a + w * 0.85) * rad, 0.18 + 0.3 * rad * rad - 0.1 * Math.abs(t), Math.sin(a + w * 0.85) * rad)
      c.push(Math.min(1, rad))
    }
    for (let i = 0; i < K; i++) idx.push(base, base + 2 + i, base + 1 + i)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aC', new THREE.Float32BufferAttribute(c, 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export function blossomMaterial(key: string, vBegin = '') {
  return enrich(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 }), {
    key,
    vHead: 'attribute float aC; varying float vC,vR; uniform float uReveal,uBuild;',
    vBegin: `vC=aC; vR=fract(dot(instanceMatrix[3].xyz,vec3(3.17,7.31,5.77))); ${vBegin}`,
    fHead: 'varying float vC,vR; uniform float uLamp;',
    fColor: `diffuseColor.rgb=mix(vec3(.38,.05,.06),mix(vec3(.66,.36,.35),vec3(.86,.74,.70),vR),smoothstep(.02,.55,vC)); diffuseColor.rgb=mix(vec3(.62,.44,.16),diffuseColor.rgb,smoothstep(.0,.16,vC));`,
    fEmissive: `totalEmissiveRadiance+=diffuseColor.rgb*(.05+vec3(1.,.5,.22)*uLamp*.55/(1.+.035*dot(vWPos-vec3(-5.,3.,7.),vWPos-vec3(-5.,3.,7.))));`,
  })
}

export function makeTree() {
  const r = rng(4242)
  const segs: Seg[] = []
  const tips: THREE.Vector3[] = []
  growBranches(r, new THREE.Vector3(0, -0.4, 0), new THREE.Vector3(0.42, 1, 0.12), 4.6, 0.4, 4, segs, tips, 0.06)
  const g = tubeFrom(segs)
  const grow = `float gt=smoothstep(.18,.62,uBuild); float hh=length(transformed)/9.; transformed*=smoothstep(0.,.12,gt); transformed=mix(transformed*vec3(.2,.2,.2),transformed,smoothstep(hh*.7,hh*.7+.3,gt)); transformed.x+=sin(uTime*.8+transformed.y*.7)*.012*transformed.y;`
  const e = {
    key: 'bark',
    snow: 0.9,
    vHead: 'uniform float uBuild;',
    vBegin: grow,
    fColor: `float bk=vn3(vWPos*vec3(9.,3.,9.)); diffuseColor.rgb=mix(vec3(.022,.016,.018),vec3(.12,.085,.075),bk);`,
    fNormal: `normal=bump(normal,vn3(vWPos*vec3(14.,5.,14.))*.03*(1.-gSnow),1.);`,
    fHead: 'uniform float uLamp;',
    fLight: `{ vec3 L=vec3(-5.,3.2,7.)-vWPos; float d2=dot(L,L); vec3 ln=inverseTransformDirection(normal,viewMatrix); reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.47,.19)*max(dot(ln,L/sqrt(d2)),0.)*uLamp*5./(1.+d2*.22); }`,
  }
  const trunk = new THREE.Mesh(g, enrich(new THREE.MeshStandardMaterial({ roughness: 0.95 }), e))
  trunk.castShadow = true
  trunk.receiveShadow = true
  trunk.customDepthMaterial = depthFor(e)
  trunk.frustumCulled = false

  const bg = blossomGeometry()
  const n = Math.min(tips.length, 2600)
  const im = new THREE.InstancedMesh(
    bg,
    blossomMaterial('blossom', `transformed*=smoothstep(.72+.2*vR,.8+.2*vR,uBuild); vec3 bo=instanceMatrix[3].xyz; `),
    n,
  )
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler()
  for (let i = 0; i < n; i++) {
    const t = tips[Math.floor((i / n) * tips.length)]
    Q.setFromEuler(E.set(range(r, -1.3, 1.3), r() * 6.28, range(r, -1.3, 1.3)))
    const s = range(r, 0.06, 0.115)
    M.compose(t, Q, new THREE.Vector3(s, s, s))
    im.setMatrixAt(i, M)
  }
  im.frustumCulled = false
  const group = new THREE.Group()
  group.add(trunk, im)
  return { group, blossomGeometry: bg, tips: n }
}
