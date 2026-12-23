import * as THREE from 'three'
import { crystalGeometry, iceMaterial } from './crystals'
import { enrich } from './shading'
import { along, chamferBox, KIND, Parts, boxEnrich } from './parts'
import { range, rng } from './noise'
import { LAKE_Y } from './terrain'

export const NODES = [
  // The camera faces +z here, so +x is the left of the frame.
  { pos: new THREE.Vector3(8.6, LAKE_Y + 5.6, 100), rot: 0.22 },
  { pos: new THREE.Vector3(-8.2, LAKE_Y + 5.9, 104), rot: -0.3 },
]

/** Two tall floes, each with something lit inside it, in a field of broken ice. */
export function makeVentures(lantern: THREE.BufferGeometry) {
  const group = new THREE.Group()
  const mat = iceMaterial({ key: 'ice-floe', thickness: 0.9, attenuationDistance: 14, attenuationColor: new THREE.Color('#b4ced6'), roughness: 0.0, frost: 0.06, glow: 0.12, iridescence: 0.35, dispersion: 1.5 })
  const cheap = enrich(new THREE.MeshStandardMaterial({ color: '#9db1bd', roughness: 0.25, metalness: 0.1, flatShading: true, transparent: true, opacity: 0.62 }), {
    key: 'ice-cheap',
    fEmissive: 'totalEmissiveRadiance+=uSkyMid*pow(1.-abs(dot(normalize(vViewPosition),normal)),2.)*.9;',
  })
  const tower = crystalGeometry(77, 6, 0.42, 0.34)
  const r = rng(909)
  const towers = new THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>(tower, mat, 2)
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion()
  NODES.forEach((n, i) => {
    Q.setFromEuler(new THREE.Euler(i ? 0.05 : -0.04, n.rot + i * 1.9, i ? 0.1 : -0.09))
    M.compose(n.pos.clone().add(new THREE.Vector3(0, -0.6, 0)), Q, new THREE.Vector3(6.4, 11.2 + i, 6.0))
    towers.setMatrixAt(i, M)
  })
  towers.frustumCulled = false

  // Broken ice around the towers and far across the lake, opaque and cheap.
  const debris = crystalGeometry(31, 5, 0.46, 0.4)
  const spots: [number, number, number, number][] = []
  for (let i = 0; i < 90; i++) {
    const near = i < 46
    const n = NODES[i % 2].pos
    const a = r() * 6.28
    const d = near ? range(r, 3.6, 9) : 0
    const x = near ? n.x + Math.cos(a) * d : range(r, -80, 80)
    const z = near ? n.z + Math.sin(a) * d * 0.8 : range(r, 112, 210)
    if (Math.abs(x) < 3.2 && z < 125) continue
    if (!near && Math.abs(x) < 26) continue
    spots.push([x, z, near ? range(r, 0.6, 3.2) * (1.15 - d * 0.07) : range(r, 2, 8), r()])
  }
  const dm = enrich(new THREE.MeshPhysicalMaterial({ color: '#c3d0d6', roughness: 0.2, flatShading: true, iridescence: 0.12, iridescenceIOR: 1.35, envMapIntensity: 1.2, clearcoat: 0.5 }), {
    key: 'ice-debris',
    snow: 0.9,
    // cloudy white on the crowns, clear dark ice at the waterline, hairline cracks through both
    fColor: `float dH=clamp((vWPos.y-(${LAKE_Y.toFixed(1)}))*.42,0.,1.); float cl=vn3(vWPos*1.1)*.6+vn3(vWPos*3.7)*.4; float ck=smoothstep(.030,.0,abs(vn3(vWPos*1.9+4.)-.5));
diffuseColor.rgb*=mix(vec3(.16,.24,.28),vec3(.86),smoothstep(.0,.75,dH*.8+cl*.45-.12)); diffuseColor.rgb+=ck*.16;`,
    fRough: 'roughnessFactor=mix(.10,.62,smoothstep(.35,.8,cl));',
    fNormal: 'normal=bump(normal,vn3(vWPos*2.3)*.10+vn3(vWPos*9.)*.018,1.);',
    fEmissive: 'totalEmissiveRadiance+=uSkyMid*(.18+pow(1.-abs(dot(normalize(vViewPosition),normal)),2.)*.8)*(1.-gSnow*.6);',
  })
  const chunks = new THREE.InstancedMesh(debris, dm, spots.length)
  spots.forEach(([x, z, h, s], i) => {
    Q.setFromEuler(new THREE.Euler((s - 0.5) * 1.3, s * 20, (r() - 0.5) * 1.3))
    M.compose(new THREE.Vector3(x, LAKE_Y + h * 0.12, z), Q, new THREE.Vector3(h * 0.9, h, h * 0.9))
    chunks.setMatrixAt(i, M)
  })
  chunks.frustumCulled = false

  // What the ice is holding: a storehouse and a lantern.
  const p = new Parts(rng(12))
  const C = (h: string) => new THREE.Color(h)
  const o = NODES[0].pos.clone().add(new THREE.Vector3(0, 0.2, 0))
  const rot = new THREE.Matrix4().makeRotationY(0.5)
  const add = (x: number, y: number, z: number, sx: number, sy: number, sz: number, k: number, c: string) =>
    p.add(new THREE.Matrix4().makeTranslation(o.x, o.y, o.z).multiply(rot).multiply(new THREE.Matrix4().makeTranslation(x, y, z)), { x: sx, y: sy, z: sz }, k, C(c), 0, 0)
  const RED = '#8e2a1c', TILE = '#33424b', WOOD = '#5a3a26', GLOW = '#ffdca0', JADE = '#2f5a55', STONE = '#8d949c'
  add(0, -1.42, 0, 2.7, 0.2, 2.2, KIND.stone, STONE)
  add(0, -1.24, 0, 2.45, 0.18, 1.95, KIND.stone, '#a0a6ab')
  for (let i = 0; i < 3; i++) add(0, -1.47 + i * 0.09, 1.3 - i * 0.12, 0.8, 0.09, 0.3, KIND.stone, STONE)
  // lit walls behind a red frame, lattice bars across them
  add(0, -0.45, 0, 1.72, 1.36, 1.22, KIND.paper, GLOW)
  for (const x of [-1.02, -0.36, 0.36, 1.02]) for (const z of [-0.8, 0.8]) add(x, -0.42, z, 0.11, 1.48, 0.11, KIND.wood, RED)
  for (const x of [-1.02, 1.02]) add(x, -0.42, 0, 0.11, 1.48, 0.11, KIND.wood, RED)
  for (const z of [-0.63, 0.63]) {
    add(0, -0.96, z, 1.74, 0.36, 0.05, KIND.wood, WOOD)
    for (let i = 0; i < 13; i++) add(-0.84 + i * 0.14, -0.4, z, 0.022, 0.86, 0.04, KIND.wood, WOOD)
    for (const y of [-0.62, -0.42, -0.22, -0.02]) add(0, y, z, 1.7, 0.022, 0.045, KIND.wood, WOOD)
  }
  for (const z of [-0.8, 0.8]) { add(0, 0.27, z, 2.3, 0.15, 0.13, KIND.wood, JADE); add(0, 0.39, z, 2.36, 0.07, 0.2, KIND.wood, RED) }
  for (const x of [-1.02, 1.02]) add(x, 0.27, 0, 0.13, 0.15, 1.7, KIND.wood, JADE)
  // concave roof, laid in rows, lifted at the corners
  const world = new THREE.Matrix4().makeTranslation(o.x, o.y, o.z).multiply(rot)
  const slope = (x: number, k: number, side: number) => {
    const lift = Math.pow(Math.abs(x) / 1.6, 4) * 0.26 * k
    return new THREE.Vector3(x * (0.86 + 0.14 * k), 1.36 - 0.96 * Math.pow(k, 0.66) + lift, side * (0.04 + k * 1.3))
  }
  const bar3 = (a: THREE.Vector3, b: THREE.Vector3, h: number, d: number, c: string) => {
    const q = along(a, b, new THREE.Vector3(0, 1, 0))
    p.add(world.clone().multiply(q.m), { x: q.len + 0.02, y: h, z: d }, KIND.clay, C(c), 0, 0)
  }
  for (const side of [-1, 1])
    for (let c = 0; c <= 20; c++) {
      const x = -1.6 + c * 0.16
      for (let k = 0; k < 6; k++) {
        const a = slope(x, k / 6, side), b = slope(x, (k + 1) / 6, side)
        bar3(a, b, 0.05, 0.165, '#2a363e')
        a.y += 0.045; b.y += 0.045
        bar3(a, b, 0.06, 0.07, TILE)
      }
    }
  for (const x of [-1.12, 1.12]) for (let i = 0; i < 6; i++) add(x, 0.5 + i * 0.13, 0, 0.05, 0.14, 1.5 - i * 0.26, KIND.plaster, '#cdbfa6')
  add(0, 1.45, 0, 2.86, 0.17, 0.15, KIND.clay, '#26323a')
  for (const x of [-1, 1]) { add(x * 1.42, 1.62, 0, 0.13, 0.34, 0.13, KIND.clay, '#26323a'); add(x * 1.35, 1.82, 0, 0.22, 0.1, 0.11, KIND.clay, '#26323a') }
  const build1 = { ...boxEnrich, key: 'node-box', snow: 0, vWorld: '', vBegin: (boxEnrich.vBegin ?? '').replace('float kA=asmK();', 'float kA=1.;'), vNormal: '' , fEmissive: boxEnrich.fEmissive?.replace('uLamp*lit', '1.*1.') }
  const store = p.mesh(chamferBox(), enrich(new THREE.MeshStandardMaterial({ roughness: 0.8 }), build1))

  const lm = enrich(new THREE.MeshStandardMaterial({ color: '#c8402c', roughness: 0.8 }), {
    key: 'node-lantern',
    fColor: 'float capm=step(.428,abs(vLPos.y)); float tas=step(vLPos.y,-.52); diffuseColor.rgb=mix(vec3(.42,.035,.018),mix(vec3(.46,.29,.10),vec3(.36,.03,.02),tas),capm);',
    // red silk over sixteen ribs, brightest where the flame sits
    fEmissive: 'float rib=abs(sin(atan(vLPos.z,vLPos.x)*8.)); float gl=exp(-pow(vLPos.y*2.1+.1,2.)*1.6)*(.35+.65*pow(abs(dot(normal,normalize(vViewPosition))),1.6))*(1.-.5*smoothstep(.35,.0,rib)); totalEmissiveRadiance+=mix(vec3(.62,.060,.018),vec3(1.6,.55,.16),gl*gl)*gl*(1.-capm)*(1.5+.08*sin(uTime*6.));',
  })
  const lamp = new THREE.Mesh(lantern, lm)
  lamp.position.copy(NODES[1].pos).add(new THREE.Vector3(0, 0.1, 0))
  lamp.scale.set(3.1, 3.5, 3.1)

  group.add(chunks, store, lamp, towers)

  const hits = NODES.map((n, i) => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.9, 15, 8), new THREE.MeshBasicMaterial())
    h.position.copy(n.pos)
    h.updateMatrixWorld()
    h.userData.index = i
    return h
  })
  return {
    group,
    hits,
    lamp,
    /** The mirror pass uses a plain material: refraction inside a reflection is wasted work. */
    mirror(on: boolean) {
      towers.material = on ? cheap : mat
    },
    update(t: number, hover: number) {
      lamp.rotation.y = t * 0.25
      lamp.rotation.z = Math.sin(t * 0.7) * 0.05
      mat.emissiveIntensity = 1
      lm.emissiveIntensity = hover === 1 ? 1.4 : 1
    },
  }
}
