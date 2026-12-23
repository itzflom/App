import * as THREE from 'three'
import { ASSEMBLE, depthFor, enrich, type Enrich } from './shading'
import type { Rng } from './noise'

export const KIND = { wood: 0, plaster: 1, paper: 2, stone: 3, clay: 4, brass: 5, black: 6 } as const

const X = new THREE.Vector3()
const Y = new THREE.Vector3()
const Z = new THREE.Vector3()

/** Collects instances that fly in on their own offset, spin and delay. */
export class Parts {
  m: THREE.Matrix4[] = []
  size: number[] = []
  col: number[] = []
  kind: number[] = []
  from: number[] = []
  spin: number[] = []
  constructor(private r: Rng) {}
  get count() {
    return this.m.length
  }
  add(m: THREE.Matrix4, size: THREE.Vector3Like, kind: number, color: THREE.Color, delay: number, lift = 5) {
    const r = this.r
    this.m.push(m)
    this.size.push(size.x, size.y, size.z)
    this.col.push(color.r, color.g, color.b)
    this.kind.push(kind, r())
    const px = m.elements[12]
    const pz = m.elements[14]
    const a = Math.atan2(px, pz) + (r() - 0.5) * 1.4
    const d = lift * (0.6 + r() * 0.9)
    this.from.push(Math.sin(a) * d, d * (0.35 + r() * 1.1), Math.cos(a) * d, Math.min(1, Math.max(0, delay + (r() - 0.5) * 0.05)))
    this.spin.push(r() - 0.5, r() - 0.5, r() - 0.5, (r() - 0.5) * 7)
  }
  attach(g: THREE.BufferGeometry) {
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(this.size), 3))
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(this.col), 3))
    g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(this.kind), 2))
    g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(new Float32Array(this.from), 4))
    g.setAttribute('aSpin', new THREE.InstancedBufferAttribute(new Float32Array(this.spin), 4))
  }
  mesh(g: THREE.BufferGeometry, mat: THREE.Material, depth?: THREE.Material) {
    this.attach(g)
    const im = new THREE.InstancedMesh(g, mat, this.count)
    this.m.forEach((m, i) => im.setMatrixAt(i, m))
    im.frustumCulled = false
    im.castShadow = !!depth
    im.receiveShadow = true
    if (depth) im.customDepthMaterial = depth
    return im
  }
}

export function basis(p: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3) {
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(p)
}

/** Matrix for a bar running from a to b, with `up` as its height direction. */
export function along(a: THREE.Vector3, b: THREE.Vector3, up = new THREE.Vector3(0, 1, 0)) {
  X.subVectors(b, a)
  const len = X.length()
  X.divideScalar(len || 1)
  Z.crossVectors(X, up).normalize()
  Y.crossVectors(Z, X).normalize()
  const mid = a.clone().add(b).multiplyScalar(0.5)
  return { m: basis(mid, X.clone(), Y.clone(), Z.clone()), len }
}

/**
 * Unit chamfered box. `position` holds the corner sign and `aBev` the inset
 * direction, so the bevel keeps the same width at every timber size.
 */
