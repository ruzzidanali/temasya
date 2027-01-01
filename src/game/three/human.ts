import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { Nation } from "../types";
import { canvasTexture } from "./stadium";

/**
 * Skinned athletes. Models and running clips are by Quaternius (CC0), prepared for the web by
 * shrinking textures and storing each clip as bone rotations relative to the T-pose.
 *
 * Poses still come from the simple joint rig in athlete.ts. Each frame a Human copies that rig's
 * rotations onto the real skeleton and blends in a running clip. Kits are not separate models: the
 * body is drawn a second time, slightly inflated, and a shader keeps only the parts that are cloth.
 */
export type Build = "men" | "women";

interface Motion {
  bones: string[];
  frames: number;
  clips: Record<ClipName, { q: number[]; y: number[] }>;
  fist: Record<string, number[]>;
}
export type ClipName = "sprint" | "jog" | "walk" | "idle";

interface BoneInfo { name: string; parent: number; pos: THREE.Vector3; quat: THREE.Quaternion }
interface Template {
  bones: BoneInfo[];
  index: Record<string, number>;
  inverses: THREE.Matrix4[];
  geo: Record<"Body" | "Hair" | "Eyes" | "Brows", THREE.BufferGeometry>;
  shell: THREE.BufferGeometry;
  shoes: THREE.BufferGeometry;
  skin: THREE.Texture | null;
  skinNormal: THREE.Texture | null;
  eye: THREE.Texture | null;
  marks: Record<string, { value: number }>;
  soles: { bone: "foot" | "ball"; side: "l" | "r"; at: THREE.Vector3 }[];
}

let library: { motion: Motion; men: Template; women: Template } | null = null;
export const humansReady = () => library !== null;

export async function loadHumans(low: boolean) {
  if (library) return;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const size = low ? "-low" : "";
  const [motion, men, women] = await Promise.all([
    fetch("/models/motion.json").then((r) => { if (!r.ok) throw new Error("motion.json missing"); return r.json() as Promise<Motion>; }),
    loader.loadAsync(`/models/male${size}.glb`),
    loader.loadAsync(`/models/female${size}.glb`),
  ]);
  library = { motion, men: prepare(men.scene), women: prepare(women.scene) };
}

function prepare(scene: THREE.Object3D): Template {
  scene.updateMatrixWorld(true);
  const meshes: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  const list = meshes[0].skeleton.bones;
  const index: Record<string, number> = {};
  const bones = list.map((b, i) => {
    index[b.name] = i;
    return {
      name: b.name, parent: list.indexOf(b.parent as THREE.Bone),
      pos: b.getWorldPosition(new THREE.Vector3()), quat: b.getWorldQuaternion(new THREE.Quaternion()),
    };
  });
  const inverses = bones.map((b) => new THREE.Matrix4().compose(b.pos, b.quat, new THREE.Vector3(1, 1, 1)).invert());

  // The files store compressed coordinates. Unpack to metres in the T-pose, which the kit shader relies on.
  const geo = {} as Template["geo"];
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const src = m.geometry, n = src.attributes.position.count, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      v.toArray(pos, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", src.attributes.normal);
    if (src.attributes.uv) g.setAttribute("uv", src.attributes.uv);
    const remap = m.skeleton.bones.map((b) => index[b.name]);
    const si = src.attributes.skinIndex, joints = new Uint16Array(n * 4);
    for (let i = 0; i < n * 4; i++) joints[i] = remap[si.getComponent(Math.floor(i / 4), i % 4)];
    g.setAttribute("skinIndex", new THREE.BufferAttribute(joints, 4));
    g.setAttribute("skinWeight", src.attributes.skinWeight);
    g.setIndex(src.index);
    geo[/brow/i.test(m.name) ? "Brows" : /eyes/i.test(m.name) ? "Eyes" : /hair/i.test(m.name) ? "Hair" : "Body"] = g;
  }
  const mats = meshes.map((m) => m.material as THREE.MeshStandardMaterial);
  const human = mats.find((m) => m.name.includes("Human"));

  const at = (n: string) => bones[index[n]].pos;
  let top = 0;
  const bp = geo.Body.attributes.position;
  for (let i = 0; i < bp.count; i++) top = Math.max(top, bp.getY(i));
  const hip = at("thigh_r"), sh = at("upperarm_r");
  const marks = {
    uShoulderY: { value: sh.y }, uShoulderX: { value: Math.abs(sh.x) }, uShoulderZ: { value: sh.z },
    uHipY: { value: hip.y }, uKneeY: { value: at("calf_r").y }, uAnkleY: { value: at("foot_r").y },
    uTopY: { value: top }, uHeadZ: { value: at("Head").z }, uChestY: { value: at("spine_03").y },
  };

  // Keep only triangles that can carry cloth, hair or socks, to save drawing the face and arms twice
  const keep: number[] = [], ix = geo.Body.index!;
  const wanted = (i: number) => {
    const x = Math.abs(bp.getX(i)), y = bp.getY(i);
    return (x < Math.abs(sh.x) * 2.1 && y > marks.uKneeY.value + 0.05 && y < sh.y + 0.2) || y < marks.uAnkleY.value + 0.12 || y > top - 0.27;
  };
  for (let i = 0; i < ix.count; i += 3) {
    const [a, b, c] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
    if (wanted(a) || wanted(b) || wanted(c)) keep.push(a, b, c);
  }
  const shell = geo.Body.clone();
  shell.setIndex(keep);

  const { shoes, soles } = makeShoes(geo.Body, bones, index);
  return { bones, index, inverses, geo, shell, shoes, soles, marks, skin: human?.map ?? null, skinNormal: human?.normalMap ?? null, eye: mats.find((m) => m.name.includes("Eyes"))?.map ?? null };
}

