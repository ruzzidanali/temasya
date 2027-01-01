import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { Nation } from "../types";
import { canvasTexture } from "./stadium";

/**
 * Skinned people, built from Microsoft Rocketbox avatars (MIT). All men share one skeleton and all
 * women another, so any face fits the athletic body. Walking, running, resting and celebrating are
 * Rocketbox motion capture. The sprint keeps the captured upper body, with legs built from the joint
 * angles of elite sprinters.
 *
 * Each frame a Human starts from the joint rig in athlete.ts, blends captured movement over it, then
 * holds each foot still while it is on the ground. Breathing, blinking, hair and cloth come last.
 */
export type Build = "men" | "women";
export type ActName = "idle" | "loose" | "shake" | "stretch" | "cheer" | "joy" | "wave" | "greet" | "clap" | "throw" | "bow" | "leap" | "bound";

interface ClipSet {
  /** Walk, jog, run and sprint. `length` is the ground covered in one full cycle. */
  gait: { at: number; length: number; speed: number }[];
  acts: Record<ActName, { at: number; frames: number; fps: number }>;
}
interface Motion {
  bones: string[];
  frames: number;
  sets: Record<Build, ClipSet>;
  fist: Record<string, number[]>;
  /** Per frame: four numbers for each bone, then the hips' offset in 0.1 mm. */
  data: Record<Build, Int16Array>;
}
interface Face { tone: [number, number, number]; hair: boolean }
interface Cast {
  men: { bones: [string, [number, number, number]][]; faces: Record<string, Face> };
  women: Cast["men"];
  officials: Record<Build, string>;
}
interface BoneInfo { name: string; parent: number; pos: THREE.Vector3; align: THREE.Quaternion }
interface Template {
  bones: BoneInfo[];
  index: Record<string, number>;
  inverses: THREE.Matrix4[];
  /** Heel, ball and toe of each shoe, with the bones that lead there from the hips. */
  chains: Record<"_r" | "_l", { bones: number[]; at: THREE.Vector3 }[]>;
  neckChain: number[];
  /** The 22 bones that move, without fingers. */
  body: number[];
  nape: THREE.Vector3;
  neckY: number;
  chest: THREE.Vector3;
}

let library: {
  motion: Motion; cast: Cast; geo: Record<string, THREE.BufferGeometry>;
  men: Template; women: Template; texture(name: string, color?: boolean): THREE.Texture;
} | null = null;
export const humansReady = () => library !== null;
/** The spectator photo sheet and its clothing mask, once loaded. */
export const crowdTextures = () => (library ? { map: library.texture("crowd"), mask: library.texture("crowd-mask") } : null);

const PARENT: Record<string, string> = { spine_01: "pelvis", spine_02: "spine_01", spine_03: "spine_02", neck_01: "spine_03", Head: "neck_01" };
for (const s of ["l", "r"]) {
  Object.assign(PARENT, {
    [`clavicle_${s}`]: "spine_03", [`upperarm_${s}`]: `clavicle_${s}`, [`lowerarm_${s}`]: `upperarm_${s}`, [`hand_${s}`]: `lowerarm_${s}`,
    [`thigh_${s}`]: "pelvis", [`calf_${s}`]: `thigh_${s}`, [`foot_${s}`]: `calf_${s}`, [`ball_${s}`]: `foot_${s}`,
  });
  for (const f of ["thumb", "index", "middle", "ring", "pinky"])
    for (const i of [1, 2, 3]) PARENT[`${f}_0${i}_${s}`] = i === 1 ? `hand_${s}` : `${f}_0${i - 1}_${s}`;
}

export async function loadHumans(low: boolean) {
  if (library) return;
  const json = <T,>(f: string) => fetch(`/people/${f}`).then((r) => { if (!r.ok) throw new Error(`${f} missing`); return r.json() as Promise<T>; });
  const clips = (f: string) => fetch(`/people/${f}`).then((r) => { if (!r.ok) throw new Error(`${f} missing`); return r.arrayBuffer(); }).then((b) => new Int16Array(b));
  const [motion, men, women, cast, gltf] = await Promise.all([
    json<Motion>("motion.json"), clips("motion-men.bin"), clips("motion-women.bin"), json<Cast>("cast.json"),
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/people/people.glb"),
  ]);
  motion.data = { men, women };
  const geo: Record<string, THREE.BufferGeometry> = {};
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    // The file stores compressed coordinates. Unpack to metres.
    const src = m.geometry, n = src.attributes.position.count, pos = new Float32Array(n * 3), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) v.fromBufferAttribute(src.attributes.position as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld).toArray(pos, i * 3);
    src.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const scale = m.matrixWorld.getMaxScaleOnAxis();
    const morphs = src.morphAttributes.position ?? [];
    morphs.forEach((t, at) => {
      const d = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i++) d[i] = t.getComponent(Math.floor(i / 3), i % 3) * scale;
      morphs[at] = new THREE.BufferAttribute(d, 3);
    });
    geo[(m.material as THREE.Material).name] = src;
  });

  const names = new Set<string>(["men-color", "men-mask", "men-normal", "women-color", "women-mask", "women-normal", "crowd", "crowd-mask"]);
  for (const b of ["men", "women"] as const)
    for (const [f, { hair }] of Object.entries(cast[b].faces)) { names.add(f).add(f + "-n"); if (hair) names.add(f + "-hair"); }
  for (const o of Object.values(cast.officials)) names.add(o).add(o + "-body").add(o + "-body-n");
  const tex = new Map<string, THREE.Texture>(), loader = new THREE.TextureLoader();
  await Promise.all([...names].map(async (n) => {
    const t = await loader.loadAsync(`/people/${n}${low ? "-s" : ""}.webp`);
    t.flipY = n.startsWith("crowd");
    t.needsUpdate = true;
    t.anisotropy = low ? 2 : 8;
    if (!/(-n|-normal|-mask)$/.test(n)) t.colorSpace = THREE.SRGBColorSpace;
    tex.set(n, t);
  }));
  library = { motion, cast, geo, men: prepare(cast.men.bones, geo.men), women: prepare(cast.women.bones, geo.women), texture: (n) => tex.get(n)! };
}

