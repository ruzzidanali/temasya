import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { drawFlag } from "../flags";
import { NATIONS, nation } from "../nations";
import type { TimeOfDay } from "./ambience";
import { canvasTexture, COLORS } from "./stadium";

const FONT = '"Anybody Variable", sans-serif';
const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });
const glow = (color: string, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), fog: false });
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** A set of meshes that is thrown away together. */
class Room {
  group = new THREE.Group();
  constructor(protected scene: THREE.Object3D) { scene.add(this.group); }
  protected add(g: THREE.BufferGeometry, m: THREE.Material, cast = false) {
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    mesh.castShadow = cast;
    this.group.add(mesh);
    return mesh;
  }
  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.dispose();
    });
  }
}

/** Gold diamonds on a deep ground, after songket cloth. */
const songket = (ground: string, repeat: number) => {
  const t = canvasTexture(256, 64, (c) => {
    c.fillStyle = ground;
    c.fillRect(0, 0, 256, 64);
    const d = (x: number, y: number, r: number, k: string) => { c.fillStyle = k; c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r * 0.8, y); c.lineTo(x, y + r); c.lineTo(x - r * 0.8, y); c.fill(); };
    for (let i = 0; i < 4; i++) {
      const x = 32 + i * 64;
      d(x, 32, 25, COLORS.turmeric); d(x, 32, 15, ground); d(x, 32, 8, COLORS.turmeric);
      for (const y of [6, 58]) d(x + 32, y, 9, COLORS.turmeric);
    }
  }).texture;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.x = repeat;
  return t;
};

const floorTexture = (rx: number, ry: number) => {
  const t = canvasTexture(256, 256, (c) => {
    c.fillStyle = COLORS.hibiscusDeep;
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5000; i++) {
      c.fillStyle = Math.random() > 0.5 ? "rgba(255,200,215,.12)" : "rgba(50,0,20,.14)";
      c.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
  }).texture;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
};

