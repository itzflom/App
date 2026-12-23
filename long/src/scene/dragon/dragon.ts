import * as THREE from 'three'
import gsap from 'gsap'
import { enrich } from '../shading'
import { clamp, range, rng, smooth } from '../noise'
import type { Baked } from '../assets'

const N = 160
const SCALE = 1.5
const LENGTH = 96
/** Matches blender/head_form.py. The jaw is sculpted open by A0 and posed from there. */
const EYE = { pos: new THREE.Vector3(0.68, 0.62, 0.62), r: 0.325, dir: new THREE.Vector3(0.62, 0.1, 0.78).normalize() }
const JAW = /* glsl */ `const vec3 HINGE=vec3(0.,-.06,-.38); const float A0=.36;
mat3 jawR(float w,float a){ float t=w*(a-A0),c=cos(t),s=sin(t); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }`
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** Three flights: far behind the house, below the crystals, and the arrival. */
const PATHS = [
  { from: 0.25, to: 0.455, a: 40, b: 300, pts: [V(-170, 40, -50), V(-120, 24, -56), V(-74, 40, -50), V(-36, 31, -52), V(2, 41, -50), V(38, 31, -54), V(76, 42, -52), V(120, 28, -60), V(180, 40, -70), V(240, 40, -80)] },
  { from: 0.455, to: 0.665, a: 40, b: 250, pts: [V(150, -40, 150), V(104, -26, 128), V(64, -36, 112), V(30, -24, 104), V(0, -34, 106), V(-30, -22, 104), V(-64, -34, 112), V(-104, -20, 130), V(-160, -30, 160)] },
  {
    from: 0.735, to: 1.01, a: 0, b: 1, pts: [
      V(-170, 60, 420), V(-120, 44, 372), V(-70, 20, 330), V(-24, 4, 290), V(22, -8, 262), V(54, -18, 232), V(56, -30, 204),
      V(34, -38, 188), V(4, -39, 186), V(-20, -36, 183), V(-33, -27, 177), V(-29, -15, 171), V(-13, -9.5, 168), V(4, -12, 167), V(13.5, -20, 164),
      V(13, -29, 159), V(9, -36.5, 154), V(3, -39.6, 150.5), V(-2.6, -38.4, 146.5), V(-2.2, -36.4, 140.6),
    ],
  },
]

const SPINE = /* glsl */ `
uniform highp sampler2D uSpine;
void spineAt(float s,out vec3 C,out float R,out vec3 Nn,out vec3 Bn,out vec3 Tn){
  float x=clamp(s,0.,1.)*${(N - 1).toFixed(1)}; int i=int(min(floor(x),${(N - 2).toFixed(1)})); float f=x-float(i);
  vec4 a=mix(texelFetch(uSpine,ivec2(i,0),0),texelFetch(uSpine,ivec2(i+1,0),0),f);
  C=a.xyz; R=a.w;
  Nn=normalize(mix(texelFetch(uSpine,ivec2(i,1),0).xyz,texelFetch(uSpine,ivec2(i+1,1),0).xyz,f));
  Bn=normalize(mix(texelFetch(uSpine,ivec2(i,2),0).xyz,texelFetch(uSpine,ivec2(i+1,2),0).xyz,f));
  Tn=normalize(cross(Bn,Nn));
}`

/** Body thickness from neck (0) to tail tip (1), in head units. */
function girth(s: number) {
  const neck = 0.89 - 0.04 * smooth(0, 0.035, s) + 0.36 * smooth(0.04, 0.2, s)
  const tail = 1 - 0.94 * Math.pow(smooth(0.42, 1.0, s), 0.82)
  return neck * tail
}

/** Whiskers and chin strands: aT runs root to tip, the shader hangs and sways them. */
function whiskerGeometry() {
  const pos: number[] = [], t: number[] = [], dir: number[] = [], w: number[] = [], idx: number[] = []
  const add = (o: number[], d: number[], len: number, rad: number, ph: number) => {
    const M = 34, S = 7, base = pos.length / 3
    for (let i = 0; i <= M; i++) for (let j = 0; j <= S; j++) {
      pos.push(...o); t.push(i / M, (j / S) * Math.PI * 2); dir.push(...d); w.push(len, rad, ph)
    }
    for (let i = 0; i < M; i++) for (let j = 0; j < S; j++) {
      const a = base + i * (S + 1) + j
      idx.push(a, a + S + 1, a + 1, a + 1, a + S + 1, a + S + 2)
    }
  }
  for (const s of [-1, 1]) {
    add([s * 0.54, 0.10, 2.1], [s * 0.9, -0.34, 0.42], 5.4, 0.058, s)
    add([s * 0.82, 0.02, 0.62], [s * 0.96, -0.14, -0.2], 2.3, 0.034, 2 + s)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map(() => 0), 3))
  g.setAttribute('aT', new THREE.Float32BufferAttribute(t, 2))
  g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3))
  g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 3))
  g.setIndex(idx)
  return g
}

/** Shared by head and legs: object-space normals carried through whatever moved the vertex. */
const bakedMaps = (b: Baked) => ({ tC: { value: b.color }, tN: { value: b.normal }, tO: { value: b.orm } })
const BAKED = {
  fHead: 'varying vec2 vB; varying mat3 vNM; uniform sampler2D tC,tN,tO; vec3 orm;',
  fColor: 'orm=texture2D(tO,vB).rgb; diffuseColor.rgb=texture2D(tC,vB).rgb*mix(.55,1.,orm.r);',
  fNormal: 'normal=normalize(vNM*(texture2D(tN,vB).xyz*2.-1.)); nonPerturbedNormal=normal;',
  fLight: `float ao=orm.r; reflectedLight.indirectDiffuse*=ao; reflectedLight.indirectSpecular*=ao*ao; reflectedLight.directDiffuse*=mix(.45,1.,ao); reflectedLight.directSpecular*=mix(.2,1.,ao);
#ifdef USE_CLEARCOAT
clearcoatSpecularIndirect*=ao*ao; clearcoatSpecularDirect*=ao;
#endif`,
}

