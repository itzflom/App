import * as THREE from 'three'
import { NOISE, SKY, U } from './shading'
import { LAKE_Y } from './terrain'

/** Black ice with a real planar reflection, cracks and wind-blown snow. It starts out under fresh snow, which clears as the camera comes down. */
export class Lake {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  rt: THREE.WebGLRenderTarget
  cam = new THREE.PerspectiveCamera()
  private mat4 = new THREE.Matrix4()
  private plane = new THREE.Plane()
  private q = new THREE.Vector4()
  private clip = new THREE.Vector4()
  constructor(size: number) {
    this.rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, samples: 0 })
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...U, uRef: { value: this.rt.texture }, uMat: { value: this.mat4 }, uDens: { value: 0.006 }, uOpen: { value: 0 }, uLit: { value: new THREE.Color() } },
      vertexShader: /* glsl */ `uniform mat4 uMat; varying vec4 vR; varying vec3 vW;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vR=uMat*w; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: /* glsl */ `varying vec4 vR; varying vec3 vW; uniform sampler2D uRef; uniform float uDens,uOpen; uniform vec3 uSnowTint,uLit; ${NOISE}${SKY}
float crack(vec2 p){ vec2 i=floor(p),f=fract(p); float d1=9.,d2=9.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=g+h22(i+g)-f; float d=dot(o,o); if(d<d1){d2=d1;d1=d;} else if(d<d2) d2=d; }
  return sqrt(d2)-sqrt(d1); }
void main(){
  vec3 v=normalize(cameraPosition-vW); float dist=distance(cameraPosition,vW);
  vec2 p=vW.xz;
  // Snow lit like the rest of the valley. It clears in a ring, outwards from where the camera is heading.
  float bare=1.; vec3 cover=vec3(0.);
  if(uOpen<1.){
    cover=uSnowTint*(.86+.12*(vn2(p*vec2(.9,2.6))*.6+vn2(p*vec2(3.,7.))*.2))*uLit+uSkyMid*.05;
    bare=smoothstep(6.,-16.,length((p-vec2(0.,82.))*vec2(1.25,1.))+(fbm2(p*.09+5.)-.5)*52.+(vn2(p*.7)-.5)*7.-uOpen*250.+42.);
    if(bare<=0.){ gl_FragColor=vec4(applyFog(cover,vW,uDens),1.); return; }
  }
  float drift=fbm2(p*vec2(.035,.09)+2.); float snow=smoothstep(.50,.68,drift+fbm2(p*.5)*.16-.05);
  float warp=fbm2(p*.22)*2.2;
  float c1=crack(p*.085+warp*.18), c2=crack(p*.31+warp*.3);
  float lod=smoothstep(130.,20.,dist);
  float line=smoothstep(.030,.0,c1)*.9+smoothstep(.045,.0,c2)*.4*lod;
  vec2 n=(vec2(vn2(p*.9),vn2(p*.9+31.))-.5)*.05+(vec2(vn2(p*4.),vn2(p*4.+9.))-.5)*.012*lod;
  vec4 r=vR; r.xy+=n*r.w*.9;
  vec3 ref=vec3(0.); float w=0.;
  for(int i=0;i<5;i++){ float k=float(i)-2.; ref+=texture2DProj(uRef,r+vec4(0.,k*.0045*r.w,0.,0.)).rgb*(1.-abs(k)*.22); w+=1.-abs(k)*.22; }
  ref/=w;
  float fr=mix(.30,1.,pow(1.-max(v.y,0.),4.));
  vec3 deep=mix(uSkyTop*.6,uSkyMid*.42,.35);
  vec3 ice=mix(deep,ref,fr*.94);
  ice+=uSkyMid*line*.75+uSnowTint*line*line*.16;
  float bub=smoothstep(.80,.93,vn2(p*2.4))*lod; ice+=uSkyMid*bub*.14;
  vec3 sn=uSnowTint*(uSkyMid*.62+uSkyLow*.36);
  vec3 col=mix(cover,mix(ice,sn,snow*.72),bare);
  gl_FragColor=vec4(applyFog(col,vW,uDens),1.);
}`,
    })
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(420, 380), mat)
    this.mesh.rotation.x = -Math.PI / 2
    this.mesh.position.set(0, LAKE_Y, 190)
  }

  render(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const c = this.cam
    const y = LAKE_Y
    if (cam.position.y < y) return
    // Mirror the camera in the ice.
    c.position.copy(cam.position)
    c.position.y = 2 * y - cam.position.y
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion)
    look.y *= -1
    up.y *= -1
    c.up.copy(up)
    c.lookAt(look.add(c.position))
    c.projectionMatrix.copy(cam.projectionMatrix)
    c.updateMatrixWorld()
    c.matrixWorldInverse.copy(c.matrixWorld).invert()
    this.mat4.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    this.mat4.multiply(c.projectionMatrix).multiply(c.matrixWorldInverse)
    // Oblique near plane keeps anything below the ice out of the reflection.
    this.plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, y, 0)).applyMatrix4(c.matrixWorldInverse)
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant)
    const pm = c.projectionMatrix.elements
    this.q.set((Math.sign(this.clip.x) + pm[8]) / pm[0], (Math.sign(this.clip.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14])
    this.clip.multiplyScalar(2 / this.clip.dot(this.q))
    pm[2] = this.clip.x
    pm[6] = this.clip.y
    pm[10] = this.clip.z + 1 - 0.003
    pm[14] = this.clip.w
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert()

    this.mesh.visible = false
    gl.setRenderTarget(this.rt)
    gl.clear()
    gl.render(scene, c)
    gl.setRenderTarget(null)
    this.mesh.visible = true
  }
}