function prepare(list: [string, [number, number, number]][], mesh: THREE.BufferGeometry): Template {
  const index: Record<string, number> = {};
  list.forEach(([n], i) => { index[n] = i; });
  const at = (n: string) => new THREE.Vector3(...list[index[n]][1]);
  const bones = list.map(([name]): BoneInfo => {
    // The models rest with arms lowered, but poses are measured from a T-pose. `align` bridges the two.
    const align = new THREE.Quaternion(), side = name.endsWith("_r") ? -1 : 1, s = name.slice(-2);
    const towards = (a: string, b: string) => align.setFromUnitVectors(at(b).sub(at(a)).normalize(), new THREE.Vector3(side, 0, 0));
    if (name.startsWith("upperarm")) towards(name, "lowerarm" + s);
    else if (name.startsWith("lowerarm")) towards(name, "hand" + s);
    else if (/^(hand|thumb)/.test(name)) towards("hand" + s, "middle_01" + s);
    else if (/^(index|middle|ring|pinky)/.test(name)) { const f = name.split("_")[0]; towards(`${f}_01${s}`, `${f}_03${s}`); }
    return { name, parent: PARENT[name] ? index[PARENT[name]] : -1, pos: at(name), align };
  });
  const inverses = bones.map((b) => new THREE.Matrix4().makeTranslation(-b.pos.x, -b.pos.y, -b.pos.z));

  // Heel, ball and toe of each shoe, used to plant feet on the ground
  const p = mesh.attributes.position, chains: Template["chains"] = { _r: [], _l: [] };
  for (const s of SIDES) {
    let back = 9, front = -9, x = 0, n = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.05 && Math.sign(p.getX(i)) === (s === "_l" ? 1 : -1)) { back = Math.min(back, p.getZ(i)); front = Math.max(front, p.getZ(i)); x += p.getX(i); n++; }
    x /= n;
    const leg = ["pelvis", "thigh" + s, "calf" + s, "foot" + s].map((n) => index[n]);
    chains[s].push(
      { bones: leg, at: new THREE.Vector3(x, 0, back + 0.01) }, { bones: leg, at: new THREE.Vector3(x, 0, at("ball" + s).z) },
      { bones: [...leg, index["ball" + s]], at: new THREE.Vector3(x, 0.012, front - 0.01) });
  }
  const chest = new THREE.Vector3(0, at("upperarm_r").y - 0.11, 0);
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.05 && Math.abs(p.getY(i) - chest.y) < 0.03) chest.z = Math.max(chest.z, p.getZ(i));
  const neckChain = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "Head"].map((n) => index[n]);
  const body = bones.flatMap((b, i) => (/^(thumb|index|middle|ring|pinky)/.test(b.name) ? [] : [i]));
  return { bones, index, inverses, chains, body, neckChain, nape: at("Head").add(new THREE.Vector3(0, -0.08, -0.08)), neckY: at("neck_01").y, chest };
}

const IDENT = new THREE.Quaternion();
const TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
const UNTURN = TURN.clone().invert();
/** Takes an arm from the T-pose to hanging at the side. */
const HANG = {
  r: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2),
  l: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2),
};
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const SIDES = ["_r", "_l"] as const;
/** Numbers stored for each clip frame: 22 bones and the hips. */
const STRIDE = 22 * 4 + 3;
/** Scratch vectors, reused every frame. */
const E = new THREE.Euler();
const PT = new THREE.Vector3(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), V4 = new THREE.Vector3(), V5 = new THREE.Vector3();
const UPPER = /spine|neck|Head|clavicle|arm|hand/;

/** Rotations of the joint rig in athlete space, in the order they nest. */
export interface Driver {
  body: THREE.Quaternion; torso: THREE.Quaternion; head: THREE.Quaternion;
  arm: Record<"r" | "l", THREE.Quaternion>; elbow: Record<"r" | "l", THREE.Quaternion>;
  thigh: Record<"r" | "l", THREE.Quaternion>; knee: Record<"r" | "l", THREE.Quaternion>; foot: Record<"r" | "l", THREE.Quaternion>;
}
/** What to show this frame. Weights run from 0 to 1. */
export interface Gait {
  /** How much of the run or walk cycle the legs and the upper body take. */
  legs: number; arms: number;
  /** Radians. Zero is the moment the right foot lands. */
  phase: number;
  /** Chooses between the walk, jog, run and sprint clips. */
  speed: number;
  lean: number;
  acts: { name: ActName; t: number; w: number }[];
  /** In a run or a technique the body passes over a planted foot. Otherwise it takes a step to catch up. */
  moving: boolean;
  airborne: boolean;
  lift: number;
  /** Turns the head, in radians. */
  look: number;
  /** A place in the world to watch. The eyes go first and the head follows. */
  gaze: THREE.Vector3 | null;
  /** 0 is resting, 1 is gasping. */
  effort: number;
  strain: number; smile: number;
  /** 0 is a flat hand, 1 is a fist. */
  gripR: number; gripL: number;
}
interface Foot {
  locked: boolean; anchor: THREE.Vector2; off: THREE.Vector2; last: THREE.Vector2; from: THREE.Vector2; step: number; seen: boolean;
}

