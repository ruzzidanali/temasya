import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { Nation } from "../types";
import { canvasTexture } from "./stadium";

/**
 * Skinned people, built from Microsoft Rocketbox avatars (MIT). All men share one skeleton and all
 * women another, so any face fits the athletic body. Running clips are by Quaternius (CC0), stored
 * as bone rotations relative to a T-pose.
 *
 * Poses come from the simple joint rig in athlete.ts. Each frame a Human copies that rig's
 * rotations onto the real skeleton and blends in a running clip.
 */
export type Build = "men" | "women";
export type ClipName = "sprint" | "jog" | "walk" | "idle";

interface Motion {
  bones: string[];
  frames: number;
  clips: Record<ClipName, { q: number[]; y: number[] }>;
  fist: Record<string, number[]>;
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
  soles: { bone: string; at: THREE.Vector3 }[];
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
  const [motion, cast, gltf] = await Promise.all([
    json<Motion>("motion.json"), json<Cast>("cast.json"),
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/people/people.glb"),
  ]);
  const geo: Record<string, THREE.BufferGeometry> = {};
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    // The file stores compressed coordinates. Unpack to metres.
    const src = m.geometry, n = src.attributes.position.count, pos = new Float32Array(n * 3), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) v.fromBufferAttribute(src.attributes.position as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld).toArray(pos, i * 3);
    src.setAttribute("position", new THREE.BufferAttribute(pos, 3));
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

function prepare(list: [string, [number, number, number]][], body: THREE.BufferGeometry): Template {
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
  const p = body.attributes.position, soles: Template["soles"] = [];
  for (const s of ["_l", "_r"]) {
    let back = 9, front = -9, x = 0, n = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.05 && Math.sign(p.getX(i)) === (s === "_l" ? 1 : -1)) { back = Math.min(back, p.getZ(i)); front = Math.max(front, p.getZ(i)); x += p.getX(i); n++; }
    x /= n;
    soles.push({ bone: "foot" + s, at: new THREE.Vector3(x, 0, back + 0.01) }, { bone: "foot" + s, at: new THREE.Vector3(x, 0, at("ball" + s).z) }, { bone: "ball" + s, at: new THREE.Vector3(x, 0.012, front - 0.01) });
  }
  const chest = new THREE.Vector3(0, at("upperarm_r").y - 0.11, 0);
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.05 && Math.abs(p.getY(i) - chest.y) < 0.03) chest.z = Math.max(chest.z, p.getZ(i));
  return { bones, index, inverses, soles, neckY: at("neck_01").y, chest };
}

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

