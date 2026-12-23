import * as THREE from 'three'

/**
 * One set of uniforms drives the whole picture. Every material in the scene is
 * passed through `enrich`, so fog, sky colour, snow cover and assembly stay in
 * step without touching materials one by one.
 */
export const U = {
  uTime: { value: 0 },
  uSkyTop: { value: new THREE.Color() },
  uSkyMid: { value: new THREE.Color() },
  uSkyLow: { value: new THREE.Color() },
  uGlow: { value: new THREE.Color() },
  uGlowDir: { value: new THREE.Vector3(0, 0.2, 1).normalize() },
  uFogBase: { value: 0 },
  uFogFall: { value: 0.03 },
  uFogMin: { value: 0.35 },
  uReveal: { value: 0 },
  uSnowCover: { value: 0 },
  uSnowTint: { value: new THREE.Color('#e9f0f6') },
  uLamp: { value: 0 },
  uBuild: { value: 0 },
  uBurst: { value: 0 },
  uInk: { value: new THREE.Color('#1c2a33') },
}

export const NOISE = /* glsl */ `
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y); }
float vn3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm2(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn2(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }
float fbm3(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn3(p); p=p*2.03+5.1; a*=.5; } return s; }
`

export const SKY = /* glsl */ `
uniform vec3 uSkyTop,uSkyMid,uSkyLow,uGlow,uGlowDir;
uniform float uFogBase,uFogFall,uFogMin,uTime;
vec3 skyGrad(vec3 d){
  float h=d.y;
  vec3 c=mix(uSkyLow,uSkyMid,smoothstep(-.06,.26,h));
  c=mix(c,uSkyTop,smoothstep(.16,.8,h));
  float m=max(dot(d,uGlowDir),0.);
  return c+uGlow*(pow(m,5.)*.22+pow(m,40.)*.4);
}
vec3 applyFog(vec3 col,vec3 wp,float density){
  vec3 v=wp-cameraPosition; float d=length(v); vec3 dir=v/max(d,1e-4);
  float f=1.-exp(-density*density*d*d);
  float hgt=mix(uFogMin,1.,exp(-max(wp.y-uFogBase,0.)*uFogFall));
  f=clamp(f*hgt,0.,1.);
  vec3 fc=skyGrad(normalize(vec3(dir.x,max(dir.y,-.02)*.8,dir.z)));
  return mix(col,fc,f);
}
`

const SNOW = /* glsl */ `
uniform float uSnowCover; uniform vec3 uSnowTint;
vec3 gWN;
float snowMask(vec3 wn,float amt){
  float n=vn3(vWPos*vec3(1.7,1.1,1.7))*.55+vn3(vWPos*6.3)*.3;
  return smoothstep(.0,.16,wn.y-(1.18-amt*.85)+n*.55-.12)*step(.001,amt);
}
`

export interface Enrich {
  key: string
  uniforms?: Record<string, THREE.IUniform>
  vHead?: string
  /** Edits `objectNormal`. */
  vNormal?: string
  /** Edits `transformed` in object space. */
  vBegin?: string
  /** Edits `wp`, the world-space position. */
  vWorld?: string
  fHead?: string
  fColor?: string
  fRough?: string
  fMetal?: string
  fNormal?: string
  fEmissive?: string
  /** Runs after lighting: scale `reflectedLight` for occlusion, add baked light. */
  fLight?: string
  fEnd?: string
  /** 0 disables snow cover on this material. */
  snow?: number
}

export function enrich<T extends THREE.Material>(mat: T, o: Enrich): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.uniforms ?? {})
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWPos; varying vec3 vLPos; uniform float uTime;
${o.vHead ?? ''}`,
      )
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.vNormal ?? ''}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvLPos=position;\n${o.vBegin ?? ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition=vec4(transformed,1.);
#ifdef USE_INSTANCING
  mvPosition=instanceMatrix*mvPosition;
#endif
vec4 wp=modelMatrix*mvPosition;
${o.vWorld ?? ''}
vWPos=wp.xyz;
mvPosition=viewMatrix*wp;
gl_Position=projectionMatrix*mvPosition;`,
      )
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition=wp;')

    const snow = o.snow ?? 0
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWPos; varying vec3 vLPos;
${NOISE}${SKY}${SNOW}
float gSnow=0.;
vec3 bump(vec3 n,float h,float k){
  vec3 p=-vViewPosition; vec3 dx=dFdx(p),dy=dFdy(p);
  vec3 r1=cross(dy,n),r2=cross(n,dx); float det=dot(dx,r1);
  vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
  // On a face seen exactly edge-on nothing is left to normalise, and one broken pixel would spread through the ice and the glow.
  vec3 r=abs(det)*n-k*g; float l=dot(r,r);
  return l>1e-24?r*inversesqrt(l):n;
}
${o.fHead ?? ''}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
#ifdef FLAT_SHADED
  gWN=normalize(cross(dFdx(vWPos),dFdy(vWPos)));
