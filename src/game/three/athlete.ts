import * as THREE from "three";
import type { Nation } from "../types";
import { Human, humansReady, type Build, type Driver, type Gait } from "./human";
import { canvasTexture } from "./stadium";

/** Joint angles in radians. Positive swings a limb forward. Knees bend negative. */
export interface Pose {
  /* `out` spreads an arm sideways. For an arm raised overhead, negative values spread it. */
  lean: number; twist: number; head: number; pitch: number; lift: number;
  armR: number; armL: number; outR: number; outL: number; elbowR: number; elbowL: number;
  thighR: number; thighL: number; kneeR: number; kneeL: number;
}
export const STAND: Pose = {
  lean: 0, twist: 0, head: 0, pitch: 0, lift: 0,
  armR: 0.05, armL: 0.05, outR: 0.12, outL: 0.12, elbowR: 0.25, elbowL: 0.25,
  thighR: 0, thighL: 0, kneeR: 0, kneeL: 0,
};
const pose = (p: Partial<Pose>): Pose => ({ ...STAND, ...p });

export const POSES = {
  marks: pose({ lean: -1.35, head: 0.5, armR: 1.35, armL: 1.35, elbowR: 0.1, elbowL: 0.1, outR: 0.18, outL: 0.18, thighR: 1.5, kneeR: -2.1, thighL: 0.45, kneeL: -1.95 }),
  set: pose({ lean: -2.05, head: 1.15, armR: 2.05, armL: 2.05, elbowR: 0.05, elbowL: 0.05, outR: 0.18, outL: 0.18, thighR: 1.25, kneeR: -1.95, thighL: 0.45, kneeL: -1.5 }),
  ready: pose({ lean: -0.3, thighR: 0.45, kneeR: -0.45, thighL: -0.35, kneeL: -0.2, armR: -0.4, armL: 0.5, elbowR: 1, elbowL: 1 }),
  takeoff: pose({ lean: -0.05, thighR: 1.5, kneeR: -1.5, thighL: -0.45, kneeL: -0.1, armL: 2.2, armR: -0.6, elbowL: 0.5, elbowR: 0.7 }),
  hang: pose({ lean: 0.18, head: -0.1, thighR: -0.15, kneeR: -0.9, thighL: -0.35, kneeL: -1.0, armR: 2.9, armL: 2.9, outR: -0.2, outL: -0.2, elbowR: 0.2, elbowL: 0.2 }),
  pike: pose({ lean: -0.75, thighR: 1.45, kneeR: -0.15, thighL: 1.4, kneeL: -0.15, armR: 1.5, armL: 1.5, elbowR: 0.1, elbowL: 0.1 }),
  sit: pose({ lean: -0.35, thighR: 1.55, kneeR: -0.5, thighL: 1.5, kneeL: -0.55, armR: 0.3, armL: 0.3, outR: 0.5, outL: 0.5 }),
  javelinThrow: pose({ lean: -0.65, twist: 0.5, armR: 1.5, elbowR: 0.15, armL: -0.5, elbowL: 1.2, thighR: -0.6, kneeR: -0.5, thighL: 0.6, kneeL: -0.15 }),
  bowRest: pose({ outL: 0.35, elbowL: 0.1, head: 0 }),
  bowDraw: pose({ outL: 1.55, elbowL: 0, outR: 1.62, elbowR: 2.45, thighR: 0 }),
  bowLoose: pose({ outL: 1.5, elbowL: 0, outR: 1.75, elbowR: 1.7 }),
  cheer: pose({ armR: 2.9, armL: 2.9, outR: -0.4, outL: -0.4, elbowR: 0.25, elbowL: 0.25, head: 0.15, lean: 0.08 }),
  /** Starter: one arm straight up with the pistol. */
  starter: pose({ armR: 3.0, outR: -0.05, elbowR: 0.05 }),
  flagUp: pose({ armR: 2.9, outR: -0.1, elbowR: 0.15 }),
  wave: pose({ armR: 2.8, outR: -0.35, elbowR: 0.5, head: 0.05 }),
  spent: pose({ lean: -0.85, head: 0.2, armR: 1.0, armL: 1.0, elbowR: 0.35, elbowL: 0.35, thighR: 0.3, kneeR: -0.35, thighL: 0.3, kneeL: -0.35 }),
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
export const DRAW_BACK: Partial<Pose> = { lean: 0.2, twist: -0.75, armR: -1.75, outR: 0.35, elbowR: 0.05, armL: 1.5, elbowL: 0.25, outL: 0.1 };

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
  private gait: Gait = { legs: 0, arms: 0, phase: 0, speed: 0, idle: false, lean: 0 };
  private driver: Driver = {
    body: new THREE.Quaternion(), torso: new THREE.Quaternion(), head: new THREE.Quaternion(),
    arm: pair(), elbow: pair(), thigh: pair(), knee: pair(), foot: pair(),
  };
  private clock = Math.random() * 3;

  constructor(public nation: Nation, rand: () => number, build: Build = "men", official = false) {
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

  /** Ease towards a pose. Higher `rate` snaps faster. Infinity sets it at once. */
  to(target: Pose, dt: number, rate = 12) {
    const k = rate === Infinity ? 1 : 1 - Math.exp(-dt * rate);
    for (const key of KEYS) this.cur[key] += (target[key] - this.cur[key]) * k;
    const g = this.gait;
    this.clock += dt;
    const idle = target === STAND;
    if (g.idle !== idle && g.legs < 0.05) g.idle = idle;
    // The idle clip stands very wide, so the legs only take part of it
    const want = idle && g.idle ? 1 : 0;
    g.legs += (want * 0.35 - g.legs) * k;
    g.arms += (want * 0.75 - g.arms) * k;
    if (g.idle) g.phase = this.clock * 2.5;
    g.lean *= 1 - k;
    this.apply();
  }

  /** Advance and show a run at `v` metres per second. */
  run(v: number, dt: number, lean?: number, upper?: Partial<Pose>) {
    const k = Math.min(1, v / 10);
    const stride = 0.9 + 1.5 * k;
    this.phase += (v / stride) * Math.PI * dt;
    if (v < 0.3) { this.to(upper ? { ...STAND, ...upper } : STAND, dt, 10); return; }
    const ease = 1 - Math.exp(-dt * (upper ? 16 : 26));
    const target: Pose = { ...runPose(this.phase, k, lean), ...upper };
    for (const key of KEYS) this.cur[key] += (target[key] - this.cur[key]) * ease;
    const g = this.gait, blend = 1 - Math.exp(-dt * 11);
    g.idle = false;
    g.phase = this.phase;
    g.speed = v;
    g.legs += (1 - g.legs) * blend;
    g.arms += ((upper ? 0 : 1) - g.arms) * blend;
    g.lean += (Math.max(0, (lean ?? 0.12) - 0.12) - g.lean) * blend;
    this.apply();
  }

  private apply() {
    const p = this.cur, j = this.j;
    this.torso.rotation.set(0, p.twist, p.lean, "YZX");
    this.headJ.rotation.z = p.head;
    j.armR.rotation.set(-p.outR, 0, p.armR, "XZY");
    j.armL.rotation.set(p.outL, 0, p.armL, "XZY");
    j.elbowR.rotation.z = p.elbowR;
    j.elbowL.rotation.z = p.elbowL;
    j.thighR.rotation.z = p.thighR;
    j.thighL.rotation.z = p.thighL;
    j.kneeR.rotation.z = p.kneeR;
    j.kneeL.rotation.z = p.kneeL;
    // Keep soles roughly level, limited by the ankle
    const clamp = (v: number) => Math.max(-0.7, Math.min(0.5, v));
    j.footR.rotation.z = clamp(-(p.thighR + p.kneeR));
    j.footL.rotation.z = clamp(-(p.thighL + p.kneeL));
    const reach = (t: number, k: number) => THIGH * Math.cos(t) + SHIN * Math.cos(t + k);
    const stand = Math.max(reach(p.thighR, p.kneeR), reach(p.thighL, p.kneeL)) + ANKLE + 0.03;
    this.body.rotation.z = p.pitch;
    this.body.position.y = this.airborne ? 0.95 : Math.max(0.2, stand) + p.lift;
    if (this.human) this.drive(p.lift);
  }

  private drive(lift: number) {
    const d = this.driver, j = this.j;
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
    this.human!.update(d, this.gait, this.airborne, lift);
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
