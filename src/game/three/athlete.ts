import * as THREE from "three";
import type { Nation } from "../types";
import { Human, humansReady, strideLength, type ActName, type Build, type Driver, type Gait } from "./human";
import type { Move } from "./moves";
import { STAND, type Pose } from "./pose";
import { canvasTexture } from "./stadium";

export { STAND, type Pose };
const pose = (p: Partial<Pose>): Pose => ({ ...STAND, ...p });

export const POSES = {
  marks: pose({ lean: -1.62, head: 0.55, armR: 1.68, armL: 1.68, elbowR: 0.1, elbowL: 0.1, outR: 0.18, outL: 0.18, thighR: 1.5, kneeR: -2.1, thighL: 0.45, kneeL: -1.95 }),
  set: pose({ lean: -1.95, head: 0.95, armR: 2.03, armL: 2.03, elbowR: 0.03, elbowL: 0.03, outR: 0.16, outL: 0.16, thighR: 0.9, kneeR: -1.45, thighL: 0.35, kneeL: -1.3, toeR: 0.25, toeL: 0.5 }),
  ready: pose({ lean: -0.22, head: 0.12, thighR: 0.42, kneeR: -0.32, thighL: -0.34, kneeL: -0.22, armR: -0.25, armL: 0.35, elbowR: 0.7, elbowL: 0.8 }),
  /** Starter: one arm straight up with the pistol. */
  starter: pose({ armR: 3.0, outR: -0.05, elbowR: 0.05 }),
  flagUp: pose({ armR: 2.9, outR: -0.1, elbowR: 0.15 }),
spent: pose({ lean: -1.05, head: 0.45, armR: 0.78, armL: 0.78, elbowR: 0.12, elbowL: 0.12, outR: 0.06, outL: 0.06, thighR: 0.52, kneeR: -0.7, thighL: 0.5, kneeL: -0.68, spreadR: 0.1, spreadL: 0.1 }),
} satisfies Record<string, Pose>;

/** `phase` in radians, one full cycle being two steps. `k` is effort from 0 to 1. */
export function runPose(phase: number, k: number, lean = 0.12): Pose {
  const s = Math.sin(phase), c = Math.cos(phase);
  const a = 0.35 + 0.65 * k;
  return pose({
    lean: -lean, twist: s * 0.16 * a, head: lean * 0.6, lift: Math.abs(c) * 0.09 * a,
    thighR: 0.28 * a + s * 0.92 * a, thighL: 0.28 * a - s * 0.92 * a,
    kneeR: -0.25 - 1.55 * a * Math.max(0, c * 0.85 + s * 0.35), kneeL: -0.25 - 1.55 * a * Math.max(0, -c * 0.85 - s * 0.35),
    armR: -s * 1.0 * a, armL: s * 1.0 * a, elbowR: 1.5, elbowL: 1.5, outR: 0.14, outL: 0.14,
  });
}

/** Upper body while carrying the javelin overhead, then drawn back to throw. */
export const CARRY: Partial<Pose> = { armR: 2.5, outR: -0.2, elbowR: 1.1 };
export const DRAW_BACK: Partial<Pose> = { lean: 0.16, twist: -1.0, armR: 3.71, outR: -1.39, elbowR: 0.05, armL: 0.57, outL: 1.5, elbowL: 0.3, look: 0.8 };

/** Recorded techniques set their own hands. */
const TAKES = new Set<ActName>(["throw", "bow", "leap", "bound"]);

const pair = () => ({ r: new THREE.Quaternion(), l: new THREE.Quaternion() });

const THIGH = 0.45, SHIN = 0.45, ANKLE = 0.08;
const KEYS = Object.keys(STAND) as (keyof Pose)[];
const SKIN = ["#F0C9A4", "#DDA878", "#BF8354", "#8E5A38", "#633D27"];
const HAIR = ["#1B1513", "#2B1D16", "#3E2A1C"];

const part = (r0: number, r1: number, len: number) => {
  // A tapered limb hanging from its joint, with rounded ends
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.sin(a) * r1, -len - Math.cos(a) * r1)); }
  for (let i = 1; i <= 4; i++) { const t = i / 5; pts.push(new THREE.Vector2(r1 + (r0 - r1) * t + Math.sin(t * Math.PI) * 0.008, -len * (1 - t))); }
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(0, Math.cos(a) * r0), Math.sin(a) * r0)); }
  return new THREE.LatheGeometry(pts, 14);
};