/** Running shoes, lofted around each bare foot and bent at the ball of the foot. */
function makeShoes(body: THREE.BufferGeometry, bones: BoneInfo[], index: Record<string, number>) {
  const pos: number[] = [], col: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = [];
  const soles: Template["soles"] = [];
  const p = body.attributes.position;
  for (const side of ["l", "r"] as const) {
    const foot = bones[index["foot_" + side]].pos, ball = bones[index["ball_" + side]].pos;
    const yaw = Math.atan2(ball.x - foot.x, ball.z - foot.z), c = Math.cos(yaw), s = Math.sin(yaw);
    // Foot outline in its own frame: u across, w along
    let w0 = 9, w1 = -9;
    const pts: [number, number, number][] = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      if (Math.sign(x) !== Math.sign(foot.x) || y > foot.y - 0.01) continue;
      const dx = x - foot.x, dz = p.getZ(i) - foot.z, u = dx * c - dz * s, w = dx * s + dz * c;
      pts.push([u, y, w]);
      w0 = Math.min(w0, w);
      w1 = Math.max(w1, w);
    }
    const STN = 15, SEG = 20, base = pos.length / 3, ballW = (ball.x - foot.x) * s + (ball.z - foot.z) * c;
    w0 -= 0.014; w1 += 0.016;
    for (let k = 0; k < STN; k++) {
      const t = k / (STN - 1), w = w0 + (w1 - w0) * t;
      const near = pts.filter((q) => Math.abs(q[2] - w) < 0.022);
      const us = near.map((q) => q[0]);
      const lo = near.length ? Math.min(...us) : 0, hi = near.length ? Math.max(...us) : 0;
      const end = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 5)), 0.5);
      const half = k === 0 || k === STN - 1 ? 0.012 : Math.max(0.03, (hi - lo) / 2 + 0.008) * (0.45 + 0.55 * end);
      const mid = near.length ? (lo + hi) / 2 : pts.reduce((a, q) => a + q[0], 0) / pts.length * 0.5;
      // High collar at the heel, sloping to a low toe box, with the toe sprung slightly upward
      const high = k === 0 ? 0.06 : k === STN - 1 ? 0.032 : 0.05 + 0.058 * (1 - THREE.MathUtils.smoothstep(t, 0.28, 0.72));
      const low = 0.016 * Math.pow(Math.max(0, t - 0.75) / 0.25, 2);
      for (let j = 0; j < SEG; j++) {
        const a = (j / SEG) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const u = mid + half * Math.sign(ca) * Math.pow(Math.abs(ca), 0.65) * (sa > 0 ? 1 - 0.32 * sa * sa : 1);
        const y = low + high / 2 + (high / 2) * Math.sign(sa) * Math.pow(Math.abs(sa), sa < 0 ? 0.35 : 0.8);
        pos.push(foot.x + u * c + w * s, y, foot.z - u * s + w * c);
        const sole = y < low + 0.02 ? 1 : 0;
        col.push(sole, sole, sole);
        const b = THREE.MathUtils.smoothstep(w, ballW - 0.025, ballW + 0.025);
        si.push(index["foot_" + side], index["ball_" + side], 0, 0);
        sw.push(1 - b, b, 0, 0);
      }
      if (k) for (let j = 0; j < SEG; j++) {
        const a0 = base + (k - 1) * SEG + j, a1 = base + (k - 1) * SEG + ((j + 1) % SEG), b0 = a0 + SEG, b1 = a1 + SEG;
        idx.push(a0, b0, a1, a1, b0, b1);
      }
    }
    for (const k of [0, STN - 1]) for (let j = 1; j < SEG - 1; j++) {
      const o = base + k * SEG;
      idx.push(...(k ? [o, o + j + 1, o + j] : [o, o + j, o + j + 1]));
    }
    const on = (w: number) => new THREE.Vector3(foot.x + w * s, 0, foot.z + w * c);
    soles.push({ bone: "foot", side, at: on(w0) }, { bone: "foot", side, at: on(ballW) }, { bone: "ball", side, at: on(w1).setY(0.014) });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("sole", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { shoes: g, soles };
}