#else
  gWN=inverseTransformDirection(normalize(vNormal),viewMatrix);
#endif
${o.fColor ?? ''}
${
  snow > 0
    ? `gSnow=snowMask(gWN,uSnowCover*${snow.toFixed(3)}); diffuseColor.rgb=mix(diffuseColor.rgb,uSnowTint,gSnow);`
    : ''
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>\n${o.fRough ?? ''}\n${snow > 0 ? 'roughnessFactor=mix(roughnessFactor,.92,gSnow);' : ''}`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>\n${o.fMetal ?? ''}`,
      )
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.fNormal ?? ''}`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n${o.fEmissive ?? ''}`,
      )
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${o.fLight ?? ''}`)
      .replace(
        '#include <fog_fragment>',
        `${o.fEnd ?? ''}
#ifdef USE_FOG
  gl_FragColor.rgb=applyFog(gl_FragColor.rgb,vWPos,fogDensity);
#endif`,
      )
  }
  mat.customProgramCacheKey = () => o.key
  return mat
}

/** Depth material that follows the same vertex deformation, for shadows. */
export function depthFor(o: Enrich) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.uniforms ?? {})
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vWPos; varying vec3 vLPos; uniform float uTime;\n${o.vHead ?? ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 objectNormal=vec3(0.,1.,0.);\n#include <begin_vertex>\nvLPos=position;\n${o.vBegin ?? ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition=vec4(transformed,1.);
#ifdef USE_INSTANCING
  mvPosition=instanceMatrix*mvPosition;
#endif
vec4 wp=modelMatrix*mvPosition;
${o.vWorld ?? ''}
vWPos=wp.xyz; mvPosition=viewMatrix*wp; gl_Position=projectionMatrix*mvPosition;`,
      )
  }
  m.customProgramCacheKey = () => o.key + '-depth'
  return m
}

/** Vertex code that flies an instance in from `aFrom` as `uBuild` rises. */
export const ASSEMBLE = {
  head: /* glsl */ `
attribute vec4 aFrom; attribute vec4 aSpin;
uniform float uBuild,uBurst;
mat3 axisRot(vec3 a,float t){ float c=cos(t),s=sin(t),o=1.-c;
  return mat3(o*a.x*a.x+c,o*a.x*a.y+a.z*s,o*a.z*a.x-a.y*s,
              o*a.x*a.y-a.z*s,o*a.y*a.y+c,o*a.y*a.z+a.x*s,
              o*a.z*a.x+a.y*s,o*a.y*a.z-a.x*s,o*a.z*a.z+c); }
float asmK(){ float x=clamp((uBuild*1.26-aFrom.w)/.26,0.,1.); return 1.-pow(1.-x,3.); }
mat3 asmR(float k){ float w=sin(aSpin.w*37.); return axisRot(normalize(aSpin.xyz),aSpin.w*(1.-k)+uBurst*w*.22); }
`,
  normal: /* glsl */ `objectNormal=asmR(asmK())*objectNormal;`,
  begin: /* glsl */ `float kA=asmK(); transformed=asmR(kA)*transformed*smoothstep(0.,.12,kA);`,
  world: /* glsl */ `
vec3 org=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
vec3 bdir=org-vec3(0.,4.2,0.); 
float inv=1.-kA;
wp.xyz+=aFrom.xyz*inv*inv+vec3(sin(inv*5.+aSpin.w*9.),0.,cos(inv*5.+aSpin.w*9.))*inv*1.6;
wp.xyz+=normalize(bdir+1e-3)*uBurst*(.12+.5*fract(aSpin.w*7.13))*smoothstep(1.,6.,length(bdir))*(.6+.4*sin(uTime*1.4+aSpin.w*20.));
`,
}
