import * as THREE from "three";
import { drawFlag } from "../flags";
import type { Nation } from "../types";
import { Athlete, POSES, STAND } from "./athlete";
import { PODIUM } from "./layout";
import { canvasTexture } from "./stadium";

const UNIFORM: Nation = { code: "", name: "Official", kit: ["#F4F6FB", "#2A2E5C", "#D92B5E"] };

/** A judge or starter. Judges carry a white flag for a fair attempt and a red one for a foul. */
export class Official {
  private person: Athlete;
  private prop = new THREE.Group();
  private cloth: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> | null = null;
  private up = false;
  private hand = new THREE.Vector3();
  private t = 0;

  constructor(private scene: THREE.Object3D, role: "starter" | "judge", x: number, z: number, facing: number, rand: () => number) {
    this.person = new Athlete(UNIFORM, rand, rand() > 0.5 ? "men" : "women", true);
    this.person.root.position.set(x, 0, z);
    this.person.root.rotation.y = facing;
    const mat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide });
    if (role === "starter") {
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.11, 0.03), mat("#F28C28"));
      const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, 0.035), mat("#F28C28"));
      barrel.position.set(0.03, 0.1, 0);
      this.prop.add(grip, barrel);
    } else {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.62, 6).translate(0, 0.26, 0), mat("#DDE1EC"));
      this.cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3, 6, 1).translate(0.21, 0.41, 0), mat("#FFFFFF"));
      this.cloth.rotation.y = -Math.PI / 2;
      this.prop.add(pole, this.cloth);
    }
    this.prop.traverse((o) => { o.castShadow = true; });
    scene.add(this.person.root, this.prop);
    this.person.to(STAND, 1, Infinity);
  }

  /** Raise the arm. For a judge, `fair` picks the flag colour. */
  signal(fair = true) {
    this.up = true;
    this.cloth?.material.color.set(fair ? "#FFFFFF" : "#E0202F");
  }
  rest() { this.up = false; }

  update(dt: number) {
    this.t += dt;
    this.person.grip.R = 0.9;
    this.person.to(this.up ? (this.cloth ? POSES.flagUp : POSES.starter) : STAND, dt, 8);
    this.person.hand("R", this.hand);
    this.prop.position.copy(this.hand);
    this.prop.rotation.z += ((this.up ? 0 : this.cloth ? 2.7 : 3.0) - this.prop.rotation.z) * Math.min(1, dt * 9);
    if (this.cloth) {
      const p = this.cloth.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 11 - this.t * 9) * 0.05 * (p.getX(i) / 0.42));
      p.needsUpdate = true;
    }
  }

  dispose() {
    this.person.dispose();
    this.prop.removeFromParent();
    this.prop.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
  }
}

/** Three flags that climb their poles behind the podium, gold highest. */
export class FlagRaising {
  private group = new THREE.Group();
  private flags: { mesh: THREE.Mesh<THREE.PlaneGeometry>; top: number }[] = [];
  private t = 0;

  constructor(scene: THREE.Object3D, codes: string[]) {
    const poleMat = new THREE.MeshStandardMaterial({ color: "#F3F4F9", roughness: 0.4 });
    ([[0, 6.6], [-3.1, 5.8], [3.1, 5.3]] as const).forEach(([x, top], i) => {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, top + 0.3, 10), poleMat);
      pole.position.set(PODIUM.x + x - 0.95, (top + 0.3) / 2, PODIUM.z - 3.4);
      pole.castShadow = true;
      this.group.add(pole);
      if (!codes[i]) return;
      const map = canvasTexture(384, 256, (c) => drawFlag(c, codes[i], 0, 0, 384, 256)).texture;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.95, 1.3, 14, 4).translate(0.99, -0.65, 0), new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.8 }));
      mesh.position.set(PODIUM.x + x - 0.95, 2.2, PODIUM.z - 3.4);
      this.group.add(mesh);
      this.flags.push({ mesh, top });
    });
    scene.add(this.group);
  }

  update(dt: number) {
    this.t += dt;
    const k = THREE.MathUtils.smoothstep(this.t, 0.8, 7);
    for (const { mesh, top } of this.flags) {
      mesh.position.y = 2.2 + (top + 0.2 - 2.2) * k;
      const p = mesh.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(x * 3.6 - this.t * 4.6 + p.getY(i)) * 0.11 * x); }
      p.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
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
