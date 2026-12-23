import * as THREE from 'three'
import { enrich, SKY, U } from './shading'
import { fbm2, noise2, range, ridged2, rng, smooth } from './noise'

export const LAKE_Y = -47

/** Ridge plateau, cliff, and the frozen valley floor, as one height function. */
export function height(x: number, z: number) {
  const r = Math.hypot(x * 0.8, z)
  let y = fbm2(x * 0.045 + 3, z * 0.045, 4) * 2.6 * smooth(9, 30, r)
  y += noise2(x * 0.22, z * 0.22) * 0.16
  // ground swells gently under the house
  y += (1 - smooth(7, 22, r)) * 0.15
  // ridge climbs behind
  const back = smooth(-16, -78, z)
  y += back * (12 + ridged2(x * 0.022, z * 0.03, 5) * 34)
  const side = smooth(30, 95, Math.abs(x + noise2(z * 0.05, 3) * 9))
  y += side * (ridged2(x * 0.02 + 9, z * 0.02, 4) * 26 - 4) * (1 - smooth(20, 40, z))
  // the edge
  const edge = 26 + noise2(x * 0.07, 7) * 5 - Math.abs(x) * 0.05
  const fall = smooth(edge, edge + 17, z + noise2(x * 0.3, z * 0.25) * 1.6)
  const ledge = Math.sin(fall * 9.4) * 0.035 * smooth(0.02, 0.3, fall) * (1 - smooth(0.7, 0.98, fall))
  const f = Math.min(1, fall + ledge)
  const floor = LAKE_Y - 3 + smooth(44, 100, Math.abs(x) + noise2(z * 0.03, 1) * 14) * (18 + ridged2(x * 0.03, z * 0.025, 5) * 38)
  y = y * (1 - f) + floor * f
  return y
}