export class Dragon {
  group = new THREE.Group()
  head = new THREE.Group()
  /** Invisible hit target around the head. */
  hit = new THREE.Mesh(new THREE.SphereGeometry(2.6 * SCALE, 12, 10), new THREE.MeshBasicMaterial())
  /** 0 closed, 1 widest gummy yawn. */
  mood = { jaw: 0.24, squint: 0, puff: -1, look: 0 }
  private tex: THREE.DataTexture
  private data = new Float32Array(N * 3 * 4)
  private curves = PATHS.map((p) => {
    const c = new THREE.CatmullRomCurve3(p.pts, false, 'centripetal')
    c.arcLengthDivisions = 700
    return { c, len: c.getLength() }
  })
  private legs: THREE.InstancedMesh
  private eyes: THREE.InstancedMesh
  private uJaw = { value: 0.2 }
  private uBlink = { value: 0 }
  private uSquint = { value: 0 }
  private uHeadM = { value: new THREE.Matrix4() }
  private uLegM = { value: [0, 1, 2, 3].map(() => new THREE.Matrix4()) }
  private uPuff = { value: -1 }
  private uMouth = { value: new THREE.Vector3() }
  private uMouthD = { value: new THREE.Vector3(0, 0, -1) }
  private puff: THREE.Points
  private fine: THREE.Object3D[] = []
  private scales: THREE.Mesh
  private cut: { far: THREE.InstancedBufferGeometry; near: THREE.InstancedBufferGeometry | null }
  private gaze = new THREE.Vector2()
  private nextBlink = 2
  private yawned = false
  private headQ = new THREE.Quaternion()

