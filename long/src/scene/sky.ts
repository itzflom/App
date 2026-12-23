import * as THREE from 'three'
import { NOISE, SKY, U } from './shading'
import { fbm2, range, rng } from './noise'

export const MOON = {
  dir: new THREE.Vector3(0.05, 0.17, 1).normalize(),
  uMoonDir: { value: new THREE.Vector3(0.05, 0.17, 1).normalize() },
  uMoonSize: { value: 0.2 },
  uMoonOn: { value: 0 },
  uStars: { value: 0 },
}

/** Sky dome: bokashi gradient, stars, drifting cloud bands and the moon disc. */
export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { ...U, uMoonDir: MOON.uMoonDir, uMoonSize: MOON.uMoonSize, uMoonOn: MOON.uMoonOn, uStars: MOON.uStars },
    vertexShader: /* glsl */ `
varying vec3 vD;
void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: /* glsl */ `
varying vec3 vD;
${NOISE}${SKY}
uniform vec3 uMoonDir; uniform float uMoonSize,uMoonOn,uStars;
void main(){
  vec3 d=normalize(vD);
  vec3 c=skyGrad(d);
  // stars
  if(uStars>.01){
    vec3 g=floor(d*170.); vec3 f=fract(d*170.)-.5; float r=h13(g);
    float tw=.6+.4*sin(uTime*(1.+r*3.)+r*60.);
    float s=smoothstep(.42,.0,length(f+(.3*(vec3(h13(g+3.),h13(g+7.),h13(g+11.))-.5))))*step(.988,r);
    c+=vec3(.85,.92,1.)*s*tw*uStars*smoothstep(.05,.4,d.y)*1.3;
  }
  // moon
  vec3 mx=normalize(cross(vec3(0.,1.,0.),uMoonDir)); vec3 my=cross(uMoonDir,mx);
  vec2 m=vec2(dot(d,mx),dot(d,my))/uMoonSize; float front=step(0.,dot(d,uMoonDir)); float rr=length(m);
  float disc=smoothstep(1.,.985,rr)*front;
  if(rr<1.02&&front>.5){
    float z=sqrt(max(0.,1.-rr*rr)); vec3 sp=vec3(m,z);
    float maria=smoothstep(.42,.66,fbm3(sp*1.7+vec3(3.1,1.2,.4)));
    float cr=vn3(sp*9.)*.5+vn3(sp*21.)*.3;
    vec3 mc=mix(vec3(.96,.90,.79),vec3(.42,.42,.43),maria*.74);
    mc*=.86+.2*cr; mc*=mix(.74,1.06,pow(z,.4));
    float low=smoothstep(-1.1,.5,m.y); mc=mix(mc*vec3(1.0,.84,.70),mc,low);
    c=mix(c,mc*.80,disc*uMoonOn);
  }
  float halo=exp(-max(rr-1.,0.)*2.8)*(1.-disc)*front;
  c+=vec3(1.,.88,.70)*halo*.12*uMoonOn;
  float ring=exp(-pow((rr-1.95)*7.,2.))*front; c+=vec3(.95,.90,.82)*ring*.022*uMoonOn;
  // thin cloud bands, in front of the moon
  float band=smoothstep(-.03,.06,d.y)*smoothstep(.62,.12,d.y);
  // a flat cloud deck seen in perspective, so there is no seam to wrap
  vec2 q=vec2(d.x*1.15,d.z*2.7)/(max(d.y,0.)+.17)+vec2(uTime*.006,0.);
  float cl=smoothstep(.5,.86,fbm2(q+fbm2(q*.7+2.)*1.3))*band;
  vec3 cc=mix(uSkyLow,uSkyMid,.35)*1.12+uGlow*pow(max(dot(d,uGlowDir),0.),4.)*.4;
  cc+=vec3(1.,.85,.65)*uMoonOn*.10*exp(-rr*.7)*front;
  c=mix(c,cc,cl*.62);
  gl_FragColor=vec4(c,1.);
}`,
  })
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat)
  m.scale.setScalar(1)
  m.frustumCulled = false
  m.renderOrder = -10
  return m
}

/** Must match blender/build_range.py: eye, half angle in degrees, tan(elevation) range. */
const STRIPS = [
  { key: 'house', eye: [0, 3, 30], half: 100, v0: -0.16, v1: 0.62, back: true },
  { key: 'lake', eye: [1, -40, 112], half: 82, v0: -0.035, v1: 0.56, back: false },
] as const

/** Sculpted peaks as two curved strips that carry normals and distance, so they relight and haze like the rest. */
export function makeMountains(tex: { house: THREE.Texture; lake: THREE.Texture }) {
  const shown = { house: { value: 1 }, lake: { value: 0 } }
  const shared = { uKey: { value: new THREE.Vector3() }, uKeyC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uDens: { value: 0.005 } }
  const group = new THREE.Group()
  for (const s of STRIPS) {
    const R = 620, seg = 48
    const pos: number[] = [], uv: number[] = [], ctr: number[] = [], idx: number[] = []
    for (let i = 0; i <= seg; i++) {
      const a = THREE.MathUtils.degToRad((i / seg) * 2 * s.half - s.half)
      const dx = s.back ? Math.sin(a) : -Math.sin(a), dz = s.back ? -Math.cos(a) : Math.cos(a)
      for (const t of [0, 1]) {
        pos.push(s.eye[0] + dx * R, s.eye[1] + (s.v0 + (s.v1 - s.v0) * t) * R, s.eye[2] + dz * R)
        uv.push(i / seg, 1 - t)
        ctr.push(-dx, s.eye[1], -dz)
      }
      if (i < seg) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setAttribute('aIn', new THREE.Float32BufferAttribute(ctr, 3))
    g.setIndex(idx)
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
      uniforms: { ...U, ...shared, uShow: shown[s.key], tM: { value: tex[s.key] } },
      vertexShader: /* glsl */ `attribute vec3 aIn; varying vec2 vUv; varying vec3 vW,vIn;