export function makeTerrain(light: THREE.Texture) {
  const W = 260
  const x0 = -130
  const z0 = -95
  const D = 330
  const nx = 230
  const nz = 330
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3)
  const idx: number[] = []
  // Denser columns near the centre line, where the camera spends its time.
  const warp = (t: number) => {
    const s = t * 2 - 1
    return (Math.sign(s) * Math.pow(Math.abs(s), 1.45) + 1) / 2
  }
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = x0 + warp(i / nx) * W
      const z = z0 + (j / nz) * D
      pos.set([x, height(x, z), z], (j * (nx + 1) + i) * 3)
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i
      idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()

  const mat = enrich(new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.92, metalness: 0 }), {
    key: 'terrain',
    uniforms: { tSnow: { value: light } },
    fHead: /* glsl */ `uniform sampler2D tSnow; uniform float uLamp,uBuild; vec2 gLit; uniform float uReveal; uniform vec3 uInk; float gReal,gLine,gRock,gH,gPlan;
float gridLine(float v){ float f=abs(fract(v-.5)-.5)/fwidth(v); return 1.-min(f,1.); }`,
    fColor: /* glsl */ `
{
  float r=length(vWPos.xz-vec2(0.,6.));
  float e=uReveal*170.-14.; float nn=fbm2(vWPos.xz*.16);
  gReal=smoothstep(e+7.,e-7.,r+(nn-.5)*34.);
  float front=smoothstep(9.,0.,abs(r+(nn-.5)*34.-e))*step(.01,uReveal)*step(uReveal,.99);
  float minor=max(gridLine(vWPos.x/3.),gridLine(vWPos.z/3.));
  float con=gridLine(vWPos.y/1.1); float conM=gridLine(vWPos.y/5.5);
  float fade=smoothstep(190.,40.,distance(vWPos,cameraPosition));
  gLine=clamp(minor*.34+con*.5+conM*.7,0.,1.)*fade+front*.35;
  // the house plan, pegged out in vermilion before anything is built
  vec2 hp=vec2(abs(vWPos.x),abs(vWPos.z)); vec2 pw=fwidth(vWPos.xz)*1.1+.015;
  vec2 b1=abs(hp-vec2(7.6,5.4)); float ins=step(hp.x,7.6)*step(hp.y,5.4);
  float edge=max((1.-smoothstep(pw.x,pw.x*2.,b1.x))*step(hp.y,5.4+pw.y),(1.-smoothstep(pw.y,pw.y*2.,b1.y))*step(hp.x,7.6+pw.x));
  vec2 cell=abs(fract(vWPos.xz/1.9+.5)-.5)*1.9; float peg=1.-smoothstep(.16,.16+pw.x*1.5,length(cell));
  float axis=max((1.-smoothstep(pw.x*.6,pw.x*1.6,hp.x))*step(hp.y,17.)*step(5.4,hp.y),(1.-smoothstep(pw.y*.6,pw.y*1.6,hp.y))*step(hp.x,20.)*step(7.6,hp.x));
  gPlan=clamp(edge+peg*ins+axis*.8,0.,1.);
  float steep=1.-gWN.y;
  float strat=fbm2(vec2(vWPos.x*.13+vWPos.z*.11,vWPos.y*.62));
  gRock=smoothstep(.34,.62,steep+strat*.42-.16);
  vec3 rock=mix(vec3(.026,.030,.034),vec3(.115,.122,.128),strat);
  gH=vn2(vWPos.xz*vec2(.9,2.6))*.6+vn2(vWPos.xz*vec2(3.,7.))*.2+vn3(vWPos*8.)*.05;
  // lantern light and shade, path traced: see blender/bake_house.py
  vec2 lu=(vWPos.xz-vec2(-26.,-20.))/54.; vec2 le=smoothstep(vec2(0.),vec2(.06),lu)*smoothstep(vec2(1.),vec2(.94),lu); gLit=mix(vec2(1.,0.),texture2D(tSnow,lu).rg,le.x*le.y); gLit.y=gLit.y*gLit.y*gLit.y; gLit.x=mix(1.,gLit.x,smoothstep(.3,.9,uBuild));
  vec3 snow=uSnowTint*(.86+.12*gH);
  diffuseColor.rgb=mix(snow,rock,gRock)*gReal;
}`,
    fRough: `roughnessFactor=mix(.93,.62,gRock);`,
    fNormal: /* glsl */ `if(gReal>.01) normal=bump(normal,mix(gH*.16,fbm3(vWPos*1.4)*.7,gRock),1.);`,
    fEmissive: /* glsl */ `
{
  vec3 vd=normalize(cameraPosition-vWPos);
  vec3 paper=skyGrad(vec3(-vd.x,.03,-vd.z))*.98;
  totalEmissiveRadiance+=mix(mix(paper,uInk,gLine*.6),vec3(.46,.07,.04),gPlan)*(1.-gReal);
  // ice crystals catching the light, only close up
  vec3 c=floor(vWPos*26.); float s=h13(c); float tw=pow(max(0.,sin(s*400.+dot(vd,vec3(13.,17.,11.))*7.)),24.);
  float near=smoothstep(22.,4.,distance(vWPos,cameraPosition));
  totalEmissiveRadiance+=uSnowTint*step(.975,s)*tw*near*gReal*(1.-gRock)*.5;
  // cold light carried inside the snow
  totalEmissiveRadiance+=uSkyMid*.05*gReal*(1.-gRock);
}`,
    fLight: 'reflectedLight.indirectDiffuse*=gLit.x; reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(1.,.50,.21)*gLit.y*uLamp*4.2*gReal;',
  })
  const m = new THREE.Mesh(g, mat)
  m.receiveShadow = true
  return m
}