/* Kit shader. `vRest` is the T-pose position, so cloth edges are smooth curves instead of polygon edges. */
const REGIONS = /* glsl */ `
  varying vec3 vRest; varying vec3 vRestN;
  uniform float uShoulderY, uShoulderX, uShoulderZ, uHipY, uKneeY, uAnkleY, uTopY, uHeadZ, uCap, uLong, uTee;
  float waistY() { return uHipY + .105; }
  float hemY() { return mix(uHipY, uKneeY, uLong); }
  // Each returns metres inside the garment's edge, negative outside
  float shorts(vec3 p) { return min(min(p.y - hemY(), waistY() - p.y), .36 - abs(p.x)); }
  float singlet(vec3 p) {
    float ax = abs(p.x);
    float drop = uShoulderY - p.y;
    float side = uShoulderX * (.80 + .9 * smoothstep(.055, .165, drop));
    float front = smoothstep(-.03, .05, p.z - uShoulderZ);
    float neck = mix(uShoulderY + .012, uShoulderY - .035, front) + 17. * p.x * p.x;
    float cut = min(min(side - ax, neck - p.y), p.y - waistY() + .03);
    // Officials wear a polo shirt: closed collar and short sleeves
    float collar = mix(uShoulderY + .05, uShoulderY + .01, front) + 9. * p.x * p.x;
    float polo = min(min(uShoulderX * 1.95 - ax, collar - p.y), p.y - waistY() + .03);
    return mix(cut, polo, uTee);
  }
  float sock(vec3 p) { return uAnkleY + .055 - p.y; }
  float hair(vec3 p) {
    float f = p.z - uHeadZ;
    float line = mix(uTopY - .205, uTopY - .052, smoothstep(-.005, .075, f));
    return p.y - line;
  }
`;
const SHELL_VERTEX = /* glsl */ `
  vRest = position; vRestN = normal;
  float off = .003;
  if (position.y > uTopY - .212) off = .006 + .010 * smoothstep(0., .05, hair(position));
  else if (position.y > waistY() - .012) off = .0075;
  else if (position.y > uKneeY) {
    float t = 1. - smoothstep(hemY(), uHipY + .03, position.y);
    float inner = step(0., -normal.x * sign(position.x));
    off = .012 + t * mix(.026, .008, inner);
  }
  transformed += normal * off;
`;

function patch(mat: THREE.Material, uniforms: Record<string, { value: unknown }>, vertex: string, fragment: string, head = "") {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = REGIONS + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n" + vertex);
    s.fragmentShader = REGIONS + head + s.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n" + fragment);
  };
  mat.customProgramCacheKey = () => vertex.length + ":" + fragment;
}