let shared: Record<string, THREE.BufferGeometry> | null = null;
function geos() {
  if (shared) return shared;
  const torso = new THREE.LatheGeometry(
    [[0, -0.06], [0.13, -0.05], [0.145, 0.05], [0.135, 0.16], [0.165, 0.32], [0.18, 0.42], [0.15, 0.5], [0.07, 0.54], [0, 0.55]].map(([x, y]) => new THREE.Vector2(x, y)), 20);
  torso.scale(0.72, 1, 1.12);
  shared = {
    torso,
    pelvis: new THREE.SphereGeometry(0.155, 16, 12).scale(0.82, 0.8, 1.08),
    short: part(0.105, 0.098, 0.2),
    thigh: part(0.088, 0.058, THIGH),
    shin: part(0.06, 0.036, SHIN),
    upper: part(0.055, 0.042, 0.28),
    fore: part(0.042, 0.03, 0.25),
    delt: new THREE.SphereGeometry(0.066, 12, 10),
    hand: new THREE.SphereGeometry(0.045, 10, 8).scale(0.8, 1.25, 0.6),
    neck: new THREE.CylinderGeometry(0.05, 0.06, 0.12, 12),
    head: new THREE.SphereGeometry(0.115, 20, 16).scale(0.95, 1.18, 0.86),
    hair: new THREE.SphereGeometry(0.128, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(0.98, 1.14, 0.91),
    bun: new THREE.SphereGeometry(0.055, 12, 10),
    band: new THREE.TorusGeometry(0.112, 0.013, 6, 24).rotateX(Math.PI / 2).scale(0.97, 1, 0.9),
    shoe: new THREE.CapsuleGeometry(0.042, 0.17, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.85, 1),
    eye: new THREE.SphereGeometry(0.0125, 8, 8).scale(0.6, 1.25, 1),
    bib: new THREE.PlaneGeometry(0.2, 0.16),
  };
  return shared;
}

export class Athlete {
  root = new THREE.Group();
  phase = Math.random() * 6;
  private body = new THREE.Group();
  private torso = new THREE.Group();
  private headJ = new THREE.Group();
  private j: Record<string, THREE.Group> = {};
  private hands: Record<"R" | "L", THREE.Object3D>;
  private cur: Pose = { ...STAND };
  /** Extra height for flight. While true, feet are not snapped to the ground. */
  airborne = false;

  /** The skinned model. Null when the model files could not load, and then the simple body below is shown. */
  private human: Human | null = null;
  private gait: Gait = {
    legs: 0, arms: 0, phase: 0, speed: 0, lean: 0, acts: [], moving: false, airborne: false, lift: 0, look: 0,
    effort: 0, strain: 0, smile: 0, gripR: 0.45, gripL: 0.45, gaze: null,
  };
  /** Set from outside: 0 to 1. The face and breathing follow. */
  mood = { effort: 0, strain: 0, smile: 0 };
  set onFoot(f: (() => void) | null) { if (this.human) this.human.onFoot = f; }
  /** Tips the whole body sideways about the feet, as when leaning into a bend. Positive leans left. */
  tip = 0;
  /** What the athlete is watching. */
  get gaze() { return this.gait.gaze; }
  set gaze(at: THREE.Vector3 | null) { this.gait.gaze = at; }
  /** Nobody runs quite like anyone else: step length, lean, and how hard the arms work. */
  private style: { stride: number; lean: number; drive: number; roll: number };
  /** How closed each hand is when it is not set by a clip. 1 holds something. */
  grip = { R: 0.45, L: 0.45 };
  private driver: Driver = {
    body: new THREE.Quaternion(), torso: new THREE.Quaternion(), head: new THREE.Quaternion(),
    arm: pair(), elbow: pair(), thigh: pair(), knee: pair(), foot: pair(),
  };
  private clock = Math.random() * 3;

  constructor(public nation: Nation, rand: () => number, build: Build = "men", official = false) {
    const own = Math.random;
    this.style = { stride: 0.95 + own() * 0.1, lean: (own() - 0.5) * 0.09, drive: (own() - 0.5) * 2.4, roll: (own() - 0.5) * 0.06 };
    const g = geos();
    const mat = (c: string, r = 0.65) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    const skin = mat(SKIN[Math.floor(rand() * SKIN.length)], 0.55);
    const top = mat(nation.kit[0]), shorts = mat(nation.kit[1]), trim = mat(nation.kit[2], 0.5);
    const hair = mat(HAIR[Math.floor(rand() * HAIR.length)], 0.9);
    const dark = mat("#17130F", 0.4);
    const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      parent.add(o);
      return o;
    };
    const joint = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => {
      const o = new THREE.Group();
      o.position.set(x, y, z);
      parent.add(o);
      this.j[name] = o;
      return o;
    };
    this.root.rotation.order = "YXZ";
    this.root.add(this.body);
    mesh(g.pelvis, shorts, this.body);
    this.body.add(this.torso);
    mesh(g.torso, top, this.torso);
    this.headJ.position.y = 0.53;
    this.torso.add(this.headJ);
    mesh(g.neck, skin, this.headJ, 0, 0.03);
    mesh(g.head, skin, this.headJ, 0.012, 0.19);
    const style = rand();
    const cap = mesh(g.hair, hair, this.headJ, -0.004, 0.205);
    cap.rotation.z = 0.34;
    for (const s of [-1, 1]) mesh(g.eye, dark, this.headJ, 0.108, 0.195, s * 0.038);
    if (style > 0.5) mesh(g.bun, hair, this.headJ, -0.12, 0.24);
    if (style > 0.25 && style < 0.8) mesh(g.band, trim, this.headJ, 0.008, 0.22).rotation.z = 0.12;

    const bibTex = canvasTexture(160, 128, (c) => {
      c.fillStyle = "#fff";
      c.fillRect(0, 0, 160, 128);
      c.fillStyle = "#1E1C52";
      c.font = '900 62px "Anybody Variable", sans-serif';
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(nation.code, 80, 68, 148);
    }).texture;
    const bibMat = new THREE.MeshStandardMaterial({ map: bibTex, roughness: 0.8 });
    const front = mesh(g.bib, bibMat, this.torso, 0.132, 0.29);
    front.rotation.y = Math.PI / 2;
    const back = mesh(g.bib, bibMat, this.torso, -0.132, 0.31);
    back.rotation.y = -Math.PI / 2;

    const hands: Partial<Record<"R" | "L", THREE.Object3D>> = {};
    for (const [n, s] of [["R", 1], ["L", -1]] as const) {
      const sh = joint("arm" + n, this.torso, 0, 0.45, s * 0.2);
      mesh(g.delt, skin, sh);
      mesh(g.upper, skin, sh);
      const el = joint("elbow" + n, sh, 0, -0.28, 0);
      mesh(g.fore, skin, el);
      hands[n] = mesh(g.hand, skin, el, 0, -0.3);
      const th = joint("thigh" + n, this.body, 0, -0.03, s * 0.085);
      mesh(g.short, shorts, th);
      mesh(g.thigh, skin, th);
      const kn = joint("knee" + n, th, 0, -THIGH, 0);
      mesh(g.shin, skin, kn);
      const shoe = joint("foot" + n, kn, 0, -SHIN, 0);
      mesh(g.shoe, trim, shoe, 0.045, -0.035);
    }
    this.hands = hands as Record<"R" | "L", THREE.Object3D>;
    if (humansReady()) {
      // Keep the joints to drive the model, and drop the simple body
      this.release(this.body);
      this.human = new Human(build, nation, rand, official);
      this.hands = this.human.grips;
      this.root.add(this.human.group);
    }
    this.apply();
  }

  hand(side: "R" | "L", out: THREE.Vector3) {
    this.root.updateWorldMatrix(true, true);
    return this.hands[side].getWorldPosition(out);
  }

  /** Ease towards a pose. Higher `rate` snaps faster. Infinity sets it at once. Standing uses captured breathing. */
  to(target: Pose, dt: number, rate = 12) {
    if (target === STAND) { this.play("idle", dt, rate === Infinity ? Infinity : Math.min(rate, 7)); return; }
    this.clips(null, dt, rate);
    this.blendTo(target, dt, rate);
    this.gait.moving = false;
    this.apply(dt);
  }

  /** Follow a timed technique. The feet grip the ground while the body moves over them. */
  follow(m: Move, t: number, dt: number, rate = 38) {
    this.clips(null, dt, rate);
    this.blendTo(m(t), dt, rate);
    this.gait.moving = true;
    this.apply(dt);
  }

  /** Show a captured clip, easing in from whatever was happening. Clips loop. */
  play(name: ActName, dt: number, rate = 6, from = this.clock) {
    this.clips(name, dt, rate, from);
    this.blendTo(STAND, dt, rate);
    this.gait.moving = false;
    this.apply(dt);
  }

  /** Hold a recorded technique at an exact moment. The clip's clock belongs to the caller. */
  take(name: ActName, t: number, dt: number, rate = 30) {
    this.clips(name, dt, rate);
    for (const a of this.gait.acts) if (a.name === name) a.t = t;
    this.blendTo(STAND, dt, rate);
    this.gait.moving = true;
    this.apply(dt);
  }

  private blendTo(target: Pose, dt: number, rate: number) {
    const k = rate === Infinity ? 1 : 1 - Math.exp(-dt * rate);
    for (const key of KEYS) this.cur[key] += (target[key] - this.cur[key]) * k;
    const g = this.gait;
    g.legs -= g.legs * k;
    g.arms -= g.arms * k;
    g.lean *= 1 - k;
  }

  private clips(name: ActName | null, dt: number, rate: number, from = 0) {
    const g = this.gait, k = rate === Infinity ? 1 : 1 - Math.exp(-dt * rate);
    if (name && !g.acts.some((a) => a.name === name)) g.acts.push({ name, t: name === "idle" || name === "loose" ? from : 0, w: 0 });
    for (const a of g.acts) { a.t += dt; a.w += ((a.name === name ? 1 : 0) - a.w) * k; }
    g.acts = g.acts.filter((a) => a.name === name || a.w > 0.01);
  }

  /** Folds the legs of a crouch until the fingertips of this particular body reach the track. */
  touchDown(base: Pose): Pose {
    let lo = 0, hi = 1.5, p = base;
    const at = new THREE.Vector3();
    for (let i = 0; i < 9; i++) {
      const k = (lo + hi) / 2;
      p = { ...base, lean: base.lean - k * 0.4, armR: base.armR + k * 0.4, armL: base.armL + k * 0.4, head: base.head + k * 0.2, thighR: base.thighR + k * 0.5, kneeR: Math.max(-2.5, base.kneeR - k), thighL: base.thighL + k * 0.5, kneeL: Math.max(-2.4, base.kneeL - k) };
      this.to(p, 1, Infinity);
      if (this.hand("R", at).y > 0.13) lo = k; else hi = k;
    }
    return p;
  }

  /** Advance and show a run at `v` metres per second. `lean` above 0.12 is the drive out of the start. */
  run(v: number, dt: number, lean?: number, upper?: Partial<Pose>) {
    if (v < 0.25) {
      if (upper) this.to({ ...STAND, ...upper }, dt, 10); else this.to(STAND, dt, 7);
      return;
    }
    // Accelerating strides are short but as powerful as full speed
    const push = Math.max(0, Math.min(1, ((lean ?? 0.12) - 0.14) / 0.45));
    this.phase += ((v / (strideLength(v) * (1 + 0.1 * push) * this.style.stride)) * Math.PI * 2) * dt;
    const k = Math.min(1, v / 10), ease = 1 - Math.exp(-dt * (upper ? 15 : 26));
    const target: Pose = { ...runPose(this.phase + 2, k, lean), ...upper };
    for (const key of KEYS) this.cur[key] += (target[key] - this.cur[key]) * ease;
    const g = this.gait, blend = 1 - Math.exp(-dt * 13);
    this.clips(null, dt, 9);
    g.moving = true;
    g.phase = this.phase;
    g.speed = Math.max(0.5, v + (v > 5 ? this.style.drive : 0) + Math.max(0, 8.5 - v) * 0.75 * push);
    g.legs += (1 - g.legs) * blend;
    g.arms += ((upper ? 0 : 1) - g.arms) * blend;
    g.lean += (Math.max(0, (lean ?? 0.12) - 0.12) + (v > 3 ? this.style.lean : 0) - g.lean) * blend;
    this.apply(dt);
  }

  private apply(dt = 0) {
    const p = this.cur, j = this.j;
    this.clock += dt;
    this.root.rotation.x = -this.tip;
    this.torso.rotation.set(p.side, p.twist, p.lean, "YZX");
    this.headJ.rotation.z = p.head;
    j.armR.rotation.set(-p.outR, 0, p.armR, "XZY");
    j.armL.rotation.set(p.outL, 0, p.armL, "XZY");
    j.elbowR.rotation.z = p.elbowR;
    j.elbowL.rotation.z = p.elbowL;
    j.thighR.rotation.set(-p.spreadR, 0, p.thighR, "XZY");
    j.thighL.rotation.set(p.spreadL, 0, p.thighL, "XZY");
    j.kneeR.rotation.z = p.kneeR;
    j.kneeL.rotation.z = p.kneeL;
    // Keep soles roughly level, limited by the ankle
    const clamp = (v: number) => Math.max(-0.7, Math.min(0.5, v));
    j.footR.rotation.z = clamp(-(p.thighR + p.kneeR)) - p.toeR;
    j.footL.rotation.z = clamp(-(p.thighL + p.kneeL)) - p.toeL;
    const reach = (t: number, k: number) => THIGH * Math.cos(t) + SHIN * Math.cos(t + k);
    const stand = Math.max(reach(p.thighR, p.kneeR), reach(p.thighL, p.kneeL)) + ANKLE + 0.03;
    this.body.rotation.set(0, p.hips, p.pitch, "YZX");
    this.body.position.y = this.airborne ? 0.95 : Math.max(0.2, stand) + p.lift;
    if (this.human) this.drive(dt);
  }

  private drive(dt: number) {
    const d = this.driver, j = this.j, g = this.gait, m = this.mood, k = Math.min(1, dt * 3);
    d.body.copy(this.body.quaternion);
    d.torso.copy(d.body).multiply(this.torso.quaternion);
    d.head.copy(d.torso).multiply(this.headJ.quaternion);
    for (const [s, S] of [["r", "R"], ["l", "L"]] as const) {
      d.arm[s].copy(d.torso).multiply(j["arm" + S].quaternion);
      d.elbow[s].copy(d.arm[s]).multiply(j["elbow" + S].quaternion);
      d.thigh[s].copy(d.body).multiply(j["thigh" + S].quaternion);
      d.knee[s].copy(d.thigh[s]).multiply(j["knee" + S].quaternion);
      d.foot[s].copy(d.knee[s]).multiply(j["foot" + S].quaternion);
    }
    g.airborne = this.airborne;
    g.lift = this.cur.lift;
    g.look = this.cur.look;
    g.effort += (m.effort - g.effort) * (m.effort > g.effort ? k : k * 0.15);
    g.strain = m.strain;
    g.smile = m.smile;
    // Hands relax while a clip plays, and stay loosely curled in a run
    const clip = Math.min(1, g.acts.reduce((s, a) => s + (TAKES.has(a.name) ? 0 : a.w), 0));
    g.gripR = this.grip.R + (Math.min(this.grip.R, 0.3) - this.grip.R) * (this.grip.R > 0.8 ? 0 : clip);
    g.gripL = this.grip.L + (Math.min(this.grip.L, 0.3) - this.grip.L) * (this.grip.L > 0.8 ? 0 : clip);
    this.human!.update(d, g, dt, this.root);
  }

  save(out: Float32Array, at: number) {
    this.root.position.toArray(out, at);
    out[at + 3] = this.root.rotation.y;
    out[at + 4] = this.root.rotation.x;
    out[at + 5] = this.root.visible ? 1 : 0;
    this.human?.save(out, at + 6);
  }
  load(from: Float32Array, a: number, b: number, k: number) {
    const p = this.root.position, mix = (i: number) => from[a + i] + (from[b + i] - from[a + i]) * k;
    p.set(mix(0), mix(1), mix(2));
    this.root.rotation.y = mix(3);
    this.root.rotation.x = mix(4);
    this.root.visible = from[a + 5] > 0.5;
    this.human?.load(from, a + 6, b + 6, k);
  }

  wearMedal(color: string) {
    const medal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.012, 28).rotateZ(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.3 }),
    );
    if (this.human) this.human.wearMedal(medal);
    else { medal.position.set(0.15, 1.38, 0); this.root.add(medal); }
  }

  dispose() {
    this.root.removeFromParent();
    this.human?.dispose();
    this.release(this.root);
  }

  private release(from: THREE.Object3D) {
    const gone: THREE.Object3D[] = [];
    from.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) return;
      if ((o as THREE.Mesh).isMesh) gone.push(o);
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m) { m.map?.dispose(); m.dispose(); }
    });
    gone.forEach((o) => o.removeFromParent());
  }
}