export function chamferBox() {
  const pos: number[] = []
  const bev: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const id = (ax: number, sx: number, sy: number, sz: number) =>
    ax * 8 + (sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 4 : 0)
  for (let ax = 0; ax < 3; ax++)
    for (const sz of [-1, 1])
      for (const sy of [-1, 1])
        for (const sx of [-1, 1]) {
          pos.push(sx, sy, sz)
          bev.push(ax === 0 ? 0 : -sx, ax === 1 ? 0 : -sy, ax === 2 ? 0 : -sz)
          nor.push(ax === 0 ? sx : 0, ax === 1 ? sy : 0, ax === 2 ? sz : 0)
        }
  const P = (i: number) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).addScaledVector(new THREE.Vector3(bev[i * 3], bev[i * 3 + 1], bev[i * 3 + 2]), 0.1)
  const tri = (a: number, b: number, c: number) => {
    const A = P(a), B = P(b), C = P(c)
    const n = B.clone().sub(A).cross(C.clone().sub(A))
    if (n.dot(A.add(B).add(C)) < 0) idx.push(a, c, b)
    else idx.push(a, b, c)
  }
  const quad = (a: number, b: number, c: number, d: number) => { tri(a, b, c); tri(a, c, d) }
  for (const s of [-1, 1]) {
    quad(id(0, s, -1, -1), id(0, s, 1, -1), id(0, s, 1, 1), id(0, s, -1, 1))
    quad(id(1, -1, s, -1), id(1, 1, s, -1), id(1, 1, s, 1), id(1, -1, s, 1))
    quad(id(2, -1, -1, s), id(2, 1, -1, s), id(2, 1, 1, s), id(2, -1, 1, s))
    for (const t of [-1, 1]) {
      quad(id(0, s, t, -1), id(0, s, t, 1), id(1, s, t, 1), id(1, s, t, -1))
      quad(id(0, s, -1, t), id(0, s, 1, t), id(2, s, 1, t), id(2, s, -1, t))
      quad(id(1, -1, s, t), id(1, 1, s, t), id(2, 1, s, t), id(2, -1, s, t))
      for (const u of [-1, 1]) tri(id(0, s, t, u), id(1, s, t, u), id(2, s, t, u))
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aBev', new THREE.Float32BufferAttribute(bev, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

/** Set once the bake has loaded; every house material reads the same texture. */
export const BAKE = { tLit: { value: null as THREE.Texture | null } }
/** Lantern bounce and occlusion, fading in as each part reaches its place. */
export const litBy = (first: number, per: number) => ({
  vHead: `uniform sampler2D tLit; varying vec2 vLit;`,
  vEnd: `{ int li=${first}+gl_InstanceID*${per}${per > 1 ? '+gl_VertexID' : ''}; vLit=mix(vec2(1.,0.),texelFetch(tLit,ivec2(li%512,li/512),0).rg,smoothstep(.7,1.,kA)); vLit.y*=vLit.y*6.; }`,
  fHead: 'varying vec2 vLit;',
  // On a face seen edge-on, anti-aliasing reads past the corners the light is stored at. Unclamped, that is a row of white sparks.
  fLight: `vec2 li=clamp(vLit,vec2(0.),vec2(1.,6.));
reflectedLight.indirectDiffuse*=li.x; reflectedLight.indirectSpecular*=li.x; reflectedLight.directDiffuse*=mix(.55,1.,li.x);
reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.47,.19)*li.y*uLamp*.62;`,
})
const lit = (e: Enrich, key: string, first: number, per: number): Enrich => {
  const l = litBy(first, per)
  return { ...e, key: `${e.key}-${key}`, uniforms: { ...e.uniforms, ...BAKE }, vHead: `${e.vHead}\n${l.vHead}`, vWorld: `${e.vWorld}\n${l.vEnd}`, fHead: `${e.fHead}\n${l.fHead}`, fLight: l.fLight }
}

export const PART_VERT = /* glsl */ `${ASSEMBLE.head}
attribute vec3 aSize,aTint; attribute vec2 aKind;
varying vec3 vTint,vSize; varying vec2 vKind;
#ifdef CHAMFER
attribute vec3 aBev;
#endif`

const boxBegin = /* glsl */ `
vTint=aTint; vSize=aSize; vKind=aKind;
float bv=min(.022,min(aSize.x,min(aSize.y,aSize.z))*.22);
if(aKind.x>2.5&&aKind.x<3.5) bv=min(.06,min(aSize.x,min(aSize.y,aSize.z))*.3);
transformed=position*aSize*.5+aBev*bv; vLPos=transformed;
${ASSEMBLE.begin}`

const SURFACE = /* glsl */ `varying vec3 vTint,vSize; varying vec2 vKind; uniform float uLamp; float gH;
float is(float k){ return step(abs(vKind.x-k),.25); }`

export const boxEnrich: Enrich = {
  key: 'parts-box',
  snow: 0.86,
  vHead: '#define CHAMFER\n' + PART_VERT,
  vNormal: ASSEMBLE.normal,
  vBegin: boxBegin,
  vWorld: ASSEMBLE.world,
  fHead: SURFACE,
  fColor: /* glsl */ `
vec3 q=vLPos; float seed=vKind.y*57.; gH=0.;
vec3 base=vTint;
if(is(0.)>.5||is(6.)>.5){
  // grain follows the longest side of the timber
  vec3 g=vSize.x>vSize.y&&vSize.x>vSize.z?q.xyz:(vSize.y>vSize.z?q.yzx:q.zxy);
  float ring=vn3(vec3(g.x*1.1,g.yz*16.)+seed); float fine=vn3(vec3(g.x*3.,g.yz*85.)+seed);
  gH=ring*.6+fine*.4; base*=.62+.62*ring; base*=.82+.36*fine; base*=.8+.4*vKind.y;
}
if(is(1.)>.5){ float m=vn3(q*2.2+seed)*.6+vn3(q*14.+seed)*.3; base*=.84+.26*m; gH=m*.3; base*=mix(.8,1.,smoothstep(-.5,.1,q.y/vSize.y)); }
if(is(2.)>.5){ base*=.9+.1*vn3(q*30.); }
if(is(3.)>.5){ float m=vn3(q*4.+seed)*.6+vn3(q*22.+seed)*.4; base*=.6+.7*m; gH=m*1.3; }
if(is(4.)>.5){ base*=.75+.5*vKind.y; }
diffuseColor.rgb=base;`,
  fRough: /* glsl */ `roughnessFactor=mix(roughnessFactor,.62,is(0.)); roughnessFactor=mix(roughnessFactor,.42,is(4.)); roughnessFactor=mix(roughnessFactor,.32,is(5.));`,
  fMetal: `metalnessFactor=is(5.);`,
  fNormal: `normal=bump(normal,gH*.012*(1.-gSnow),1.);`,
  fEmissive: /* glsl */ `
if(is(2.)>.5){
  vec2 f=vLPos.xy/vSize.xy; float lit=smoothstep(.15,.4,fract(vKind.y*7.3));
  float fall=exp(-dot(f-vec2((vKind.y-.5)*.6,-.18),f-vec2((vKind.y-.5)*.6,-.18))*2.2);
  float fib=.9+.18*vn3(vLPos*vec3(60.,22.,1.)+vKind.y*30.);
  float flick=1.+.03*sin(uTime*7.+vKind.y*40.)+.02*sin(uTime*13.+vKind.y*90.);
  totalEmissiveRadiance+=mix(vec3(.9,.34,.10),vec3(1.,.66,.30),fall)*fall*fib*flick*uLamp*lit*1.9;
}`,
}

export const makeBoxMesh = (p: Parts) =>
  p.mesh(
    chamferBox(),
    enrich(new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.85 }), lit(boxEnrich, 'house', 0, 24)),
    depthFor({ ...boxEnrich, key: 'parts-box' }),
  )

export const clayEnrich: Enrich = {
  key: 'parts-clay',
  snow: 0.94,
  vHead: PART_VERT,
  vNormal: ASSEMBLE.normal,
  vBegin: `vTint=aTint; vSize=aSize; vKind=aKind; transformed*=aSize; ${ASSEMBLE.begin}`,
  vWorld: ASSEMBLE.world,
  fHead: SURFACE,
  fColor: /* glsl */ `gH=vn3(vWPos*9.); diffuseColor.rgb=vTint*(.66+.55*vKind.y)*(.85+.3*gH);`,
  fRough: `roughnessFactor=.46+.2*gH;`,
}
export const makeClayMesh = (g: THREE.BufferGeometry, p: Parts, first: number) =>
  p.mesh(
    g,
    enrich(new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.5, metalness: 0.05, side: THREE.DoubleSide }), lit(clayEnrich, String(first), first, 1)),
    depthFor({ ...clayEnrich, key: 'parts-clay' }),
  )