/** Your country's locker room. Medals won so far hang in the middle locker. */
export class LockerRoom extends Room {
  constructor(scene: THREE.Object3D, code: string, medals: ("gold" | "silver" | "bronze")[]) {
    super(scene);
    const team = nation(code), W = 7.2, H = 3.1, BACK = -2.6;
    this.add(new THREE.PlaneGeometry(W * 2, 12).rotateX(-Math.PI / 2).translate(0, 0, 2.5), std("#ffffff", { map: floorTexture(6, 5), roughness: 0.55 }));
    this.add(new THREE.PlaneGeometry(W * 2, H).translate(0, H / 2, BACK), std("#EEF0F7"));
    for (const s of [-1, 1]) this.add(new THREE.PlaneGeometry(12, H).rotateY(-s * Math.PI / 2).translate(s * W, H / 2, 2.5), std("#E3E6F0"));
    this.add(new THREE.PlaneGeometry(W * 2, 12).rotateX(Math.PI / 2).translate(0, H, 2.5), std("#F7F8FC"));
    for (const z of [-1.2, 1.4]) this.add(box(W * 1.7, 0.05, 0.22, 0, H - 0.03, z), glow("#FFF6E4", 1.5));

    // Lockers: a wide one for you, three for team-mates on each side
    const frame: THREE.BufferGeometry[] = [], inner: THREE.BufferGeometry[] = [];
    const bays = [{ x: 0, w: 1.9 }, ...[1, 2, 3, 4].flatMap((i) => [{ x: 1.6 + (i - 1) * 1.28, w: 1.16 }, { x: -1.6 - (i - 1) * 1.28, w: 1.16 }])];
    for (const b of bays) {
      for (const s of [-1, 1]) frame.push(box(0.06, 2.1, 0.56, b.x + (s * b.w) / 2, 1.05, BACK + 0.28));
      frame.push(box(b.w, 0.06, 0.56, b.x, 2.1, BACK + 0.28), box(b.w, 0.05, 0.54, b.x, 1.74, BACK + 0.28), box(b.w, 0.42, 0.56, b.x, 0.21, BACK + 0.28));
      inner.push(new THREE.PlaneGeometry(b.w, 2.1).translate(b.x, 1.05, BACK + 0.02));
      this.shirt(team.kit, code, b.x + (b.x ? 0 : -0.5), 1.68, BACK + 0.3, b.x ? 0.86 : 1);
      this.shoes(team.kit[2] === "#FFFFFF" ? team.kit[0] : team.kit[2], b.x - 0.02, 0.42, BACK + 0.34);
    }
    this.add(mergeGeometries(frame)!, std("#F9FAFE", { roughness: 0.45 }), true);
    this.add(mergeGeometries(inner)!, std(COLORS.indigo));
    this.add(new THREE.PlaneGeometry(W * 2, 0.2).translate(0, 2.27, BACK + 0.03), std("#fff", { map: songket(COLORS.hibiscus, 9) }));

    const flag = canvasTexture(384, 256, (c) => drawFlag(c, code, 0, 0, 384, 256)).texture;
    this.add(new THREE.PlaneGeometry(0.96, 0.64).translate(0, 2.72, BACK + 0.04), std("#fff", { map: flag }));
    const name = (x: number, text: string) => {
      const t = canvasTexture(1024, 128, (c) => {
        c.fillStyle = "#EEF0F7";
        c.fillRect(0, 0, 1024, 128);
        c.fillStyle = COLORS.indigo;
        c.font = `900 100px ${FONT}`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText(text, 512, 70, 1000);
      }).texture;
      this.add(new THREE.PlaneGeometry(2.9, 0.36).translate(x, 2.72, BACK + 0.03), std("#fff", { map: t }));
    };
    name(2.3, team.name);
    name(-2.3, "Temasya 2027");

    // Medals on hooks
    const tint = { gold: "#F4B400", silver: "#C9CED8", bronze: "#C07A3E" };
    medals.forEach((m, i) => {
      const x = 0.02 + i * 0.21, y = 1.22;
      for (const s of [-1, 1]) this.add(box(0.022, 0.44, 0.006, 0, 0, 0).rotateZ(s * 0.13).translate(x + s * 0.028, y + 0.25, BACK + 0.42), std(COLORS.hibiscus));
      this.add(new THREE.CylinderGeometry(0.075, 0.075, 0.016, 32).rotateX(Math.PI / 2).translate(x, y, BACK + 0.43), std(tint[m], { metalness: 0.55, roughness: 0.28 }), true);
    });

    // Bench with a kit bag and a bottle
    const wood = std("#C98E55", { roughness: 0.6 });
    this.add(box(W * 1.7, 0.07, 0.42, 0, 0.47, -1.55), wood, true);
    this.add(mergeGeometries([-5, -2.5, 0, 2.5, 5].map((x) => box(0.08, 0.44, 0.34, x, 0.22, -1.55)))!, std(COLORS.indigo), true);
    this.add(new THREE.CapsuleGeometry(0.17, 0.46, 6, 14).rotateZ(Math.PI / 2).translate(1.35, 0.67, -1.55), std(team.kit[0] === "#FFFFFF" ? team.kit[1] : team.kit[0]), true);
    this.add(box(0.05, 0.345, 0.35, 1.35, 0.67, -1.55), std("#F9FAFE"), true);
    this.add(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 14).translate(-1.15, 0.605, -1.5), std("#4BB7D8", { roughness: 0.2 }), true);
    this.add(new THREE.CylinderGeometry(0.022, 0.03, 0.05, 14).translate(-1.15, 0.73, -1.5), std("#F9FAFE"), true);
  }

  private shoes(color: string, x: number, y: number, z: number) {
    const upper: THREE.BufferGeometry[] = [], sole: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      const dx = x + s * 0.075;
      upper.push(new THREE.SphereGeometry(1, 14, 10).scale(0.045, 0.042, 0.125).translate(dx, y + 0.045, z), new THREE.SphereGeometry(1, 14, 10).scale(0.038, 0.06, 0.055).translate(dx, y + 0.07, z - 0.065));
      sole.push(new THREE.CapsuleGeometry(0.046, 0.17, 3, 12).rotateX(Math.PI / 2).scale(1, 0.38, 1).translate(dx, y + 0.018, z));
    }
    this.add(mergeGeometries(upper)!, std(color, { roughness: 0.5 }), true);
    this.add(mergeGeometries(sole)!, std("#F9FAFE"), true);
  }

  private shirt(kit: [string, string, string], code: string, x: number, y: number, z: number, k: number) {
    const s = new THREE.Shape();
    s.moveTo(-0.17, 0); s.lineTo(-0.1, 0);
    s.quadraticCurveTo(-0.08, -0.16, 0, -0.17); s.quadraticCurveTo(0.08, -0.16, 0.1, 0);
    s.lineTo(0.17, 0); s.quadraticCurveTo(0.15, -0.2, 0.24, -0.25);
    s.lineTo(0.23, -0.72); s.lineTo(-0.23, -0.72); s.lineTo(-0.24, -0.25); s.quadraticCurveTo(-0.15, -0.2, -0.17, 0);
    this.add(new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false }).scale(k, k, 1).translate(x, y, z), std(kit[0], { side: THREE.DoubleSide }), true);
    const bib = canvasTexture(192, 128, (c) => {
      c.fillStyle = "#fff"; c.fillRect(0, 0, 192, 128);
      c.fillStyle = COLORS.hibiscus; c.fillRect(0, 0, 192, 18);
      c.fillStyle = COLORS.indigo; c.font = `900 74px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(code, 96, 76, 176);
    }).texture;
    this.add(new THREE.PlaneGeometry(0.26, 0.173).scale(k, k, 1).translate(x, y - 0.42 * k, z + 0.046), std("#fff", { map: bib }));
    this.add(box(0.36 * k, 0.012, 0.012, x, y + 0.012, z + 0.02), std("#8A90A8"));
  }
}

/** The way out to the track, running along +x towards the light. */
export class Tunnel extends Room {
  static readonly END = 27;

  constructor(scene: THREE.Object3D, time: TimeOfDay) {
    super(scene);
    const A = -6, B = Tunnel.END, LEN = B - A, MID = (A + B) / 2, HALF = 2.1, H = 3;
    this.add(new THREE.PlaneGeometry(LEN, HALF * 2).rotateX(-Math.PI / 2).translate(MID, 0, 0), std("#fff", { map: floorTexture(14, 2), roughness: 0.4 }));
    this.add(mergeGeometries([-1.4, -0.47, 0.47, 1.4].map((z) => new THREE.PlaneGeometry(LEN, 0.05).rotateX(-Math.PI / 2).translate(MID, 0.008, z)))!, std("#fff"));
    this.add(new THREE.PlaneGeometry(LEN, HALF * 2).rotateX(Math.PI / 2).translate(MID, H, 0), std("#3A3D74"));
    for (const s of [-1, 1]) {
      const wall = canvasTexture(4096, 372, (c) => {
        c.fillStyle = COLORS.indigo;
        c.fillRect(0, 0, 4096, 372);
        c.fillStyle = COLORS.hibiscus;
        c.fillRect(0, 300, 4096, 72);
        for (let k = 0; k < 2; k++) {
          const x0 = k * 2048;
          c.fillStyle = "#fff";
          c.font = `900 170px ${FONT}`;
          c.textBaseline = "middle";
          c.fillText("TEMASYA", x0 + 60, 160, 860);
          for (let i = 0; i < 6; i++) {
            const n = NATIONS[(i + k * 6) % 12], x = x0 + 1010 + i * 172;
            c.fillStyle = "#fff";
            c.fillRect(x - 5, 105, 160, 110);
            drawFlag(c, n.code, x, 110, 150, 100);
          }
        }
      }).texture;
      this.add(new THREE.PlaneGeometry(LEN, H).rotateY(s > 0 ? Math.PI : 0).translate(MID, H / 2, s * HALF), std("#fff", { map: wall, roughness: 0.6 }));
    }
    this.add(new THREE.PlaneGeometry(HALF * 2, H).rotateY(Math.PI / 2).translate(A + 0.5, H / 2, 0), std("#3A3D74"));
    this.add(box(0.05, 2.15, 1.7, A + 0.54, 1.07, 0), std(COLORS.turmeric));
    const ribs: THREE.BufferGeometry[] = [], strips: THREE.BufferGeometry[] = [];
    for (let x = A + 1; x < B; x += 3.25) {
      for (const s of [-1, 1]) ribs.push(box(0.22, H, 0.14, x, H / 2, s * (HALF - 0.05)));
      ribs.push(box(0.22, 0.14, HALF * 2, x, H - 0.05, 0));
      strips.push(box(0.16, 0.04, HALF * 1.5, x + 1.6, H - 0.03, 0));
    }
    this.add(mergeGeometries(ribs)!, std("#F3F4F9", { roughness: 0.45 }));
    this.add(mergeGeometries(strips)!, glow("#FFF4DE", 1.6));
    const out = canvasTexture(256, 256, (c) => {
      const [hi, lo] = { day: ["#FFFFFF", "#DDF1FA"], sunset: ["#FFF3E0", "#FFC79A"], night: ["#FFFFFF", "#AFC4F5"] }[time];
      const g = c.createRadialGradient(128, 120, 10, 128, 128, 180);
      g.addColorStop(0, hi);
      g.addColorStop(1, lo);
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 256);
    }).texture;
    this.add(new THREE.PlaneGeometry(HALF * 2, H).rotateY(-Math.PI / 2).translate(B, H / 2, 0), new THREE.MeshBasicMaterial({ map: out, color: new THREE.Color(1.7, 1.7, 1.7), fog: false }));
  }
}