const REST = "varying vec3 vRest; varying vec3 vRestN;\n";
function patch(mat: THREE.Material, key: string, uniforms: Record<string, { value: unknown }>, head: string, color: string, rough = "") {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = REST + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position; vRestN = normal;");
    s.fragmentShader = REST + head + s.fragmentShader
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
  private deltas: THREE.Quaternion[];
  private proc: Record<string, THREE.Quaternion> = {};
  private tmp = new THREE.Quaternion();
  private tmp2 = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private mats: THREE.Material[] = [];
  private bib: THREE.Texture | null = null;
  private worlds: THREE.Quaternion[];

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
    this.deltas = t.bones.map(() => new THREE.Quaternion());
    this.worlds = t.bones.map(() => new THREE.Quaternion());
    // Curl the fingers. These never change, so they are set once. Officials keep a more open hand.
    const curl = (n: string) => {
      const q = new THREE.Quaternion();
      if (lib.motion.fist[n]) q.fromArray(lib.motion.fist[n]);
      return IDENT.clone().slerp(q, 0.82);
    };
    t.bones.forEach((b, i) => {
      if (!/^(thumb|index|middle|ring|pinky)/.test(b.name)) return;
      const up = t.bones[b.parent];
      this.bones[i].quaternion.copy(curl(up.name)).multiply(up.align).invert().multiply(curl(b.name).multiply(b.align));
    });

    const skeleton = new THREE.Skeleton(this.bones, t.inverses);
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.SkinnedMesh(g, m);
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.frustumCulled = false;
      // Set by hand, because working it out for a skinned mesh visits every vertex
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.6);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      this.mats.push(m);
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
    const name = names[Math.floor(rand() * names.length)], face = faces[name];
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
      uTone: { value: tone }, uBib: { value: this.bib }, uChest: { value: t.chest },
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
      "roughnessFactor = mix(roughnessFactor, .5, gSkin);");
    add(lib.geo[build], body);

    const neck = { uNeck: { value: t.neckY }, uFront: { value: build === "men" ? -0.012 : -0.005 } };
    const head = new THREE.MeshStandardMaterial({ map: lib.texture(name), normalMap: lib.texture(name + "-n"), roughness: 0.56 });
    patch(head, "athlete-head", neck, `uniform float uNeck, uFront;
      float grain(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }\n`, `
      // Each face brings its own neck. Dissolve it into the body's skin above the collar.
      float edge = vRest.y - (uNeck + uFront - .9 * max(0., vRest.z - .02));
      if (edge < 0. || edge / .035 < grain(gl_FragCoord.xy)) discard;`,
      "if (vMapUv.y > .84 && vMapUv.x < .36) roughnessFactor = .12;");
    add(lib.geo[name], head);
    // The skin inside the collar always belongs to the body, tinted to match the face
    const own = Object.keys(faces)[0], [r, g, b] = faces[own].tone;
    add(lib.geo[build + "-neck"], new THREE.MeshStandardMaterial({
      map: lib.texture(own), normalMap: lib.texture(own + "-n"), roughness: 0.56, color: new THREE.Color(face.tone[0] / r, face.tone[1] / g, face.tone[2] / b),
      polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2,
    }));
    if (face.hair) add(lib.geo[name + "-hair"], new THREE.MeshStandardMaterial({ map: lib.texture(name + "-hair"), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.6 }));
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
      q("clavicle_" + s).slerpQuaternions(IDENT, rel, 0.3 * Math.max(0, up)).premultiply(torso);
      conv(q("thigh_" + s), d.thigh[s]);
      conv(q("calf_" + s), d.knee[s]);
      conv(q("foot_" + s), d.foot[s]);
      q("ball_" + s).copy(P["foot_" + s]);
    }

    const { motion } = library!;
    const mix: [ClipName, number][] = g.idle ? [["idle", 1]] : blend(g.speed);
    const f = ((((g.phase / (Math.PI * 2)) % 1) + 1) % 1) * motion.frames;
    const f0 = Math.floor(f) % motion.frames, f1 = (f0 + 1) % motion.frames, ff = f - Math.floor(f);
    const leanQ = this.tmp2.setFromAxisAngle(X, g.lean);
    let clipY = 0;
    for (const [c, w] of mix) clipY += w * THREE.MathUtils.lerp(motion.clips[c].y[f0], motion.clips[c].y[f1], ff);
    motion.bones.forEach((name, k) => {
      const out = this.deltas[t.index[name]].copy(P[name]);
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
    let low = Infinity;
    for (const { bone, at } of t.soles) {
      const s = bone.slice(-2), chain = ["pelvis", "thigh" + s, "calf" + s, "foot" + s, "ball" + s].slice(0, bone.startsWith("ball") ? 5 : 4);
      let y = 0;
      chain.forEach((n, i) => {
        const from = t.index[n], to = i + 1 < chain.length ? t.bones[t.index[chain[i + 1]]].pos : at;
        y += this.v.copy(to).sub(t.bones[from].pos).applyQuaternion(this.deltas[from]).y;
      });
      low = Math.min(low, y);
    }
    const planted = -low + lift * (1 - g.legs);
    const hipY = airborne ? 0.95 : THREE.MathUtils.lerp(planted, Math.max(-low, t.bones[t.index.pelvis].pos.y * clipY), g.legs);

    // Turn T-pose-relative world rotations into local bone rotations
    t.bones.forEach((b, i) => {
      if (!P[b.name]) return;
      this.worlds[i].copy(this.deltas[i]).multiply(b.align);
      this.bones[i].quaternion.copy(b.parent < 0 ? IDENT : this.worlds[b.parent]).invert().multiply(this.worlds[i]);
    });
    this.bones[t.index.pelvis].position.y = hipY;
  }

  dispose() {
    this.bib?.dispose();
    this.mats.forEach((m) => m.dispose());
    this.group.removeFromParent();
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

/** Walk below 2 m/s, jog around 4.5, sprint from 8.5. */
function blend(v: number): [ClipName, number][] {
  const jog = THREE.MathUtils.smoothstep(v, 1.8, 4), sprint = THREE.MathUtils.smoothstep(v, 4.5, 8.5);
  return ([["walk", 1 - jog], ["jog", jog * (1 - sprint)], ["sprint", sprint]] as [ClipName, number][]).filter(([, w]) => w > 0.001);
}
