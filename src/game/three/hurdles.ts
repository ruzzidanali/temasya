import * as THREE from "three";
import { HURDLE_COUNT, HURDLES, hurdleAt } from "../hurdling";
import type { Build } from "./human";
import { LANES, LANE_W, laneZ } from "./layout";
import { canvasTexture } from "./stadium";

/** Eighty hurdles in three draws. Each one can be knocked over. */
export class HurdleSet {
  private group = new THREE.Group();
  private boards: THREE.InstancedMesh;
  private frames: THREE.InstancedMesh;
  private marks: THREE.InstancedMesh;
  private falling = new Map<number, { a: number; v: number }>();
  private o = new THREE.Object3D();
  private local = new THREE.Matrix4();

  constructor(private scene: THREE.Object3D, private build: Build, playerLane: number) {
    const h = HURDLES[build].height, n = LANES * HURDLE_COUNT, w = LANE_W - 0.1;
    const face = canvasTexture(256, 32, (c) => {
      c.fillStyle = "#fdfdfb";
      c.fillRect(0, 0, 256, 32);
      c.fillStyle = "#D92B5E";
      c.fillRect(0, 0, 44, 32); c.fillRect(212, 0, 44, 32);
      c.fillStyle = "#1E1C52";
      c.font = '900 22px "Anybody Variable", sans-serif';
      c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("TEMASYA", 128, 17);
    }).texture;
    const board = new THREE.BoxGeometry(0.02, 0.07, w).translate(0, h - 0.035, 0);
    this.boards = new THREE.InstancedMesh(board, new THREE.MeshStandardMaterial({ map: face, roughness: 0.6 }), n);
    const parts = [
      ...[-1, 1].flatMap((s) => [
        new THREE.BoxGeometry(0.03, h - 0.07, 0.03).translate(0, (h - 0.07) / 2, s * (w / 2 - 0.06)),
        // The feet point back at the runner, so a hit tips it forward
        new THREE.BoxGeometry(0.66, 0.035, 0.05).translate(-0.3, 0.018, s * (w / 2 - 0.06)),
      ]),
    ];
    this.frames = new THREE.InstancedMesh(merge(parts), new THREE.MeshStandardMaterial({ color: "#DDE1EC", roughness: 0.35, metalness: 0.6 }), n);
    this.marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, LANE_W - 0.12).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#F6B319", roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), HURDLE_COUNT);
    for (let i = 0; i < n; i++) this.set(i, 0);
    for (let i = 0; i < HURDLE_COUNT; i++) {
      this.o.position.set(hurdleAt(build, i) - 2.1, 0.03, laneZ(playerLane));
      this.o.rotation.set(0, 0, 0);
      this.o.updateMatrix();
      this.marks.setMatrixAt(i, this.o.matrix);
    }
    for (const m of [this.boards, this.frames]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; }
    this.marks.frustumCulled = false;
    this.group.add(this.boards, this.frames, this.marks);
    scene.add(this.group);
  }

  private set(i: number, tip: number) {
    const lane = Math.floor(i / HURDLE_COUNT);
    this.o.position.set(hurdleAt(this.build, i % HURDLE_COUNT), 0, laneZ(lane));
    this.o.rotation.set(0, 0, -tip);
    this.o.updateMatrix();
    this.local.copy(this.o.matrix);
    this.boards.setMatrixAt(i, this.local);
    this.frames.setMatrixAt(i, this.local);
    this.boards.instanceMatrix.needsUpdate = this.frames.instanceMatrix.needsUpdate = true;
  }

  knock(lane: number, hurdle: number, speed: number) {
    const i = lane * HURDLE_COUNT + hurdle;
    if (!this.falling.has(i)) this.falling.set(i, { a: 0.05, v: 1.5 + speed * 0.55 });
  }

  reset() {
    for (const i of this.falling.keys()) this.set(i, 0);
    this.falling.clear();
  }

  update(dt: number) {
    for (const [i, f] of this.falling) {
      if (f.a >= 1.55 && Math.abs(f.v) < 0.3) continue;
      f.v += Math.sin(f.a) * 12 * dt;
      f.a += f.v * dt;
      if (f.a > 1.55) { f.a = 1.55; f.v *= -0.28; }
      this.set(i, f.a);
    }
  }

  dispose() {
    this.scene.remove(this.group);
    for (const m of [this.boards, this.frames, this.marks]) { m.geometry.dispose(); (m.material as THREE.MeshStandardMaterial).map?.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); }
  }
}

function merge(list: THREE.BufferGeometry[]) {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (const g of list) {
    const base = pos.length / 3;
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    idx.push(...Array.from(g.index!.array, (i) => i + base));
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}