void main(){ vUv=uv; vW=position; vIn=aIn; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vW,vIn; uniform sampler2D tM; ${NOISE}${SKY}
uniform vec3 uSnowTint,uKey,uKeyC,uAmb; uniform float uDens,uShow;
void main(){
  vec2 q=vec2(vUv.x,clamp(vUv.y,.002,.998)*.5);
  vec3 b=texture2D(tM,q+vec2(0.,.5)).rgb; if(b.b<.01) discard;
  vec3 a=texture2D(tM,q).rgb;
  vec3 f=normalize(vec3(vIn.x,0.,vIn.z)),t=cross(f,vec3(0.,1.,0.));
  vec2 nx=a.rg*2.-1.; vec3 n=normalize(t*nx.x+vec3(0.,1.,0.)*nx.y+f*sqrt(max(0.,1.-dot(nx,nx))));
  float dist=b.r*900.; float wy=vIn.y+(vW.y-vIn.y)/620.*dist;
  vec3 alb=mix(vec3(.050,.056,.060)*(.7+.6*a.b),uSnowTint*.82,b.g);
  float key=max(dot(n,uKey),0.);
  vec3 col=alb*(uKeyC*key*mix(.35,1.,a.b)+uAmb*a.b*a.b*(.55+.45*n.y));
  vec3 d=normalize(vW-cameraPosition);
  vec3 haze=skyGrad(normalize(vec3(d.x,max(d.y,0.)*.9+.005,d.z)));
  // air, then mist pooled in the valleys so the ridges stand apart
  float air=1.-exp(-pow(dist*uDens*.24,1.4));
  float pool=exp(-max(wy-vIn.y+14.,0.)/34.)*smoothstep(150.,420.,dist);
  col=mix(col,haze,clamp(air+pool*.75*(1.-air),0.,1.));
  gl_FragColor=vec4(col,uShow*smoothstep(.02,.98,b.b)*smoothstep(0.,.03,vUv.x)*smoothstep(1.,.97,vUv.x));
}`,
    })
    const m = new THREE.Mesh(g, mat)
    m.frustumCulled = false
    m.renderOrder = -5
    m.userData.back = s.back
    group.add(m)
  }
  return { group, uniforms: shared, shown }
}

/** Soft cloud sheets, instanced billboards that drift and fade near the lens. */
export function makeMist(count: number) {
  const size = 128
  const data = new Uint8Array(size * size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 2 - 1
      const v = (y / size) * 2 - 1
      const n = fbm2(x * 0.035 + 4, y * 0.05 + 9, 5) * 0.5 + 0.5
      const e = Math.max(0, 1 - Math.sqrt(u * u + v * v))
      data[y * size + x] = Math.min(255, Math.max(0, Math.pow(e, 1.3) * (n * 1.9 - 0.42) * 300))
    }
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat)
  tex.magFilter = tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true

  const g = new THREE.InstancedBufferGeometry()
  const q = new THREE.PlaneGeometry(1, 1)
  g.index = q.index
  g.setAttribute('position', q.getAttribute('position'))
  g.setAttribute('uv', q.getAttribute('uv'))
  const r = rng(77)
  const off = new Float32Array(count * 4)
  const sc = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const k = i / count
    let x: number, y: number, z: number, w: number, h: number, a: number
    if (k < 0.22) {
      // the cloud deck the camera falls through
      x = range(r, -45, 45); y = range(r, 26, 40); z = range(r, 22, 66); w = range(r, 46, 80); h = w * 0.5; a = 0.62
    } else if (k < 0.5) {
      // pooled around the ridge, behind and beside the house
      const an = range(r, Math.PI * 0.55, Math.PI * 1.45)
      const rad = range(r, 24, 62)
      x = Math.sin(an) * rad * 1.5; z = Math.cos(an) * rad; y = range(r, -1, 9); w = range(r, 30, 62); h = w * 0.3; a = 0.42
    } else if (k < 0.68) {
      x = range(r, -46, 46); y = range(r, -12, -2); z = range(r, 32, 58); w = range(r, 34, 60); h = w * 0.36; a = 0.4
    } else {
      // low on the lake
      x = range(r, -90, 90); y = range(r, -46.5, -42); z = range(r, 95, 210); w = range(r, 40, 84); h = w * 0.17; a = 0.42
    }
    off.set([x, y, z, r() * 10], i * 4)
    sc.set([w, h, a, r() < 0.5 ? -1 : 1], i * 4)
  }
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4))
  g.setAttribute('aSc', new THREE.InstancedBufferAttribute(sc, 4))
  g.instanceCount = count
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...U, uTex: { value: tex }, uAmt: { value: 1 } },
    vertexShader: /* glsl */ `attribute vec4 aOff,aSc; varying vec2 vUv; varying float vA; varying vec3 vW; uniform float uTime;
void main(){
  vUv=uv; vec3 c=aOff.xyz; c.x+=sin(uTime*.035+aOff.w*3.)*7.*aSc.w; c.y+=sin(uTime*.05+aOff.w)*.6;
  vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
  r=normalize(vec3(r.x,0.,r.z)); vec3 u=normalize(mix(vec3(0.,1.,0.),vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]),.75));
  vec3 w=c+r*position.x*aSc.x*aSc.w+u*position.y*aSc.y; vW=w;
  float d=distance(w,cameraPosition);
  vA=aSc.z*smoothstep(1.5,16.,d);
  gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; varying float vA; varying vec3 vW; uniform sampler2D uTex; uniform float uAmt; ${SKY}
