import * as THREE from "three";
import type { Athlete } from "./athlete";
import { SAVED } from "./human";
import type { Stage } from "./stage";

const LENGTH = 720;
const BODY = SAVED + 6;
const PROP = 8;

export interface Replay {
  /** Recorded seconds to show, on the reel's own clock. */
  from: number;
  to: number;
  /** 1 is real time. */
  rate: number;
  /** Places the camera. `t` is the recorded time being shown and `u` runs from 0 to 1. */
  camera(stage: Stage, t: number, u: number): void;
  label: string;
}

/** Remembers the last moments of an event so they can be shown again from another camera. */
export class Reel {
  now = 0;
  private times = new Float32Array(LENGTH);
  private data = new Float32Array(0);
  private width = 0;
  private count = 0;
  private cast: Athlete[] = [];
  private props: THREE.Object3D[] = [];
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();

  /** Start again with these people and things. */
  track(cast: Athlete[], props: THREE.Object3D[]) {
    this.cast = cast;
    this.props = props;
    this.count = 0;
    const width = cast.length * BODY + props.length * PROP;
    if (width !== this.width) { this.width = width; this.data = new Float32Array(LENGTH * width); }
  }

  record(dt: number) {
    if (!this.width) return;
    this.now += dt;
    // Sixty pictures a second is enough, whatever the screen runs at
    if (this.count && this.now - this.times[(this.count - 1) % LENGTH] < 0.0155) return;
    const i = this.count % LENGTH;
    let o = i * this.width;
    this.times[i] = this.now;
    for (const a of this.cast) { a.save(this.data, o); o += BODY; }
    for (const p of this.props) {
      p.position.toArray(this.data, o);
      p.quaternion.toArray(this.data, o + 3);
      this.data[o + 7] = p.visible ? 1 : 0;
      o += PROP;
    }
    this.count++;
  }

  get oldest() { return this.count ? this.times[Math.max(0, this.count - LENGTH + 1) % LENGTH] : 0; }

  show(t: number) {
    if (this.count < 2) return;
    let lo = Math.max(0, this.count - LENGTH + 1), hi = this.count - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (this.times[mid % LENGTH] <= t) lo = mid; else hi = mid; }
    const ta = this.times[lo % LENGTH], tb = this.times[hi % LENGTH], k = THREE.MathUtils.clamp((t - ta) / (tb - ta || 1), 0, 1);
    let a = (lo % LENGTH) * this.width, b = (hi % LENGTH) * this.width;
    for (const c of this.cast) { c.load(this.data, a, b, k); a += BODY; b += BODY; }
    for (const p of this.props) {
      p.position.fromArray(this.data, a).lerp(this.v.fromArray(this.data, b), k);
      p.quaternion.fromArray(this.data, a + 3).slerp(this.q.fromArray(this.data, b + 3), k);
      p.visible = this.data[a + 7] > 0.5;
      a += PROP; b += PROP;
    }
  }
}