/** The mouth's inside has its own corner of the face texture. No daylight reaches it. */
const MOUTH = "bool mouth = vMapUv.y > .61 && vMapUv.x < .19; if (mouth) diffuseColor.rgb *= vec3(.95, .85, .8);";
const REST = "varying vec3 vRest; varying vec3 vRestN;\n";
function patch(mat: THREE.Material, key: string, uniforms: Record<string, { value: unknown }>, head: string, color: string, rough = "", vertHead = "", vert = "") {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = REST + vertHead + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position; vRestN = normal;\n" + vert);
    s.fragmentShader = REST + head + s.fragmentShader
      // Reflections cannot reach inside an open mouth
      .replace("#include <opaque_fragment>", head.includes("uFront") ? "if (mouth) outgoingLight = totalDiffuse * .6;\n#include <opaque_fragment>" : "#include <opaque_fragment>")
      .replace("#include <map_fragment>", "#include <map_fragment>\n" + color)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n" + rough);
  };
  mat.customProgramCacheKey = () => key;
}

export class Human {
  group = new THREE.Group();
  grips: Record<"R" | "L", THREE.Object3D>;
  private t: Template;
  private bones: THREE.Bone[];
  private skeleton: THREE.Skeleton;
  private proc: Record<string, THREE.Quaternion> = {};
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private mats: THREE.Material[] = [];
  private bib: THREE.Texture | null = null;
  /** Rotation of each bone away from the rest pose, in model space. */
  private worlds: THREE.Quaternion[];
  private clips: ClipSet;
  private data: Int16Array;
  private hip = new THREE.Vector3();
  private clipHip = new THREE.Vector3();
  private feet: Record<"_r" | "_l", Foot>;
  private place = new THREE.Vector3(0, NaN, 0);
  private pace = new THREE.Vector2();
  private settle = 0;
  private lastHip = 0;
  private flew = false;
  /** Called when a shoe lands. */
  onFoot: (() => void) | null = null;
  private clock = Math.random() * 10;
  private breath = Math.random() * 6;
  private blink = 1 + Math.random() * 3;
  private faces: THREE.SkinnedMesh[] = [];
  private fingers: { i: number; side: "_r" | "_l"; lead: number; shut: THREE.Quaternion }[] = [];
  private held = { _r: -1, _l: -1 };
  private hair = { off: new THREE.Vector3(), vel: new THREE.Vector3(), last: new THREE.Vector3(), lastV: new THREE.Vector3(), uniform: { value: new THREE.Vector3() } };
  private eyes = 0;
  private aim = new THREE.Quaternion();
  private aiming = 0;
  /** Smoothed acceleration along the ground, which tips the body back or forward. */
  private push = 0;
  private lastPace = 0;
  private cloth = { uWave: { value: 0 }, uFlap: { value: 0 }, uWind: { value: new THREE.Vector3() } };

  constructor(build: Build, nation: Nation, rand: () => number, official = false) {
    const lib = library!, t = (this.t = lib[build]);
    this.group.quaternion.copy(TURN);
    this.bones = t.bones.map((b) => { const o = new THREE.Bone(); o.name = b.name; return o; });
    t.bones.forEach((b, i) => {
      const o = this.bones[i];
      o.position.copy(b.pos);
      if (b.parent < 0) this.group.add(o);
      else { o.position.sub(t.bones[b.parent].pos); this.bones[b.parent].add(o); }
    });
    this.clips = lib.motion.sets[build];
    this.data = lib.motion.data[build];
    const foot = (): Foot => ({ locked: false, anchor: new THREE.Vector2(), off: new THREE.Vector2(), last: new THREE.Vector2(), from: new THREE.Vector2(), step: 1, seen: false });
    this.feet = { _r: foot(), _l: foot() };
    this.worlds = t.bones.map(() => new THREE.Quaternion());
    // Work out each finger's closed position. The open hand is the rest pose.
    const curl = (n: string) => {
      const q = new THREE.Quaternion();
      if (lib.motion.fist[n]) q.fromArray(lib.motion.fist[n]);
      return IDENT.clone().slerp(q, 0.82);
    };
    t.bones.forEach((b, i) => {
      if (!/^(thumb|index|middle|ring|pinky)/.test(b.name)) return;
      const up = t.bones[b.parent];
      const shut = curl(up.name).multiply(up.align).invert().multiply(curl(b.name).multiply(b.align));
      const lead = ({ thumb: -0.16, index: -0.2, middle: -0.04, ring: 0.08, pinky: 0.15 } as Record<string, number>)[b.name.split("_")[0]];
      this.fingers.push({ i, side: b.name.slice(-2) as "_r" | "_l", lead, shut });
    });

    const skeleton = (this.skeleton = new THREE.Skeleton(this.bones, t.inverses));
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.SkinnedMesh(g, m);
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.frustumCulled = false;
      // Set by hand, because working it out for a skinned mesh visits every vertex
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      this.mats.push(m);
      if (g.morphAttributes.position?.length) this.faces.push(mesh);
    };

    if (official) {
      const who = lib.cast.officials[build];
      add(lib.geo[who + "-body"], new THREE.MeshStandardMaterial({ map: lib.texture(who + "-body"), normalMap: lib.texture(who + "-body-n"), roughness: 0.8 }));
      add(lib.geo[who], new THREE.MeshStandardMaterial({ map: lib.texture(who), roughness: 0.55 }));
    } else this.dress(build, nation, rand, add);