void main(){ float a=texture2D(uTex,vUv).r*vA*uAmt; if(a<.004) discard;
  vec3 d=normalize(vW-cameraPosition); vec3 c=skyGrad(normalize(vec3(d.x,max(d.y,.0)*.5+.02,d.z)));
  gl_FragColor=vec4(c*1.06,a); }`,
  })
  const m = new THREE.Mesh(g, mat)
  m.frustumCulled = false
  m.renderOrder = 5
  return m
}

/** Snow and loose plum petals, wrapped in a box that travels with the camera. */
export function makeSnow(count: number) {
  const r = rng(5)
  const pos = new Float32Array(count * 3)
  const s = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    pos.set([r() * 60, r() * 40, r() * 60], i * 3)
    s.set([r(), r()], i * 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aS', new THREE.BufferAttribute(s, 2))
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...U, uPx: { value: 1 }, uPetal: { value: 0 }, uAmt: { value: 1 }, uStreak: { value: 0 } },
    vertexShader: /* glsl */ `attribute vec2 aS; uniform float uTime,uPx,uPetal,uStreak; varying float vA,vP,vR;
void main(){
  vec3 box=vec3(60.,40.,60.); vec3 p=position;
  vP=step(1.-uPetal*.09,aS.y);
  float fall=mix(.55+aS.x*.7,.9,vP);
  p.y-=uTime*fall; p.x+=uTime*(.35+.3*aS.y)+sin(uTime*.6+aS.x*30.)*.5; p.z+=cos(uTime*.5+aS.y*30.)*.5;
  p=mod(p-cameraPosition,box)-box*.5+cameraPosition;
  vec4 mv=viewMatrix*vec4(p,1.); float d=-mv.z;
  vA=smoothstep(.6,3.,d)*smoothstep(30.,14.,d);
  vR=aS.x*6.28+uTime*(aS.y-.5)*3.;
  gl_PointSize=uPx*mix(.05+aS.x*.055,.17,vP)/max(d,.5)*(1.+uStreak*.6);
  gl_Position=projectionMatrix*mv; }`,
    fragmentShader: /* glsl */ `varying float vA,vP,vR; uniform float uAmt; uniform vec3 uSnowTint;
void main(){ vec2 q=gl_PointCoord*2.-1.; float c=cos(vR),s=sin(vR); q=mat2(c,-s,s,c)*q;
  float a; vec3 col;
  if(vP>.5){ q.y*=1.5; float r=length(q-vec2(0.,.12*q.x*q.x)); a=smoothstep(.9,.7,r); col=mix(vec3(.72,.46,.44),vec3(.88,.78,.75),r); }
  else { a=smoothstep(1.,.15,length(q)); a*=a; col=uSnowTint*1.15; }
  a*=vA*uAmt; if(a<.01) discard; gl_FragColor=vec4(col,a*.9); }`,
  })
  const m = new THREE.Points(g, mat)
  m.frustumCulled = false
  m.renderOrder = 8
  return m
}