const SKIN = ["#DDAC86", "#CD976C", "#AC7248", "#7C4B2D", "#54321F"];
const HAIR = ["#14100E", "#1C1411", "#2A1C14", "#4A2F1D"];
/** Average colour of the source skin texture, divided out so tints come out true. */
const BASE_SKIN = new THREE.Color("#C18663");

const IDENT = new THREE.Quaternion();
const TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
const UNTURN = TURN.clone().invert();
/** Takes an arm from the T-pose to hanging at the side. */
const HANG = {
  r: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2),
  l: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2),
};
const X = new THREE.Vector3(1, 0, 0);
const UPPER = /spine|neck|Head|clavicle|arm|hand/;

/** Rotations of the joint rig in athlete space, in the order they nest. */
export interface Driver {
  body: THREE.Quaternion; torso: THREE.Quaternion; head: THREE.Quaternion;
  arm: Record<"r" | "l", THREE.Quaternion>; elbow: Record<"r" | "l", THREE.Quaternion>;
  thigh: Record<"r" | "l", THREE.Quaternion>; knee: Record<"r" | "l", THREE.Quaternion>; foot: Record<"r" | "l", THREE.Quaternion>;
}
export interface Gait { legs: number; arms: number; phase: number; speed: number; idle: boolean; lean: number }

export class Human {
  group = new THREE.Group();
  grips: Record<"R" | "L", THREE.Object3D>;
  private t: Template;
  private bones: THREE.Bone[];
  private deltas: THREE.Quaternion[];
  private proc: Record<string, THREE.Quaternion> = {};
  private tmp = new THREE.Quaternion();
  private tmp2 = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private mats: THREE.Material[] = [];
  private bib: THREE.Texture;

  constructor(build: Build, nation: Nation, rand: () => number, official = false) {
    const t = (this.t = library![build]);
    this.group.quaternion.copy(TURN);
    this.bones = t.bones.map((b) => { const o = new THREE.Bone(); o.name = b.name; return o; });
    t.bones.forEach((b, i) => {
      const parent = b.parent < 0 ? null : t.bones[b.parent];
      const o = this.bones[i];
      o.position.copy(b.pos);
      o.quaternion.copy(b.quat);
      if (parent) {
        const inv = parent.quat.clone().invert();
        o.position.sub(parent.pos).applyQuaternion(inv);
        o.quaternion.premultiply(inv);
        this.bones[b.parent].add(o);
      } else this.group.add(o);
    });
    this.deltas = t.bones.map(() => new THREE.Quaternion());
    // Close the hands. These never change, so they are set once.
    for (const [name, q] of Object.entries(library!.motion.fist)) {
      const i = t.index[name];
      if (i === undefined) continue;
      const par = t.bones[i].parent, pn = t.bones[par].name;
      const own = new THREE.Quaternion().fromArray(q);
      const above = library!.motion.fist[pn] ? new THREE.Quaternion().fromArray(library!.motion.fist[pn]) : IDENT;
      this.bones[i].quaternion.copy(above.clone().multiply(t.bones[par].quat).invert()).multiply(own.multiply(t.bones[i].quat));
    }

    const skeleton = new THREE.Skeleton(this.bones, t.inverses);
    const add = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true) => {
      const mesh = new THREE.SkinnedMesh(g, m);
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.frustumCulled = false;
      // Set by hand, because working it out for a skinned mesh visits every vertex
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.mats.push(m);
    };
    const pick = <T,>(l: T[]) => l[Math.floor(rand() * l.length)];
    const tone = new THREE.Color(pick(SKIN));
    tone.r /= BASE_SKIN.r; tone.g /= BASE_SKIN.g; tone.b /= BASE_SKIN.b;
    const hair = new THREE.Color(pick(HAIR));
    const style = rand(), cropped = style > (build === "men" ? 0.45 : 0.4), band = rand() > 0.6;
    const uniforms = {
      ...t.marks, uCap: { value: cropped ? 1 : 0 }, uLong: { value: official ? 0.84 : build === "men" ? 0.52 : 0.4 }, uTee: { value: official ? 1 : 0 },
    };

