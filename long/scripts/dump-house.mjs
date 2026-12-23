// Writes the assembled house as raw geometry and light probes for blender/bake_house.py.
import { createServer } from 'vite'
import { writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
const out = process.argv[2]
await mkdir(out, { recursive: true })
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(_) {} }) }
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { buildHouse } = await vite.ssrLoadModule('/src/scene/house.ts')
const { height } = await vite.ssrLoadModule('/src/scene/terrain.ts')
const THREE = await vite.ssrLoadModule('three')
const { meshes } = buildHouse()

const pos = [], tri = [], alb = [], emi = [], probeP = [], probeN = [], layout = {}
const v = new THREE.Vector3(), n = new THREE.Vector3(), M = new THREE.Matrix4(), N = new THREE.Matrix3()
let seed = 7
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const SUB = 3 // jittered probes per baked value
for (const [name, m] of Object.entries(meshes)) {
  const g = m.geometry, P = g.getAttribute('position'), B = g.getAttribute('aBev'), No = g.getAttribute('normal')
  const S = g.getAttribute('aSize'), K = g.getAttribute('aKind'), T = g.getAttribute('aTint')
  const perVert = name === 'box'
  layout[name] = { count: m.count, first: probeP.length / 3 / SUB, per: perVert ? P.count : 1 }
  for (let i = 0; i < m.count; i++) {
    m.getMatrixAt(i, M)
    N.getNormalMatrix(M)
    const base = pos.length / 3
    const s = [S.getX(i), S.getY(i), S.getZ(i)]
    const kind = K.getX(i), sd = K.getY(i) * 7.3
    const bv = Math.min(kind === 3 ? 0.06 : 0.022, Math.min(...s) * (kind === 3 ? 0.3 : 0.22))
    const f = sd - Math.floor(sd), t = Math.min(1, Math.max(0, (f - 0.15) / 0.25))
    const glow = name === 'lan' ? 1 : kind === 2 ? 0.55 * t * t * (3 - 2 * t) : 0
    const a = Math.min(0.8, 0.3 * T.getX(i) + 0.6 * T.getY(i) + 0.1 * T.getZ(i) + 0.05)
    for (let j = 0; j < P.count; j++) {
      const p = [P.getX(j), P.getY(j), P.getZ(j)]
      if (perVert) { const b = [B.getX(j), B.getY(j), B.getZ(j)]; v.set(...p.map((q, k) => q * s[k] * 0.5 + b[k] * bv)) } else v.set(...p.map((q, k) => q * s[k]))
      const lit = name === 'lan' && Math.abs(p[1]) > 0.43 ? 0 : glow
      v.applyMatrix4(M); pos.push(v.x, v.y, v.z); alb.push(a); emi.push(lit)
    }
    const ix = g.index
    for (let j = 0; j < (ix ?? P).count; j++) tri.push(base + (ix ? ix.getX(j) : j))
    if (perVert) {
      for (let j = 0; j < P.count; j++) {
        const nn = [No.getX(j), No.getY(j), No.getZ(j)]
        const ax = nn.findIndex((q) => Math.abs(q) > 0.5)
        for (let q = 0; q < SUB; q++) {
          v.set(...[0, 1, 2].map((k) => Math.sign([P.getX(j), P.getY(j), P.getZ(j)][k]) * s[k] * 0.5 * (k === ax ? 1 : 0.2 + 0.75 * rnd())))
          v.applyMatrix4(M); n.set(...nn).applyMatrix3(N).normalize()
          probeP.push(v.x, v.y, v.z); probeN.push(n.x, n.y, n.z)
        }
      }
    } else {
      for (let q = 0; q < SUB; q++) {
        // Tiles and caps look up; columns, discs and ridge ends look away from the house.
        v.setFromMatrixPosition(M)
        if (name === 'tile' || name === 'cap') { n.set(0, 1, 0).applyMatrix3(N).normalize(); v.addScaledVector(n, name === 'tile' ? 0.05 : 0.14); v.addScaledVector(new THREE.Vector3().setFromMatrixColumn(M, 0).normalize(), (rnd() - 0.5) * 0.2) }
        else { const a2 = ((q + rnd()) / SUB) * 6.283; n.set(Math.cos(a2), 0.1, Math.sin(a2)).normalize(); v.addScaledVector(n, Math.max(s[0], s[2]) * 0.55); v.y += (rnd() - 0.5) * s[1] * 0.7 }
        probeP.push(v.x, v.y, v.z); probeN.push(n.x, n.y, n.z)
      }
    }
  }
}
// ground patch
const G = { x0: -26, z0: -20, size: 54, n: 384 }
const gh = []
for (let j = 0; j < G.n; j++) for (let i = 0; i < G.n; i++) gh.push(height(G.x0 + ((i + 0.5) / G.n) * G.size, G.z0 + ((j + 0.5) / G.n) * G.size))
const w = (f, a) => writeFile(join(out, f), Buffer.from(a.buffer))
await w('pos.f32', new Float32Array(pos)); await w('tri.u32', new Uint32Array(tri)); await w('alb.f32', new Float32Array(alb)); await w('emi.f32', new Float32Array(emi))
await w('pp.f32', new Float32Array(probeP)); await w('pn.f32', new Float32Array(probeN)); await w('gh.f32', new Float32Array(gh))
await writeFile(join(out, 'layout.json'), JSON.stringify({ SUB, G, layout }))
console.log(JSON.stringify(layout), 'verts', pos.length / 3, 'tris', tri.length / 3, 'probes', probeP.length / 3)
await vite.close()
process.exit(0)
