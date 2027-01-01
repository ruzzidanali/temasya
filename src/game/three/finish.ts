import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

/** Camera effects for larger screens: light bleeding from bright lamps, a soft vignette, contrast and fine grain. */
export class Finish {
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private grade: ShaderPass;
  private safe: ShaderPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.2, 0.45, 1.9);
    // One broken pixel would bloom into a bright ball, so drop those and cap the rest
    this.safe = new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
      fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; bool ok = c.r >= 0. && c.r < 200. && c.g >= 0. && c.g < 200. && c.b >= 0. && c.b < 200.; gl_FragColor = vec4(ok ? min(c, vec3(9.)) : vec3(.05), 1.); }",
    });
    this.grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uT: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uT; varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          c = mix(c, c * c * (3. - 2. * c), .28);
          float l = dot(c, vec3(.3, .59, .11));
          c += (1. - smoothstep(0., .5, l)) * vec3(-.004, .0, .010) + smoothstep(.5, 1., l) * vec3(.010, .004, -.008);
          vec2 v = vUv - .5;
          c *= 1. - dot(v, v) * .42;
          c += (fract(sin(dot(gl_FragCoord.xy + uT, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .018;
          gl_FragColor = vec4(c, 1.);
        }`,
    });
    for (const p of [new RenderPass(scene, camera), this.safe, this.bloom, new OutputPass(), this.grade]) this.composer.addPass(p);
  }

  setSize(w: number, h: number, ratio: number) { this.composer.setPixelRatio(ratio); this.composer.setSize(w, h); }
  setBloom(k: number) { this.bloom.strength = k; }
  render(time: number) { this.grade.uniforms.uT.value = (time * 60) % 997; this.composer.render(); }
  dispose() { this.composer.dispose(); this.bloom.dispose(); }
}
