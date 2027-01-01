import * as THREE from "three";
import { makeRng } from "../rng";
import * as L from "./layout";

/** Real blades of grass in a patch that travels with the camera. Further away, the ground texture takes over. */
export class Grass {
  mesh: THREE.Mesh;
  /** Strips with no grass: x from, x to, z from, z to. */
  cuts = { value: [new THREE.Vector4(), new THREE.Vector4()] };
  private centre = { value: new THREE.Vector2() };
  private time = { value: 0 };
  private look = new THREE.Vector3();

  constructor(count: number, private reach: number) {
    const rng = makeRng(21), g = new THREE.InstancedBufferGeometry();
    // A narrow blade, bent at the tip
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.7, 0.55, 0.12, 0.7, 0.55, 0.12, 0, 1, 0.45], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
    g.instanceCount = count;
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = rng();
    g.setAttribute("seed", new THREE.InstancedBufferAttribute(seed, 4));
    const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.75, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uC: this.centre, uT: this.time, uCut: this.cuts });
      s.vertexShader = `attribute vec4 seed; uniform vec2 uC; uniform float uT; uniform vec4 uCut[2]; varying vec3 vBlade;\n` + s.vertexShader.replace("#include <begin_vertex>", `
        float box = ${(reach * 2).toFixed(1)};
        vec2 p = mod(seed.xy * box - uC, box) - box * .5 + uC;
        float far = length(p - uC) / (box * .5);
        // Inside the kerb of the oval, and off the runways
        vec2 q = vec2(max(abs(p.x - ${L.CX.toFixed(2)}) - ${L.HALF_STRAIGHT.toFixed(2)}, 0.), p.y - ${L.CZ.toFixed(2)});
        float grow = step(length(q), ${(L.INNER_R - 0.4).toFixed(2)});
        for (int i = 0; i < 2; i++) grow *= 1. - step(uCut[i].x, p.x) * step(p.x, uCut[i].y) * step(uCut[i].z, p.y) * step(p.y, uCut[i].w);
        float tall = (.03 + seed.w * .032) * grow * smoothstep(1., .55, far);
        float a = seed.z * 6.283;
        vec3 b = vec3(position.x * .0032, position.y * tall, position.z * tall * (.5 + seed.w));
        b.x += sin(uT * 2. + p.x * 1.7 + p.y) * .004 * position.y;
        vec3 transformed = vec3(p.x + b.x * cos(a) - b.z * sin(a), b.y - .02, p.y + b.x * sin(a) + b.z * cos(a));
        float stripe = sin(p.x * 3.14159 / 6.) > 0. ? 1.1 : .86;
        vBlade = mix(vec3(.035, .075, .012), mix(vec3(.13, .24, .045), vec3(.24, .29, .09), seed.w * seed.x), position.y) * stripe;`);
      s.fragmentShader = "varying vec3 vBlade;\n" + s.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = vBlade;")
        .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);");
    };
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  update(time: number, camera: THREE.Camera) {
    camera.getWorldDirection(this.look);
    const flat = Math.hypot(this.look.x, this.look.z) || 1, ahead = this.reach * 0.72;
    this.centre.value.set(camera.position.x + (this.look.x / flat) * ahead, camera.position.z + (this.look.z / flat) * ahead);
    this.time.value = time;
  }
}
