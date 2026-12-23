import * as THREE from 'three'

const VS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`

/** Compact bloom (down/up mip chain) and a final grade. Ten full-screen draws. */
export class Post {
  rt: THREE.WebGLRenderTarget
  private mips: THREE.WebGLRenderTarget[] = []
  private scene = new THREE.Scene()
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  private down = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } },
    vertexShader: VS,
    fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 s(vec2 o){ vec3 c=min(texture2D(t,vUv+o*px).rgb,vec3(12.)); if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.82,1.5,l); c/=1.+l*.12; } return c; }
void main(){ vec3 c=s(vec2(0.))*.25; c+=(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125; c+=(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*.0625; gl_FragColor=vec4(c,1.); }`,
  })
  private up = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } },
    vertexShader: VS,
    fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k;
void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.); c+=texture2D(t,vUv+vec2(x,y)*px).rgb*w; } gl_FragColor=vec4(c/16.*k,1.); }`,
  })
  final = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { t: { value: null }, b: { value: null }, uExp: { value: 1 }, uTime: { value: 0 }, uVel: { value: 0 }, uAsp: { value: 1 }, uBloom: { value: 0.55 }, uVeil: { value: 0 }, uShade: { value: 0 }, uPaper: { value: 0 }, uVeilC: { value: new THREE.Color() } },
    vertexShader: VS,
    fragmentShader: `varying vec2 vUv; uniform sampler2D t,b; uniform float uExp,uTime,uVel,uAsp,uBloom,uVeil,uShade,uPaper; uniform vec3 uVeilC;
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
// Keeps palette colours exact up to 0.8, then rolls highlights off.
vec3 tone(vec3 c){ float st=.8-.04,d=.15; float x=min(c.r,min(c.g,c.b)); float o=x<.08?x-6.25*x*x:.04; c-=o; float p=max(c.r,max(c.g,c.b)); if(p<st) return c;
  float dd=1.-st; float np=1.-dd*dd/(p+dd-st); c*=np/p; float g=1.-1./(d*(p-np)+1.); return mix(c,vec3(np),g); }
void main(){
  vec2 c=vUv-.5; float r2=dot(c*vec2(uAsp,1.),c*vec2(uAsp,1.));
  vec2 ca=c*r2*(.0018+uVel*.016);
  vec3 col=vec3(texture2D(t,vUv+ca).r,texture2D(t,vUv).g,texture2D(t,vUv-ca).b);
  col+=texture2D(b,vUv).rgb*uBloom;
  col*=uExp; col*=1.-r2*.42;
  vec2 sq=vUv*vec2(max(uAsp,.75)/1.05,1./.78); float corner=smoothstep(1.,.15,length(sq*vec2(1.,.92))); col*=1.-uShade*corner; col=mix(col,uVeilC,uPaper*corner);
  col=tone(max(col,0.));
  col=mix(col,uVeilC,uVeil);
  col=mix(col*12.92,1.055*pow(max(col,1e-5),vec3(1./2.4))-.055,step(.0031308,col));
  float l=dot(col,vec3(.3,.6,.1)); col+=(h(gl_FragCoord.xy+fract(uTime)*91.)-.5)*mix(.034,.016,l);
  gl_FragColor=vec4(col,1.);
}`,
  })
  constructor(private gl: THREE.WebGLRenderer, samples: number) {
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples })
    for (let i = 0; i < 5; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }))
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }
  resize(w: number, h: number) {
    this.rt.setSize(w, h)
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))))
    this.final.uniforms.uAsp.value = w / h
  }
  private draw(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m
    this.gl.setRenderTarget(to)
    this.gl.render(this.scene, this.cam)
  }
  render() {
    const auto = this.gl.autoClear
    this.gl.autoClear = false
    let src = this.rt
    this.mips.forEach((m, i) => {
      this.down.uniforms.t.value = src.texture
      this.down.uniforms.px.value.set(1 / src.width, 1 / src.height)
      this.down.uniforms.first.value = i === 0 ? 1 : 0
      this.draw(this.down, m)
      src = m
    })
    for (let i = this.mips.length - 1; i > 0; i--) {
      const s = this.mips[i]
      this.up.uniforms.t.value = s.texture
      this.up.uniforms.px.value.set(1 / s.width, 1 / s.height)
      this.up.uniforms.k.value = 0.85
      this.draw(this.up, this.mips[i - 1])
    }
    this.final.uniforms.t.value = this.rt.texture
    this.final.uniforms.b.value = this.mips[0].texture
    this.draw(this.final, null)
    this.gl.autoClear = auto
  }
  dispose() {
    this.rt.dispose()
    this.mips.forEach((m) => m.dispose())
  }
}