/** Snow-laden pines: baked cards that turn to face the camera and relight. One instanced draw. */
export function makePines(tex: THREE.Texture) {
  const q = rng(9)
  const data: number[] = [], more: number[] = []
  let guard = 0
  const put = (x: number, z: number, h: number) => {
    data.push(x, height(x, z) - 0.25, z, h)
    more.push(Math.floor(q() * 4), q() < 0.5 ? -1 : 1, q())
  }
  let n = 0
  while (n < 250 && guard++ < 9000) {
    const x = range(q, -92, 92), z = range(q, -80, 20), d = Math.hypot(x, z)
    if (d < 21 || (z > -12 && Math.abs(x) < 27)) continue
    if (noise2(x * 0.06, z * 0.06 + 4) < -0.1) continue
    put(x, z, range(q, 8, 16)); n++
  }
  // the far shore, on both sides of the lake
  for (n = 0, guard = 0; n < 230 && guard++ < 9000;) {
    const s = q() < 0.5 ? -1 : 1, x = s * range(q, 44, 118), z = range(q, 78, 228)
    const y = height(x, z)
    if (y < LAKE_Y + 0.8 || y > LAKE_Y + 34) continue
    if (noise2(x * 0.05 + 2, z * 0.05) < -0.05) continue
    put(x, z, range(q, 7, 15)); n++
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3))
  g.setIndex([0, 1, 2, 2, 1, 3])
  g.setAttribute('aI', new THREE.InstancedBufferAttribute(new Float32Array(data), 4))
  g.setAttribute('aV', new THREE.InstancedBufferAttribute(new Float32Array(more), 3))
  g.instanceCount = data.length / 4
  const uniforms = { ...U, uKey: { value: new THREE.Vector3() }, uKeyC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uDens: { value: 0.01 }, tP: { value: tex } }
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, alphaToCoverage: true, uniforms,
    vertexShader: /* glsl */ `attribute vec4 aI; attribute vec3 aV; uniform float uReveal,uTime; varying vec2 vUv; varying vec3 vW,vF,vR; varying float vS;
void main(){
  float gr=smoothstep(0.,1.,(uReveal*170.-22.-length(aI.xz))/16.); float h=aI.w*gr;
  vF=normalize(vec3(cameraPosition.x-aI.x,0.,cameraPosition.z-aI.z)); vR=normalize(cross(vec3(0.,1.,0.),vF));
  vec3 p=aI.xyz+vR*position.x*h*.505+vec3(0.,(position.y*1.03-.015)*h,0.);
  p.x+=sin(uTime*.7+aI.x)*.012*position.y*position.y*h*.3;
  float u=(position.x*aV.y+.5); vUv=vec2((aV.x+u)/4.,1.-position.y); vR*=aV.y; vS=aV.z; vW=p;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vW,vF,vR; varying float vS; uniform sampler2D tP; ${SKY}
uniform vec3 uSnowTint,uKey,uKeyC,uAmb; uniform float uDens,uSnowCover;
void main(){
  vec2 q=vec2(vUv.x,clamp(vUv.y,.003,.997)*.5);
  vec3 b=texture2D(tP,q+vec2(0.,.5)).rgb;
  vec2 dx=dFdx(q*2048.),dy=dFdy(q*2048.); float lod=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy))));
  float a=clamp((b.b*(1.+lod*.22)-.42)/max(fwidth(b.b),.08)+.5,0.,1.); if(a<.02) discard;
  vec3 m=texture2D(tP,q).rgb; vec2 nx=m.rg*2.-1.;
  vec3 n=normalize(vR*nx.x+vec3(0.,1.,0.)*nx.y+vF*sqrt(max(0.,1.-dot(nx,nx))));
  float edge=abs(fract(vUv.x*4.)-.5)*2.; float ao=m.b*mix(.45,1.,smoothstep(.0,.55,edge)); 
  float snow=smoothstep(.25,.7,b.r)*uSnowCover;
  vec3 alb=mix(mix(vec3(.020,.017,.014),vec3(.014,.027,.021)*(.8+.6*vS),smoothstep(.2,.7,b.g)),uSnowTint*.80,snow);
  float wrap=max((dot(n,uKey)+.25)/1.25,0.);
  // light leaking through the needles when the key is behind the tree
  float thru=pow(max(dot(-vF,uKey),0.),2.)*(1.-smoothstep(.1,.7,m.b))*.4;
  vec3 col=alb*(uKeyC*(wrap*mix(.3,1.,ao)+thru)+uAmb*ao*(.6+.4*n.y));
  gl_FragColor=vec4(applyFog(col,vW,uDens),a);
}`,
  })
  const m = new THREE.Mesh(g, mat)
  m.frustumCulled = false
  return Object.assign(m, { uniforms })
}