  constructor(baked: { head: Baked; leg: Baked }, low = false) {
    this.tex = new THREE.DataTexture(this.data, N, 3, THREE.RGBAFormat, THREE.FloatType)
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter
    const uSpine = { value: this.tex }

    // ---------- body: dark skin under the scales, ivory plates along the belly ----------
    const rings = 460, seg = 34
    const st: number[] = [], idx: number[] = []
    for (let i = 0; i <= rings; i++) for (let j = 0; j <= seg; j++) st.push(i / rings, (j / seg) * Math.PI * 2, 0)
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j
      idx.push(a, a + 1, a + seg + 1, a + 1, a + seg + 2, a + seg + 1)
    }
    const bg = new THREE.BufferGeometry()
    bg.setAttribute('position', new THREE.Float32BufferAttribute(st, 3))
    bg.setAttribute('normal', new THREE.Float32BufferAttribute(st, 3))
    bg.setIndex(idx)
    const bodyMat = enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.4, side: THREE.DoubleSide }), {
      key: 'dragon-body',
      uniforms: { uSpine },
      vHead: SPINE + 'varying vec2 vST; varying vec3 sP; ',
      vNormal: /* glsl */ `vec3 sC,sN,sB,sT; float sR; vST=position.xy; spineAt(position.x,sC,sR,sN,sB,sT);
float ct=cos(position.y),sn=sin(position.y); objectNormal=normalize(sN*ct+sB*sn);
sP=sC+(sN*ct*(ct<0.?.92:1.04)+sB*sn*.97)*sR;`,
      vWorld: 'wp=vec4(sP,1.);',
      fHead: 'varying vec2 vST; float bP,bBelly,gap;',
      fColor: /* glsl */ `
float up=cos(vST.y); bBelly=smoothstep(-.36,-.50,up);
float k=vST.x*${(LENGTH * 1.25).toFixed(1)}; float saw=fract(k-pow(abs(sin(vST.y)),2.)*.4); bP=smoothstep(0.,.10,saw)*(1.-saw*.6);
gap=smoothstep(.0,.13,saw)*smoothstep(1.,.95,saw);
float grain=vn2(vec2(k*14.,vST.y*7.));
vec3 plate=mix(vec3(.52,.44,.29),vec3(.70,.64,.49),bP)*(.82+.25*grain); plate=mix(vec3(.10,.055,.035),plate,gap);
plate=mix(plate,vec3(.34,.10,.045),smoothstep(-.62,-.46,up)*.55);
diffuseColor.rgb=mix(vec3(.006,.012,.014),plate,bBelly);`,
      fRough: 'roughnessFactor=mix(.6,.44,bBelly);',
      fNormal: 'normal=bump(normal,bP*bBelly*.09,1.);',
      fLight: 'float bo=mix(.35,1.,gap)*mix(1.,.7,smoothstep(-.5,-1.,cos(vST.y))); reflectedLight.indirectDiffuse*=bo; reflectedLight.directDiffuse*=mix(.5,1.,bo);',
    })
    const body = new THREE.Mesh(bg, bodyMat)
    body.frustumCulled = false

    // ---------- carp scales: a shallow shield with a gilt rim ----------
    const shield = (U: number, W: number, inst?: THREE.InstancedBufferAttribute) => {
      const g = new THREE.InstancedBufferGeometry()
      const p: number[] = [], id: number[] = [], e: number[] = []
      for (let i = 0; i <= U; i++) for (let j = 0; j <= W; j++) {
        const u = i / U, v = (j / W) * 2 - 1
        const w = u < 0.4 ? 0.57 : 0.57 * Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.4) / 0.6, 2.1)))
        p.push(v * w, 0.03 + u * 0.2 + (1 - v * v) * 0.1 - Math.max(0, u - 0.72) * 0.24, u * 1.32)
        e.push(Math.max(u, Math.pow(Math.abs(v), 3) * smooth(0.25, 0.7, u)))
      }
      for (let i = 0; i < U; i++) for (let j = 0; j < W; j++) {
        const a = i * (W + 1) + j
        id.push(a, a + W + 1, a + 1, a + 1, a + W + 1, a + W + 2)
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
      g.setAttribute('aE', new THREE.Float32BufferAttribute(e, 1))
      g.setIndex(id)
      g.computeVertexNormals()
      if (inst) { g.setAttribute('aI', inst); g.instanceCount = inst.count }
      return g
    }
    let rows: THREE.InstancedBufferAttribute
    {
      const r = rng(88)
      const inst: number[] = []
      let s = 0.004, row = 0
      while (s < 0.985) {
        const R = girth(s)
        const cols = Math.max(5, Math.round(17 * Math.min(1, 0.55 + R * 0.42)))
        const span = 1.98
        for (let c = 0; c < cols; c++) {
          const th = -span + ((c + (row % 2 ? 0.5 : 0)) * 2 * span) / (cols - 0.5)
          if (th > span) continue
          inst.push(s, th, ((span * 2) / cols) * R * SCALE * 1.04, r())
        }
        s += (0.78 * SCALE * Math.max(0.24, R) * ((span * 2) / cols)) / LENGTH
        row++
      }
      rows = new THREE.InstancedBufferAttribute(new Float32Array(inst), 4)
    }
    // The full scale is only worth its triangles up close, on a big screen.
    this.cut = { far: shield(4, 4, rows), near: low ? null : shield(7, 8, rows) }
    const scaleMat = enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.28, side: THREE.DoubleSide }), {
      key: 'dragon-scale',
      uniforms: { uSpine },
      vHead: SPINE + 'attribute vec4 aI; attribute float aE; varying float vE,vR,vU; varying vec2 vST; vec3 sP;',
      vNormal: /* glsl */ `vec3 sC,sN,sB,sT; float sR; spineAt(aI.x,sC,sR,sN,sB,sT); vE=aE; vR=aI.w; vST=aI.xy; vU=position.z/1.32;
float ct=cos(aI.y),sn=sin(aI.y); vec3 O=normalize(sN*ct*1.06+sB*sn*.97); vec3 S=normalize(cross(O,sT));
float br=1.+.05*sin(uTime*1.6-aI.x*40.);
sP=sC+(sN*ct*1.02+sB*sn*.95)*sR+(S*position.x+O*position.y*br+sT*position.z)*aI.z;
objectNormal=normalize(S*normal.x+O*normal.y+sT*normal.z);`,
      vWorld: 'wp=vec4(sP,1.);',
      fHead: 'varying float vE,vR,vU; varying vec2 vST; float ridge,rim;',
      fColor: /* glsl */ `
float up=cos(vST.y);
// ink on the back, jade on the flank, celadon where the belly plates start
vec3 c=mix(vec3(.22,.32,.25),vec3(.030,.110,.092),smoothstep(-.42,.18,up));
c=mix(c,vec3(.0070,.0200,.0225),smoothstep(.25,.92,up));
c*=.62+.76*vR;
ridge=sin(atan(vLPos.x,vLPos.z+.25)*34.)*smoothstep(.15,.5,vU); c*=1.+ridge*.10;
rim=smoothstep(.80,.93,vE); c*=mix(.30,1.1,smoothstep(.10,.62,vU));
diffuseColor.rgb=mix(c,vec3(.50,.315,.12)*(.75+.5*vR),rim*mix(.35,.85,smoothstep(-.3,.6,up)));`,
      fRough: 'roughnessFactor=mix(.42,.34,rim);',
      fMetal: 'metalnessFactor=rim*.75;',
      fNormal: 'normal=bump(normal,ridge*.010+smoothstep(.74,.86,vE)*.02,1.);',
      fLight: 'float so=mix(.18,1.,smoothstep(.05,.6,vU)); reflectedLight.indirectDiffuse*=so; reflectedLight.indirectSpecular*=so; reflectedLight.directSpecular*=so;',
    })
    const scales = (this.scales = new THREE.Mesh(this.cut.far, scaleMat))
    scales.frustumCulled = false

    // ---------- flame crest: one ribbon from nape to tail ----------
    const K = 74, per = 9, rowsF = 6
    const cp: number[] = [], ci: number[] = []
    for (let k = 0; k < K; k++) {
      const base = cp.length / 3
      for (let i = 0; i <= per; i++) for (let j = 0; j <= rowsF; j++) cp.push(k + (i / per) * 0.999, j / rowsF, k)
      for (let i = 0; i < per; i++) for (let j = 0; j < rowsF; j++) {
        const a = base + i * (rowsF + 1) + j
        ci.push(a, a + rowsF + 1, a + 1, a + 1, a + rowsF + 1, a + rowsF + 2)
      }
    }
    const cg = new THREE.BufferGeometry()
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3))
    cg.setAttribute('normal', new THREE.Float32BufferAttribute(cp, 3))
    cg.setIndex(ci)
    const crest = new THREE.Mesh(cg, enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.52, clearcoat: 0.2, clearcoatRoughness: 0.4, side: THREE.DoubleSide }), {
      key: 'dragon-crest',
      uniforms: { uSpine },
      vHead: SPINE + 'varying vec2 vF; varying float vH; vec3 sP; float hsh(float n){ return fract(sin(n*91.7)*4375.5); }',
      vNormal: /* glsl */ `
vec3 sC,sN,sB,sT; float sR; float f=fract(position.x),t=position.y,id=position.z;
float s=(position.x+.4)/${K.toFixed(1)}*.985; spineAt(s,sC,sR,sN,sB,sT);
float big=mix(.72,1.12,hsh(id)); float env=smoothstep(0.,.05,s)*mix(1.,1.5,smoothstep(.6,.95,s));
// each flame swells from the front, then hooks back over the next one
float prof=sin(pow(f,.72)*2.6+.12); float h=(sR*.98+.12)*big*env*max(prof,.04);
float lean=t*t*(.75+.55*f)*h*1.25; float wave=sin(uTime*1.5-position.x*.8)*.10*t*t*h;
sP=sC+sN*(sR*1.0+h*t*(1.-.18*t))+sT*(lean)+sB*(wave+(hsh(id+3.)-.5)*.22*h*t);
vF=vec2(f,t); vH=h; objectNormal=normalize(sB+sN*.12*sin(f*18.));`,
      vWorld: 'wp=vec4(sP,1.);',
      fHead: 'varying vec2 vF; varying float vH; float rb;',
      fColor: /* glsl */ `
rb=sin((vF.x+vF.y*.32)*26.); float tip=smoothstep(.35,1.,vF.y);
vec3 c=mix(vec3(.012,.026,.028),vec3(.34,.026,.010),smoothstep(.06,.42,vF.y)); c=mix(c,vec3(.62,.24,.05),tip*tip*.85);
c*=.78+.22*rb; diffuseColor.rgb=mix(c,vec3(.58,.36,.13),smoothstep(.90,.97,vF.y)*.9);`,
      fNormal: 'normal=bump(normal,rb*.022,1.);',
      fEmissive: 'float bk=pow(max(dot(normalize(vWPos-cameraPosition),uGlowDir),0.),3.); totalEmissiveRadiance+=diffuseColor.rgb*bk*smoothstep(.1,.9,vF.y)*.35;',
      fLight: 'reflectedLight.indirectDiffuse*=mix(.3,1.,smoothstep(0.,.5,vF.y)); reflectedLight.directSpecular*=diffuseColor.rgb*1.6; reflectedLight.indirectSpecular*=diffuseColor.rgb*1.6;',
    }))
    crest.frustumCulled = false

    // ---------- groom: locks rooted on the sculpt itself ----------
    const mg = new THREE.InstancedBufferGeometry()
    {
      const p: number[] = [], id: number[] = []
      const S = 12
      for (let i = 0; i <= S; i++) for (const v of [-1, 0, 1]) p.push(v, i / S, v === 0 ? 1 : 0)
      for (let i = 0; i < S; i++) for (const j of [0, 1]) {
        const a = i * 3 + j
        id.push(a, a + 1, a + 3, a + 1, a + 4, a + 3)
      }
      mg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
      mg.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3))
      mg.setIndex(id)
      const r = rng(17)
      const A: number[] = [], B: number[] = [], D: number[] = []
      // kind: 0 skull, 1 jaw, 2..5 legs, 9 body
      const lock = (kind: number, root: number[], dir: number[], len: number, wd: number) => {
        A.push(kind, r(), len, r()); B.push(...root, wd); D.push(...dir)
      }
      const P = baked.head.geometry.getAttribute('position'), Nn = baked.head.geometry.getAttribute('normal'), J = baked.head.geometry.getAttribute('_jaw')
      const ruff: number[] = [], beard: number[] = []
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i)
        if (z < -0.98 && z > -2.25 && y < 1.25 && (Math.abs(x) > 0.2 || y > 0)) ruff.push(i)
        if (J.getX(i) > 0.9 && z > 0.75 && z < 2.35 && Nn.getY(i) < -0.55 && Math.abs(x) < 0.34) beard.push(i)
      }
      const at = (i: number) => [P.getX(i), P.getY(i), P.getZ(i)]
      const no = (i: number) => V(Nn.getX(i), Nn.getY(i), Nn.getZ(i))
      // Clumps first, then strands inside each clump, so it reads as combed locks.
      for (let c = 0; c < 74; c++) {
        const i0 = ruff[Math.floor(r() * ruff.length)]
        const [cx, cy, cz] = at(i0), n = no(i0)
        const low = smooth(0.1, -0.6, cy)
        const len = range(r, 2.0, 3.5) * (1 - 0.42 * low), sw = range(r, -0.3, 0.3)
        const dir = n.clone().multiplyScalar(0.8).add(V(sw, 0.16 - low * 0.35, -0.95)).normalize()
        for (let k = 0; k < 9; k++) {
          const e = 0.13
          const d = dir.clone().add(V(range(r, -e, e), range(r, -e, e), range(r, -e, e))).normalize()
          lock(0, [cx + range(r, -e, e) - n.x * 0.12, cy + range(r, -e, e) - n.y * 0.12, cz + range(r, -e, e)], [d.x, d.y, d.z], len * range(r, 0.62, 1.06), range(r, 0.055, 0.12))
        }
      }
      for (let c = 0; c < 46 && beard.length; c++) {
        const i = beard[Math.floor(r() * beard.length)], q = at(i)
        const d = V(q[0] * 0.5, -1, -0.5 + range(r, -0.15, 0.15)).normalize()
        lock(1, [q[0], q[1] + 0.06, q[2]], [d.x, d.y, d.z], range(r, 0.8, 1.7), range(r, 0.045, 0.085))
      }
      for (let l = 0; l < 4; l++) for (let c = 0; c < 26; c++) {
        const t = r()
        const d = V(range(r, -0.4, 0.4), range(r, 0.05, 0.75), -1).normalize()
        lock(2 + l, [range(r, -0.2, 0.2), -0.45 - t * 0.55, -0.62 - 0.16 * t], [d.x, d.y, d.z], range(r, 0.8, 1.9), range(r, 0.06, 0.12))
      }
      // the tail ends in a brush of flame
      for (let c = 0; c < 150; c++) {
        const s = range(r, 0.93, 1), a = range(r, -3.14, 3.14)
        lock(9, [s, a, 0], [0, 0, 0], SCALE * range(r, 1.8, 4.4), SCALE * range(r, 0.08, 0.19))
      }
      mg.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4))
      mg.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4))
      mg.setAttribute('aD', new THREE.InstancedBufferAttribute(new Float32Array(D), 3))
      mg.instanceCount = A.length / 4
    }
    const maneMat = enrich(new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide }), {
      key: 'dragon-mane',
      uniforms: { uSpine, uHeadM: this.uHeadM, uLegM: this.uLegM, uJaw: this.uJaw },
      vHead: SPINE + JAW + 'attribute vec4 aA,aB; attribute vec3 aD; uniform mat4 uHeadM,uLegM[4]; uniform float uJaw; varying float vT,vR,vK,vX; vec3 sP;',
      vNormal: /* glsl */ `
vec3 sC,sN,sB,sT; float sR; vec3 root,O,back; float len=aA.z,t=position.y,w=aB.w; vR=aA.w; vT=t; vK=aA.x; vX=position.x;
if(aA.x>8.5){ spineAt(aB.x,sC,sR,sN,sB,sT); O=normalize((sN*cos(aB.y)+sB*sin(aB.y))*.5+sT); root=sC; back=sT; }
else {
  mat4 M=uHeadM; vec3 rl=aB.xyz,dl=aD;
  if(aA.x>.5&&aA.x<1.5){ mat3 j=jawR(1.,uJaw); rl=HINGE+j*(rl-HINGE); dl=j*dl; }
  if(aA.x>1.5) M=uLegM[int(aA.x-1.5)];
  root=(M*vec4(rl,1.)).xyz; mat3 hm=mat3(M); O=normalize(hm*dl); back=normalize(hm*(aA.x>.5&&aA.x<1.5?vec3(0.,-.2,-1.):vec3(0.,.12,-1.))); len*=${SCALE.toFixed(2)}; w*=${SCALE.toFixed(2)};
}
vec3 side=normalize(cross(O,back)+vec3(1e-3,2e-3,0.));
float ph=uTime*1.35+aA.y*5.-t*2.8; float bend=(aA.y-.5)*1.7;
// an S-curve: out from the root, back along the neck, tip flicked up
vec3 c=root+O*len*(t-.36*t*t)+back*len*.46*t*t+vec3(0.,1.,0.)*len*(.16*sin(t*4.4+aA.y*3.)*t+.20*t*t*t*(aA.x>.5&&aA.x<1.5?-1.6:1.));
c+=side*len*(sin(t*3.6+bend)*.13*t+sin(ph)*.055*t*t);
vec3 along=normalize(O*(1.-.72*t)+back*.92*t+vec3(0.,.1,0.));
vec3 fl=normalize(cross(side,along)); vec3 wide=normalize(mix(side,fl,.5+.5*sin(aA.w*40.)));
vec3 thick=normalize(cross(along,wide));
float wd=w*(.55+.9*sin(3.1416*pow(t,.6)))*(1.-t*t*.96);
sP=c+wide*position.x*wd+thick*position.z*wd*.55; objectNormal=normalize(thick+wide*position.x*.95);`,
      vWorld: 'wp=vec4(sP,1.);',
      fHead: 'varying float vT,vR,vK,vX;',
      fColor: /* glsl */ `
float st=sin(vX*13.+vR*40.)*.5+.5;
vec3 a=vec3(.030,.012,.010),b=mix(vec3(.30,.022,.008),vec3(.40,.060,.014),vR),e=mix(vec3(.62,.20,.040),vec3(.72,.42,.13),vR);
diffuseColor.rgb=mix(mix(a,b,smoothstep(.04,.38,vT)),e,smoothstep(.55,1.,vT)*.9)*(.60+.32*st+.28*vR);`,
      fEmissive: 'float bk=pow(max(dot(normalize(vWPos-cameraPosition),uGlowDir),0.),3.); totalEmissiveRadiance+=diffuseColor.rgb*bk*smoothstep(.15,1.,vT)*.30;',
      fLight: 'float ro=smoothstep(-.05,.45,vT); reflectedLight.indirectDiffuse*=mix(.2,1.,ro); reflectedLight.directDiffuse*=mix(.35,1.,ro); reflectedLight.directSpecular*=diffuseColor.rgb*1.6; reflectedLight.indirectSpecular*=diffuseColor.rgb*1.6;',
    })
    const mane = new THREE.Mesh(mg, maneMat)
    mane.frustumCulled = false

    // ---------- head ----------
    const hM = enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35 }), {
      key: 'dragon-head',
      uniforms: { uJaw: this.uJaw, ...bakedMaps(baked.head) },
      vHead: JAW + 'attribute float _jaw; uniform float uJaw; varying vec2 vB; varying mat3 vNM; mat3 jr;',
      vNormal: 'vB=uv; jr=jawR(_jaw,uJaw); objectNormal=jr*objectNormal; vNM=normalMatrix*jr;',
      vBegin: 'transformed=HINGE+jr*(transformed-HINGE);',
      ...BAKED,
      fRough: 'roughnessFactor=clamp(orm.g*1.02,.12,1.);',
      fEmissive: 'float rm=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.); totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.42,.34)*orm.b*(.10+rm*.35);',
    })
    const headMesh = new THREE.Mesh(baked.head.geometry, hM)
    headMesh.frustumCulled = false

    const eyeGeo = new THREE.SphereGeometry(1, 40, 28)
    const eyeMat = enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 }), {
      key: 'dragon-eye',
      uniforms: { uBlink: this.uBlink, uSquint: this.uSquint },
      fHead: 'uniform float uBlink,uSquint; float lid;',
      fColor: /* glsl */ `
vec3 e=normalize(vLPos); float a=acos(clamp(e.z,-1.,1.)); float an=atan(e.y,e.x);
float ir=.92, pu=.40+.02*sin(uTime*.8);
float fib=vn2(vec2(an*13.,a*6.))*.55+vn2(vec2(an*37.,a*3.))*.45;
vec3 gold=mix(vec3(.72,.44,.10),vec3(.36,.11,.018),smoothstep(pu,ir,a+fib*.16-.08)); gold*=.62+.75*fib;
gold=mix(gold,vec3(.80,.62,.24),smoothstep(pu+.13,pu,a)*.7);
vec3 c=mix(gold,vec3(.012,.008,.008),smoothstep(ir-.16,ir-.02,a));
c=mix(c,vec3(.36,.30,.22),smoothstep(ir,ir+.07,a));
c=mix(vec3(.0025,.003,.004),c,smoothstep(pu-.02,pu+.03,a));
float el=asin(clamp(e.y,-1.,1.))+.10*e.x*e.x;
float hi=mix(.74,-.30,uBlink)-uSquint*.18, lo=mix(-.86,-.32,uBlink)+uSquint*.40;
lid=max(smoothstep(hi-.03,hi+.03,el),smoothstep(lo+.03,lo-.03,el));
vec3 skin=mix(vec3(.010,.028,.028),vec3(.055,.135,.112),smoothstep(.2,-.6,e.y))*(.7+.6*vn3(vLPos*16.));
c*=1.-.62*smoothstep(.42,.0,hi-el)*(1.-lid);
diffuseColor.rgb=mix(c,skin,lid);`,
      fRough: 'roughnessFactor=mix(.10,.55,lid);',
      // a catch-light where the key would sit, so the eye never goes dead
      fEmissive: /* glsl */ `vec3 rv=reflect(-normalize(vViewPosition),normal);
totalEmissiveRadiance+=(diffuseColor.rgb*.16+vec3(1.,.96,.9)*smoothstep(.972,.986,dot(rv,normalize(vec3(-.42,.62,.66))))*.9)*(1.-lid);`,
    })
    this.eyes = new THREE.InstancedMesh(eyeGeo, eyeMat, 2)
    this.eyes.frustumCulled = false

    const wMat = enrich(new THREE.MeshStandardMaterial({ roughness: 0.45 }), {
      key: 'dragon-whisker',
      vHead: 'attribute vec2 aT; attribute vec3 aDir,aW; varying float vT; vec3 wPos;',
      vNormal: /* glsl */ `vT=aT.x; float t=aT.x,L=aW.x; vec3 D=normalize(aDir);
float ph=uTime*1.1+aW.z*1.7-t*3.4;
vec3 c=position+D*L*(t-.26*t*t)+vec3(0.,(.42*sin(t*3.1)-.52*t*t+.34*t*t*t)*L*.46,-.62*t*t*L*.5);
c+=vec3(sin(ph*.7)*.14,sin(ph)*.17,cos(ph*.8)*.16)*t*t*L*.5;
vec3 s1=normalize(cross(D,vec3(.1,.2,1.))),s2=normalize(cross(D,s1));
vec3 nn=s1*cos(aT.y)+s2*sin(aT.y); objectNormal=nn; wPos=c+nn*aW.y*(1.-t*.88);`,
      vBegin: 'transformed=wPos;',
      fHead: 'varying float vT;',
      fColor: 'vec3 wc=mix(vec3(.045,.115,.095),vec3(.46,.28,.10),smoothstep(.02,.3,vT)); diffuseColor.rgb=mix(wc,vec3(.62,.52,.36),smoothstep(.3,1.,vT));',
    })
    const wh = new THREE.Mesh(whiskerGeometry(), wMat)
    wh.frustumCulled = false

    this.head.add(headMesh, this.eyes, wh)
    this.head.scale.setScalar(SCALE)

    this.legs = new THREE.InstancedMesh(baked.leg.geometry, enrich(new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35 }), {
      key: 'dragon-leg',
      uniforms: bakedMaps(baked.leg),
      vHead: 'varying vec2 vB; varying mat3 vNM;',
      vNormal: 'vB=uv; vNM=normalMatrix*mat3(instanceMatrix);',
      ...BAKED,
      fRough: 'roughnessFactor=clamp(orm.g,.12,1.);',
    }), 4)
    this.legs.frustumCulled = false

    // ---------- breath: petals and frost, no fire ----------
    {
      const n = 260, r = rng(2)
      const p: number[] = [], q: number[] = []
      for (let i = 0; i < n; i++) { p.push(range(r, -1, 1), range(r, -1, 1), range(r, -1, 1)); q.push(r(), r(), r()) }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
      g.setAttribute('aS', new THREE.Float32BufferAttribute(q, 3))
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uPuff: this.uPuff, uMouth: this.uMouth, uMouthD: this.uMouthD, uPx: { value: 1 } },
        vertexShader: `attribute vec3 aS; uniform float uPuff,uPx; uniform vec3 uMouth,uMouthD; varying float vA,vP;
void main(){ float t=clamp(uPuff*3.4-aS.x*1.2,0.,2.2); vP=step(.72,aS.y);
vec3 d=normalize(uMouthD+position*.34); vec3 w=uMouth+position*.35+d*(1.-exp(-t*1.5))*(4.+aS.z*7.)+vec3(sin(t*3.+aS.y*9.)*.4,-t*t*.35*vP+t*.35*(1.-vP),0.);
vA=smoothstep(0.,.12,t)*smoothstep(2.1,.9,t); vec4 m=viewMatrix*vec4(w,1.); gl_PointSize=uPx*mix(.9+t*1.9,.13+aS.z*.08,vP)/max(1.,-m.z); gl_Position=projectionMatrix*m; }`,
        fragmentShader: `varying float vA,vP; void main(){ vec2 q=gl_PointCoord*2.-1.; q.y*=mix(1.,1.5,vP); float r=length(q); float a=vP>.5?smoothstep(.95,.6,r)*.8:pow(max(0.,1.-r),2.)*.075;
a*=vA; if(a<.004) discard; gl_FragColor=vec4(vP>.5?mix(vec3(.70,.50,.48),vec3(.86,.78,.75),r):vec3(.72,.78,.84),a); }`,
      })
      this.puff = new THREE.Points(g, mat)
      this.puff.frustumCulled = false
      this.puff.renderOrder = 9
      this.puff.visible = false
    }
    this.group.add(body, scales, crest, mane, this.head, this.legs, this.puff)
    this.fine = [scales, mane]
  }

  /** Phones reflect the bare body: the ice blurs the scales away anyway. */
  plain(on: boolean) {
    for (const m of this.fine) m.visible = !on
  }

  setPixel(px: number) {
    ;(this.puff.material as THREE.ShaderMaterial).uniforms.uPx.value = px
  }

  /** A big gummy yawn. Safe to call repeatedly. */
  greet() {
    gsap.killTweensOf(this.mood)
    gsap.timeline()
      .to(this.mood, { jaw: 0.06, squint: 0.3, duration: 0.25, ease: 'power2.out' })
      .to(this.mood, { jaw: 1, squint: 0.95, duration: 0.75, ease: 'back.out(1.5)' })
      .fromTo(this.mood, { puff: 0 }, { puff: 1, duration: 3.2, ease: 'none' }, '<0.25')
      .to(this.mood, { jaw: 0.34, squint: 0.75, duration: 0.9, ease: 'power2.inOut' }, '<1.2')
      .to(this.mood, { jaw: 0.24, squint: 0.14, duration: 1.2, ease: 'power2.inOut' }, '>0.4')
  }

  /** Where the label line should land. */
  anchor(out: THREE.Vector3, tall: boolean) {
    // Tall screens have the moon behind the crown, so the label hangs from the chin over dark water.
    return (tall ? out.set(0, -1.15, 2.15) : out.set(1.5, 1.5, -0.4)).applyMatrix4(this.head.matrixWorld)
  }

  update(p: number, time: number, cam: THREE.PerspectiveCamera, mouse: THREE.Vector2, still: boolean) {
    const act = p < PATHS[0].to ? 0 : p < PATHS[1].to ? 1 : 2
    const P = PATHS[act]
    const { c, len } = this.curves[act]
    const k = clamp((p - P.from) / (P.to - P.from))
    this.group.visible = p > P.from && p < P.to + 0.001
    if (!this.group.visible) {
      if (act < 2) this.yawned = false
      return
    }
    this.scales.geometry = p > 0.86 && this.cut.near ? this.cut.near : this.cut.far
    const t = still ? 0 : time
    let head: number
    if (act === 2) {
      const e = clamp((p - P.from) / (0.965 - P.from))
      head = 70 + (len - 70) * (1 - Math.pow(1 - e, 1.7))
    } else head = P.a + (P.b - P.a) * k + Math.sin(t * 0.2) * 5

    // ---------- spine ----------
    const D = this.data
    const pos: THREE.Vector3[] = []
    for (let i = 0; i < N; i++) {
      const s = i / (N - 1)
      const u = (head - s * LENGTH) / len
      const q = u < 0 ? c.getPointAt(0).add(c.getTangentAt(0).multiplyScalar(u * len)) : u > 1 ? c.getPointAt(1).add(c.getTangentAt(1).multiplyScalar((u - 1) * len)) : c.getPointAt(u)
      const amp = smooth(0.0, 0.14, s) * (0.55 + s * 0.9)
      q.y += Math.sin(s * 19 - t * 0.95) * amp * 0.62
      q.x += Math.cos(s * 15 - t * 0.7) * amp * 0.55
      pos.push(q)
    }
    const T = V(0, 0, 0), up = V(0, 1, 0), nrm = V(0, 0, 0), bn = V(0, 0, 0), cur = V(0, 0, 0)
    for (let i = 0; i < N; i++) {
      const a = pos[Math.max(0, i - 1)], b = pos[Math.min(N - 1, i + 1)]
      T.subVectors(b, a).normalize() // toward the tail
      cur.copy(pos[Math.max(0, i - 5)]).add(pos[Math.min(N - 1, i + 5)]).multiplyScalar(0.5).sub(pos[i])
      nrm.copy(up).addScaledVector(cur, 0.12)
      nrm.addScaledVector(T, -nrm.dot(T)).normalize()
      bn.crossVectors(nrm, T).normalize()
      const o = i * 4
      D.set([pos[i].x, pos[i].y, pos[i].z, girth(i / (N - 1)) * SCALE], o)
      D.set([nrm.x, nrm.y, nrm.z, 0], N * 4 + o)
      D.set([bn.x, bn.y, bn.z, 0], N * 8 + o)
    }
    this.tex.needsUpdate = true

    // ---------- head ----------
    const fwd = pos[0].clone().sub(pos[4]).normalize()
    const toCam = cam.position.clone().sub(pos[0]).normalize()
    const look = act === 2 ? smooth(0.9, 0.97, p) : 0
    this.mood.look = look
    const right = V(1, 0, 0).applyQuaternion(cam.quaternion)
    const camUp = V(0, 1, 0).applyQuaternion(cam.quaternion)
    this.gaze.lerp(mouse, 0.05)
    toCam.addScaledVector(right, this.gaze.x * 0.42).addScaledVector(camUp, this.gaze.y * 0.3).normalize()
    fwd.lerp(toCam, look * 0.86).normalize()
    const roll = Math.sin(t * 0.5) * 0.04 + (0.1 + this.gaze.x * 0.1) * look
    const z = fwd
    const x = V(0, 1, 0).cross(z).normalize()
    const y = z.clone().cross(x)
    this.headQ.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(look * (0.2 - this.mood.jaw * 0.16), look * 0.36, roll, 'YXZ')))
    this.head.quaternion.copy(this.headQ)
    // The skull pivots about the nape, so the neck never tears.
    const nape = V(0, 0.0, -2.35 * SCALE).applyQuaternion(this.headQ)
    this.head.position.copy(pos[0]).sub(nape).addScaledVector(fwd, -0.25)
    this.head.updateMatrixWorld(true)
    this.uHeadM.value.copy(this.head.matrixWorld)
    this.hit.position.copy(this.head.position)
    this.hit.updateMatrixWorld()

    // eyes follow the pointer a little ahead of the head
    const M = new THREE.Matrix4()
    const inv = this.headQ.clone().invert()
    const camL = cam.position.clone().addScaledVector(right, this.gaze.x * 9).addScaledVector(camUp, this.gaze.y * 6).sub(this.head.position).applyQuaternion(inv).normalize()
    for (const [i, s] of [[0, 1], [1, -1]] as const) {
      const d = EYE.dir.clone()
      d.x *= s
      d.lerp(camL, 0.72 * look).normalize()
      const ex = V(0, 1, 0).cross(d).normalize()
      const ey = d.clone().cross(ex)
      M.makeBasis(ex.multiplyScalar(EYE.r), ey.multiplyScalar(EYE.r), d.multiplyScalar(EYE.r)).setPosition(EYE.pos.x * s, EYE.pos.y, EYE.pos.z)
      this.eyes.setMatrixAt(i, M)
    }
    this.eyes.instanceMatrix.needsUpdate = true
    if (t > this.nextBlink) {
      gsap.timeline().to(this.uBlink, { value: 1, duration: 0.09 }).to(this.uBlink, { value: 0, duration: 0.2 })
      this.nextBlink = t + 2.4 + ((t * 7.3) % 3.2)
    }
    this.uSquint.value = this.mood.squint
    this.uJaw.value = 0.06 + this.mood.jaw * 0.58 + Math.sin(t * 1.1) * 0.012

    // ---------- legs ----------
    ;[0.13, 0.13, 0.5, 0.5].forEach((s, i) => {
      const n = Math.round(s * (N - 1))
      const o = n * 4
      const C = V(D[o], D[o + 1], D[o + 2])
      const R = D[o + 3]
      const nn = V(D[N * 4 + o], D[N * 4 + o + 1], D[N * 4 + o + 2])
      const bb = V(D[N * 8 + o], D[N * 8 + o + 1], D[N * 8 + o + 2])
      const tt = bb.clone().cross(nn) // toward head is -tt
      const sd = i % 2 ? 1 : -1
      const sw = Math.sin(t * 1.1 + i * 1.9) * 0.16
      const out = bb.clone().multiplyScalar(sd * 0.78).addScaledVector(nn, -0.62)
      const Y = out.clone().multiplyScalar(-0.62).addScaledVector(nn, 0.72).normalize()
      const Z = tt.clone().multiplyScalar(-1).addScaledVector(nn, sw).normalize()
      const X = Y.clone().cross(Z).normalize()
      Z.crossVectors(X, Y).normalize()
      const q = SCALE * (i < 2 ? 1.12 : 1.0)
      M.makeBasis(X.multiplyScalar(q), Y.multiplyScalar(q), Z.multiplyScalar(q)).setPosition(C.addScaledVector(out, R * 0.78))
      this.legs.setMatrixAt(i, M)
      this.uLegM.value[i].copy(M)
    })
    this.legs.instanceMatrix.needsUpdate = true

    // ---------- breath ----------
    this.uPuff.value = this.mood.puff
    this.puff.visible = this.mood.puff > 0 && this.mood.puff < 1 && !still
    this.uMouth.value.set(0, -0.35, 2.1).applyMatrix4(this.head.matrixWorld)
    this.uMouthD.value.copy(fwd)
    if (act === 2 && p > 0.962 && !this.yawned) {
      this.yawned = true
      if (!still) this.greet()
      else Object.assign(this.mood, { jaw: 0.55, squint: 0.4 })
    }
    if (p < 0.9) this.yawned = false
  }
}