    const skin = new THREE.MeshStandardMaterial({ map: t.skin, normalMap: t.skinNormal, color: tone, roughness: 0.58 });
    patch(skin, uniforms, "vRest = position; vRestN = normal;", `
      if (min(vRest.y - hemY() - .035, waistY() - .01 - vRest.y) > 0. && abs(vRest.x) < .36) discard;
      if (singlet(vRest) > .02) discard;
      if (vRest.y < uAnkleY - .012) discard;`);
    add(t.geo.Body, skin);

    this.bib = canvasTexture(256, 192, (c) => {
      c.fillStyle = "#fff";
      c.fillRect(0, 0, 256, 192);
      c.fillStyle = "#D92B5E";
      c.fillRect(0, 0, 256, 26);
      c.fillStyle = "#1E1C52";
      c.font = '900 108px "Anybody Variable", sans-serif';
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(nation.code, 128, 114, 190);
    }).texture;
    const cloth = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.82, side: THREE.DoubleSide });
    const [top, bottom, trim] = nation.kit;
    patch(cloth, {
      ...uniforms, uTop: { value: new THREE.Color(top) }, uBottom: { value: new THREE.Color(bottom) }, uTrim: { value: new THREE.Color(trim) },
      uHairCol: { value: hair }, uBand: { value: band ? 1 : 0 }, uBib: { value: this.bib }, uShowBib: { value: official ? 0 : 1 },
    }, SHELL_VERTEX, `
      vec3 p = vRest;
      if (p.y > uTopY - .212) {
        float d = hair(p);
        if (uCap < .5 || d < 0.) discard;
        diffuseColor.rgb = uHairCol * (.8 + .4 * fract(sin(dot(floor(p * 420.), vec3(12.9, 78.2, 37.7))) * 43758.5));
        if (uBand > .5 && abs(p.y - (uTopY - .062) + .16 * (uHeadZ + .05 - p.z)) < .011) diffuseColor.rgb = uTrim;
      } else if (p.y > uHipY - .5 * (uHipY - uAnkleY)) {
        float a = singlet(p), b = shorts(p);
        if (max(a, b) < 0.) discard;
        if (b > 0.) {
          float stripe = smoothstep(.93, .95, abs(vRestN.x)) * step(0., vRestN.x * p.x);
          diffuseColor.rgb = mix(uBottom, uTrim, stripe);
          if (p.y - hemY() < .008) diffuseColor.rgb *= .8;
        } else {
          diffuseColor.rgb = a < .011 ? uTrim : uTop;
          vec2 uv = vec2((vRestN.z > 0. ? p.x : -p.x) / .18, (p.y - (uShoulderY - .165)) / .135) + .5;
          if (uShowBib > .5 && abs(vRestN.z) > .3 && all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.)))) diffuseColor.rgb = texture2D(uBib, uv).rgb;
        }
      } else {
        if (sock(p) < 0.) discard;
        diffuseColor.rgb = vec3(.92);
      }`, "uniform vec3 uTop, uBottom, uTrim, uHairCol; uniform float uBand, uShowBib; uniform sampler2D uBib;\n");
    add(t.shell, cloth, false);

    // White shoes would vanish against white socks, so fall back to the singlet colour
    const shoe = new THREE.Color(trim === "#FFFFFF" ? top : trim);
    const shoes = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.5, side: THREE.DoubleSide });
    shoes.onBeforeCompile = (s) => {
      s.uniforms.uShoe = { value: shoe };
      s.vertexShader = "attribute vec3 sole; varying float vSole;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvSole = sole.x;");
      s.fragmentShader = "varying float vSole; uniform vec3 uShoe;\n" + s.fragmentShader.replace("#include <map_fragment>", "diffuseColor.rgb = mix(uShoe, vec3(.95), smoothstep(.35, .6, vSole));");
    };
    shoes.customProgramCacheKey = () => "shoes";
    add(t.shoes, shoes);

    add(t.geo.Eyes, new THREE.MeshStandardMaterial({ map: t.eye, roughness: 0.25 }), false);
    add(t.geo.Brows, new THREE.MeshStandardMaterial({ color: hair, roughness: 0.9, side: THREE.DoubleSide }), false);
    if (!cropped) add(t.geo.Hair, new THREE.MeshStandardMaterial({ color: hair, roughness: 0.62, side: THREE.DoubleSide }));
    else if (build === "women") {
      // Cropped hair becomes a tied bun
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.048, 16, 12), new THREE.MeshStandardMaterial({ color: hair, roughness: 0.9 }));
      this.pin(bun, "Head", new THREE.Vector3(0, t.marks.uTopY.value - 0.045, t.marks.uHeadZ.value - 0.115));
      bun.castShadow = true;
      this.mats.push(bun.material);
    }

    const grip = (s: "r" | "l") => {
      const o = new THREE.Object3D(), h = t.bones[t.index["hand_" + s]].pos;
      this.pin(o, "hand_" + s, h.clone().add(new THREE.Vector3(s === "r" ? -0.085 : 0.085, -0.03, 0.01)));
      return o;
    };
    this.grips = { R: grip("r"), L: grip("l") };
  }

  /** Attach an object to a bone at a position given in the T-pose. */
  private pin(o: THREE.Object3D, bone: string, at: THREE.Vector3) {
    const i = this.t.index[bone], b = this.t.bones[i], inv = b.quat.clone().invert();
    o.position.copy(at).sub(b.pos).applyQuaternion(inv);
    o.quaternion.copy(inv);
    this.bones[i].add(o);
  }

  wearMedal(medal: THREE.Object3D) {
    const t = this.t, p = t.geo.Body.attributes.position, y = t.marks.uShoulderY.value - 0.075;
    let z = 0;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.04 && Math.abs(p.getY(i) - y) < 0.03) z = Math.max(z, p.getZ(i));
    this.pin(medal, "spine_03", new THREE.Vector3(0, y, z + 0.018));
    medal.rotateY(-Math.PI / 2);
  }

  update(d: Driver, g: Gait, airborne: boolean, lift: number) {
    const t = this.t, P = this.proc;
    const q = (k: string) => (P[k] ??= new THREE.Quaternion());
    // Joint rig faces +x, models face +z
    const conv = (out: THREE.Quaternion, src: THREE.Quaternion) => out.copy(UNTURN).multiply(src).multiply(TURN);
    const body = conv(q("body"), d.body), torso = conv(q("torso"), d.torso), head = conv(q("Head"), d.head);
    q("pelvis").slerpQuaternions(body, torso, 0.5);
    q("spine_01").slerpQuaternions(body, torso, 0.68);
    q("spine_02").slerpQuaternions(body, torso, 0.86);
    q("spine_03").copy(torso);
    q("neck_01").slerpQuaternions(torso, head, 0.5);
    for (const s of ["r", "l"] as const) {
      const arm = conv(q("upperarm_" + s), d.arm[s]).multiply(HANG[s]);
      conv(q("lowerarm_" + s), d.elbow[s]).multiply(HANG[s]);
      q("hand_" + s).copy(P["lowerarm_" + s]);
      // Raised arms lift the shoulder blade with them
      const rel = this.tmp.copy(torso).invert().multiply(arm);
      const up = this.v.set(s === "r" ? -1 : 1, 0, 0).applyQuaternion(rel).y;
      q("clavicle_" + s).slerpQuaternions(IDENT, rel, 0.28 * Math.max(0, up)).premultiply(torso);
      conv(q("thigh_" + s), d.thigh[s]);
      conv(q("calf_" + s), d.knee[s]);
      conv(q("foot_" + s), d.foot[s]);
      q("ball_" + s).copy(P["foot_" + s]);
    }

    const { motion } = library!;
    const mix: [ClipName, number][] = g.idle ? [["idle", 1]] : blend(g.speed);
    const f = (((g.phase / (Math.PI * 2)) % 1) + 1) % 1 * motion.frames;
    const f0 = Math.floor(f) % motion.frames, f1 = (f0 + 1) % motion.frames, ff = f - Math.floor(f);
    const leanQ = this.tmp2.setFromAxisAngle(X, g.lean);
    let clipY = 0;
    for (const [c, w] of mix) clipY += w * THREE.MathUtils.lerp(motion.clips[c].y[f0], motion.clips[c].y[f1], ff);
    motion.bones.forEach((name, k) => {
      const i = t.index[name], out = this.deltas[i].copy(P[name]);
      const w = UPPER.test(name) ? g.arms : g.legs;
      if (w < 0.001) return;
      const c = this.tmp.set(0, 0, 0, 0);
      for (const [clip, cw] of mix) {
        const a = motion.clips[clip].q, o0 = (f0 * motion.bones.length + k) * 4, o1 = (f1 * motion.bones.length + k) * 4;
        // Neighbouring samples can differ in sign. Flip so they add instead of cancel.
        const s1 = a[o0] * a[o1] + a[o0 + 1] * a[o1 + 1] + a[o0 + 2] * a[o1 + 2] + a[o0 + 3] * a[o1 + 3] < 0 ? -1 : 1;
        const x = a[o0] * (1 - ff) + a[o1] * ff * s1, y = a[o0 + 1] * (1 - ff) + a[o1 + 1] * ff * s1;
        const z = a[o0 + 2] * (1 - ff) + a[o1 + 2] * ff * s1, ww = a[o0 + 3] * (1 - ff) + a[o1 + 3] * ff * s1;
        const s = (c.x * x + c.y * y + c.z * z + c.w * ww < 0 ? -1 : 1) * cw;
        c.set(c.x + x * s, c.y + y * s, c.z + z * s, c.w + ww * s);
      }
      c.normalize();
      if (g.lean && UPPER.test(name) && name !== "Head") c.premultiply(leanQ);
      out.slerp(c, w);
    });

    // Plant the lowest point of either shoe on the ground
    const place = (bone: string, at: THREE.Vector3) => {
      const chain: string[] = bone.startsWith("ball") ? ["pelvis", "thigh", "calf", "foot", "ball"] : ["pelvis", "thigh", "calf", "foot"];
      const s = bone.slice(-2);
      let y = 0;
      chain.forEach((n, i) => {
        const from = t.index[n === "pelvis" ? n : n + s];
        const to = i + 1 < chain.length ? t.bones[t.index[chain[i + 1] + s]].pos : at;
        y += this.v.copy(to).sub(t.bones[from].pos).applyQuaternion(this.deltas[from]).y;
      });
      return y;
    };
    let low = Infinity;
    for (const s of t.soles) low = Math.min(low, place(s.bone + "_" + s.side, s.at));
    const bindY = t.bones[t.index.pelvis].pos.y;
    const planted = -low + lift * (1 - g.legs);
    const hipY = airborne ? 0.95 : THREE.MathUtils.lerp(planted, Math.max(-low, bindY * clipY), g.legs);

    // Turn T-pose-relative world rotations into local bone rotations
    const world = this.worlds;
    t.bones.forEach((b, i) => {
      const n = b.name;
      if (!P[n]) { if (b.parent >= 0) world[i].copy(world[b.parent]).multiply(this.bones[i].quaternion); else world[i].copy(b.quat); return; }
      world[i].copy(this.deltas[i]).multiply(b.quat);
      this.bones[i].quaternion.copy(b.parent < 0 ? IDENT : world[b.parent]).invert().multiply(world[i]);
    });
    const pi = t.index.pelvis, pb = t.bones[pi], par = t.bones[pb.parent];
    this.v.set(pb.pos.x, hipY, pb.pos.z);
    if (par) this.v.sub(par.pos).applyQuaternion(this.tmp.copy(par.quat).invert());
    this.bones[pi].position.copy(this.v);
  }
  private worlds: THREE.Quaternion[] = Array.from({ length: 80 }, () => new THREE.Quaternion());

  dispose() {
    this.bib.dispose();
    this.mats.forEach((m) => m.dispose());
    this.group.removeFromParent();
  }
}

/** Walk below 2 m/s, jog around 4.5, sprint from 8.5. */
function blend(v: number): [ClipName, number][] {
  const jog = THREE.MathUtils.smoothstep(v, 1.8, 4), sprint = THREE.MathUtils.smoothstep(v, 4.5, 8.5);
  return ([["walk", 1 - jog], ["jog", jog * (1 - sprint)], ["sprint", sprint]] as [ClipName, number][]).filter(([, w]) => w > 0.001);
}