    const grip = (s: "r" | "l") => {
      const o = new THREE.Object3D();
      this.pin(o, "hand_" + s, t.bones[t.index["middle_01_" + s]].pos.clone().add(new THREE.Vector3(s === "r" ? 0.012 : -0.012, -0.02, 0.01)));
      return o;
    };
    this.grips = { R: grip("r"), L: grip("l") };
  }

  private dress(build: Build, nation: Nation, rand: () => number, add: (g: THREE.BufferGeometry, m: THREE.Material) => void) {
    const lib = library!, t = this.t, faces = lib.cast[build].faces;
    const pool = (FACES[build][nation.code] ?? []).map((i) => Object.keys(faces)[i % Object.keys(faces).length]);
    const names = pool.length ? pool : Object.keys(faces);
    const pick = names[Math.floor(rand() * names.length)], name = chosen[build][nation.code] ?? pick, face = faces[name];
    const tone = new THREE.Vector3(...face.tone);

    this.bib = canvasTexture(256, 192, (c) => {
      c.fillStyle = "#fdfdfb";
      c.fillRect(0, 0, 256, 192);
      c.fillStyle = "#D92B5E";
      c.fillRect(0, 0, 256, 30);
      c.fillStyle = "#fff";
      c.font = '800 20px "Anybody Variable", sans-serif';
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText("TEMASYA 2027", 128, 16);
      c.fillStyle = "#1E1C52";
      c.font = '900 104px "Anybody Variable", sans-serif';
      c.fillText(nation.code, 128, 112, 200);
      // Safety pins
      c.fillStyle = "#9aa0ad";
      for (const [x, y] of [[12, 12], [244, 12], [12, 180], [244, 180]]) { c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill(); }
    }).texture;
    const [top, bottom, trim] = nation.kit.map((k) => new THREE.Color(k));
    const body = new THREE.MeshStandardMaterial({ map: lib.texture(build + "-color"), normalMap: lib.texture(build + "-normal"), roughness: 0.8 });
    patch(body, "athlete-body", {
      uMask: { value: lib.texture(build + "-mask") }, uTop: { value: top }, uBottom: { value: bottom }, uTrim: { value: trim },
      uTone: { value: tone }, uBib: { value: this.bib }, uChest: { value: t.chest }, ...this.cloth,
    }, "uniform sampler2D uMask, uBib; uniform vec3 uTop, uBottom, uTrim, uTone, uChest; float gCloth = 0., gSkin = 0.;\n", `
      vec3 k = texture2D(uMask, vMapUv).rgb;
      gCloth = clamp(k.r + k.g + k.b, 0., 1.);
      vec3 base = diffuseColor.rgb;
      float hi = max(base.r, max(base.g, base.b)), lo = min(base.r, min(base.g, base.b));
      gSkin = (1. - gCloth) * smoothstep(.18, .42, (hi - lo) / max(hi, .001)) * step(.17, vRest.y);
      // The yoke and side panels are a deeper shade of the singlet, with a thin line of trim at the seams
      float seam = smoothstep(.25, .45, k.r) * smoothstep(.25, .45, k.b);
      vec3 dye = mix(uTop * k.r + uBottom * k.g + uTop * .74 * k.b, uTrim, seam);
      // Dark and white dyes keep some of the fabric's own light and shade
      vec3 cloth = (dye * .94 + .012) * base.g * 2.;
      vec2 uv = vec2((vRestN.z > 0. ? vRest.x : -vRest.x) / .215, (vRest.y - uChest.y + .1) / .161) + .5;
      if (abs(vRestN.z) > .25 && gCloth > .5 && all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.)))) cloth = texture2D(uBib, uv).rgb * mix(1., base.g * 2., .45);
      diffuseColor.rgb = mix(mix(base, base * uTone, gSkin), cloth, gCloth);`,
      "roughnessFactor = mix(roughnessFactor, .5, gSkin);",
      "attribute vec3 _cloth; uniform float uWave, uFlap; uniform vec3 uWind;\n", `
      // Loose fabric ripples as the air moves past, and fills out on the side away from the wind
      float ripple = .5 + .28 * sin(position.y * 34. - uWave * 3.1 + position.x * 19.) + .22 * sin(position.y * 15. + uWave * 2.3 + position.z * 31.);
      transformed += _cloth * uFlap * (ripple * .013 + .02 * max(0., dot(_cloth, uWind)));`);
    add(lib.geo[build], body);

    const neck = { uNeck: { value: t.neckY }, uFront: { value: build === "men" ? -0.012 : -0.005 } };
    const head = new THREE.MeshStandardMaterial({ map: lib.texture(name), normalMap: lib.texture(name + "-n"), roughness: 0.56 });
    patch(head, "athlete-head", neck, `uniform float uNeck, uFront;
      float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }\n`, `
      // Each face brings its own neck. Dissolve it into the body's skin above the collar.
      float edge = vRest.y - (uNeck + uFront - .9 * max(0., vRest.z - .02));
      if (edge < 0. || edge / .035 < grain(gl_FragCoord.xy)) discard;
      ${MOUTH}`,
      "roughnessFactor = mouth ? 1. : vMapUv.y > .84 && vMapUv.x < .36 ? .12 : roughnessFactor;");
    add(lib.geo[name], head);
    // The skin inside the collar always belongs to the body, tinted to match the face
    const own = Object.keys(faces)[0], [r, g, b] = faces[own].tone;
    add(lib.geo[build + "-neck"], new THREE.MeshStandardMaterial({
      map: lib.texture(own), normalMap: lib.texture(own + "-n"), roughness: 0.56, color: new THREE.Color(face.tone[0] / r, face.tone[1] / g, face.tone[2] / b),
      polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2,
    }));
    if (face.hair) {
      const hair = new THREE.MeshStandardMaterial({ map: lib.texture(name + "-hair"), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.78, envMapIntensity: 0.55 });
      patch(hair, "athlete-hair", { uSway: this.hair.uniform, uNeck: { value: t.neckY } }, "", "", "",
        "uniform vec3 uSway; uniform float uNeck;\n",
        // Roots stay put and the ends swing. Nothing in front of the ears moves.
        "transformed += uSway * smoothstep(uNeck + .2, uNeck - .02, position.y) * smoothstep(.07, .0, position.z);");
      add(lib.geo[name + "-hair"], hair);
    }
  }

  /** Attach an object to a bone at a position given in the rest pose. */
  private pin(o: THREE.Object3D, bone: string, at: THREE.Vector3) {
    const i = this.t.index[bone];
    o.position.copy(at).sub(this.t.bones[i].pos);
    this.bones[i].add(o);
  }

  wearMedal(medal: THREE.Object3D) {
    const c = this.t.chest;
    const strap = new THREE.Group(), cloth = new THREE.MeshStandardMaterial({ color: "#D92B5E", roughness: 0.7, side: THREE.DoubleSide });
    this.mats.push(cloth);
    medal.rotateY(-Math.PI / 2);
    strap.add(medal);
    for (const s of [-1, 1]) {
      const a = new THREE.Vector3(0, 0.03, 0), b = new THREE.Vector3(s * 0.085, 0.215, -0.075);
      const band = new THREE.Mesh(new THREE.PlaneGeometry(0.022, a.distanceTo(b)), cloth);
      band.position.copy(a).add(b).multiplyScalar(0.5);
      band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      strap.add(band);
    }
    this.pin(strap, "spine_03", new THREE.Vector3(0, c.y, c.z + 0.014));
  }

  private bone(n: string) { return this.t.index[n]; }

  /** Adds a clip frame, scaled by `w`, into `out`. Signs are matched so rotations add instead of cancel. */
  private mix(out: THREE.Quaternion, at: number, k: number, w: number) {
    const a = this.data, o = at * STRIDE + k * 4;
    const s = (out.x * a[o] + out.y * a[o + 1] + out.z * a[o + 2] + out.w * a[o + 3] < 0 ? -w : w) / 32767;
    out.set(out.x + a[o] * s, out.y + a[o + 1] * s, out.z + a[o + 2] * s, out.w + a[o + 3] * s);
  }
  private mixHip(out: THREE.Vector3, at: number, w: number) {
    const a = this.data, o = at * STRIDE + STRIDE - 3;
    out.x += a[o] * w * 1e-4; out.y += a[o + 1] * w * 1e-4; out.z += a[o + 2] * w * 1e-4;
  }

  /** Where the end of a chain of bones sits in model space, measured from the hips. */
  private reach(out: THREE.Vector3, chain: readonly number[], at: THREE.Vector3) {
    const b = this.t.bones;
    out.set(0, 0, 0);
    for (let i = 0; i < chain.length; i++)
      out.add(this.v.copy(i + 1 < chain.length ? b[chain[i + 1]].pos : at).sub(b[chain[i]].pos).applyQuaternion(this.worlds[chain[i]]));
    return out;
  }

  update(d: Driver, g: Gait, dt: number, root: THREE.Object3D) {
    const t = this.t, P = this.proc, W = this.worlds, { motion } = library!;
    const q = (k: string) => (P[k] ??= new THREE.Quaternion());
    // Joint rig faces +x, models face +z
    const conv = (out: THREE.Quaternion, src: THREE.Quaternion) => out.copy(UNTURN).multiply(src).multiply(TURN);
    const body = conv(q("body"), d.body), torso = conv(q("torso"), d.torso), head = conv(q("Head"), d.head);
    q("pelvis").slerpQuaternions(body, torso, 0.3);
    q("spine_01").slerpQuaternions(body, torso, 0.55);
    q("spine_02").slerpQuaternions(body, torso, 0.8);
    q("spine_03").copy(torso);
    q("neck_01").slerpQuaternions(torso, head, 0.5);
    for (const s of ["r", "l"] as const) {
      const arm = conv(q("upperarm_" + s), d.arm[s]).multiply(HANG[s]);
      conv(q("lowerarm_" + s), d.elbow[s]).multiply(HANG[s]);
      q("hand_" + s).copy(P["lowerarm_" + s]);
      // Raised arms lift the shoulder blade with them
      const rel = this.q.copy(torso).invert().multiply(arm);
      const up = this.v.set(s === "r" ? -1 : 1, 0, 0).applyQuaternion(rel).y;
      q("clavicle_" + s).slerpQuaternions(IDENT, rel, 0.3 * Math.max(0, up)).premultiply(torso);
      conv(q("thigh_" + s), d.thigh[s]);
      conv(q("calf_" + s), d.knee[s]);
      conv(q("foot_" + s), d.foot[s]);
      // The toes stay flat while the heel lifts
      q("ball_" + s).copy(P["foot_" + s]);
      const pitch = this.v.set(0, 0, 1).applyQuaternion(P["foot_" + s]).y;
      if (pitch < -0.15 && !g.airborne) q("ball_" + s).slerp(this.q.copy(body), Math.min(0.85, (-pitch - 0.15) * 2.2));
    }

    // Captured movement
    const cyc = (((g.phase / (Math.PI * 2)) % 1) + 1) % 1 * motion.frames;
    const f0 = Math.floor(cyc) % motion.frames, f1 = (f0 + 1) % motion.frames, ff = cyc - Math.floor(cyc);
    const gait = g.legs > 0.001 || g.arms > 0.001 ? blend(g.speed) : [];
    const gaitHip = this.clipHip.set(0, 0, 0);
    for (const [c, w] of gait) { const at = this.clips.gait[c].at; this.mixHip(gaitHip, at + f0, w * (1 - ff)); this.mixHip(gaitHip, at + f1, w * ff); }
    const leanQ = this.q2.setFromAxisAngle(X, g.lean);
    motion.bones.forEach((name, k) => {
      const i = t.index[name], out = W[i].copy(P[name]).multiply(t.bones[i].align), c = this.q;
      const w = UPPER.test(name) ? g.arms : g.legs;
      if (w > 0.001) {
        c.set(0, 0, 0, 0);
        for (const [clip, cw] of gait) { const at = this.clips.gait[clip].at; this.mix(c, at + f0, k, cw * (1 - ff)); this.mix(c, at + f1, k, cw * ff); }
        c.normalize();
        if (g.lean && UPPER.test(name) && name !== "Head") c.premultiply(leanQ);
        out.slerp(c, w);
      }
      let sum = 0;
      for (const a of g.acts) {
        if (a.w < 0.001) continue;
        const clip = this.clips.acts[a.name], f = (a.t * clip.fps) % clip.frames, i0 = Math.floor(f), i1 = Math.min(clip.frames - 1, i0 + 1);
        c.set(0, 0, 0, 0);
        this.mix(c, clip.at + i0, k, 1 - (f - i0));
        this.mix(c, clip.at + i1, k, f - i0);
        sum += a.w;
        out.slerp(c.normalize(), Math.min(1, sum >= 1 ? a.w / sum : a.w));
      }
    });
    const acting = Math.min(1, g.acts.reduce((s, a) => s + a.w, 0)), actHip = this.hip.set(0, 0, 0);
    for (const a of g.acts) {
      if (a.w < 0.001) continue;
      const clip = this.clips.acts[a.name], f = (a.t * clip.fps) % clip.frames, i0 = Math.floor(f);
      this.mixHip(actHip, clip.at + i0, (1 - f + i0) * a.w);
      this.mixHip(actHip, clip.at + Math.min(clip.frames - 1, i0 + 1), (f - i0) * a.w);
    }

    // Breathing opens the chest and lifts the shoulders. Harder effort breathes faster and deeper.
    this.clock += dt;
    this.breath += dt * (1.5 + g.effort * 9);
    const air = Math.sin(this.breath) * (0.012 + 0.05 * g.effort) * (1 - 0.7 * g.legs);
    const tilt = (n: string, a: number) => W[this.bone(n)].premultiply(this.q.setFromAxisAngle(X, a));
    tilt("spine_02", -air * 0.6);
    tilt("spine_03", -air);
    for (const s of ["_r", "_l"]) W[this.bone("clavicle" + s)].premultiply(this.q.setFromAxisAngle(Z, (s === "_r" ? -1 : 1) * air * 0.9));
    // The chest gives a little when speed changes: back when braking, forward when driving
    const pace = this.pace.length(), change = dt > 0 ? THREE.MathUtils.clamp((pace - this.lastPace) / dt, -14, 14) : 0;
    this.lastPace = pace;
    this.push += (change - this.push) * Math.min(1, dt * 7);
    const give = THREE.MathUtils.clamp(this.push * 0.014, -0.16, 0.07) * (g.airborne ? 0 : Math.max(g.legs, 0.4));
    for (const [n, k] of [["spine_01", 0.4], ["spine_02", 0.75], ["spine_03", 1], ["clavicle_r", 1], ["clavicle_l", 1], ["neck_01", 0.5]] as const) tilt(n, give * k);
    if (g.look) for (const [n, k] of [["neck_01", 0.4], ["Head", 1]] as const) W[this.bone(n)].premultiply(this.q.setFromAxisAngle(Y, g.look * k));

    this.watch(g, dt, root);

    // Height of the hips: the lowest shoe touches the ground, unless a clip or a jump says otherwise
    const rest = t.bones[t.index.pelvis].pos.y, p = PT;
    const sole = { _r: Infinity, _l: Infinity };
    for (const s of SIDES) for (const c of t.chains[s]) sole[s] = Math.min(sole[s], this.reach(p, c.bones, c.at).y);
    const low = -Math.min(sole._r, sole._l);
    let hipY = THREE.MathUtils.lerp(low + g.lift * (1 - g.legs), Math.max(low, rest + gaitHip.y), g.legs);
    hipY = THREE.MathUtils.lerp(hipY, Math.max(low, rest + actHip.y), acting);
    if (g.airborne) hipY = 0.95;
    // Carry on smoothly when a jump starts or ends
    if (g.airborne !== this.flew) this.settle = THREE.MathUtils.clamp(this.lastHip - root.position.y - hipY, -0.7, 0.7);
    this.flew = g.airborne;
    this.settle *= Math.exp(-dt * 11);
    const hip = this.hip.set(THREE.MathUtils.lerp(gaitHip.x * g.legs, actHip.x, acting), hipY + this.settle, THREE.MathUtils.lerp(gaitHip.z * g.legs, actHip.z, acting));
    this.lastHip = hip.y + root.position.y;
    this.plant(g, hip, sole, dt, root);

    // Turn model-space rotations into local bone rotations
    t.bones.forEach((b, i) => {
      if (!P[b.name]) return;
      this.bones[i].quaternion.copy(b.parent < 0 ? IDENT : W[b.parent]).invert().multiply(W[i]);
    });
    this.bones[t.index.pelvis].position.copy(hip);
    this.hands(g, dt);
    this.express(g, dt);
    this.trail(g, hip, dt, root);
  }

  /** Turns the head towards what the athlete is watching, within what a neck allows. */
  private watch(g: Gait, dt: number, root: THREE.Object3D) {
    this.aiming += ((g.gaze ? 1 : 0) - this.aiming) * Math.min(1, dt * 5);
    if (this.aiming < 0.01) { this.eyes *= 0.8; return; }
    const W = this.worlds, head = this.bone("Head"), neck = this.bone("neck_01"), chest = W[this.bone("spine_03")];
    if (g.gaze) {
      const yaw = root.rotation.y + Math.PI / 2, x = g.gaze.x - root.position.x, z = g.gaze.z - root.position.z;
      // Into model space, then measured from the chest
      const to = V1.set(x * Math.cos(yaw) - z * Math.sin(yaw), g.gaze.y - root.position.y - 1.6, x * Math.sin(yaw) + z * Math.cos(yaw)).normalize();
      const from = V2.copy(to).applyQuaternion(this.q.copy(chest).invert());
      const turn = Math.atan2(from.x, from.z), nod = Math.asin(THREE.MathUtils.clamp(from.y, -1, 1));
      const held = THREE.MathUtils.clamp(turn, -1.15, 1.15);
      E.set(-THREE.MathUtils.clamp(nod, -0.6, 0.75), held * 0.9, 0, "YXZ");
      const want = this.q.setFromEuler(E).premultiply(chest);
      this.aim.slerp(want, 1 - Math.exp(-dt * 7));
      this.eyes += (THREE.MathUtils.clamp((turn - held * 0.9) * 2.2, -1, 1) - this.eyes) * Math.min(1, dt * 16);
    }
    const keep = W[head].clone();
    W[head].slerp(this.aim, this.aiming * 0.88);
    W[neck].slerp(this.q.copy(keep).invert().premultiply(W[head]).multiply(W[neck]), 0.45);
  }

  /** Keeps a shoe exactly where it landed until it lifts again, bending the knee to suit. */
  private plant(g: Gait, hip: THREE.Vector3, sole: Record<"_r" | "_l", number>, dt: number, root: THREE.Object3D) {
    const yaw = root.rotation.y + Math.PI / 2, cos = Math.cos(yaw), sin = Math.sin(yaw), at = root.position;
    const jumped = !(Math.hypot(at.x - this.place.x, at.z - this.place.z) < 1.6);
    if (dt > 0) this.pace.set((at.x - this.place.x) / dt, (at.z - this.place.z) / dt);
    if (jumped || dt <= 0) this.pace.set(0, 0);
    this.place.copy(at);
    const speed = this.pace.length(), W = this.worlds, b = this.t.bones;
    for (const s of SIDES) {
      const f = this.feet[s], chain = this.t.chains[s][1];
      const p = this.reach(PT, chain.bones, chain.at).add(hip);
      const x = at.x + p.x * cos + p.z * sin, z = at.z - p.x * sin + p.z * cos;
      const height = hip.y + sole[s];
      if (jumped || !f.seen || dt <= 0) { f.off.set(0, 0); f.locked = false; f.step = 1; f.seen = true; f.last.set(x, z); continue; }
      const slide = Math.hypot(x - f.last.x, z - f.last.y) / dt;
      f.last.set(x, z);
      if (f.step < 1) {
        // A small catch-up step
        f.step = Math.min(1, f.step + dt / 0.3);
        const e = f.step * f.step * (3 - 2 * f.step);
        f.off.copy(f.from).multiplyScalar(1 - e);
      } else if (f.locked) {
        f.off.set(f.anchor.x - x, f.anchor.y - z);
        const far = f.off.length(), other = this.feet[s === "_r" ? "_l" : "_r"];
        if (g.airborne || height > 0.06 || far > (g.moving ? 0.55 : 0.5)) f.locked = false;
        else if (!g.moving && far > 0.06 && other.step >= 1) { f.locked = false; f.step = 0; f.from.copy(f.off); }
      } else {
        f.off.multiplyScalar(Math.exp(-dt * (g.airborne ? 16 : 11)));
        if (!g.airborne && height < 0.035 && slide < 0.5 * speed + 0.3) { f.locked = true; f.anchor.set(x + f.off.x, z + f.off.y); if (g.legs > 0.3) this.onFoot?.(); }
      }
      const lift = f.step < 1 ? Math.sin(f.step * Math.PI) * 0.055 : 0;
      if (f.off.lengthSq() < 1e-6 && !lift) continue;

      // Two-bone IK: move the ankle by the offset and keep the knee pointing the same way
      const th = this.bone("thigh" + s), kn = this.bone("calf" + s), ft = this.bone("foot" + s);
      const A = V1.copy(b[kn].pos).sub(b[th].pos).applyQuaternion(W[th]), B = V2.copy(b[ft].pos).sub(b[kn].pos).applyQuaternion(W[kn]);
      const la = A.length(), lb = B.length(), now = V3.copy(A).add(B);
      const want = V4.copy(now).add(this.v.set(f.off.x * cos - f.off.y * sin, lift, f.off.x * sin + f.off.y * cos));
      const len = THREE.MathUtils.clamp(want.length(), 0.25, (la + lb) * 0.9985);
      const bend = (l: number) => Math.acos(THREE.MathUtils.clamp((la * la + lb * lb - l * l) / (2 * la * lb), -1, 1));
      const axis = V5.copy(X).applyQuaternion(W[th]);
      W[kn].premultiply(this.q.setFromAxisAngle(axis, bend(now.length()) - bend(len)));
      now.copy(A).add(B.copy(b[ft].pos).sub(b[kn].pos).applyQuaternion(W[kn]));
      this.q.setFromUnitVectors(now.normalize(), want.normalize());
      W[th].premultiply(this.q);
      W[kn].premultiply(this.q);
    }
  }

  private hands(g: Gait, dt: number) {
    for (const s of SIDES) {
      const want = s === "_r" ? g.gripR : g.gripL, now = this.held[s] < 0 ? want : this.held[s] + (want - this.held[s]) * Math.min(1, dt * 9);
      if (Math.abs(now - this.held[s]) < 0.004) continue;
      this.held[s] = now;
      // The little finger curls first and the index last, as in a relaxed hand
      for (const f of this.fingers) if (f.side === s) this.bones[f.i].quaternion.slerpQuaternions(IDENT, f.shut, THREE.MathUtils.clamp(now + f.lead * Math.sin(now * Math.PI), 0, 1));
    }
  }

  private express(g: Gait, dt: number) {
    this.blink -= dt;
    if (this.blink < -0.16) this.blink = 1.2 + Math.random() * 3.6;
    const shut = this.blink < 0 ? Math.sin((-this.blink / 0.16) * Math.PI) : 0;
    const pant = g.effort * (0.35 + 0.3 * Math.sin(this.breath)) * (1 - g.strain * 0.5);
    for (const m of this.faces) {
      const to = m.morphTargetInfluences!, k = Math.min(1, dt * 7);
      to[0] = shut * (1 - 0.3 * g.strain);
      to[1] += (Math.max(pant, g.smile * 0.16) - to[1]) * k;
      to[2] += (g.smile - to[2]) * k;
      to[3] += (g.strain - to[3]) * k;
      if (to.length > 4) to[4] = this.eyes;
    }
  }

  /** Hair and loose clothing follow the body a moment late. */
  private trail(g: Gait, hip: THREE.Vector3, dt: number, root: THREE.Object3D) {
    const h = this.hair, head = this.bone("Head"), W = this.worlds;
    const tip = this.reach(PT, this.t.neckChain, this.t.nape).add(hip);
    tip.y += root.position.y;
    const speed = Math.min(12, this.pace.length());
    if (dt > 0) {
      const vel = V1.copy(tip).sub(h.last).divideScalar(dt), acc = V2.copy(vel).sub(h.lastV).divideScalar(dt).clampLength(0, 40);
      h.last.copy(tip);
      h.lastV.copy(vel);
      // Gravity pulls it straight when the head tilts, and the wind of running pushes it back
      const pull = V3.set(0, -0.045, 0).sub(V4.set(0, -0.045, 0).applyQuaternion(W[head]));
      pull.z -= speed * 0.0042;
      pull.x += Math.sin(this.clock * 7) * speed * 0.0006;
      const n = Math.max(1, Math.ceil(dt / 0.012)), s = dt / n;
      for (let i = 0; i < n; i++) {
        h.vel.addScaledVector(V4.copy(pull).sub(h.off), 130 * s).addScaledVector(acc, -0.55 * s).multiplyScalar(Math.exp(-7.5 * s));
        h.off.addScaledVector(h.vel, s);
      }
      h.off.clampLength(0, 0.075);
    }
    h.uniform.value.copy(h.off).applyQuaternion(this.q.copy(W[head]).invert());
    this.cloth.uWave.value = (this.cloth.uWave.value + dt * (2 + speed * 2.2)) % 628.3;
    this.cloth.uFlap.value += (Math.min(1, 0.06 + speed / 9 + (g.airborne ? 0.3 : 0)) - this.cloth.uFlap.value) * Math.min(1, dt * 6);
    this.cloth.uWind.value.set(0, 0, -1).applyQuaternion(this.q.copy(W[this.bone("spine_02")]).invert());
  }

  /** Writes every moving part into `out` for a replay. */
  save(out: Float32Array, at: number) {
    let o = at;
    for (const i of this.t.body) { this.bones[i].quaternion.toArray(out, o); o += 4; }
    this.bones[this.t.index.pelvis].position.toArray(out, o);
  }
  load(from: Float32Array, a: number, b: number, k: number) {
    let o = 0;
    for (const i of this.t.body) { this.bones[i].quaternion.fromArray(from, a + o).slerp(this.q.fromArray(from, b + o), k); o += 4; }
    this.bones[this.t.index.pelvis].position.fromArray(from, a + o).lerp(this.v.fromArray(from, b + o), k);
  }

  dispose() {
    this.skeleton.dispose();
    this.bib?.dispose();
    this.mats.forEach((m) => m.dispose());
    this.group.removeFromParent();
  }
}

