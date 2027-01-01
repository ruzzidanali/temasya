import * as THREE from "three";
import { nation } from "../nations";
import { makeRng } from "../rng";
import { crowdTextures } from "./human";

export interface Seat { x: number; y: number; z: number; /** Unit vector from the seat to the field. */ nx: number; nz: number }

/** Spectators in the photo sheet, and the rows: sit, sit, clap, clap, cheer, cheer. */
const PEOPLE = 16, FRAMES = 6;
const WIDTH = 1.38, HEIGHT = 2.3;

/**
 * Thousands of spectators, each a flat picture of a real-looking person turned to the camera.
 * The pictures were rendered from Rocketbox avatars in captured sitting, clapping and cheering poses.
 */
export class Crowd {
  mesh: THREE.Mesh;
  time = { value: 0 };
  up = { value: 0.1 };
  dim = { value: 1 };
  flash = { value: 0 };
  private tint: THREE.InstancedBufferAttribute;
  private plain: Float32Array;
  private fans: number[];

  constructor(seats: Seat[], isFan: (s: Seat) => boolean) {
    const rng = makeRng(77), n = seats.length;
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(WIDTH, HEIGHT).translate(0, HEIGHT / 2, 0);
    g.index = quad.index;
    g.setAttribute("position", quad.attributes.position);
    g.setAttribute("normal", quad.attributes.normal);
    g.setAttribute("uv", quad.attributes.uv);
    g.instanceCount = n;
    const at = new Float32Array(n * 3), who = new Float32Array(n * 4), tint = new Float32Array(n * 4), c = new THREE.Color();
    const shirts = ["#E9E6DE", "#22315E", "#B8333C", "#2C6E63", "#D9A62E", "#5E6672", "#7FA6C9", "#1E1F26", "#C9693B", "#8C4A6B"];
    seats.forEach((s, i) => {
      at.set([s.x, s.y, s.z], i * 3);
      who.set([Math.floor(rng() * PEOPLE), rng(), s.nx, s.nz], i * 4);
      // Recolour most shirts, so sixteen people read as thousands
      c.set(shirts[Math.floor(rng() * shirts.length)]);
      tint.set([c.r, c.g, c.b, rng() < 0.62 ? 1 : 0], i * 4);
    });
    this.plain = tint.slice();
    this.fans = seats.flatMap((s, i) => (isFan(s) ? [i] : []));
    g.setAttribute("at", new THREE.InstancedBufferAttribute(at, 3));
    g.setAttribute("who", new THREE.InstancedBufferAttribute(who, 4));
    this.tint = new THREE.InstancedBufferAttribute(tint, 4);
    g.setAttribute("tint", this.tint);

    const tex = crowdTextures() ?? silhouettes();
    const m = new THREE.MeshLambertMaterial({ map: tex.map, alphaTest: 0.5, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uT: this.time, uUp: this.up, uDim: this.dim, uFlash: this.flash, uCloth: { value: tex.mask } });
      s.vertexShader = `attribute vec3 at; attribute vec4 who, tint; uniform float uT, uUp;
        varying vec4 vTint; varying float vFlash, vHigh, vNext, vTurn;\n` + s.vertexShader
        .replace("#include <uv_vertex>", `#include <uv_vertex>
          float seed = who.y, mood = uUp * 1.15;
          float pose = mood > seed * .85 + .22 ? 2. : mood > seed * .55 + .1 ? 1. : 0.;
          float pulse = uT * (pose == 0. ? .22 : 3.4 + seed * 1.6) + seed * 20., beat = floor(pulse);
          float row = pose * 2. + mod(beat, 2.);
          // Melt into the next picture instead of flicking to it
          vNext = (pose * 2. + mod(beat + 1., 2.) - row) / ${FRAMES}.;
          vTurn = smoothstep(pose == 0. ? .93 : .35, 1., pulse - beat);
          vMapUv = vec2((who.x + uv.x) / ${PEOPLE}., 1. - (row + 1. - uv.y) / ${FRAMES}.);
          vTint = tint; vHigh = uv.y;`)
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize(vec3(who.z, .9, who.w));")
        .replace("#include <begin_vertex>", `
          vec3 look = cameraPosition - at;
          vec2 side = normalize(vec2(look.z, -look.x));
          float flip = fract(seed * 91.) > .5 ? 1. : -1.;
          vec3 transformed = at + vec3(side.x * position.x * flip, position.y * (.94 + seed * .1), side.y * position.x * flip);
          // Nobody sits perfectly still
          float sway = (sin(uT * (.7 + seed) + seed * 50.) + .5 * sin(uT * (1.9 + seed * 2.) + seed * 31.)) * (pose == 0. ? .018 : .035) * uv.y;
          transformed.xz += side * sway;
          transformed.y += pose == 2. ? abs(sin(uT * (4. + seed * 3.) + seed * 40.)) * .16 * uUp : 0.;
          float tick = floor(uT * 7. + seed * 9.);
          vFlash = step(.9985, fract(sin(tick * 91.7 + seed * 7919.) * 43758.5)) * (1. - fract(uT * 7. + seed * 9.));`);
      s.fragmentShader = "uniform sampler2D uCloth; uniform float uDim, uFlash; varying vec4 vTint; varying float vFlash, vHigh, vNext, vTurn;\n" + s.fragmentShader
        .replace("#include <map_fragment>", `
          vec2 nextUv = vMapUv - vec2(0., vNext);
          vec4 now = texture2D(map, vMapUv), next = texture2D(map, nextUv);
          float alpha = mix(now.a, next.a, vTurn);
          diffuseColor *= vec4(mix(now.rgb * now.a, next.rgb * next.a, vTurn) / max(alpha, .01), alpha);
          float cloth = mix(texture2D(uCloth, vMapUv).r, texture2D(uCloth, nextUv).r, vTurn) * vTint.a;
          float grey = dot(diffuseColor.rgb, vec3(.3, .6, .1));
          diffuseColor.rgb = mix(diffuseColor.rgb, vTint.rgb * (.45 + grey * 1.3), cloth);
          // The row in front shades everyone's legs
          diffuseColor.rgb *= mix(.4, 1., smoothstep(.02, .42, vHigh));`)
        // Mirrored pictures face away from the camera, so skip the usual flip of their normals
        .replace("#include <normal_fragment_begin>", "float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;")
        .replace("#include <opaque_fragment>", `outgoingLight *= uDim;
          float spark = vFlash * uFlash * smoothstep(.1, 0., length(vec2(fract(vMapUv.x * ${PEOPLE}.) - .5, (vHigh - .66) * 1.7)));
          outgoingLight += vec3(7., 7.4, 8.) * spark;
          #include <opaque_fragment>`);
    };
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
  }

  /** Dress the home block in a nation's colours. */
  setFans(code: string) {
    const a = this.tint.array as Float32Array, c = new THREE.Color(), { kit } = nation(code);
    a.set(this.plain);
    this.fans.forEach((i) => { c.set(kit[i % 4 === 0 ? 1 : 0]); a.set([c.r, c.g, c.b, 1], i * 4); });
    this.tint.needsUpdate = true;
  }
}

/** Plain figures, used only if the photo sheet could not load. */
function silhouettes() {
  const c = document.createElement("canvas");
  c.width = 1024; c.height = 640;
  const x = c.getContext("2d")!, cw = 1024 / PEOPLE, ch = 640 / FRAMES;
  for (let p = 0; p < PEOPLE; p++) for (let f = 0; f < FRAMES; f++) {
    const ox = (p + 0.5) * cw, base = (f + 1) * ch, tall = f < 2 ? 0.58 : 0.78;
    x.fillStyle = "#b98a66"; x.beginPath(); x.arc(ox, base - ch * tall + 6, 5, 0, 7); x.fill();
    x.fillStyle = "#aaa"; x.beginPath(); x.roundRect(ox - 9, base - ch * tall + 12, 18, 30, 6); x.fill();
    x.fillStyle = "#343a4d"; x.fillRect(ox - 7, base - ch * tall + 40, 14, ch * tall - 42);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, mask: map };
}