/** Faces already given to this Games' athletes, so neighbours on the start line differ. */
const chosen: Record<Build, Record<string, string>> = { men: {}, women: {} };
export function shareFaces(build: Build, codes: string[], looks: (code: string) => () => number, first?: number) {
  if (!library) return;
  const all = Object.keys(library.cast[build].faces), used = new Map<string, number>();
  chosen[build] = {};
  for (const code of codes) {
    // A career athlete keeps the face they were given
    if (first !== undefined && code === codes[0]) { const f = all[((first % all.length) + all.length) % all.length]; used.set(f, 1); chosen[build][code] = f; continue; }
    const rand = looks(code), pool = [...new Set((FACES[build][code] ?? []).map((i) => all[i % all.length]))];
    if (!pool.length) continue;
    const from = Math.floor(rand() * pool.length);
    const least = pool.map((_, i) => pool[(from + i) % pool.length]).sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0))[0];
    used.set(least, (used.get(least) ?? 0) + 1);
    chosen[build][code] = least;
  }
}

/** Which faces each team can draw from, by position in cast.json. Every squad is a mix. */
const FACES: Record<Build, Record<string, number[]>> = {
  men: {
    MAS: [4, 6, 1], INA: [4, 6], JPN: [4], KOR: [4], AUS: [0, 2, 6], IND: [5, 6], KEN: [3],
    JAM: [3, 1, 6], USA: [3, 2, 6, 0, 1], BRA: [1, 6, 0, 3], FRA: [0, 3, 6, 2], GBR: [2, 3, 0, 6],
  },
  women: {
    MAS: [0, 1, 4, 0], INA: [0, 1], JPN: [0], KOR: [0], AUS: [5, 2, 1], IND: [3, 4], KEN: [4],
    JAM: [4, 3], USA: [4, 5, 3, 2], BRA: [3, 1, 4], FRA: [1, 4, 5], GBR: [2, 4, 5, 3],
  },
};

/** Clip weights for a speed: walk, jog, run, sprint. */
function blend(v: number): [number, number][] {
  const s = THREE.MathUtils.smoothstep, jog = s(v, 1.9, 3), run = s(v, 3.4, 5.6), sprint = s(v, 6, 9);
  return ([[0, 1 - jog], [1, jog * (1 - run)], [2, run * (1 - sprint)], [3, sprint]] as [number, number][]).filter(([, w]) => w > 0.001);
}

/** Ground covered by one full cycle, which is two steps. */
export function strideLength(v: number) {
  const pts = [[0, 0.7], [1, 1.25], [1.9, 1.7], [3, 2.2], [5, 2.85], [8, 3.75], [10, 4.35], [12.5, 4.8]];
  const at = pts.findIndex(([s]) => s >= v), i = at < 0 ? pts.length - 1 : Math.max(1, at), [a, b] = [pts[i - 1], pts[i]];
  return a[1] + (b[1] - a[1]) * Math.min(1, (v - a[0]) / (b[0] - a[0]));
}

/** Numbers a replay stores for each body: 22 bones and the hips. */
export const SAVED = 22 * 4 + 3;
